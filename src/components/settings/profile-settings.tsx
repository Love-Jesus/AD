import { useState, useEffect, useCallback } from "react";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Camera, User, Check, Key, Loader2 } from "lucide-react";
import { auth } from "@/lib/firebase";
import { updateProfile, updatePassword, reauthenticateWithCredential, EmailAuthProvider } from "firebase/auth";
import { getUserProfile, updateUserProfile } from "@/services/users";
import { uploadProfileImage, UploadProgress } from "@/services/storage";

export function ProfileSettings() {
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [email, setEmail] = useState("");
  const [photoURL, setPhotoURL] = useState("");
  const [department, setDepartment] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [imageUploadProgress, setImageUploadProgress] = useState(0);

  // Password change modal states
  const [isPasswordDialogOpen, setIsPasswordDialogOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");

  useEffect(() => {
    const loadUserProfile = async () => {
      const user = auth.currentUser;
      if (user) {
        setDisplayName(user.displayName || "");
        setEmail(user.email || "");
        setPhotoURL(user.photoURL || "");

        // Load bio from Firestore
        try {
          const userProfile = await getUserProfile(user.uid);
          if (userProfile?.bio) {
            setBio(userProfile.bio);
          }
          if (userProfile?.department) {
            setDepartment(userProfile.department);
          }
        } catch (error) {
          console.error("Error loading user profile:", error);
        }
      }
    };

    loadUserProfile();
  }, []);

  // Auto-save function with debouncing
  const autoSave = useCallback(async (name: string, bioText: string, photo: string, departmentValue: string) => {
    if (!auth.currentUser) return;

    setIsSaving(true);
    try {
      // Update Firebase Auth profile
      await updateProfile(auth.currentUser, {
        displayName: name,
        photoURL: photo
      });

      // Save bio to Firestore
      await updateUserProfile(auth.currentUser.uid, {
        bio: bioText,
        photoURL: photo,
        department: departmentValue
      });

      setLastSaved(new Date());
    } catch (error) {
      console.error("Error updating profile:", error);
    } finally {
      setIsSaving(false);
    }
  }, []);

  // Debounced auto-save effect
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      if (displayName || bio || photoURL || department) {
        autoSave(displayName, bio, photoURL, department);
      }
    }, 1000); // Save after 1 second of inactivity

    return () => clearTimeout(timeoutId);
  }, [displayName, bio, photoURL, department, autoSave]);

  const handlePhotoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !auth.currentUser) return;

    console.log("File selected:", file.name, "Size:", file.size);

    setIsUploadingImage(true);
    setImageUploadProgress(0);

    try {
      const downloadURL = await uploadProfileImage(
        file,
        auth.currentUser.uid,
        (progress: UploadProgress) => {
          setImageUploadProgress(progress.progress);
        }
      );

      console.log("Upload successful, URL:", downloadURL);
      setPhotoURL(downloadURL);
      // Clear the file input
      event.target.value = '';
    } catch (error) {
      console.error("Error uploading image:", error);
      // Could show a toast notification here
    } finally {
      setIsUploadingImage(false);
      setImageUploadProgress(0);
    }
  };

  const handlePhotoButtonClick = () => {
    console.log("Photo button clicked");
    const input = document.getElementById('photo-upload') as HTMLInputElement;
    if (input) {
      console.log("Clicking input element");
      input.click();
    } else {
      console.error("Photo upload input not found");
    }
  };

  const handlePasswordChange = async () => {
    if (!auth.currentUser || !auth.currentUser.email) return;

    // Validate passwords
    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords don't match");
      return;
    }

    if (newPassword.length < 10) {
      setPasswordError("Password must be at least 10 characters long");
      return;
    }

    setIsChangingPassword(true);
    setPasswordError("");

    try {
      // Reauthenticate user with current password
      const credential = EmailAuthProvider.credential(
        auth.currentUser.email,
        currentPassword
      );
      await reauthenticateWithCredential(auth.currentUser, credential);

      // Update password
      await updatePassword(auth.currentUser, newPassword);

      // Reset form and close dialog
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setIsPasswordDialogOpen(false);

      // Could show success toast here
    } catch (error: any) {
      console.error("Error changing password:", error);

      // Handle specific Firebase errors
      if (error.code === 'auth/wrong-password') {
        setPasswordError("Current password is incorrect");
      } else if (error.code === 'auth/weak-password') {
        setPasswordError("New password is too weak");
      } else if (error.code === 'auth/requires-recent-login') {
        setPasswordError("Please log in again before changing your password");
      } else {
        setPasswordError("Failed to change password. Please try again.");
      }
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handlePasswordDialogClose = () => {
    setIsPasswordDialogOpen(false);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPasswordError("");
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Your Profile</CardTitle>
            <CardDescription>
              Update your personal information and profile picture.
            </CardDescription>
          </div>
          <CardAction>
            {isSaving && (
              <div className="flex items-center gap-1 text-xs text-slate-400">
                <div className="animate-spin h-3 w-3 border border-current rounded-full border-t-transparent"></div>
                Saving...
              </div>
            )}
            {lastSaved && !isSaving && (
              <div className="flex items-center gap-1 text-xs text-emerald-300">
                <Check className="h-3 w-3" />
                Saved
              </div>
            )}
          </CardAction>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
            <div className="space-y-4">
              <div className="flex items-center gap-4">
                <Avatar className="h-16 w-16">
                  <AvatarImage src={photoURL} alt={displayName} />
                  <AvatarFallback>
                    <User className="h-6 w-6" />
                  </AvatarFallback>
                </Avatar>
                <div>
                  <p className="text-sm font-semibold text-slate-100">{displayName || "Your name"}</p>
                  <p className="text-xs text-slate-400">{email || "you@example.com"}</p>
                </div>
              </div>

              <div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isUploadingImage}
                  className="relative w-full justify-center"
                  onClick={handlePhotoButtonClick}
                >
                  {isUploadingImage ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Uploading...
                    </>
                  ) : (
                    <>
                      <Camera className="h-4 w-4 mr-2" />
                      Change Photo
                    </>
                  )}
                </Button>
                <input
                  id="photo-upload"
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handlePhotoUpload}
                  disabled={isUploadingImage}
                />
                {isUploadingImage && (
                  <div className="mt-2">
                    <div className="w-full bg-white/10 rounded-full h-2">
                      <div
                        className="bg-white/70 h-2 rounded-full transition-all duration-300"
                        style={{ width: `${imageUploadProgress}%` }}
                      ></div>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      {imageUploadProgress}% uploaded
                    </p>
                  </div>
                )}
                {!isUploadingImage && (
                  <p className="text-xs text-slate-400 mt-2">
                    JPG, PNG, GIF or WebP. Max size 5MB.
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="displayName">Display Name</Label>
                  <Input
                    id="displayName"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Enter your display name"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="department">Department</Label>
                  <Input
                    id="department"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Support, Sales, etc."
                  />
                  <p className="text-xs text-slate-400">
                    Shows under your name in the widget header.
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    value={email}
                    disabled
                    className="bg-white/5"
                  />
                  <p className="text-xs text-slate-400">
                    Contact support to change your email address.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="bio">Bio</Label>
                <Textarea
                  id="bio"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Tell us a bit about yourself..."
                  rows={3}
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Account Security */}
      <Card>
        <CardHeader>
          <CardTitle>Account Security</CardTitle>
          <CardDescription>
            Manage your account security settings.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="font-medium">Password</h4>
              <p className="text-sm text-muted-foreground">
                Last changed 3 months ago
              </p>
            </div>
            <Dialog open={isPasswordDialogOpen} onOpenChange={setIsPasswordDialogOpen}>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm">
                  <Key className="h-4 w-4 mr-2" />
                  Change Password
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[425px]">
                <DialogHeader>
                  <DialogTitle>Change Password</DialogTitle>
                  <DialogDescription>
                    Enter your current password and choose a new one.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-4">
                  <div className="space-y-2">
                    <Label htmlFor="current-password">Current Password</Label>
                    <Input
                      id="current-password"
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter current password"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="new-password">New Password</Label>
                    <Input
                      id="new-password"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Enter new password"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="confirm-password">Confirm New Password</Label>
                    <Input
                      id="confirm-password"
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Confirm new password"
                    />
                  </div>
                  {passwordError && (
                    <p className="text-sm text-red-600">{passwordError}</p>
                  )}
                </div>
                <div className="flex justify-end gap-3">
                  <Button
                    variant="outline"
                    onClick={handlePasswordDialogClose}
                    disabled={isChangingPassword}
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={handlePasswordChange}
                    disabled={isChangingPassword || !currentPassword || !newPassword || !confirmPassword}
                  >
                    {isChangingPassword ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        Changing...
                      </>
                    ) : (
                      "Change Password"
                    )}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
