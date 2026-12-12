import { useEffect, useId, useState } from "react";
import { X } from "lucide-react";
import { Button } from "../../components/button";
import { useMediaQuery } from "../../components/use-media-query";

const DISMISS_KEY = "castragestao:pwa-dismissed";

interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function dismissedBefore() {
  try {
    return window.localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

// Keep the browser's one-use install offer while a public service is open.
export function PwaInstallPrompt({ visible }: { visible: boolean }) {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(dismissedBefore);
  const [installed, setInstalled] = useState(false);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const instructionsId = useId();

  const { userAgent, platform, maxTouchPoints, standalone } = navigator as Navigator & { standalone?: boolean };
  const isIos = /iPhone|iPad|iPod/i.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1);
  const isSafari = isIos && /Version\/[^ ]+.*Safari\//i.test(userAgent) && !/CriOS|FxiOS|EdgiOS/i.test(userAgent);
  const standaloneDisplay = useMediaQuery("(display-mode: standalone), (display-mode: minimal-ui)");
  const isStandalone = standaloneDisplay || standalone === true;

  useEffect(() => {
    if (isStandalone) return;

    function handleBeforeInstallPrompt(event: Event) {
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
    }

    function handleInstalled() {
      setInstalled(true);
      setInstallEvent(null);
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, [isStandalone]);

  async function install() {
    if (!installEvent) return;
    setInstallEvent(null);
    try {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      if (choice.outcome === "accepted") setInstalled(true);
    } catch {
      // An expired browser offer can only be replaced by a fresh event.
    }
  }

  function dismiss() {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // The banner can still be closed for this visit when storage is unavailable.
    }
  }

  if (!visible || dismissed || installed || isStandalone) return null;
  if (!installEvent && !isSafari) return null;

  return (
    <aside className="pwa-install-banner" aria-label="Instalar aplicativo">
      <img className="pwa-install-icon" src="/apple-touch-icon.png" alt="" width={40} height={40} />
      <strong className="pwa-install-name">CastraGestão</strong>
      {installEvent ? (
        <Button onClick={install}>Instalar app</Button>
      ) : (
        <Button variant="outline" aria-expanded={instructionsOpen} aria-controls={instructionsId}
          onClick={() => setInstructionsOpen((open) => !open)}>
          Como instalar
        </Button>
      )}
      <Button variant="icon" onClick={dismiss} aria-label="Fechar aviso de instalação">
        <X size={17} aria-hidden="true" />
      </Button>
      {!installEvent && (
        <p id={instructionsId} className="pwa-install-instructions" hidden={!instructionsOpen}>
          No Safari, abra <strong>Compartilhar</strong> e toque em <strong>Adicionar à Tela de Início</strong>.
          Se a opção <strong>Abrir como App da Web</strong> aparecer, ative-a e toque em <strong>Adicionar</strong>.
        </p>
      )}
    </aside>
  );
}
