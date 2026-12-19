"use client";

import { Suspense, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { HandleSSOCallback, useAuth } from "@clerk/nextjs";
import { AuthFrame } from "@/components/auth/auth-frame";
import { authHref, authRedirect, clearAuthRedirect, storedAuthRedirect } from "@/components/auth/auth-redirect";

function SSOCallbackContent() {
  const router = useRouter();
  const params = useSearchParams();
  const { isLoaded, isSignedIn } = useAuth();
  const navigated = useRef(false);
  const queryTarget = params.get("redirect_url") ?? params.get("next");

  useEffect(() => {
    if (isLoaded && isSignedIn && !navigated.current) {
      navigated.current = true;
      const target = authRedirect(queryTarget ?? storedAuthRedirect());
      clearAuthRedirect();
      router.replace(target);
    }
  }, [isLoaded, isSignedIn, queryTarget, router]);

  function returnToAuth(path: "/login" | "/sign-up/continue") {
    if (navigated.current) return;
    navigated.current = true;
    const target = authRedirect(queryTarget ?? storedAuthRedirect());
    clearAuthRedirect();
    router.replace(authHref(path, target));
  }

  return (
    <AuthFrame title="Finishing sign-in">
      <div id="clerk-captcha" />
      <HandleSSOCallback
        navigateToApp={({ session, decorateUrl }) => {
          if (navigated.current) return;
          navigated.current = true;
          const target = authRedirect(queryTarget ?? storedAuthRedirect());
          clearAuthRedirect();

          const path = session?.currentTask ? `/login/tasks/${session.currentTask.key}` : target;
          const url = decorateUrl(path);
          if (url.startsWith("http")) window.location.assign(url);
          else router.replace(url);
        }}
        navigateToSignIn={() => returnToAuth("/login")}
        navigateToSignUp={() => returnToAuth("/sign-up/continue")}
      />
      <p className="auth-mode-switch">
        <Link href={authHref("/login", authRedirect(queryTarget))}>Back to sign in</Link>
      </p>
    </AuthFrame>
  );
}

export default function SSOCallbackPage() {
  return (
    <Suspense fallback={<AuthFrame title="Finishing sign-in" />}>
      <SSOCallbackContent />
    </Suspense>
  );
}
