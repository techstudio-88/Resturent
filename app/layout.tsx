import type { Metadata, Viewport } from "next";
import { PwaInstallPrompt } from "@/components/pwa-install-prompt";
import { PushNotificationSetup } from "@/components/push-notification-setup";
import { NotificationCenter } from "@/components/notification-center";
import "./globals.css";
import "./premium-experience.css";
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
export const metadata: Metadata = {
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  title: "TapMenu — A better way to run your restaurant",
  description: "QR menus, live ordering, kitchen operations and restaurant management in one connected workspace. Start your 3-day TapMenu trial.",
  applicationName: "TapMenu",
  manifest: "/manifest.webmanifest",
  icons: { icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }], apple: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }] },
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "TapMenu" },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = { themeColor: "#210B12", width: "device-width", initialScale: 1, viewportFit: "cover" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}<PwaInstallPrompt /><PushNotificationSetup /><NotificationCenter /></body></html>;
}