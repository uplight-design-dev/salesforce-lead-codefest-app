import Image from "next/image";
import { passcodeMode } from "@/lib/auth/viewer";

const MESSAGES: Record<string, string> = {
  domain: "That Google account isn't an @uplight.com account. Choose your Uplight one.",
  denied: "Sign-in was cancelled.",
  state: "That sign-in link expired. Please try again.",
  exchange: "Google sign-in failed. Please try again.",
  passcode: "That passcode is incorrect.",
  not_configured: "Sign-in isn't set up yet. Ask the Design & Dev team.",
};

type LoginPageProps = { searchParams: Promise<{ error?: string; next?: string }> };

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { error, next } = await searchParams;
  const start = `/api/auth/google/start${next ? `?next=${encodeURIComponent(next)}` : ""}`;

  return (
    <main className="flex min-h-screen flex-col bg-white">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/top-gradient.png" alt="" aria-hidden="true" className="block h-[10px] w-full object-cover" />
      <div className="flex flex-1 items-center justify-center px-6">
        <div className="w-full max-w-md text-center">
          <Image
            src="/logo/uplight-iq.png"
            alt="Lead Intelligence"
            width={180}
            height={40}
            className="mx-auto h-10 w-auto"
            priority
          />
          <p className="mt-8 text-xs font-medium uppercase tracking-widest text-uplight-blue">
            Uplight Labs · Marketing Tools
          </p>
          <h1 className="mt-3 text-[2rem] font-bold leading-tight">Lead Intelligence</h1>
          <p className="mt-3 text-base text-muted">
            {passcodeMode()
              ? "Enter the team passcode to view synced Salesforce lead data."
              : "Sign in with your Uplight Google account to view synced Salesforce lead data."}
          </p>

          {error && (
            <p className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {MESSAGES[error] ?? "Sign-in failed. Please try again."}
            </p>
          )}

          {passcodeMode() ? (
            <form action="/api/auth/passcode" method="post" className="mt-8 space-y-4">
              <input type="hidden" name="next" value={next ?? "/"} />
              <input
                type="password"
                name="passcode"
                required
                autoFocus
                placeholder="Team passcode"
                className="w-full rounded-full border border-border px-5 py-3 text-center text-base outline-none focus:border-uplight-blue"
              />
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center rounded-full bg-uplight-blue px-8 py-3 text-base font-medium text-white transition-colors hover:bg-uplight-navy"
              >
                View dashboard
              </button>
            </form>
          ) : (
            <>
              <a
                href={start}
                className="mt-8 inline-flex items-center justify-center gap-3 rounded-full bg-uplight-blue px-8 py-3 text-base font-medium text-white transition-colors hover:bg-uplight-navy"
              >
                Sign in with Google
              </a>
              <p className="mt-4 text-xs text-muted">Only @uplight.com accounts can sign in.</p>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
