import { CenteredCard } from "@/components/Shell";
import { LoginForm } from "./LoginForm";

export default function LoginPage() {
  return (
    <CenteredCard>
      <h1 className="h1 mb-1">Log in 🎄</h1>
      <p className="mb-6 text-sm text-stone-600">Enter your work email and we&apos;ll send you a one-time login link (valid for 15 minutes).</p>
      <LoginForm />
    </CenteredCard>
  );
}
