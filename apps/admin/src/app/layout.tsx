import type { Metadata } from "next";
import { Fraunces, Inter } from "next/font/google";
import "@tripbroker/ui/tokens.css";
import "./globals.css";
import { BRAND } from "@tripbroker/core";

// Admin shell: fonts, metadata and the shared design tokens.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", display: "swap" });

export const metadata: Metadata = {
  title: `${BRAND.name} Admin`,
  description: "TripBroker owner console.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${fraunces.variable}`}>
      <body className="font-sans">{children}</body>
    </html>
  );
}
