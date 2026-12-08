"use client";

import { useEffect, useState } from "react";
import { Download, Smartphone } from "lucide-react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export default function InstallAppButton() {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    const isStandalone = window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setInstalled(isStandalone);

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallEvent(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Installation can still be offered by supported browsers if SW registration fails.
      });
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function install() {
    if (installed) return;
    if (installEvent) {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      if (choice.outcome === "accepted") setInstalled(true);
      setInstallEvent(null);
      return;
    }
    setHelpOpen(true);
  }

  if (installed) {
    return <span className="install-status"><Smartphone size={15}/> App installed</span>;
  }

  return (
    <>
      <button type="button" className="install-app-btn" onClick={install}>
        <Download size={15}/> Install app
      </button>
      {helpOpen && (
        <div className="install-help-backdrop" role="presentation" onClick={() => setHelpOpen(false)}>
          <section className="install-help" role="dialog" aria-modal="true" aria-labelledby="install-help-title" onClick={e => e.stopPropagation()}>
            <h2 id="install-help-title">Install Village Kitchen</h2>
            <p><b>Android (Chrome):</b> Tap the browser menu ⋮, then choose <b>Install app</b> or <b>Add to Home screen</b>.</p>
            <p><b>iPhone (Safari):</b> Tap Share, then <b>Add to Home Screen</b>.</p>
            <p className="install-help-note">If the install option is missing, open this page directly in Chrome or Safari and try again.</p>
            <button type="button" className="primary-btn wide" onClick={() => setHelpOpen(false)}>Got it</button>
          </section>
        </div>
      )}
    </>
  );
}
