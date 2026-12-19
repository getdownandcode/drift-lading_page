import Image from "next/image";
import { Instrument_Sans, Wix_Madefor_Display } from "next/font/google";
import Link from "next/link";
import type { ReactNode } from "react";
import "./auth.css";

const emberBody = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-ember-body",
  display: "swap",
  preload: false,
});

const emberDisplay = Wix_Madefor_Display({
  subsets: ["latin"],
  variable: "--font-ember-display",
  display: "swap",
  preload: false,
});

export function AuthFrame({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className={`drift-auth ${emberBody.variable} ${emberDisplay.variable}`}>
      <section className="drift-auth-card" aria-labelledby="auth-heading">
        <header className="auth-card-header">
          <Link href="/" className="auth-brand" aria-label="Drift home">
            <Image src="/icon.svg" alt="" width={32} height={32} unoptimized />
            <span>Drift</span>
          </Link>
          <h1 id="auth-heading" tabIndex={-1}>{title}</h1>
        </header>
        {children}
      </section>
    </main>
  );
}
