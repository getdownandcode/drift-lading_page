import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { Inter, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import Script from "next/script";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-display",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-ui",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Drift — Stay in the flow",
  description:
    "A thoughtful macOS notch companion that keeps your Mac awake while builds, renders, downloads, and AI agents run, then lets it sleep.",
};

const clerkAppearance = {
  variables: {
    colorBackground: "#10151B",
    colorForeground: "#F4F6FB",
    colorMutedForeground: "#94A0AB",
    colorMuted: "#161D26",
    colorPrimary: "#4EE1B8",
    colorPrimaryForeground: "#07120F",
    colorText: "#F4F6FB",
    colorTextSecondary: "#94A0AB",
    colorInput: "#080C11",
    colorInputForeground: "#F4F6FB",
    colorInputBackground: "#080C11",
    colorInputText: "#F4F6FB",
    colorBorder: "rgba(255, 255, 255, 0.16)",
    colorNeutral: "#F4F6FB",
    borderRadius: "10px",
  },
  elements: {
    cardBox: "border border-white/15 shadow-none bg-[#10151B]",
    card: "border-0 shadow-none bg-[#10151B] text-[#F4F6FB]",
    headerTitle: "text-[#F4F6FB]",
    headerSubtitle: "text-[#94A0AB]",
    socialButtonsBlockButton: "border border-white/15 bg-white/5 text-[#F4F6FB] hover:bg-white/10",
    socialButtonsBlockButtonText: "text-[#F4F6FB]",
    dividerLine: "bg-white/15",
    dividerText: "text-[#94A0AB]",
    formFieldLabel: "text-[#C7D0D9]",
    formFieldInput: "bg-[#080C11] text-[#F4F6FB] border border-white/20 placeholder:text-[#65717A]",
    formFieldAction: "text-[#4EE1B8] hover:text-[#79F0CF]",
    formButtonPrimary: "bg-[#4EE1B8] text-[#07120F] hover:bg-[#79F0CF] font-semibold",
    footer: "bg-[#0D1117] border-t border-white/10",
    footerActionText: "text-[#94A0AB]",
    footerActionLink: "text-[#4EE1B8] hover:text-[#79F0CF]",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const measurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim();
  const safeMeasurementId = measurementId && /^[A-Z0-9-]+$/i.test(measurementId) ? measurementId : "";

  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ClerkProvider
          appearance={clerkAppearance}
          signInUrl="/login"
          signUpUrl="/sign-up"
          afterSignOutUrl="/"
        >
          {children}
        </ClerkProvider>
        {safeMeasurementId ? (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${safeMeasurementId}`}
              strategy="afterInteractive"
            />
            <Script id="ga4-init" strategy="afterInteractive">{`
              window.dataLayer = window.dataLayer || [];
              function gtag(){window.dataLayer.push(arguments);}
              window.gtag = gtag;
              gtag('js', new Date());
              gtag('config', '${safeMeasurementId}', { anonymize_ip: true, send_page_view: true });
            `}</Script>
          </>
        ) : null}
      </body>
    </html>
  );
}
