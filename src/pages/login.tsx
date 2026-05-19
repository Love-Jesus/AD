import { LoginForm } from "@/components/login-form";

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f7f6f2] px-6 py-10 text-[#171717]">
      <div className="flex w-full max-w-[440px] flex-col">
        <LoginForm />
      </div>
    </div>
  );
}
