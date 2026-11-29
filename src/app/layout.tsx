import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono } from "next/font/google";
import { headers } from "next/headers";
import { ToastProvider } from "@/components/Toast";
import "./globals.css";

const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: "Zip2Git",
  description: "Drop a ZIP. Land it on GitHub as one commit.",
  icons: { icon: "/icon.png" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0a0a0a",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Android Chrome: shrink the layout (not just the visual viewport) when the keyboard opens,
  // so focused inputs and the sticky push bar are never hidden behind it.
  interactiveWidget: "resizes-content",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Reading headers() opts the tree into dynamic rendering so Next can stamp the CSP nonce
  // from middleware.ts onto its own inline scripts.
  await headers();
  return (
    <html lang="en" className={mono.variable}>
      <body className="min-h-dvh antialiased">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
