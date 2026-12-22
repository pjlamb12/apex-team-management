import { Component, input, output, computed, inject } from '@angular/core';
import { Player, StagedSub, LineupEntry } from '@apex-team/shared/util/models';
import { IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { addOutline } from 'ionicons/icons';
import { PlaytimeService } from '../rotation-engine/playtime.service';

export interface VolleyballPositionedPlayer extends Player {
  x: number;
  y: number;
  slotIndex?: number;
  isStaged?: boolean;
}

@Component({
  selector: 'app-volleyball-court-view',
  imports: [IonIcon],
  templateUrl: './volleyball-court-view.html',
  styleUrls: ['./volleyball-court-view.scss'],
})
export class VolleyballCourtViewComponent {
  protected playtimeService = inject(PlaytimeService);

  players = input.required<Player[]>();
  initialLineup = input<LineupEntry[]>([]);
  stagedSubs = input<StagedSub[]>([]);
  playersOnField = input<number>(6);
  selectedPlayerId = input<string | null>(null);
  playerStats = input<Record<string, { kills: number; aces: number; blocks: number; digs: number; assists: number; serviceErrors: number; hittingErrors: number }>>({});
  liberoDesignation = input<{ liberoId: string; replacedId: string } | null>(null);
  showLiberoSlot = input<boolean>(false);
  isLineupMode = input<boolean>(false);
  formationSlots = input<Array<{ slotIndex: number; positionName?: string | null; playerId?: string | null }>>([]);
  selectedSlotIndex = input<number | null>(null);
  playerSelected = output<{ player: Player; event: Event }>();
  emptySlotSelected = output<number>();
  backgroundClicked = output<void>();

  constructor() {
    addIcons({ addOutline });
  }

  protected slotCoordinates = computed(() => {
    const coords: Record<number, { x: number; y: number; name: string; zoneShort: string; isServer?: boolean; isFrontRow?: boolean }> = {
      0: { x: 75, y: 75, name: 'Zone 1 (Back Right)', zoneShort: 'Z1 · SERVE', isServer: true, isFrontRow: false },
      1: { x: 75, y: 35, name: 'Zone 2 (Front Right)', zoneShort: 'Z2 · FR', isFrontRow: true },
      2: { x: 50, y: 35, name: 'Zone 3 (Front Middle)', zoneShort: 'Z3 · MF', isFrontRow: true },
      3: { x: 25, y: 35, name: 'Zone 4 (Front Left)', zoneShort: 'Z4 · LF', isFrontRow: true },
      4: { x: 25, y: 75, name: 'Zone 5 (Back Left)', zoneShort: 'Z5 · BL', isFrontRow: false },
      5: { x: 50, y: 75, name: 'Zone 6 (Back Middle)', zoneShort: 'Z6 · BM', isFrontRow: false },
    };
    if (this.showLiberoSlot()) {
      coords[99] = { x: 35, y: 86, name: 'Libero', zoneShort: 'LIBERO' };
    }
    return coords;
  });

  protected stagedOutIds = computed(() => {
    return new Set(this.stagedSubs().map(s => s.outPlayerId));
  });

  protected stagedInPlayers = computed(() => {
    const stagedSubs = this.stagedSubs();
    const activePlayers = this.players() as (Player & { slotIndex?: number })[];
    const lineup = this.initialLineup();
    const coordsMap = this.slotCoordinates();

    return stagedSubs.map(sub => {
      const outPlayer = activePlayers.find(p => p.id === sub.outPlayerId);
      if (!outPlayer || outPlayer.slotIndex === undefined) return null;

      const inEntry = lineup.find(e => e.playerId === sub.inPlayerId);
      if (!inEntry) return null;

      const coords = coordsMap[outPlayer.slotIndex];
      const shiftedX = coords ? coords.x + 5 : 50;

      return {
        ...inEntry.player,
        slotIndex: outPlayer.slotIndex,
        x: shiftedX,
        y: coords?.y ?? 50,
        isStaged: true
      } as VolleyballPositionedPlayer;
    }).filter((p): p is VolleyballPositionedPlayer => p !== null);
  });

  protected positionedPlayers = computed(() => {
    const players = this.players() as (Player & { slotIndex?: number })[];
    const coordsMap = this.slotCoordinates();
    const stagedOut = this.stagedOutIds();
    const showLibero = this.showLiberoSlot();

    return players
      .filter((player) => showLibero || player.slotIndex !== 99)
      .map((player) => {
        const slotIndex = player.slotIndex;
        let coords = slotIndex !== undefined ? coordsMap[slotIndex] : { x: 50, y: 50, name: '', zoneShort: '' };

        if (slotIndex !== undefined && stagedOut.has(player.id) && coords) {
          coords = { ...coords, x: coords.x - 5 };
        }

        return {
          ...player,
          x: coords?.x ?? 50,
          y: coords?.y ?? 50,
        };
      }) as VolleyballPositionedPlayer[];
  });

  protected emptyFormationSlots = computed(() => {
    const fSlots = this.formationSlots();
    if (!fSlots || fSlots.length === 0) return [];
    const coordsMap = this.slotCoordinates();
    const showLibero = this.showLiberoSlot();
    return fSlots
      .filter((s) => !s.playerId && (showLibero || s.slotIndex !== 99))
      .map((s) => ({
        slotIndex: s.slotIndex,
        zoneShort: coordsMap[s.slotIndex]?.zoneShort || (s.slotIndex === 99 ? 'LIBERO' : `Z${s.slotIndex + 1}`),
        isServer: !!coordsMap[s.slotIndex]?.isServer,
        isFrontRow: !!coordsMap[s.slotIndex]?.isFrontRow,
        positionName: s.positionName || coordsMap[s.slotIndex]?.name || (s.slotIndex === 99 ? 'Libero' : `Zone ${s.slotIndex + 1}`),
        x: coordsMap[s.slotIndex]?.x ?? 50,
        y: coordsMap[s.slotIndex]?.y ?? 50,
      }));
  });

  protected getZoneShort(slotIndex?: number): string {
    if (slotIndex === undefined) return '';
    return this.slotCoordinates()[slotIndex]?.zoneShort ?? '';
  }

  protected isServerSlot(slotIndex?: number): boolean {
    return slotIndex === 0;
  }

  protected isFrontRowSlot(slotIndex?: number): boolean {
    return slotIndex === 1 || slotIndex === 2 || slotIndex === 3;
  }

  protected candidateSlots = computed(() => {
    const selId = this.selectedPlayerId();
    if (!selId) return [];

    // If no formation slots are provided, fallback emptySlots is used instead
    if (this.formationSlots().length === 0) return [];

    const players = this.players() as (Player & { slotIndex?: number })[];
    const isSelActive = players.some((p) => p.id === selId);

    // If a bench player is selected, never show candidate slots if the court is already at maximum capacity
    if (!isSelActive && players.length >= this.playersOnField()) {
      return [];
    }

    const occupiedSlots = new Set(players.map((p) => p.slotIndex).filter((s): s is number => s !== undefined));
    const formationSlotIndices = new Set(this.emptyFormationSlots().map((s) => s.slotIndex));
    const coordsMap = this.slotCoordinates();

    return Object.entries(coordsMap)
      .map(([slot, coords]) => ({ slotIndex: Number(slot), ...coords }))
      .filter((s) => !occupiedSlots.has(s.slotIndex) && !formationSlotIndices.has(s.slotIndex));
  });

  protected emptySlots = computed(() => {
    const selId = this.selectedPlayerId();
    const players = this.players() as (Player & { slotIndex?: number })[];
    const isSelActive = players.some((p) => p.id === selId);

    // If a bench player is selected, never show fallback empty slots if court is at maximum capacity
    if (selId && !isSelActive && players.length >= this.playersOnField()) {
      return [];
    }

    const occupiedSlots = new Set(players.map((p) => p.slotIndex).filter((s): s is number => s !== undefined));
    const coordsMap = this.slotCoordinates();
    
    return Object.entries(coordsMap)
      .map(([slot, coords]) => ({ slotIndex: Number(slot), ...coords }))
      .filter((s) => !occupiedSlots.has(s.slotIndex));
  });

  protected selectPlayer(player: Player, event: Event) {
    this.playerSelected.emit({ player, event });
  }

  protected selectEmptySlot(slotIndex: number) {
    const selId = this.selectedPlayerId();
    const players = this.players() as (Player & { slotIndex?: number })[];
    const isSelActive = players.some((p) => p.id === selId);

    if (selId && !isSelActive && players.length >= this.playersOnField()) {
      return; // Cannot add bench player to empty slot if court is at maximum capacity
    }
    this.emptySlotSelected.emit(slotIndex);
  }

  protected deselect() {
    this.backgroundClicked.emit();
  }

  protected trackBySlot(index: number, player: VolleyballPositionedPlayer): string | number {
    return player.slotIndex !== undefined ? player.slotIndex : player.id;
  }

  protected getStatsString(playerId: string): string {
    const stats = this.playerStats()[playerId];
    if (!stats) return 'K: 0 | A: 0 | B: 0';
    return `K: ${stats.kills} | A: ${stats.aces} | B: ${stats.blocks}`;
  }
}
