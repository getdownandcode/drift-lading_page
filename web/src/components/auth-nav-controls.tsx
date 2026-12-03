"use client";

import { Suspense } from "react";
import Link from "next/link";
import { UserButton, useAuth } from "@clerk/nextjs";

function AuthControlsInner() {
  const { isLoaded, isSignedIn } = useAuth();

  if (isLoaded && isSignedIn) {
    return (
      <>
        <Link className="nav-cta" href="/account">
          Account <span>↗</span>
        </Link>
        <UserButton />
      </>
    );
  }

  return (
    <>
      <Link className="nav-cta nav-cta-ghost" href="/login">
        Sign in
      </Link>
      <Link className="nav-cta" href="/sign-up">
        Create account <span>↗</span>
      </Link>
    </>
  );
}

export function NavAuthControls() {
  return (
    <div className="nav-actions">
      <Suspense
        fallback={
          <>
            <Link className="nav-cta nav-cta-ghost" href="/login">
              Sign in
            </Link>
            <Link className="nav-cta" href="/sign-up">
              Create account <span>↗</span>
            </Link>
          </>
        }
      >
        <AuthControlsInner />
      </Suspense>
    </div>
  );
}
