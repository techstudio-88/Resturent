"use client";
import { useEffect, useState } from "react";
import { Download, Share2, X } from "lucide-react";
type InstallChoice = { outcome: "accepted" | "dismissed"; platform: string };
type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<InstallChoice> };
export function PwaInstallPrompt() {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;
    const ua = navigator.userAgent.toLowerCase();
    const ios = /iphone|ipad|ipod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setIsIos(ios);
    if (ios) setVisible(true);
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
      setVisible(true);
    };
    const onInstalled = () => { setVisible(false); setInstallEvent(null); };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    if ("serviceWorker" in navigator && window.isSecureContext) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // Installation remains available if service-worker registration fails.
      });
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  async function install() {
    if (!installEvent) return;
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    setInstallEvent(null);
    if (choice.outcome === "accepted") setVisible(false);
  }
  if (!visible) return null;
  return <aside className="pwa-install-banner" aria-label="Install TapMenu">
    <div className="pwa-install-mark" aria-hidden="true">t.</div>
    <div className="pwa-install-copy">
      <strong>Install TapMenu</strong>
      <span>{isIos ? "In Safari, tap Share, then choose Add to Home Screen." : "Add TapMenu to your home screen for a quicker app-like experience."}</span>
    </div>
    {installEvent ? <button type="button" className="pwa-install-action" onClick={() => void install()}><Download size={14}/> Install</button> :
      isIos ? <span className="pwa-install-hint"><Share2 size={14}/> Share</span> : null}
    <button type="button" className="pwa-install-dismiss" aria-label="Dismiss install suggestion" onClick={() => setVisible(false)}><X size={16}/></button>
  </aside>;
}