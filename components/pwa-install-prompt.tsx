"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Download, Share2, Smartphone, X } from "lucide-react";

type InstallChoice = { outcome: "accepted" | "dismissed"; platform: string };
type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<InstallChoice> };

export function PwaInstallPrompt() {
  const pathname = usePathname();
  const isGuestRoute = pathname.startsWith("/order/") || pathname.startsWith("/track/");
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [visible, setVisible] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (isGuestRoute) { setVisible(false); setInstallEvent(null); return; }
    const standalone = window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) { setInstalled(true); return; }
    const ua = navigator.userAgent.toLowerCase();
    const ios = /iphone|ipad|ipod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const android = /android/.test(ua);
    setIsIos(ios);
    setIsAndroid(android);
    setVisible(ios || android);
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
      setVisible(true);
    };
    const onInstalled = () => { setInstalled(true); setVisible(false); setInstallEvent(null); };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    if ("serviceWorker" in navigator && window.isSecureContext) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [isGuestRoute]);

  async function install() {
    if (!installEvent) return;
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    setInstallEvent(null);
    if (choice.outcome === "accepted") { setInstalled(true); setVisible(false); }
  }

  if (isGuestRoute || !visible || installed) return null;
  return <div className="pwa-install-backdrop" role="presentation">
    <section className="pwa-install-modal" role="dialog" aria-modal="true" aria-labelledby="pwa-install-title">
      <button type="button" className="pwa-install-close" aria-label="Close install dialog" onClick={() => setVisible(false)}><X size={18}/></button>
      <div className="pwa-install-hero-icon"><Smartphone size={28}/></div>
      <span className="pwa-install-eyebrow">TAPMENU FOR YOUR DEVICE</span>
      <h2 id="pwa-install-title">Take TapMenu with you.</h2>
      <p>Install TapMenu on your home screen for quick access to your restaurant workspace and supported device notifications.</p>
      <div className="pwa-install-steps">
        {installEvent ? <div><Download size={17}/><span><b>One-tap install</b><small>Your browser will open its secure install confirmation.</small></span></div> :
          isIos ? <div><Share2 size={17}/><span><b>Add to Home Screen</b><small>In Safari, tap Share, then choose “Add to Home Screen”. Open TapMenu from its new icon.</small></span></div> :
          <div><Download size={17}/><span><b>Install from your browser</b><small>Open the browser menu and choose “Install app” or “Add to Home Screen”.</small></span></div>}
      </div>
      {installEvent ? <button type="button" className="pwa-install-action" onClick={() => void install()}><Download size={16}/> Install TapMenu</button> :
        <button type="button" className="pwa-install-action" onClick={() => setVisible(false)}>{isIos ? "Got it" : "Continue in browser"}</button>}
      <small className="pwa-install-footnote">{isAndroid ? "Android installation options depend on your browser." : "Installation is optional. You can continue using TapMenu in your browser."}</small>
    </section>
  </div>;
}
