// src/components/login-form.tsx

import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { auth, googleProvider, microsoftProvider, signInWithPopup, signInWithEmailAndPassword } from "@/lib/firebase";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { FirebaseError } from "firebase/app";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const formatAuthError = (err: unknown) => {
    if (err instanceof FirebaseError) {
      return `${err.code}: ${err.message}`;
    }
    if (err instanceof Error) {
      return err.message;
    }
    return "Unknown error";
  };

  // Handle Google Login
  const handleGoogleLogin = async () => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;
      console.log("Google login success:", user);
      navigate("/dashboard"); // Redirect to dashboard
    } catch (error) {
      console.error("Google login error:", error);
      setError(`Failed to login with Google. ${formatAuthError(error)}`);
    }
  };

  // Handle Microsoft Login
  const handleMicrosoftLogin = async () => {
    try {
      const result = await signInWithPopup(auth, microsoftProvider);
      const user = result.user;
      console.log("Microsoft login success:", user);
      navigate("/dashboard");
    } catch (error) {
      console.error("Microsoft login error:", error);
      setError(`Failed to login with Microsoft. ${formatAuthError(error)}`);
    }
  };

  // Handle Email/Password Login
  const handleEmailPasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const result = await signInWithEmailAndPassword(auth, email, password);
      const user = result.user;
      console.log("Email/password login success:", user);
      navigate("/dashboard"); // Redirect to dashboard
    } catch (error) {
      console.error("Email/password login error:", error);
      setError(`Login failed. ${formatAuthError(error)}`);
    }
  };

  return (
    <div className={cn("flex flex-col gap-7", className)} {...props}>
      <div className="text-center">
        <h1 className="text-[32px] font-semibold tracking-normal text-[#171717]">Welcome back</h1>
        <p className="mt-2 text-[15px] leading-6 text-[#66645e]">
          Sign in to continue to your Adealo workspace.
        </p>
      </div>

      <form
        onSubmit={handleEmailPasswordLogin}
        className="rounded-[24px] border border-[#e4e1d8] bg-white/90 p-7 shadow-[0_18px_48px_rgba(28,25,20,0.08)]"
      >
        <div className="grid gap-5">
          <div className="flex flex-col gap-3">
            <Button
              variant="outline"
              className="h-12 w-full rounded-full border-[#dedbd2] bg-white text-[15px] font-medium text-[#171717] shadow-none hover:bg-[#faf9f5]"
              type="button"
              onClick={handleGoogleLogin}
            >
              <img src="/google-logo.svg" alt="" className="mr-2 h-4 w-4" aria-hidden="true" />
              Continue with Google
            </Button>
            <Button
              variant="outline"
              className="h-12 w-full rounded-full border-[#dedbd2] bg-white text-[15px] font-medium text-[#171717] shadow-none hover:bg-[#faf9f5]"
              type="button"
              onClick={handleMicrosoftLogin}
            >
              <span className="mr-2 grid h-4 w-4 grid-cols-2 gap-[2px]" aria-hidden="true">
                <span className="bg-[#f25022]" />
                <span className="bg-[#7fba00]" />
                <span className="bg-[#00a4ef]" />
                <span className="bg-[#ffb900]" />
              </span>
              Continue with Microsoft
            </Button>
          </div>

          <div className="relative py-1 text-center text-sm">
            <div className="absolute inset-x-0 top-1/2 border-t border-[#e6e2d8]" />
            <span className="relative bg-white px-3 text-[#817e76]">or sign in with email</span>
          </div>

          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="email" className="text-sm font-medium text-[#36332e]">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="you@company.com"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-12 rounded-2xl border-[#e4e1d8] bg-[#fbfaf7] px-4 text-[15px] shadow-none"
              />
            </div>
            <div className="grid gap-2">
              <div className="flex items-center">
                <Label htmlFor="password" className="text-sm font-medium text-[#36332e]">Password</Label>
                <Link
                  to="/forgot-password"
                  className="ml-auto text-sm text-[#5f6680] underline-offset-4 hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <Input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-12 rounded-2xl border-[#e4e1d8] bg-[#fbfaf7] px-4 text-[15px] shadow-none"
              />
            </div>
            {error && (
              <div className="rounded-2xl bg-red-50 px-4 py-3 text-center text-sm text-red-700">{error}</div>
            )}
            <Button type="submit" className="h-12 w-full rounded-full bg-[#171717] text-[15px] font-medium text-white shadow-none hover:bg-[#2a2926]">
              Sign in
            </Button>
          </div>
          <div className="text-center text-sm text-[#66645e]">
            Don&apos;t have an account?{" "}
            <Link to="/signup" className="font-medium text-[#171717] underline-offset-4 hover:underline">
              Sign up
            </Link>
          </div>
        </div>
      </form>

      <div className="text-center text-xs text-[#817e76] text-balance *:[a]:underline *:[a]:underline-offset-4 *:[a]:hover:text-[#171717]">
        By clicking continue, you agree to our <a href="/terms.html">Terms of Service</a>{" "}
        and <a href="/privacy.html">Privacy Policy</a>.
      </div>
    </div>
  );
}
