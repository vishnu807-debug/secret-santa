import { CenteredCard } from "@/components/Shell";
import { ManagerLoginForm } from "./ManagerLoginForm";

export default function ManagerLoginPage() {
  return (
    <CenteredCard>
      <h1 className="h1 mb-1">Event Manager</h1>
      <p className="mb-6 text-sm text-stone-600">Log in to manage the Secret Santa event.</p>
      <ManagerLoginForm />
    </CenteredCard>
  );
}
