interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface PwaCallbacks {
  onInstallAvailabilityChange: (available: boolean) => void;
  onUpdateReady: () => void;
  onFullscreenChange?: (isFullscreen: boolean) => void;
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
    this.bindFullscreenEvents();
    this.registerServiceWorker();
  }

  public isFullscreenSupported(): boolean {
    if (typeof document === 'undefined') return false;
    const doc = document as Document & { webkitFullscreenEnabled?: boolean };
    return Boolean(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);
  }

  public isFullscreen(): boolean {
    if (typeof document === 'undefined') return false;
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
  }

  public async enterFullscreen(): Promise<boolean> {
    if (!this.isFullscreenSupported() || this.isFullscreen()) return this.isFullscreen();
    try {
      const root = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      if (typeof root.requestFullscreen === 'function') {
        await root.requestFullscreen({ navigationUI: 'hide' });
        return true;
      }
      if (typeof root.webkitRequestFullscreen === 'function') {
        await root.webkitRequestFullscreen();
        return true;
      }
    } catch {
      // Ignore if browser rejects fullscreen outside a direct user gesture
    }
    return false;
  }

  public async exitFullscreen(): Promise<void> {
    if (!this.isFullscreen()) return;
    try {
      const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> | void };
      if (typeof doc.exitFullscreen === 'function') {
        await doc.exitFullscreen();
      } else if (typeof doc.webkitExitFullscreen === 'function') {
        await doc.webkitExitFullscreen();
      }
    } catch {
      // Ignore exit errors
    }
  }

  public async toggleFullscreen(): Promise<boolean> {
    if (this.isFullscreen()) {
      await this.exitFullscreen();
      return false;
    }
    return this.enterFullscreen();
  }

  public isTouchMobile(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return (
      window.matchMedia('(pointer: coarse)').matches &&
      Math.min(window.innerWidth, window.innerHeight) <= 600
    );
  }

  private bindFullscreenEvents(): void {
    const notify = () => {
      const active = this.isFullscreen();
      document.documentElement.classList.toggle('is-fullscreen', active);
      this.callbacks.onFullscreenChange?.(active);
    };
    document.addEventListener('fullscreenchange', notify);
    document.addEventListener('webkitfullscreenchange', notify);
    notify();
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
