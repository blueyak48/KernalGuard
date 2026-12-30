interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface PwaCallbacks {
  onInstallAvailabilityChange: (available: boolean) => void;
  onUpdateReady: () => void;
}

export class PwaManager {
  private deferredPrompt: BeforeInstallPromptEvent | null = null;
  private waitingWorker: ServiceWorker | null = null;
  private reloadingForUpdate = false;
  private callbacks: PwaCallbacks;

  constructor(callbacks: PwaCallbacks) {
    this.callbacks = callbacks;
  }

  public init(): void {
    if (typeof window === 'undefined') return;

    this.bindInstallPrompt();
    this.registerServiceWorker();
  }

  public isStandalone(): boolean {
    if (typeof window === 'undefined') return false;
    const nav = window.navigator as Navigator & { standalone?: boolean };
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      Boolean(nav.standalone)
    );
  }

  public async promptInstall(): Promise<boolean> {
    if (!this.deferredPrompt) return false;
    const evt = this.deferredPrompt;
    this.deferredPrompt = null;
    this.callbacks.onInstallAvailabilityChange(false);

    try {
      await evt.prompt();
      const choice = await evt.userChoice;
      return choice.outcome === 'accepted';
    } catch {
      return false;
    }
  }

  public applyUpdate(): void {
    if (this.waitingWorker) {
      this.waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    } else if (typeof window !== 'undefined') {
      window.location.reload();
    }
  }

  public async tryLockLandscape(): Promise<void> {
    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (orientation: string) => Promise<void>;
      };
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
      }
    } catch {
      // Browsers outside fullscreen/standalone ignore orientation locks — handled gracefully by UI
    }
  }

  private bindInstallPrompt(): void {
    if (this.isStandalone()) {
      this.callbacks.onInstallAvailabilityChange(false);
      return;
    }

    window.addEventListener('beforeinstallprompt', (rawEvent) => {
      rawEvent.preventDefault();
      this.deferredPrompt = rawEvent as BeforeInstallPromptEvent;
      this.callbacks.onInstallAvailabilityChange(true);
    });

    window.addEventListener('appinstalled', () => {
      this.deferredPrompt = null;
      this.callbacks.onInstallAvailabilityChange(false);
    });
  }

  private registerServiceWorker(): void {
    if (!import.meta.env.PROD) return;
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (this.reloadingForUpdate) return;
      this.reloadingForUpdate = true;
      window.location.reload();
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./sw.js', { scope: './' })
        .then((reg) => {
          if (reg.waiting && navigator.serviceWorker.controller) {
            this.waitingWorker = reg.waiting;
            this.callbacks.onUpdateReady();
          }

          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                this.waitingWorker = installing;
                this.callbacks.onUpdateReady();
              }
            });
          });
        })
        .catch(() => {
          // Ignore SW registration failures in private browsing or restricted contexts
        });
    });
  }
}
