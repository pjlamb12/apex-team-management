import { Injectable, inject, signal } from '@angular/core';
import { SwUpdate, VersionEvent } from '@angular/service-worker';
import { ToastController } from '@ionic/angular/standalone';
import { Subscription } from 'rxjs';

const CHECK_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const CHECK_THROTTLE_MS = 15 * 1000; // 15 seconds between automatic checks
const STARTUP_FOLLOWUP_DELAY_MS = 3 * 1000;
const UNRECOVERABLE_RELOAD_GUARD_KEY = 'apex_pwa_last_unrecoverable_reload';
const UNRECOVERABLE_RELOAD_COOLDOWN_MS = 10 * 1000;

@Injectable({
  providedIn: 'root',
})
export class PwaUpdateService {
  private readonly _swUpdate = inject(SwUpdate, { optional: true });
  private readonly _toastCtrl = inject(ToastController);

  private readonly _subs = new Subscription();
  private _initialized = false;
  private _intervalId: ReturnType<typeof setInterval> | null = null;
  private _startupTimerId: ReturnType<typeof setTimeout> | null = null;
  private _lastCheckAt = 0;
  private _activeToast: HTMLIonToastElement | null = null;

  private readonly _onVisible = () => {
    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      void this.checkForUpdate(false);
    }
  };

  private readonly _onOnline = () => {
    void this.checkForUpdate(true);
  };

  readonly updateAvailable = signal(false);
  readonly isChecking = signal(false);

  get isEnabled(): boolean {
    return !!this._swUpdate?.isEnabled;
  }

  init(): void {
    if (this._initialized || !this._swUpdate?.isEnabled) {
      return;
    }
    this._initialized = true;

    this._subs.add(
      this._swUpdate.versionUpdates.subscribe((evt: VersionEvent) => {
        if (evt.type === 'VERSION_READY') {
          this.updateAvailable.set(true);
          void this.showUpdateToast();
        } else if (evt.type === 'VERSION_INSTALLATION_FAILED') {
          console.warn('[PWA] Service worker version installation failed:', evt.error);
        }
      })
    );

    this._subs.add(
      this._swUpdate.unrecoverable.subscribe((evt) => {
        console.warn('[PWA] Service worker entered unrecoverable state:', evt.reason);
        this.safeReload();
      })
    );

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisible);
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('focus', this._onVisible);
      window.addEventListener('pageshow', this._onVisible);
      window.addEventListener('online', this._onOnline);
      this._intervalId = setInterval(() => {
        if (typeof document === 'undefined' || document.visibilityState === 'visible') {
          void this.checkForUpdate(false);
        }
      }, CHECK_INTERVAL_MS);

      // Check shortly after boot in case SW registration completes right after ngOnInit
      this._startupTimerId = setTimeout(() => {
        void this.checkForUpdate(true);
      }, STARTUP_FOLLOWUP_DELAY_MS);
    }

    // Immediate startup check
    void this.checkForUpdate(true);
  }

  destroy(): void {
    this._subs.unsubscribe();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._onVisible);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', this._onVisible);
      window.removeEventListener('pageshow', this._onVisible);
      window.removeEventListener('online', this._onOnline);
    }
    if (this._intervalId) {
      clearInterval(this._intervalId);
      this._intervalId = null;
    }
    if (this._startupTimerId) {
      clearTimeout(this._startupTimerId);
      this._startupTimerId = null;
    }
    this._initialized = false;
  }

  async checkForUpdate(force = false): Promise<boolean> {
    if (!this._swUpdate?.isEnabled) {
      return false;
    }

    const now = Date.now();
    if (!force && now - this._lastCheckAt < CHECK_THROTTLE_MS) {
      return this.updateAvailable();
    }

    this._lastCheckAt = now;
    this.isChecking.set(true);

    try {
      // Also nudge the browser to check for an updated ngsw-worker.js script
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        try {
          const registration = await navigator.serviceWorker.getRegistration();
          await registration?.update();
        } catch {
          // Ignore registration update errors (e.g. offline)
        }
      }

      const found = await this._swUpdate.checkForUpdate();
      if (force && this.updateAvailable()) {
        await this.showUpdateToast();
      }
      return found || this.updateAvailable();
    } catch (err) {
      console.warn('[PWA] Failed to check for updates:', err);
      return this.updateAvailable();
    } finally {
      this.isChecking.set(false);
    }
  }

  async applyUpdate(): Promise<void> {
    if (this._activeToast) {
      try {
        await this._activeToast.dismiss();
      } catch {
        // ignore dismiss error
      }
      this._activeToast = null;
    }

    if (this._swUpdate?.isEnabled) {
      try {
        await this._swUpdate.activateUpdate();
      } catch (err) {
        console.warn('[PWA] Failed to activate service worker update:', err);
      }
    }

    this.reloadPage();
  }

  async forceRefresh(): Promise<void> {
    try {
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((reg) => reg.unregister()));
      }
      if (typeof caches !== 'undefined') {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames.map((name) => caches.delete(name)));
      }
    } catch (err) {
      console.warn('[PWA] Failed to clear caches during force refresh:', err);
    }
    this.reloadPage();
  }

  async showUpdateToast(): Promise<void> {
    if (this._activeToast) {
      return;
    }

    const toast = await this._toastCtrl.create({
      message: 'A new version of Apex Team is ready.',
      position: 'top',
      color: 'primary',
      duration: 0,
      buttons: [
        {
          text: 'Update Now',
          role: 'confirm',
          handler: () => {
            void this.applyUpdate();
          },
        },
        {
          text: 'Later',
          role: 'cancel',
        },
      ],
    });

    this._activeToast = toast;
    void toast.onDidDismiss?.().then(() => {
      if (this._activeToast === toast) {
        this._activeToast = null;
      }
    });
    await toast.present();
  }

  protected reloadPage(): void {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  }

  private safeReload(): void {
    if (typeof sessionStorage !== 'undefined') {
      const last = Number(sessionStorage.getItem(UNRECOVERABLE_RELOAD_GUARD_KEY) || '0');
      const now = Date.now();
      if (now - last < UNRECOVERABLE_RELOAD_COOLDOWN_MS) {
        return;
      }
      sessionStorage.setItem(UNRECOVERABLE_RELOAD_GUARD_KEY, String(now));
    }
    this.reloadPage();
  }
}
