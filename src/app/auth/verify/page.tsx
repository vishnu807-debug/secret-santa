import { CenteredCard } from "@/components/Shell";
import { VerifyButton } from "./VerifyButton";

export default async function VerifyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { token } = await searchParams;
  return (
    <CenteredCard>
      <div className="text-center">
        <div className="mb-2 text-5xl" aria-hidden>🎅</div>
        <h1 className="h1 mb-2">Welcome!</h1>
        <p className="mb-6 text-sm text-stone-600">Press the button to log in.</p>
      </div>
      <VerifyButton token={typeof token === "string" ? token : ""} />
    </CenteredCard>
  );
}
