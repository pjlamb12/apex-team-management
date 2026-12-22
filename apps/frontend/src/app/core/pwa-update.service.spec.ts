import { TestBed } from '@angular/core/testing';
import { SwUpdate, VersionEvent, VersionReadyEvent } from '@angular/service-worker';
import { ToastController } from '@ionic/angular/standalone';
import { Subject } from 'rxjs';
import { PwaUpdateService } from './pwa-update.service';

describe('PwaUpdateService', () => {
  let service: PwaUpdateService;
  let versionUpdates$: Subject<VersionEvent>;
  let unrecoverable$: Subject<{ type: 'UNRECOVERABLE_STATE'; reason: string }>;
  let mockSwUpdate: {
    isEnabled: boolean;
    versionUpdates: Subject<VersionEvent>;
    unrecoverable: Subject<{ type: 'UNRECOVERABLE_STATE'; reason: string }>;
    activateUpdate: ReturnType<typeof vi.fn>;
    checkForUpdate: ReturnType<typeof vi.fn>;
  };
  let mockToast: {
    present: ReturnType<typeof vi.fn>;
    dismiss: ReturnType<typeof vi.fn>;
    onDidDismiss: ReturnType<typeof vi.fn>;
  };
  let mockToastCtrl: { create: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.clearAllMocks();
    versionUpdates$ = new Subject<VersionEvent>();
    unrecoverable$ = new Subject();

    mockSwUpdate = {
      isEnabled: true,
      versionUpdates: versionUpdates$,
      unrecoverable: unrecoverable$,
      activateUpdate: vi.fn().mockResolvedValue(true),
      checkForUpdate: vi.fn().mockResolvedValue(false),
    };

    mockToast = {
      present: vi.fn().mockResolvedValue(undefined),
      dismiss: vi.fn().mockResolvedValue(true),
      onDidDismiss: vi.fn().mockResolvedValue({ role: 'cancel' }),
    };

    mockToastCtrl = {
      create: vi.fn().mockResolvedValue(mockToast),
    };

    TestBed.configureTestingModule({
      providers: [
        PwaUpdateService,
        { provide: SwUpdate, useValue: mockSwUpdate },
        { provide: ToastController, useValue: mockToastCtrl },
      ],
    });

    service = TestBed.inject(PwaUpdateService);
  });

  afterEach(() => {
    service.destroy();
  });

  it('should check for updates immediately on init', () => {
    service.init();
    expect(mockSwUpdate.checkForUpdate).toHaveBeenCalledTimes(1);
  });

  it('should set updateAvailable and present top toast on VERSION_READY without premature activation', async () => {
    service.init();

    versionUpdates$.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'v1' },
      latestVersion: { hash: 'v2' },
    } as VersionReadyEvent);

    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(service.updateAvailable()).toBe(true);
    expect(mockSwUpdate.activateUpdate).not.toHaveBeenCalled();
    expect(mockToastCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'A new version of Apex Team is ready.',
        position: 'top',
        color: 'primary',
      })
    );
    expect(mockToast.present).toHaveBeenCalled();
  });

  it('should activateUpdate and reload when Update Now button is triggered', async () => {
    const reloadSpy = vi.spyOn(service as any, 'reloadPage').mockImplementation(() => undefined);
    service.init();

    versionUpdates$.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'v1' },
      latestVersion: { hash: 'v2' },
    } as VersionReadyEvent);

    await new Promise((resolve) => setTimeout(resolve, 10));

    const toastConfig = mockToastCtrl.create.mock.calls[0][0];
    const updateBtn = toastConfig.buttons.find((b: { role?: string }) => b.role === 'confirm');
    updateBtn.handler();

    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(mockSwUpdate.activateUpdate).toHaveBeenCalledTimes(1);
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it('should check for updates when online event fires', () => {
    service.init();
    mockSwUpdate.checkForUpdate.mockClear();

    window.dispatchEvent(new Event('online'));

    expect(mockSwUpdate.checkForUpdate).toHaveBeenCalledTimes(1);
  });

  it('should check for updates on visibilitychange after throttle window', () => {
    service.init();
    mockSwUpdate.checkForUpdate.mockClear();

    // Simulate elapsed throttle window
    (service as any)._lastCheckAt = 0;
    document.dispatchEvent(new Event('visibilitychange'));

    expect(mockSwUpdate.checkForUpdate).toHaveBeenCalledTimes(1);
  });
});
