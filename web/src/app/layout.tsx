import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import "./globals.css";

const geistSans = Geist({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-display",
  display: "swap",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Drift",
  description:
    "Keeps your Mac awake while builds, downloads, and coding agents run, then lets it sleep when they finish.",
};

const clerkAppearance = {
  variables: {
    colorBackground: "#13151A",
    colorForeground: "#F2F3F5",
    colorMutedForeground: "#9BA1AD",
    colorMuted: "#1A1D24",
    colorPrimary: "#F2F3F5",
    colorPrimaryForeground: "#0B0C0E",
    colorText: "#F2F3F5",
    colorTextSecondary: "#9BA1AD",
    colorInput: "#0B0C0E",
    colorInputForeground: "#F2F3F5",
    colorInputBackground: "#0B0C0E",
    colorInputText: "#F2F3F5",
    colorBorder: "rgba(242, 243, 245, 0.14)",
    colorNeutral: "#F2F3F5",
    borderRadius: "16px",
  },
  elements: {
    cardBox: "border border-white/10 shadow-none bg-[#13151A]",
    card: "border-0 shadow-none bg-[#13151A] text-[#F2F3F5]",
    headerTitle: "text-[#F2F3F5] font-medium",
    headerSubtitle: "text-[#9BA1AD]",
    socialButtonsBlockButton: "border border-white/12 bg-[#1A1D24] text-[#F2F3F5] hover:bg-[#222630]",
    socialButtonsBlockButtonText: "text-[#F2F3F5]",
    dividerLine: "bg-white/10",
    dividerText: "text-[#9BA1AD]",
    formFieldLabel: "text-[#D4D8DF]",
    formFieldInput: "bg-[#0B0C0E] text-[#F2F3F5] border border-white/15 placeholder:text-[#6B7280]",
    formFieldAction: "text-[#5AB9FC] hover:text-[#86CEFD]",
    formButtonPrimary: "bg-[#F2F3F5] text-[#0B0C0E] hover:bg-[#E2E4E9] font-medium",
    footer: "bg-[#0F1115] border-t border-white/10",
    footerActionText: "text-[#9BA1AD]",
    footerActionLink: "text-[#5AB9FC] hover:text-[#86CEFD]",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const measurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim();
  const safeMeasurementId = measurementId && /^[A-Z0-9-]+$/i.test(measurementId) ? measurementId : "";

  return (
    <html
      lang="en"
      style={{ colorScheme: "dark" }}
      className={`${geistSans.variable} ${geistMono.variable} antialiased`}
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
