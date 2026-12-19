"use client";

import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAuth, useSignIn, useSignUp } from "@clerk/nextjs";
import { Eye, EyeOff } from "lucide-react";
import { AuthFrame } from "./auth-frame";
import { authHref, authRedirect, clearAuthRedirect, rememberAuthRedirect } from "./auth-redirect";

type Mode = "sign-in" | "sign-up";
type Step = "password" | "email" | "code";
type Action = "google" | "submit" | "resend" | "reset";

const authModes = {
  "sign-in": {
    path: "/login",
    title: "Sign in",
    action: "Sign in",
    passwordAutocomplete: "current-password",
    passwordPlaceholder: "Enter your password",
    switchPrompt: "New to Drift?",
  },
  "sign-up": {
    path: "/sign-up",
    title: "Create account",
    action: "Sign up",
    passwordAutocomplete: "new-password",
    passwordPlaceholder: "Create a password",
    switchPrompt: "Already have an account?",
  },
} as const;

function requireSuccess(
  { error }: { error: { code: string; longMessage?: string; message: string } | null },
  passwordAttempt = false,
) {
  if (!error) return;
  const message = error.longMessage || error.message;
  if (passwordAttempt && (
    error.code === "strategy_for_user_invalid"
    || error.code === "strategy_invalid"
    || message.toLowerCase().includes("password is not a valid parameter")
  )) {
    throw new Error("Password authentication is unavailable. Use Google or an email code.");
  }
  throw new Error(message);
}

function AuthForm({
  mode,
  destination,
  resumeSignUp,
  email,
  setEmail,
}: {
  mode: Mode;
  destination: string;
  resumeSignUp: boolean;
  email: string;
  setEmail: (email: string) => void;
}) {
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const { signIn, fetchStatus: signInStatus } = useSignIn();
  const { signUp, fetchStatus: signUpStatus } = useSignUp();
  const [step, setStep] = useState<Step>("password");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [pending, setPending] = useState<Action | null>(null);
  const actionRef = useRef<Action | null>(null);
  const [error, setError] = useState("");
  const [resent, setResent] = useState(false);

  const signingUp = mode === "sign-up";
  const screen = authModes[mode];
  const alternate = authModes[signingUp ? "sign-in" : "sign-up"];
  const currentAttempt = signingUp ? signUp : signIn;
  const busy = Boolean(pending || signInStatus === "fetching" || signUpStatus === "fetching");
  const disabled = !isLoaded || isSignedIn || busy;
  const needsMfa = !signingUp && (signIn.status === "needs_client_trust" || signIn.status === "needs_second_factor");
  const factors = signIn.supportedSecondFactors ?? [];
  const mfaFactor = factors.find(({ strategy }) => strategy === "email_code")?.strategy
    ?? factors.find(({ strategy }) => strategy === "phone_code")?.strategy
    ?? factors.find(({ strategy }) => strategy === "totp")?.strategy
    ?? "backup_code";
  const signupEmailPending = signingUp && resumeSignUp && signUp.status === "missing_requirements"
    && signUp.missingFields.length === 0 && signUp.unverifiedFields.includes("email_address");
  const verifyingCode = step === "code" || signupEmailPending;
  const verifying = needsMfa || verifyingCode;
  const switchHref = authHref(alternate.path, destination);

  useEffect(() => {
    if (isLoaded && isSignedIn && !actionRef.current) {
      clearAuthRedirect();
      router.replace(destination);
    }
  }, [destination, isLoaded, isSignedIn, router]);

  useEffect(() => {
    function restoreButton(event: PageTransitionEvent) {
      if (event.persisted && actionRef.current === "google") {
        actionRef.current = null;
        setPending(null);
      }
    }
    window.addEventListener("pageshow", restoreButton);
    return () => window.removeEventListener("pageshow", restoreButton);
  }, []);

  async function run(action: Action, work: () => Promise<void>) {
    if (disabled || actionRef.current) return;
    actionRef.current = action;
    setPending(action);
    setError("");
    setResent(false);
    let leavingForGoogle = false;
    try {
      await work();
      leavingForGoogle = action === "google";
    } catch (cause) {
      if (action === "google") clearAuthRedirect();
      setError(cause instanceof Error ? cause.message : "Could not complete authentication. Try again.");
    } finally {
      if (!leavingForGoogle) {
        actionRef.current = null;
        setPending(null);
      }
    }
  }

  async function finalize(attempt = currentAttempt) {
    requireSuccess(await attempt.finalize({
      navigate: ({ session, decorateUrl }) => {
        clearAuthRedirect();
        const path = session?.currentTask
          ? `${attempt === signUp ? "/sign-up" : "/login"}/tasks/${session.currentTask.key}`
          : destination;
        const url = decorateUrl(path);
        if (url.startsWith("http")) window.location.assign(url);
        else router.replace(url);
      },
    }));
  }

  async function startGoogle() {
    rememberAuthRedirect(destination);
    const result = await currentAttempt.sso({
      strategy: "oauth_google",
      redirectUrl: destination,
      redirectCallbackUrl: authHref("/sso-callback", destination),
    });
    requireSuccess(result);
  }

  async function sendCode() {
    if (needsMfa) {
      if (mfaFactor === "email_code") requireSuccess(await signIn.mfa.sendEmailCode());
      if (mfaFactor === "phone_code") requireSuccess(await signIn.mfa.sendPhoneCode());
    } else if (signingUp) requireSuccess(await signUp.verifications.sendEmailCode());
    else requireSuccess(await signIn.emailCode.sendCode({ emailAddress: email.trim() }));
  }

  async function finishAttempt() {
    if (currentAttempt.status === "complete") {
      await finalize();
      return;
    }
    if (signingUp && signUp.isTransferable) {
      requireSuccess(await signIn.create({ transfer: true }));
      if (signIn.status === "complete") {
        await finalize(signIn);
        return;
      }
    }
    if (signingUp && signUp.missingFields.length > 0) {
      throw new Error("Your account needs more information. Try continuing with Google or sign in to an existing account.");
    }
  }

  async function startEmailAuth(emailAddress: string, password: string) {
    if (step === "password" && !password) {
      throw new Error("Enter your password or use an email code.");
    }

    if (signingUp) {
      requireSuccess(step === "password"
        ? await signUp.password({ emailAddress, password })
        : await signUp.create({ emailAddress }), step === "password");
      if (signUp.status === "complete" || signUp.isTransferable || signUp.missingFields.length > 0) {
        await finishAttempt();
      } else {
        await sendCode();
        setStep("code");
      }
      return;
    }

    if (signIn.identifier && signIn.identifier.toLowerCase() !== emailAddress.toLowerCase()) {
      requireSuccess(await signIn.reset());
    }

    if (step === "email") {
      requireSuccess(await signIn.emailCode.sendCode({ emailAddress }));
      if (signIn.status === "complete") await finalize();
      else setStep("code");
      return;
    }
    requireSuccess(await signIn.password({ emailAddress, password }), true);
    await finishAttempt();
  }

  async function verify(code: string) {
    if (needsMfa) {
      switch (mfaFactor) {
        case "email_code": requireSuccess(await signIn.mfa.verifyEmailCode({ code })); break;
        case "phone_code": requireSuccess(await signIn.mfa.verifyPhoneCode({ code })); break;
        case "totp": requireSuccess(await signIn.mfa.verifyTOTP({ code })); break;
        case "backup_code": requireSuccess(await signIn.mfa.verifyBackupCode({ code })); break;
      }
    } else if (signingUp) requireSuccess(await signUp.verifications.verifyEmailCode({ code }));
    else requireSuccess(await signIn.emailCode.verifyCode({ code }));

    await finishAttempt();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run("submit", () => verifying
      ? verify(String(data.get("code") ?? "").trim())
      : startEmailAuth(String(data.get("email") ?? "").trim(), String(data.get("password") ?? "")));
  }

  function resetVerification() {
    void run("reset", async () => {
      requireSuccess(await currentAttempt.reset());
      setPasswordVisible(false);
      setStep("password");
    });
  }

  const title = verifying ? (needsMfa ? "Verify your sign-in" : "Check your email") : screen.title;
  const submitLabel = verifying
    ? "Verify and continue"
    : step === "email" ? "Send email code" : screen.action;
  const canResend = !needsMfa || mfaFactor === "email_code" || mfaFactor === "phone_code";

  return (
    <AuthFrame title={title}>
      {!verifying && (
        <>
          <button
            type="button"
            className="button button-secondary auth-google-button"
            onClick={() => void run("google", startGoogle)}
            disabled={disabled}
            aria-busy={pending === "google"}
          >
            {pending === "google"
              ? <span className="auth-inline-spinner" aria-hidden="true" />
              : <Image src="/google-g.svg" alt="" width={20} height={20} unoptimized />}
            <span>Continue with Google</span>
          </button>
          <div className="auth-or-divider">or</div>
        </>
      )}

      <form className="auth-fields" onSubmit={handleSubmit}>
        {verifying ? (
          <label htmlFor="auth-code">
            {needsMfa && mfaFactor === "backup_code" ? "Backup code" : "Verification code"}
            <input
              id="auth-code"
              name="code"
              autoComplete="one-time-code"
              inputMode={needsMfa && mfaFactor === "backup_code" ? "text" : "numeric"}
              required
            />
          </label>
        ) : (
          <>
            <label htmlFor="auth-email">
              Email
              <input
                id="auth-email"
                name="email"
                type="email"
                autoComplete="username"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => {
                  setEmail(event.currentTarget.value);
                  setError("");
                }}
                required
              />
            </label>
            {step === "password" && (
              <div className="auth-password-field">
                <label htmlFor="auth-password">Password</label>
                <div className="auth-password-control">
                  <input
                    id="auth-password"
                    name="password"
                    type={passwordVisible ? "text" : "password"}
                    autoComplete={screen.passwordAutocomplete}
                    placeholder={screen.passwordPlaceholder}
                    onChange={() => setError("")}
                  />
                  <button
                    type="button"
                    className="auth-password-toggle"
                    aria-label={passwordVisible ? "Hide password" : "Show password"}
                    aria-controls="auth-password"
                    onClick={() => setPasswordVisible((visible) => !visible)}
                  >
                    {passwordVisible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {error && <p className="auth-inline-error" role="alert">{error}</p>}
        {resent && <p className="auth-inline-status" role="status">Code sent.</p>}
        <div id="clerk-captcha" />
        <button type="submit" className="button button-primary auth-submit-button" disabled={disabled} aria-busy={pending === "submit"}>
          {pending === "submit" && <span className="auth-inline-spinner" aria-hidden="true" />}
          {submitLabel}
        </button>
      </form>

      {(verifying || step === "email" || error) && <div className="auth-alternative">
        {verifying ? (
          <>
            {canResend && (
              <button type="button" disabled={disabled} onClick={() => void run("resend", async () => {
                await sendCode();
                setResent(true);
              })}>
                {needsMfa && !resent ? "Send code" : "Resend code"}
              </button>
            )}
            <button type="button" disabled={disabled} onClick={resetVerification}>Start over</button>
          </>
        ) : (
          <button type="button" disabled={busy} onClick={() => {
            setError("");
            setPasswordVisible(false);
            setStep(step === "password" ? "email" : "password");
          }}>
            {step === "password" ? "Use an email code" : "Use a password"}
          </button>
        )}
      </div>}

      <p className="auth-mode-switch">
        {screen.switchPrompt}{" "}
        <Link href={switchHref} onNavigate={(event) => {
          event.preventDefault();
          if (actionRef.current || busy) return;
          window.history.pushState(null, "", switchHref);
        }}>
          {alternate.action}
        </Link>
      </p>
    </AuthFrame>
  );
}

function AuthScreenContent() {
  const pathname = usePathname();
  const params = useSearchParams();
  const mode = pathname.startsWith("/sign-up") ? "sign-up" : "sign-in";
  const destination = authRedirect(params.get("redirect_url") ?? params.get("next"));
  const [email, setEmail] = useState(() => params.get("email")?.trim() ?? "");
  const previousMode = useRef(mode);

  useEffect(() => {
    if (previousMode.current === mode) return;
    previousMode.current = mode;
    document.getElementById("auth-heading")?.focus({ preventScroll: true });
  }, [mode]);

  return (
    <AuthForm
      key={mode}
      mode={mode}
      destination={destination}
      resumeSignUp={pathname === "/sign-up/continue"}
      email={email}
      setEmail={setEmail}
    />
  );
}

export function AuthScreen({ initialMode }: { initialMode: Mode }) {
  return (
    <Suspense fallback={<AuthFrame title={authModes[initialMode].title} />}>
      <AuthScreenContent />
    </Suspense>
  );
}
