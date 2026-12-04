import type { Metadata, Viewport } from "next";
import { PwaInstallPrompt } from "@/components/pwa-install-prompt";
import "./globals.css";
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
export const metadata: Metadata = {
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  title: "TapMenu — Restaurant OS",
  description: "The operating system for modern restaurants.",
  applicationName: "TapMenu",
  manifest: "/manifest.webmanifest",
  icons: { icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }], apple: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }] },
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "TapMenu" },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = { themeColor: "#210B12", width: "device-width", initialScale: 1, viewportFit: "cover" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}<PwaInstallPrompt /></body></html>;
}