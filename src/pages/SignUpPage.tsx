import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { auth, googleProvider, microsoftProvider, signInWithPopup } from '@/lib/firebase';
import { createUserWithEmailAndPassword, deleteUser, sendEmailVerification, signOut, User } from 'firebase/auth';
import { toast, Toaster } from '@/components/ui/use-toast';
import { createUserProfile } from '@/services/users';
import { getInvitationByToken, acceptInvitation, getPendingInvitationByEmail } from '@/services/invitations';
import { addTeamMember } from '@/services/teamMembers';
import { isValidTokenFormat } from '@/utils/token';
import { Invitation } from '@/types/invitation';
import { provisionWorkspaceAndTrial } from '@/services/onboarding';
import './SignUpPage.css';

interface FormData {
  email: string;
  fullName: string;
  password: string;
  jobRole: string;
  signedUpWithGoogle: boolean;
  trialType: 'core' | 'autonomous';
}

const SignUpPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [currentStep, setCurrentStep] = useState(1);
  const [formData, setFormData] = useState<FormData>({
    email: '',
    fullName: '',
    password: '',
    jobRole: '',
    signedUpWithGoogle: false,
    trialType: 'autonomous',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  
  // Invitation context
  const [invitationToken, setInvitationToken] = useState<string | null>(null);
  const [invitationData, setInvitationData] = useState<Invitation | null>(null);

  // Helper functions
  const isInvitationFlow = () => Boolean(invitationToken && invitationData);
  
  const getEmailDomain = (email: string) => email.split('@')[1];

  const getDefaultCompanyName = (name: string, email: string) => {
    const trimmedName = name?.trim();
    if (trimmedName) {
      const firstName = trimmedName.split(' ')[0];
      return `${firstName}'s Workspace`;
    }
    const emailPrefix = email?.split('@')[0];
    if (emailPrefix) {
      return `${emailPrefix}'s Workspace`;
    }
    return 'Personal Workspace';
  };

  useEffect(() => {
    const state = location.state as { trialPlan?: 'core' | 'autonomous' } | null;
    if (state?.trialPlan) {
      setFormData(prev => ({ ...prev, trialType: 'autonomous' }));
    }
  }, [location.state]);
  
  const shouldSkipEmailVerification = () => {
    if (!isInvitationFlow()) return false;
    
    const inviterEmail = formData.email;
    const inviteeEmail = invitationData!.email;
    
    return getEmailDomain(inviterEmail) === getEmailDomain(inviteeEmail);
  };

  const bootstrapWorkspace = async (user: User, email: string, name: string) => {
    const displayName = name?.trim() || email?.split('@')[0] || 'User';
    const companyName = getDefaultCompanyName(displayName, email);

    const result = await provisionWorkspaceAndTrial({
      uid: user.uid,
      email,
      displayName,
      companyName,
      companySize: '1-5',
      planType: formData.trialType,
      trialStartTrigger: 'signup'
    });

    if (result.trialActivationError) {
      throw new Error(result.trialActivationError);
    }

    if (!result.workspaceDefaultsReady) {
      throw new Error(result.workspaceDefaultsError || 'Workspace defaults provisioning failed');
    }
  };

  const cleanupIncompleteSignup = async (user: User) => {
    try {
      await deleteUser(user);
    } catch (deleteError) {
      console.warn('Could not delete incomplete signup user, signing out instead:', deleteError);
      await signOut(auth).catch((signOutError) => {
        console.warn('Could not sign out incomplete signup user:', signOutError);
      });
    }
  };

  // Check for invitation token on component mount
  useEffect(() => {
    const checkInvitationToken = async () => {
      const token = searchParams.get('token');
      if (token && isValidTokenFormat(token)) {
        setInvitationToken(token);
        
        try {
          await new Promise(resolve => setTimeout(resolve, 100));
          
          const invitation = await getInvitationByToken(token);
          if (invitation && invitation.status === 'pending') {
            setInvitationData(invitation);
            
            setFormData(prev => ({
              ...prev,
              email: invitation.email
            }));
            
            toast({
              title: "Team Invitation",
              description: `You've been invited to join ${invitation.teamName || 'a team'}`,
              duration: 5000,
            });
          } else {
            toast({
              title: "Invalid Invitation",
              description: "This invitation link is invalid or has expired.",
              duration: 5000,
            });
          }
        } catch (error) {
          console.error('Error loading invitation:', error);
          
          if (error instanceof Error) {
            if (error.message.includes('permission') || error.message.includes('denied')) {
              console.log('Permission error - this might be expected for unauthenticated users');
              toast({
                title: "Team Invitation",
                description: "Please complete signup to join the team.",
                duration: 5000,
              });
            } else {
              toast({
                title: "Error",
                description: "Failed to load invitation details. Please try again.",
                duration: 5000,
              });
            }
          }
        }
      }
    };

    checkInvitationToken();
  }, [searchParams]);

  const handleNext = async () => {
    setError('');
    if (currentStep === 1) {
      if (!formData.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
        setError('Please enter a valid email address.');
        return;
      }
      setCurrentStep(2);
    } else if (currentStep === 2) {
      if (!formData.fullName.trim()) {
        setError('Please enter your full name.');
        return;
      }
      setCurrentStep(prev => prev + 1);
    } else if (currentStep === 3) {
      if (formData.password.length < 10) {
        setError('Password must be at least 10 characters long.');
        return;
      }
      let resolvedInvitationFlow = isInvitationFlow();
      
      if (!formData.signedUpWithGoogle) {
        setLoading(true);
        try {
          const userCredential = await createUserWithEmailAndPassword(auth, formData.email, formData.password);
          
          if (!resolvedInvitationFlow) {
            try {
              const pendingInvitation = await getPendingInvitationByEmail(userCredential.user.email!);
              if (pendingInvitation) {
                setInvitationData(pendingInvitation);
                setInvitationToken(pendingInvitation.token || null);
                await handleInvitationAcceptance(userCredential.user.uid);
                resolvedInvitationFlow = true;
                
                toast({
                  title: "Joined Team!",
                  description: `You've been added to ${pendingInvitation.teamName || 'a team'}!`,
                  duration: 5000,
                });
              }
            } catch (error) {
              console.error('Error processing pending invitation during email/password signup:', error);
              toast({
                title: "Account Created!",
                description: "Your account is ready, but we couldn't link you to a team automatically. Please contact support.",
                duration: 7000,
              });
            }
          }

          if (!resolvedInvitationFlow || !shouldSkipEmailVerification()) {
            try {
              await sendEmailVerification(userCredential.user);
              toast({
                title: "Account Created!",
                description: "Check your email to verify your account.",
                duration: 5000,
              });
            } catch (verificationError) {
              console.error("Failed to send verification email:", verificationError);
              toast({
                title: "Account created, email verification needs attention",
                description: "We could not send a verification email. Open login and resend verification.",
                duration: 7000,
              });
            }
          } else {
            toast({
              title: "Account Created!",
              description: "Welcome to the team!",
              duration: 5000,
            });
          }

          if (!resolvedInvitationFlow) {
            try {
              await bootstrapWorkspace(
                userCredential.user,
                formData.email,
                formData.fullName
              );
            } catch (workspaceError) {
              console.error('Error creating workspace:', workspaceError);
              await cleanupIncompleteSignup(userCredential.user);
              setError('We could not finish workspace setup. Please retry signup or contact support.');
              toast({
                title: "Workspace setup failed",
                description: "We could not finish workspace setup. Please retry signup or contact support.",
                duration: 7000,
              });
              return;
            }
          }
        } catch (error: any) {
          console.error('Error creating Firebase user:', error);
          let errorMessage = 'Failed to create account. Please try again.';
          if (error.code === 'auth/email-already-in-use') {
            errorMessage = 'This email is already in use. Please try logging in or use a different email.';
          } else if (error.code === 'auth/weak-password') {
            errorMessage = 'Password is too weak. Please use a stronger password.';
          }
          setError(errorMessage);
          setLoading(false);
          return;
        } finally {
          setLoading(false);
        }
      }
      
      if (resolvedInvitationFlow) {
        setCurrentStep(4);
      } else {
        navigate('/dashboard/strategic-overview');
      }
    } else if (currentStep === 4) {
      if (!formData.jobRole) {
        setError('Please select your job role.');
        return;
      }
      await handleInvitationSignupComplete();
    }
  };

  const handleInvitationAcceptance = async (userId: string) => {
    if (!invitationData || !invitationToken || !invitationData.id) return;
    
    try {
      await addTeamMember(userId, invitationData.teamId, invitationData.role, invitationData.id, {
        teamInboxIds: invitationData.teamInboxIds
      });
      
      await acceptInvitation(invitationData.id);
      
      toast({
        title: "Welcome to the team!",
        description: `You've successfully joined ${invitationData?.teamName || 'the team'}`,
        duration: 5000,
      });
    } catch (error) {
      console.error('Error accepting invitation:', error);
      toast({
        title: "Warning",
        description: "Account created but failed to join team. Please contact support.",
        duration: 5000,
      });
    }
  };

  const handleInvitationSignupComplete = async () => {
    setLoading(true);
    setError('');
    
    try {
      const currentUser = auth.currentUser;
      
      if (!currentUser) {
        throw new Error('No authenticated user found. Please try refreshing the page.');
      }

      await createUserProfile({
        uid: currentUser.uid,
        email: formData.email,
        displayName: formData.fullName,
        trialType: formData.trialType,
        jobRole: formData.jobRole
      });

      await handleInvitationAcceptance(currentUser.uid);

      toast({
        title: "Welcome to the team!",
        description: `You've successfully joined ${invitationData?.teamName || 'the team'}`,
        duration: 5000,
      });

      navigate('/dashboard/strategic-overview');
    } catch (error: any) {
      console.error('Error completing invitation signup:', error);
      let errorMessage = 'Failed to complete signup. Please try again.';
      if (error.message?.includes('permissions')) {
        errorMessage = 'Permission error. Please try refreshing the page and signing in again.';
      }
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignUp = async () => {
    setLoading(true);
    setError('');
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;
      let resolvedInvitationFlow = isInvitationFlow();
      console.log("Google sign-up success:", user);
      
      setFormData(prev => ({
        ...prev,
        email: user.email || '',
        fullName: user.displayName || '',
        signedUpWithGoogle: true,
      }));
      
      if (!resolvedInvitationFlow) {
        try {
          const pendingInvitation = await getPendingInvitationByEmail(user.email!);
          if (pendingInvitation) {
            setInvitationData(pendingInvitation);
            setInvitationToken(pendingInvitation.token || null);
            await handleInvitationAcceptance(user.uid);
            resolvedInvitationFlow = true;

            toast({
              title: "Joined Team!",
              description: `You've been added to ${pendingInvitation.teamName || 'a team'}!`,
              duration: 5000,
            });
          }
        } catch (error) {
          console.error('Error processing pending invitation during Google signup:', error);
          toast({
            title: "Account Created!",
            description: "Your account is ready, but we couldn't link you to a team automatically. Please contact support.",
            duration: 7000,
          });
        }
      }

      if (resolvedInvitationFlow) {
        setCurrentStep(4);
      } else {
        try {
          await bootstrapWorkspace(user, user.email || '', user.displayName || '');
        } catch (workspaceError) {
          console.error('Error creating workspace:', workspaceError);
          await cleanupIncompleteSignup(user);
          setError('We could not finish workspace setup. Please retry signup or contact support.');
          toast({
            title: "Workspace setup failed",
            description: "We could not finish workspace setup. Please retry signup or contact support.",
            duration: 7000,
          });
          return;
        }
      navigate('/dashboard/strategic-overview');
      }
    } catch (err) {
      console.error("Google sign-up error:", err);
      setError("Failed to sign up with Google. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleMicrosoftSignUp = async () => {
    setLoading(true);
    setError('');
    try {
      const result = await signInWithPopup(auth, microsoftProvider);
      const user = result.user;
      let resolvedInvitationFlow = isInvitationFlow();
      console.log("Microsoft sign-up success:", user);

      setFormData(prev => ({
        ...prev,
        email: user.email || '',
        fullName: user.displayName || '',
        signedUpWithGoogle: true,
      }));

      if (!resolvedInvitationFlow) {
        try {
          const pendingInvitation = await getPendingInvitationByEmail(user.email!);
          if (pendingInvitation) {
            setInvitationData(pendingInvitation);
            setInvitationToken(pendingInvitation.token || null);
            await handleInvitationAcceptance(user.uid);
            resolvedInvitationFlow = true;

            toast({
              title: "Joined Team!",
              description: `You've been added to ${pendingInvitation.teamName || 'a team'}!`,
              duration: 5000,
            });
          }
        } catch (error) {
          console.error('Error processing pending invitation during Microsoft signup:', error);
          toast({
            title: "Account Created!",
            description: "Your account is ready, but we couldn't link you to a team automatically. Please contact support.",
            duration: 7000,
          });
        }
      }

      if (resolvedInvitationFlow) {
        setCurrentStep(4);
      } else {
        try {
          await bootstrapWorkspace(user, user.email || '', user.displayName || '');
        } catch (workspaceError) {
          console.error('Error creating workspace:', workspaceError);
          await cleanupIncompleteSignup(user);
          setError('We could not finish workspace setup. Please retry signup or contact support.');
          toast({
            title: "Workspace setup failed",
            description: "We could not finish workspace setup. Please retry signup or contact support.",
            duration: 7000,
          });
          return;
        }
        navigate('/dashboard/strategic-overview');
      }
    } catch (err) {
      console.error("Microsoft sign-up error:", err);
      setError("Failed to sign up with Microsoft. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const renderStep = () => {
    switch (currentStep) {
      case 1:
        return (
          <>
            <CardHeader className="text-center signup-card-header">
              <CardTitle className="signup-title">Create your account</CardTitle>
              <CardDescription className="signup-description">
                Start your workspace in a few steps. No credit card needed.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="email">Your work email</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="Enter your work email address"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  required
                />
              </div>
              {error && <p className="text-red-500 text-sm text-center">{error}</p>}
              <Button type="submit" className="signup-primary-button" disabled={loading}>
                Continue
              </Button>
              <div className="relative text-center text-xs signup-divider">
                <span className="bg-card text-muted-foreground relative z-10 px-2">
                  or
                </span>
              </div>
              <Button type="button" className="signup-secondary-button" variant="outline" onClick={handleGoogleSignUp} disabled={loading}>
                <img src="/google-logo.svg" alt="" className="mr-2 h-4 w-4" aria-hidden="true" />
                Continue with Google
              </Button>
              <Button type="button" className="signup-secondary-button" variant="outline" onClick={handleMicrosoftSignUp} disabled={loading}>
                Continue with Microsoft
              </Button>
            </CardContent>
          </>
        );
      case 2:
        return (
          <>
            <CardHeader className="text-center signup-card-header">
              <CardTitle className="signup-title">Your full name</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="fullName">Full Name</Label>
                <Input
                  id="fullName"
                  type="text"
                  placeholder="Jordan Quinn"
                  value={formData.fullName}
                  onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                  required
                />
              </div>
              {error && <p className="text-red-500 text-sm text-center">{error}</p>}
              <Button type="submit" className="signup-primary-button" disabled={loading}>
                Continue
              </Button>
            </CardContent>
          </>
        );
      case 3:
        return (
          <>
            <CardHeader className="text-center signup-card-header">
              <CardTitle className="signup-title">Create your password</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  placeholder="At least 10 characters"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  required
                />
              </div>
              {error && <p className="text-red-500 text-sm text-center">{error}</p>}
              <Button type="submit" className="signup-primary-button" disabled={loading}>
                Continue
              </Button>
            </CardContent>
          </>
        );
      case 4:
        return (
          <>
            <CardHeader className="text-center signup-card-header">
              <CardTitle className="signup-title">What's your role?</CardTitle>
              <CardDescription>
                {isInvitationFlow() && `You're joining ${invitationData?.teamName || 'a team'}`}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid grid-cols-2 gap-2">
                {['Sales', 'Support', 'Tech', 'Marketing', 'Operations', 'Finance', 'General', 'CMO'].map((role) => (
                  <Button
                    className={formData.jobRole === role ? "signup-primary-button" : "signup-secondary-button"}
                    key={role}
                    type="button"
                    variant={formData.jobRole === role ? 'default' : 'outline'}
                    onClick={() => setFormData({ ...formData, jobRole: role })}
                  >
                    {role}
                  </Button>
                ))}
              </div>
              {error && <p className="text-red-500 text-sm text-center">{error}</p>}
              <Button type="submit" className="signup-primary-button" disabled={loading}>
                {loading ? (
                  <span className="flex items-center">
                    <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 714 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    Joining team...
                  </span>
                ) : (
                  'Join Team'
                )}
              </Button>
            </CardContent>
          </>
        );
      default:
        return null;
    }
  };

  return (
    <div className="signup-page-container">
      <Card className="signup-card">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!loading) void handleNext();
          }}
        >
          {renderStep()}
        </form>
      </Card>
      <Toaster />
    </div>
  );
};

export default SignUpPage;
