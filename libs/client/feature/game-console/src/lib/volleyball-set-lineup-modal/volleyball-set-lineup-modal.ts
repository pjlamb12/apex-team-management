import { Component, Input, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  IonHeader,
  IonToolbar,
  IonTitle,
  IonButtons,
  IonButton,
  IonIcon,
  IonContent,
  IonFooter,
  ModalController,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  closeOutline,
  refreshOutline,
  shieldOutline,
  peopleOutline,
  arrowBackOutline,
  checkmarkOutline,
} from 'ionicons/icons';
import {
  Player,
  LineupEntry,
  formatPlayerFullName,
} from '@apex-team/shared/util/models';

export interface VolleyballSetLineupSlot {
  slotIndex: number;
  playerId: string;
  positionName: string;
}

export interface VolleyballSetLineupResult {
  slots: VolleyballSetLineupSlot[];
  liberoId: string | null;
}

interface EditableZoneSlot {
  slotIndex: number;
  playerId: string | null;
  positionName: string;
}

interface ZoneMeta {
  slotIndex: number;
  zone: number;
  short: string;
  label: string;
  row: 'Front Row' | 'Back Row';
  isFrontRow: boolean;
  isServer: boolean;
  defaultPosition: string;
}

const DEFAULT_VOLLEYBALL_POSITIONS = [
  'Setter',
  'Outside Hitter',
  'Middle Blocker',
  'Opposite Hitter',
  'Defensive Specialist',
];

const VOLLEYBALL_ZONE_META: Record<number, ZoneMeta> = {
  0: { slotIndex: 0, zone: 1, short: 'Z1 · BR', label: 'Back Right', row: 'Back Row', isFrontRow: false, isServer: true, defaultPosition: 'Setter' },
  1: { slotIndex: 1, zone: 2, short: 'Z2 · FR', label: 'Front Right', row: 'Front Row', isFrontRow: true, isServer: false, defaultPosition: 'Outside Hitter' },
  2: { slotIndex: 2, zone: 3, short: 'Z3 · MF', label: 'Front Middle', row: 'Front Row', isFrontRow: true, isServer: false, defaultPosition: 'Middle Blocker' },
  3: { slotIndex: 3, zone: 4, short: 'Z4 · LF', label: 'Front Left', row: 'Front Row', isFrontRow: true, isServer: false, defaultPosition: 'Opposite Hitter' },
  4: { slotIndex: 4, zone: 5, short: 'Z5 · BL', label: 'Back Left', row: 'Back Row', isFrontRow: false, isServer: false, defaultPosition: 'Outside Hitter' },
  5: { slotIndex: 5, zone: 6, short: 'Z6 · BM', label: 'Back Middle', row: 'Back Row', isFrontRow: false, isServer: false, defaultPosition: 'Middle Blocker' },
};

// Court-facing order (standing at the net): Front Left (Z4), Front Middle (Z3), Front Right (Z2), Back Left (Z5), Back Middle (Z6), Back Right / Server (Z1)
const DISPLAY_SLOT_ORDER = [3, 2, 1, 4, 5, 0];

const SETTER_ROTATION_MAP: Record<number, number> = {
  0: 1,
  5: 2,
  4: 3,
  3: 4,
  2: 5,
  1: 6,
};

@Component({
  selector: 'app-volleyball-set-lineup-modal',
  standalone: true,
  imports: [
    CommonModule,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonIcon,
    IonContent,
    IonFooter,
  ],
  templateUrl: './volleyball-set-lineup-modal.html',
  styleUrls: ['./volleyball-set-lineup-modal.scss'],
})
export class VolleyballSetLineupModalComponent implements OnInit {
  private modalCtrl = inject(ModalController);

  @Input() setNumber = 2;
  @Input() mode: 'next-set' | 'edit-current' = 'edit-current';
  @Input() rosterPlayers: Player[] = [];
  @Input() currentActivePlayers: (Player & { slotIndex?: number; preferredPosition?: string })[] = [];
  @Input() initialLineup: LineupEntry[] = [];
  @Input() currentLiberoId: string | null = null;
  @Input() positionTypes: string[] = [];

  protected readonly slots = signal<EditableZoneSlot[]>([]);
  protected readonly liberoId = signal<string | null>(null);

  protected readonly availablePositions = computed(() => {
    const base = (this.positionTypes && this.positionTypes.length > 0
      ? this.positionTypes
      : DEFAULT_VOLLEYBALL_POSITIONS
    ).filter((p) => p.toLowerCase() !== 'libero');

    // Also include any custom position currently assigned to a slot so it's never hidden
    const extras = this.slots()
      .map((s) => s.positionName)
      .filter((p) => p && !base.includes(p) && p.toLowerCase() !== 'libero');

    return [...base, ...Array.from(new Set(extras))];
  });

  protected readonly orderedCards = computed(() => {
    const slotMap = new Map(this.slots().map((s) => [s.slotIndex, s]));
    return DISPLAY_SLOT_ORDER.map((slotIndex) => {
      const meta = VOLLEYBALL_ZONE_META[slotIndex];
      const slot = slotMap.get(slotIndex) ?? {
        slotIndex,
        playerId: null,
        positionName: meta.defaultPosition,
      };
      return {
        meta,
        slot,
      };
    });
  });

  protected readonly sortedRoster = computed(() => {
    return [...this.rosterPlayers].sort((a, b) => {
      const numA = a.jerseyNumber ?? 999;
      const numB = b.jerseyNumber ?? 999;
      if (numA !== numB) return numA - numB;
      return formatPlayerFullName(a).localeCompare(formatPlayerFullName(b));
    });
  });

  protected readonly benchPreview = computed(() => {
    const activeIds = new Set(
      this.slots()
        .map((s) => s.playerId)
        .filter((id): id is string => !!id)
    );
    const libId = this.liberoId();
    return this.sortedRoster().filter((p) => !activeIds.has(p.id) && p.id !== libId);
  });

  protected readonly assignedCount = computed(
    () => this.slots().filter((s) => !!s.playerId).length
  );

  protected readonly rotationSummary = computed(() => {
    const currentSlots = this.slots();
    const setterSlot = currentSlots.find(
      (s) => s.playerId && s.positionName.toLowerCase().includes('setter')
    );
    const serverSlot = currentSlots.find((s) => s.slotIndex === 0);
    const serverPlayer = serverSlot?.playerId
      ? this.rosterPlayers.find((p) => p.id === serverSlot.playerId)
      : null;

    const parts: string[] = [];
    if (setterSlot) {
      const rotNum = SETTER_ROTATION_MAP[setterSlot.slotIndex];
      if (rotNum) parts.push(`Rotation ${rotNum}`);
    }
    if (serverPlayer) {
      const jersey = serverPlayer.jerseyNumber !== null && serverPlayer.jerseyNumber !== undefined
        ? `#${serverPlayer.jerseyNumber} `
        : '';
      parts.push(`Server: ${jersey}${formatPlayerFullName(serverPlayer)}`);
    }
    return parts.join(' · ') || 'Assign your starting 6 and roles';
  });

  protected readonly hasInitialLineup = computed(() =>
    this.initialLineup.some((e) => e.status === 'starting')
  );

  protected readonly canSave = computed(() => this.assignedCount() > 0);

  constructor() {
    addIcons({
      closeOutline,
      refreshOutline,
      shieldOutline,
      peopleOutline,
      arrowBackOutline,
      checkmarkOutline,
    });
  }

  ngOnInit(): void {
    this.loadFromCurrentActive();
  }

  private loadFromCurrentActive(): void {
    const activeBySlot = new Map<number, Player & { slotIndex?: number; preferredPosition?: string }>();
    for (const p of this.currentActivePlayers) {
      if (p.slotIndex !== undefined && p.slotIndex >= 0 && p.slotIndex <= 5) {
        activeBySlot.set(p.slotIndex, p);
      }
    }

    const initialSlots: EditableZoneSlot[] = [0, 1, 2, 3, 4, 5].map((slotIndex) => {
      const active = activeBySlot.get(slotIndex);
      const meta = VOLLEYBALL_ZONE_META[slotIndex];
      return {
        slotIndex,
        playerId: active?.id ?? null,
        positionName: active?.preferredPosition || meta.defaultPosition,
      };
    });

    this.slots.set(initialSlots);
    this.liberoId.set(this.currentLiberoId ?? null);
  }

  protected resetToSet1(): void {
    if (!this.hasInitialLineup()) return;

    const startersBySlot = new Map<number, LineupEntry>();
    for (const entry of this.initialLineup) {
      if (
        entry.status === 'starting' &&
        entry.slotIndex !== null &&
        entry.slotIndex !== undefined &&
        entry.slotIndex >= 0 &&
        entry.slotIndex <= 5
      ) {
        startersBySlot.set(entry.slotIndex, entry);
      }
    }

    const resetSlots: EditableZoneSlot[] = [0, 1, 2, 3, 4, 5].map((slotIndex) => {
      const entry = startersBySlot.get(slotIndex);
      const meta = VOLLEYBALL_ZONE_META[slotIndex];
      return {
        slotIndex,
        playerId: entry?.playerId ?? null,
        positionName: entry?.positionName || meta.defaultPosition,
      };
    });

    const initialLibero = this.initialLineup.find(
      (e) => e.slotIndex === 99 || e.positionName === 'Libero'
    );

    this.slots.set(resetSlots);
    this.liberoId.set(initialLibero?.playerId ?? null);
  }

  protected rotateClockwise(): void {
    // Matches live console rotation:
    // new Z1 (0) <- old Z2 (1), new Z2 (1) <- old Z3 (2), new Z3 (2) <- old Z4 (3),
    // new Z4 (3) <- old Z5 (4), new Z5 (4) <- old Z6 (5), new Z6 (5) <- old Z1 (0)
    const current = new Map(this.slots().map((s) => [s.slotIndex, s]));
    const rotated: EditableZoneSlot[] = [0, 1, 2, 3, 4, 5].map((newSlotIndex) => {
      const sourceSlotIndex = (newSlotIndex + 1) % 6;
      const source = current.get(sourceSlotIndex);
      const fallbackMeta = VOLLEYBALL_ZONE_META[newSlotIndex];
      return {
        slotIndex: newSlotIndex,
        playerId: source?.playerId ?? null,
        positionName: source?.positionName || fallbackMeta.defaultPosition,
      };
    });
    this.slots.set(rotated);
  }

  protected onPlayerChange(slotIndex: number, event: Event): void {
    const target = event.target as HTMLSelectElement;
    const newPlayerId = target.value || null;

    if (newPlayerId && this.liberoId() === newPlayerId) {
      this.liberoId.set(null);
    }

    this.slots.update((current) => {
      const next = current.map((s) => ({ ...s }));
      const targetSlot = next.find((s) => s.slotIndex === slotIndex);
      if (!targetSlot) return next;

      const previousPlayerId = targetSlot.playerId;

      if (newPlayerId) {
        const existingSlot = next.find(
          (s) => s.slotIndex !== slotIndex && s.playerId === newPlayerId
        );
        if (existingSlot) {
          // Swap players between the two zones while keeping each zone's role
          existingSlot.playerId = previousPlayerId;
        }
      }

      targetSlot.playerId = newPlayerId;
      return next;
    });
  }

  protected onPositionChange(slotIndex: number, event: Event): void {
    const target = event.target as HTMLSelectElement;
    const newPosition = target.value;
    if (!newPosition) return;

    this.slots.update((current) =>
      current.map((s) =>
        s.slotIndex === slotIndex ? { ...s, positionName: newPosition } : s
      )
    );
  }

  protected onLiberoChange(event: Event): void {
    const target = event.target as HTMLSelectElement;
    const newLiberoId = target.value || null;
    this.liberoId.set(newLiberoId);

    if (newLiberoId) {
      this.slots.update((current) =>
        current.map((s) =>
          s.playerId === newLiberoId ? { ...s, playerId: null } : s
        )
      );
    }
  }

  protected formatPlayerLabel(player: Player): string {
    const jersey =
      player.jerseyNumber !== null && player.jerseyNumber !== undefined
        ? `#${player.jerseyNumber} `
        : '';
    return `${jersey}${formatPlayerFullName(player)}`;
  }

  protected cancel(): void {
    void this.modalCtrl.dismiss(null, 'cancel');
  }

  protected confirm(): void {
    if (!this.canSave()) return;
    const result: VolleyballSetLineupResult = {
      slots: this.slots()
        .filter((s): s is { slotIndex: number; playerId: string; positionName: string } => !!s.playerId)
        .map((s) => ({
          slotIndex: s.slotIndex,
          playerId: s.playerId,
          positionName: s.positionName,
        })),
      liberoId: this.liberoId(),
    };
    void this.modalCtrl.dismiss(result, 'confirm');
  }
}
