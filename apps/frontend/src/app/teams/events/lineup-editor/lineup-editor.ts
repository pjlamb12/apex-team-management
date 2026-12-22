import { Component, inject, signal, effect, untracked, computed, Input, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { SocketService } from '@apex-team/client/data-access/socket';
import {
  formatPlayerFullName,
  parsePreferredPositions,
  hasPreferredPosition,
} from '@apex-team/shared/util/models';
import {
  IonContent,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonButtons,
  IonBackButton,
  IonButton,
  IonList,
  IonItem,
  IonLabel,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonText,
  IonListHeader,
  IonNote,
  IonBadge,
  IonSegment,
  IonSegmentButton,
  IonIcon,
  IonToast,
  AlertController,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  settingsOutline,
  refreshOutline,
  shieldOutline,
  warningOutline,
  trashOutline,
  sparklesOutline,
  closeOutline,
  swapHorizontalOutline,
} from 'ionicons/icons';
import {
  EventsService,
  EventEntity,
  LineupEntry,
  SaveLineupDto,
  PlayersService,
  PlayerEntity,
  AttendanceService,
  AttendanceRecord,
  TeamService,
  OpponentsService,
} from '@apex-team/client/data-access/team';
import {
  SoccerPitchViewComponent,
  VolleyballCourtViewComponent,
  BasketballCourtViewComponent,
} from '@apex-team/client/feature/game-console';
import {
  Player,
  OpponentWithStats,
  ThreatLevel,
  getPositionFromSlot as sharedGetPositionFromSlot,
  getDefaultSlots,
  SOCCER_FORMATIONS,
  BASKETBALL_FORMATIONS,
  FormationPreset,
} from '@apex-team/shared/util/models';
import { AttendanceList, CoachingNotes } from '@apex-team/client/ui/attendance';

interface LineupSlot {
  slotIndex: number;
  positionName: string | null;
  playerId: string | null;
}

export interface VolleyballZoneMeta {
  zone: number;
  short: string;
  label: string;
  row: 'Front Row' | 'Back Row';
  isFrontRow: boolean;
  isServer: boolean;
}

const VOLLEYBALL_ZONES: Record<number, VolleyballZoneMeta> = {
  0: { zone: 1, short: 'Z1 · BR', label: 'Back Right', row: 'Back Row', isFrontRow: false, isServer: true },
  1: { zone: 2, short: 'Z2 · FR', label: 'Front Right', row: 'Front Row', isFrontRow: true, isServer: false },
  2: { zone: 3, short: 'Z3 · MF', label: 'Middle Front', row: 'Front Row', isFrontRow: true, isServer: false },
  3: { zone: 4, short: 'Z4 · LF', label: 'Left Front', row: 'Front Row', isFrontRow: true, isServer: false },
  4: { zone: 5, short: 'Z5 · BL', label: 'Back Left', row: 'Back Row', isFrontRow: false, isServer: false },
  5: { zone: 6, short: 'Z6 · BM', label: 'Back Middle', row: 'Back Row', isFrontRow: false, isServer: false },
};

const VOLLEYBALL_LIST_SLOT_ORDER = [0, 5, 4, 3, 2, 1]; // Back Right (Z1), Back Middle (Z6), Back Left (Z5), Front Left (Z4), Front Middle (Z3), Front Right (Z2)

const VOLLEYBALL_SETTER_ROTATION_MAP: Record<number, number> = {
  0: 1, // Z1 -> Rotation 1
  5: 2, // Z6 -> Rotation 2
  4: 3, // Z5 -> Rotation 3
  3: 4, // Z4 -> Rotation 4
  2: 5, // Z3 -> Rotation 5
  1: 6, // Z2 -> Rotation 6
};

function getPositionFromSlot(slot: number, sportName?: string, positionTypes?: string[]): string {
  if (sportName === 'Volleyball') {
    if (slot === 99) return 'Libero';
    const defaults = [
      'Setter',          // Slot 0 / Zone 1 (Back Right · Server)
      'Outside Hitter',  // Slot 1 / Zone 2 (Front Right)
      'Middle Blocker',  // Slot 2 / Zone 3 (Middle Front)
      'Opposite Hitter', // Slot 3 / Zone 4 (Left Front)
      'Outside Hitter',  // Slot 4 / Zone 5 (Back Left)
      'Middle Blocker',  // Slot 5 / Zone 6 (Back Middle)
    ];
    return defaults[slot] || 'Outside Hitter';
  }
  return sharedGetPositionFromSlot(slot, sportName);
}

@Component({
  selector: 'app-lineup-editor',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    IonContent,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonBackButton,
    IonButton,
    IonList,
    IonItem,
    IonLabel,
    IonSelect,
    IonSelectOption,
    IonSpinner,
    IonText,
    IonListHeader,
    IonNote,
    IonBadge,
    IonSegment,
    IonSegmentButton,
    IonIcon,
    IonToast,
    SoccerPitchViewComponent,
    VolleyballCourtViewComponent,
    BasketballCourtViewComponent,
    AttendanceList,
    CoachingNotes,
  ],
  templateUrl: './lineup-editor.html',
  styleUrl: './lineup-editor.scss',
})
export class LineupEditor implements OnInit, OnDestroy {
  @Input() set id(val: string) {
    this._teamId.set(val);
  }

  private _teamId = signal<string | null>(null);
  private _eventId = signal<string | null>(null);

  public get teamId(): string {
    return this._teamId() ?? '';
  }

  @Input() set eventId(val: string) {
    this._eventId.set(val);
  }

  public get eventId(): string {
    return this._eventId() ?? '';
  }

  private readonly eventsService = inject(EventsService);
  private readonly playersService = inject(PlayersService);
  private readonly attendanceService = inject(AttendanceService);
  private readonly teamService = inject(TeamService);
  private readonly opponentsService = inject(OpponentsService);
  private readonly router = inject(Router);
  private readonly alertCtrl = inject(AlertController);
  private readonly socketService = inject(SocketService);

  private initialSlotsSignature = signal<string | null>(null);
  private currentJoinedEventId: string | null = null;

  private getSlotsSignature(slots: LineupSlot[]): string {
    return JSON.stringify(
      slots
        .map((s) => ({
          slotIndex: s.slotIndex,
          playerId: s.playerId,
          positionName: s.positionName,
        }))
        .sort((a, b) => a.slotIndex - b.slotIndex)
    );
  }

  public readonly isDirty = computed(() => {
    const initial = this.initialSlotsSignature();
    if (!initial) return false;
    return this.getSlotsSignature(this.slots()) !== initial;
  });

  protected event = signal<EventEntity | null>(null);
  protected team = signal<any | null>(null);
  protected players = signal<PlayerEntity[]>([]);
  protected availableGuestPlayers = signal<PlayerEntity[]>([]);
  protected attendance = signal<AttendanceRecord[]>([]);
  protected slots = signal<LineupSlot[]>([]);
  protected opponentDossier = signal<OpponentWithStats | null>(null);
  protected showOpponentIntel = signal(false);
  protected isLoading = signal(true);
  protected isSaving = signal(false);
  protected errorMessage = signal<string | null>(null);
  protected viewMode = signal<'list' | 'pitch' | 'attendance' | 'notes'>('list');
  protected selectedPlayerId = signal<string | null>(null);
  protected selectedSlotIndex = signal<number | null>(null);
  protected toastMessage = signal<string | null>(null);

  protected isPitchPlayerSelected = computed(() => {
    const sel = this.selectedPlayerId();
    if (!sel) return false;
    return this.slots().some((s) => s.playerId === sel);
  });

  protected moveSelectedPitchPlayerToBench(): void {
    const sel = this.selectedPlayerId();
    if (!sel) return;
    this.slots.update((prev) =>
      prev.map((s) => (s.playerId === sel ? { ...s, playerId: null } : s))
    );
    this.selectedPlayerId.set(null);
    this.selectedSlotIndex.set(null);
  }

  protected liberoId = computed(() => {
    const liberoSlot = this.slots().find((s) => s.slotIndex === 99);
    return liberoSlot?.playerId || null;
  });
  protected liberoDesignation = computed(() => {
    const lId = this.liberoId();
    if (!lId) return null;
    return { liberoId: lId, replacedId: '' };
  });

  protected toggleOpponentIntel(): void {
    this.showOpponentIntel.update((v) => !v);
  }

  protected getThreatBadgeClass(threatLevel?: ThreatLevel | null): string {
    switch (threatLevel) {
      case 'critical':
        return 'bg-red-500/20 text-red-400 border border-red-500/30';
      case 'high':
        return 'bg-orange-500/20 text-orange-400 border border-orange-500/30';
      case 'medium':
        return 'bg-amber-500/20 text-amber-400 border border-amber-500/30';
      case 'low':
        return 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30';
      default:
        return 'bg-slate-500/20 text-slate-400 border border-slate-500/30';
    }
  }

  protected setLiberoId(playerId: string | null): void {
    this.slots.update((prev) => {
      const exists = prev.some((s) => s.slotIndex === 99);
      if (exists) {
        return prev.map((s) => {
          if (s.slotIndex === 99) {
            return { ...s, playerId };
          }
          return s;
        });
      } else {
        return [...prev, { slotIndex: 99, positionName: 'Libero', playerId }];
      }
    });
  }

  protected setViewMode(mode: any): void {
    this.viewMode.set(mode);
  }

  protected sportName = computed(() => this.team()?.sport?.name ?? null);

  protected positionOptions = computed(() => {
    const teamObj = this.team();
    if (teamObj?.sport?.name === 'Volleyball') {
      return teamObj.sport.positionTypes || ['Setter', 'Outside Hitter', 'Opposite Hitter', 'Middle Blocker', 'Libero', 'Defensive Specialist'];
    }
    if (teamObj?.sport?.name === 'Basketball') {
      return ['PG', 'SG', 'SF', 'PF', 'C'];
    }
    if (teamObj?.sport?.positionTypes && Array.isArray(teamObj.sport.positionTypes) && teamObj.sport.positionTypes.length > 0) {
      return teamObj.sport.positionTypes;
    }
    return ['GK', 'DEF', 'MID', 'FWD'];
  });

  protected basketballFormation = signal<string>('Standard (PG, SG, SF, PF, C)');

  protected availableFormations = computed<FormationPreset[]>(() => {
    const sportName = this.sportName();
    if (sportName === 'Volleyball') return [];
    if (sportName === 'Basketball') return BASKETBALL_FORMATIONS;
    const ev = this.event();
    const fieldCount = ev?.playersOnField || 11;
    return SOCCER_FORMATIONS[fieldCount] || [];
  });

  protected currentFormation = computed<string | null>(() => {
    const sportName = this.sportName();
    if (sportName === 'Volleyball') return null;
    if (sportName === 'Basketball') return this.basketballFormation();
    const forms = this.availableFormations();
    if (forms.length === 0) return null;

    const currentSlots = this.slots()
      .filter((s) => s.slotIndex !== 99)
      .map((s) => s.slotIndex)
      .sort((a, b) => a - b);

    const match = forms.find((f) => {
      const sortedPreset = [...f.slots].sort((a, b) => a - b);
      return (
        sortedPreset.length === currentSlots.length &&
        sortedPreset.every((slot, i) => slot === currentSlots[i])
      );
    });

    return match ? match.name : 'Custom';
  });

  protected applyFormationPreset(presetName: string): void {
    const sportName = this.team()?.sport?.name;
    if (sportName === 'Basketball') {
      this.basketballFormation.set(presetName);
      return;
    }

    const forms = this.availableFormations();
    const preset = forms.find((f) => f.name === presetName);
    if (!preset) return;

    const positionTypes = this.team()?.sport?.positionTypes || [];

    this.slots.update((prev) => {
      const currentStarters = prev.filter((s) => s.slotIndex !== 99);
      const liberoSlot = prev.find((s) => s.slotIndex === 99);

      // Collect existing players currently assigned to starting slots
      const assignedPlayers = currentStarters
        .filter((s) => s.playerId !== null)
        .map((s) => ({
          playerId: s.playerId!,
          currentSlot: s.slotIndex,
          pos: s.positionName || getPositionFromSlot(s.slotIndex, sportName, positionTypes),
        }));

      const newSlots: LineupSlot[] = [];
      const remainingTargetSlots = [...preset.slots];
      const usedPlayerIds = new Set<string>();

      // 1. Keep players whose current slot already matches one of the target preset slots
      for (const p of assignedPlayers) {
        const targetIdx = remainingTargetSlots.indexOf(p.currentSlot);
        if (targetIdx !== -1) {
          const slot = remainingTargetSlots.splice(targetIdx, 1)[0];
          usedPlayerIds.add(p.playerId);
          newSlots.push({
            slotIndex: slot,
            positionName: getPositionFromSlot(slot, sportName, positionTypes),
            playerId: p.playerId,
          });
        }
      }

      // 2. Map remaining assigned players to compatible slots by role (GK, DEF, MID, FWD)
      const remainingPlayers = assignedPlayers.filter((p) => !usedPlayerIds.has(p.playerId));
      for (const p of remainingPlayers) {
        const role = p.pos;
        const matchingSlotIdx = remainingTargetSlots.findIndex((s) => {
          const sPos = getPositionFromSlot(s, sportName, positionTypes);
          return sPos === role;
        });

        if (matchingSlotIdx !== -1) {
          const slot = remainingTargetSlots.splice(matchingSlotIdx, 1)[0];
          usedPlayerIds.add(p.playerId);
          newSlots.push({
            slotIndex: slot,
            positionName: getPositionFromSlot(slot, sportName, positionTypes),
            playerId: p.playerId,
          });
        }
      }

      // 3. For any remaining players that couldn't match their exact role, place in any leftover slot
      for (const p of assignedPlayers.filter((p) => !usedPlayerIds.has(p.playerId))) {
        if (remainingTargetSlots.length > 0) {
          const slot = remainingTargetSlots.shift()!;
          usedPlayerIds.add(p.playerId);
          newSlots.push({
            slotIndex: slot,
            positionName: getPositionFromSlot(slot, sportName, positionTypes),
            playerId: p.playerId,
          });
        }
      }

      // 4. Fill remaining empty slots in preset
      for (const slot of remainingTargetSlots) {
        newSlots.push({
          slotIndex: slot,
          positionName: getPositionFromSlot(slot, sportName, positionTypes),
          playerId: null,
        });
      }

      // Sort slots by slotIndex
      newSlots.sort((a, b) => a.slotIndex - b.slotIndex);

      if (liberoSlot) {
        newSlots.push(liberoSlot);
      }

      return newSlots;
    });
  }

  protected assignedPlayerIds = computed(() => {
    return new Set(
      this.slots()
        .map((s) => s.playerId)
        .filter((id): id is string => !!id)
    );
  });

  protected absentPlayerIds = computed(() => {
    return new Set(
      this.attendance()
        .filter((a) => a.status === 'absent')
        .map((a) => a.playerId)
    );
  });

  protected benchPlayers = computed(() => {
    const assigned = this.assignedPlayerIds();
    const absent = this.absentPlayerIds();
    return this.players().filter((p) => !assigned.has(p.id) && !absent.has(p.id) && p.isActive !== false);
  });

  protected eligibleLiberos = computed(() => {
    const startingIds = new Set(
      this.slots()
        .filter((s) => s.slotIndex !== 99 && !!s.playerId)
        .map((s) => s.playerId!)
    );
    const absent = this.absentPlayerIds();
    return this.players().filter((p) => !startingIds.has(p.id) && !absent.has(p.id) && p.isActive !== false);
  });

  protected pitchPlayers = computed(() => {
    const players = this.players();
    return this.slots()
      .filter((s) => !!s.playerId)
      .map((s) => {
        const p = players.find((p) => p.id === s.playerId);
        if (!p) return null;
        return {
          ...p,
          slotIndex: s.slotIndex,
          preferredPosition: s.positionName || undefined,
        } as Player & { slotIndex: number };
      })
      .filter((p): p is Player & { slotIndex: number } => p !== null);
  });

  protected volleyballCourtSlots = computed(() => {
    return this.slots()
      .filter((s) => s.slotIndex !== 99)
      .sort((a, b) => a.slotIndex - b.slotIndex);
  });

  protected volleyballListSlots = computed(() => {
    const orderIndex = new Map(VOLLEYBALL_LIST_SLOT_ORDER.map((slotIdx, idx) => [slotIdx, idx]));
    return this.slots()
      .filter((s) => s.slotIndex !== 99)
      .sort((a, b) => (orderIndex.get(a.slotIndex) ?? a.slotIndex) - (orderIndex.get(b.slotIndex) ?? b.slotIndex));
  });

  protected volleyballCourtPlayers = computed(() => {
    return this.pitchPlayers().filter((p) => p.slotIndex !== 99);
  });

  protected volleyballRotationLabel = computed<string | null>(() => {
    if (this.sportName() !== 'Volleyball') return null;
    const setterSlots = this.volleyballCourtSlots().filter(
      (s) => !!s.playerId && (s.positionName || '').trim().toLowerCase() === 'setter'
    );
    if (setterSlots.length === 1) {
      const slot = setterSlots[0];
      const rotNum = VOLLEYBALL_SETTER_ROTATION_MAP[slot.slotIndex];
      const zoneNum = slot.slotIndex + 1;
      return rotNum ? `R${rotNum} · Setter Z${zoneNum}` : null;
    }
    if (setterSlots.length === 2) {
      const zones = setterSlots.map((s) => `Z${s.slotIndex + 1}`).join(' & ');
      return `6-2 · Setters ${zones}`;
    }
    return null;
  });

  protected hasEmptyVolleyballSlots = computed(() => {
    if (this.sportName() !== 'Volleyball') return false;
    return this.volleyballCourtSlots().some((s) => !s.playerId);
  });

  protected selectedVolleyballCourtSlot = computed(() => {
    if (this.sportName() !== 'Volleyball') return null;
    const selId = this.selectedPlayerId();
    if (!selId) return null;
    const slots = this.slots();
    const slotIndexInArray = slots.findIndex((s) => s.slotIndex !== 99 && s.playerId === selId);
    if (slotIndexInArray === -1) return null;
    const slot = slots[slotIndexInArray];
    const player = this.players().find((p) => p.id === selId) || null;
    if (!player) return null;
    return {
      slotIndexInArray,
      slot,
      player,
      zone: this.getVolleyballZone(slot.slotIndex),
    };
  });

  protected getVolleyballZone(slotIndex: number): VolleyballZoneMeta {
    return (
      VOLLEYBALL_ZONES[slotIndex] || {
        zone: slotIndex + 1,
        short: `Z${slotIndex + 1}`,
        label: `Zone ${slotIndex + 1}`,
        row: 'Front Row',
        isFrontRow: true,
        isServer: false,
      }
    );
  }

  protected formatPlayerOptionLabel(player: PlayerEntity): string {
    const num = player.jerseyNumber !== null && player.jerseyNumber !== undefined ? `#${player.jerseyNumber} ` : '';
    const name = formatPlayerFullName(player);
    const prefs = parsePreferredPositions(player.preferredPosition);
    return prefs.length > 0 ? `${num}${name} (${prefs.join(', ')})` : `${num}${name}`;
  }

  protected formatPlayerDisplayName(player: PlayerEntity): string {
    return formatPlayerFullName(player);
  }

  protected resolveVolleyballPositionForPlayer(playerId: string, fallbackPosition: string | null): string {
    const player = this.players().find((p) => p.id === playerId);
    const options = this.positionOptions();
    const matchOption = (pos: string): string => {
      const found = options.find((opt: string) => opt.toLowerCase() === pos.toLowerCase());
      return found || pos;
    };

    const prefs = parsePreferredPositions(player?.preferredPosition);
    const courtPrefs = prefs.filter((p) => p.toLowerCase() !== 'libero');

    if (courtPrefs.length > 0) {
      if (fallbackPosition && courtPrefs.some((p) => p.toLowerCase() === fallbackPosition.toLowerCase())) {
        return matchOption(fallbackPosition);
      }
      return matchOption(courtPrefs[0]);
    }

    return fallbackPosition || 'Outside Hitter';
  }

  protected autoFillVolleyballLineup(): void {
    if (this.sportName() !== 'Volleyball') return;

    const absent = this.absentPlayerIds();
    const activeRoster = this.players().filter((p) => !absent.has(p.id) && p.isActive !== false);
    if (activeRoster.length === 0) {
      this.toastMessage.set('No available players to auto-fill.');
      return;
    }

    let filledCount = 0;

    this.slots.update((prev) => {
      const next = prev.map((s) => ({ ...s }));
      const usedIds = new Set(next.map((s) => s.playerId).filter((id): id is string => !!id));

      const takeByPosition = (targetPosition: string): PlayerEntity | undefined => {
        const candidate = activeRoster.find(
          (p) => !usedIds.has(p.id) && hasPreferredPosition(p.preferredPosition, targetPosition)
        );
        if (candidate) {
          usedIds.add(candidate.id);
        }
        return candidate;
      };

      // 1. Fill Libero (slot 99) if empty and a Libero is on the roster
      const liberoSlot = next.find((s) => s.slotIndex === 99);
      if (liberoSlot && !liberoSlot.playerId) {
        const libero = takeByPosition('Libero');
        if (libero) {
          liberoSlot.playerId = libero.id;
          liberoSlot.positionName = 'Libero';
          filledCount++;
        }
      }

      // 2. Fill empty court slots (Z1..Z6) matching standard 5-1 rotation 1 defaults
      const standardRoles: Record<number, string> = {
        0: 'Setter',
        1: 'Outside Hitter',
        2: 'Middle Blocker',
        3: 'Opposite Hitter',
        4: 'Outside Hitter',
        5: 'Middle Blocker',
      };

      const courtSlots = next
        .filter((s) => s.slotIndex !== 99)
        .sort((a, b) => a.slotIndex - b.slotIndex);

      for (const slot of courtSlots) {
        if (slot.playerId) continue;
        const desiredRole = standardRoles[slot.slotIndex] || slot.positionName || 'Outside Hitter';
        const matched = takeByPosition(desiredRole);
        if (matched) {
          slot.playerId = matched.id;
          slot.positionName = desiredRole;
          filledCount++;
        }
      }

      // 3. Fill any still-empty court slots with remaining available non-Libero players
      for (const slot of courtSlots) {
        if (slot.playerId) continue;
        const remaining = activeRoster.find((p) => !usedIds.has(p.id));
        if (!remaining) break;
        usedIds.add(remaining.id);
        slot.playerId = remaining.id;
        slot.positionName = this.resolveVolleyballPositionForPlayer(remaining.id, slot.positionName);
        filledCount++;
      }

      return next;
    });

    if (filledCount > 0) {
      this.toastMessage.set(`Auto-filled ${filledCount} spot${filledCount === 1 ? '' : 's'} into standard 5-1 rotation.`);
    } else {
      this.toastMessage.set('All spots are already filled or no additional players available.');
    }
  }

  protected isCreatingDossier = signal(false);

  protected async createOpponentDossier(): Promise<void> {
    const ev = this.event();
    const tId = this.teamId;
    if (!ev || !ev.opponent || !tId) return;

    this.isCreatingDossier.set(true);
    try {
      const opp = await firstValueFrom(
        this.opponentsService.findOrCreateOpponent(tId, {
          name: ev.opponent,
          eventId: ev.id,
        })
      );
      this.opponentDossier.set(opp);
      this.showOpponentIntel.set(true);
      if (ev) {
        this.event.set({ ...ev, opponentId: opp.id });
      }

      const alert = await this.alertCtrl.create({
        header: `Dossier Created: ${opp.name}`,
        message: 'Opponent dossier created! Would you like to view/edit the full dossier now, or stay on the lineup editor?',
        buttons: [
          {
            text: 'Stay on Lineup',
            role: 'cancel',
          },
          {
            text: 'Open Dossier',
            handler: () => {
              void this.router.navigate(['/teams', tId, 'opponents', opp.id]);
            },
          },
        ],
      });
      await alert.present();
    } catch (err) {
      console.error('Failed to create opponent dossier', err);
      this.toastMessage.set('Failed to create opponent dossier');
    } finally {
      this.isCreatingDossier.set(false);
    }
  }

  constructor() {
    addIcons({
      settingsOutline,
      refreshOutline,
      shieldOutline,
      warningOutline,
      trashOutline,
      sparklesOutline,
      closeOutline,
      swapHorizontalOutline,
    });
    // Load data whenever teamId or eventId changes
    effect(() => {
      const tId = this._teamId();
      const eId = this._eventId();
      if (tId && eId) {
        untracked(() => {
          if (this.currentJoinedEventId !== eId) {
            if (this.currentJoinedEventId) {
              this.socketService.leaveEvent(this.currentJoinedEventId);
            }
            this.currentJoinedEventId = eId;
            this.socketService.joinEvent(eId);
          }
          void this.loadData(tId, eId);
        });
      }
    });
  }

  ngOnInit(): void {
    this.socketService.onEvent('lineupUpdated', (data: any) => {
      if (data?.eventId && data.eventId === this._eventId()) {
        if (!this.isDirty()) {
          const tId = this._teamId();
          const eId = this._eventId();
          if (tId && eId) {
            void this.loadData(tId, eId, true);
          }
        } else {
          this.toastMessage.set('The lineup was updated on another device.');
        }
      }
    });
  }

  ngOnDestroy(): void {
    if (this.currentJoinedEventId) {
      this.socketService.offEvent('lineupUpdated');
      this.socketService.leaveEvent(this.currentJoinedEventId);
      this.currentJoinedEventId = null;
    }
  }

  protected retry(): void {
    const tId = this._teamId();
    const eId = this._eventId();
    if (tId && eId) {
      void this.loadData(tId, eId, true);
    }
  }

  public async loadData(teamId: string, eventId: string, _force = false): Promise<void> {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    try {
      const event = await firstValueFrom(this.eventsService.getEvent(teamId, eventId));
      const playersReq = event.seasonId 
        ? this.playersService.getPlayersForSeason(teamId, event.seasonId) 
        : this.playersService.getPlayers(teamId);

      const [players, lineup, attendance, team, gameEvents] = await Promise.all([
        firstValueFrom(playersReq),
        firstValueFrom(this.eventsService.getLineup(teamId, eventId)),
        firstValueFrom(this.attendanceService.getAttendance(teamId, eventId)),
        this.teamService.getTeam(teamId),
        firstValueFrom(this.eventsService.getGameEvents(teamId, eventId)),
      ]);

      this.event.set(event);
      this.attendance.set(attendance);
      this.team.set(team);

      // Load Opponent Dossier if available
      if (event.opponentId) {
        try {
          const opp = await firstValueFrom(this.opponentsService.getOpponent(teamId, event.opponentId));
          this.opponentDossier.set(opp);
        } catch (e) {
          console.warn('Failed to load opponent dossier', e);
        }
      } else if (event.opponent) {
        try {
          const opps = await firstValueFrom(this.opponentsService.getOpponents(teamId, event.opponent.trim()));
          const found = opps.find((o) => o.name.toLowerCase() === event.opponent!.trim().toLowerCase());
          if (found) {
            const opp = await firstValueFrom(this.opponentsService.getOpponent(teamId, found.id));
            this.opponentDossier.set(opp);
          }
        } catch (e) {
          console.warn('Failed to load opponent dossier', e);
        }
      }

      // Load available guest players from team, league, and season without auto-populating them into bench
      await this.loadAvailableGuests(teamId, event);

      // Only populate regular roster players and players who were already saved in THIS event's lineup
      const allPlayersMap = new Map<string, PlayerEntity>();
      players.forEach((p) => allPlayersMap.set(p.id, p));
      lineup.forEach((entry) => {
        if (entry.player && !allPlayersMap.has(entry.player.id)) {
          if (entry.player.isActive === false && entry.status !== 'starting') {
            return;
          }
          allPlayersMap.set(entry.player.id, {
            ...entry.player,
            teamId,
          } as any);
        }
      });
      this.players.set(Array.from(allPlayersMap.values()));

      // Extract libero designation if it exists
      const liberoEvent = gameEvents
        .filter((e: any) => e.eventType === 'SUB' && e.payload?.isLiberoDesignation === true)
        .pop();
      const liberoEntry = lineup.find((e) => e.slotIndex === 99);
      const initialLiberoId = liberoEntry?.playerId || (liberoEvent ? (liberoEvent.payload.inPlayerId as string) : null);

      const sportName = team?.sport?.name;
      const positionTypes = team?.sport?.positionTypes || [];
      const fieldCount = event.playersOnField || (sportName === 'Basketball' ? 5 : sportName === 'Volleyball' ? 6 : 11);
      const defaultSlots = getDefaultSlots(fieldCount, sportName);

      // Filter out absent player IDs
      const absent = new Set(attendance.filter((a) => a.status === 'absent').map((a) => a.playerId));

      // Separate starters from lineup (excluding volleyball libero slot 99)
      const startingLineup = lineup.filter(
        (e) => e.status === 'starting' && e.slotIndex !== 99
      );

      const newSlots: LineupSlot[] = [];
      const usedSlotIndices = new Set<number>();
      const unassignedEntries: typeof startingLineup = [];

      // 1. First add slots for starting entries that already have a valid slotIndex (preserving custom formations)
      for (const entry of startingLineup) {
        if (newSlots.length >= fieldCount) break;
        if (entry.slotIndex !== null && entry.slotIndex !== undefined && !usedSlotIndices.has(entry.slotIndex)) {
          usedSlotIndices.add(entry.slotIndex);
          const isAbsent = absent.has(entry.playerId);
          newSlots.push({
            slotIndex: entry.slotIndex,
            positionName: entry.positionName || getPositionFromSlot(entry.slotIndex, sportName, positionTypes),
            playerId: isAbsent ? null : entry.playerId,
          });
        } else if (!absent.has(entry.playerId)) {
          unassignedEntries.push(entry);
        }
      }

      // 2. If total on-field slots < fieldCount, add empty slots from defaultSlots that haven't been used yet
      for (const defSlot of defaultSlots) {
        if (newSlots.length >= fieldCount) break;
        if (!usedSlotIndices.has(defSlot)) {
          usedSlotIndices.add(defSlot);
          newSlots.push({
            slotIndex: defSlot,
            positionName: getPositionFromSlot(defSlot, sportName, positionTypes),
            playerId: null,
          });
        }
      }

      // 3. If still below fieldCount, fill in any remaining valid slot indices
      let candidateSlot = 0;
      const maxCandidate = sportName === 'Basketball' ? 4 : sportName === 'Volleyball' ? 5 : 21;
      while (newSlots.length < fieldCount && candidateSlot <= maxCandidate) {
        if (!usedSlotIndices.has(candidateSlot)) {
          usedSlotIndices.add(candidateSlot);
          newSlots.push({
            slotIndex: candidateSlot,
            positionName: getPositionFromSlot(candidateSlot, sportName, positionTypes),
            playerId: null,
          });
        }
        candidateSlot++;
      }

      // 4. Fill unassigned starting players into empty slots
      for (const entry of unassignedEntries) {
        const emptySlot = newSlots.find((s) => s.playerId === null);
        if (emptySlot) {
          emptySlot.playerId = entry.playerId;
          if (entry.positionName) {
            emptySlot.positionName = entry.positionName;
          }
        }
      }

      // Sort slots by slotIndex for consistent visual order in list view
      newSlots.sort((a, b) => a.slotIndex - b.slotIndex);

      if (sportName === 'Volleyball') {
        newSlots.push({
          slotIndex: 99,
          positionName: 'Libero',
          playerId: initialLiberoId,
        });
      }

      this.slots.set(newSlots);
      this.initialSlotsSignature.set(this.getSlotsSignature(newSlots));
    } catch (err) {
      console.error('Failed to load lineup data', err);
      this.errorMessage.set('Failed to load data. Please try again.');
    } finally {
      this.isLoading.set(false);
    }
  }

  protected onAttendanceChanged(): void {
    const tId = this.teamId;
    const eId = this.eventId;
    if (tId && eId) {
      void this.loadData(tId, eId, true);
    }
  }

  protected availablePlayers(currentSlotIndex: number): PlayerEntity[] {
    const currentSlotPlayerId = this.slots().find(s => s.slotIndex === currentSlotIndex)?.playerId;
    const otherAssignedIds = new Set(
      this.slots()
        .filter((s) => s.slotIndex !== currentSlotIndex)
        .map((s) => s.playerId)
        .filter((id): id is string => !!id)
    );
    const absent = this.absentPlayerIds();
    return this.players().filter((p) => !otherAssignedIds.has(p.id) && !absent.has(p.id) && (p.isActive !== false || p.id === currentSlotPlayerId));
  }

  protected updateSlotBySlotIndex(
    slotIndex: number,
    field: keyof LineupSlot,
    value: any
  ): void {
    const idx = this.slots().findIndex((s) => s.slotIndex === slotIndex);
    if (idx !== -1) {
      this.updateSlot(idx, field, value);
    }
  }

  protected updateSlot(
    index: number,
    field: keyof LineupSlot,
    value: any
  ): void {
    this.slots.update((current) => {
      const next = [...current];
      next[index] = { ...next[index], [field]: value };

      if (field === 'playerId' && value && this.sportName() === 'Volleyball' && next[index].slotIndex !== 99) {
        next[index].positionName = this.resolveVolleyballPositionForPlayer(value, next[index].positionName);
      }

      if (field === 'positionName' && this.sportName() === 'Soccer') {
        const pos = value as string;
        const currentSlotIndex = next[index].slotIndex;
        const sportName = this.team()?.sport?.name;
        const currentPos = getPositionFromSlot(currentSlotIndex, sportName);

        if (currentPos !== pos) {
          let candidateSlots: number[] = [];
          if (pos === 'GK') candidateSlots = [0];
          else if (pos === 'DEF') candidateSlots = [2, 3, 4, 1, 5];
          else if (pos === 'MID') {
            const ev = this.event();
            const fieldCount = ev?.playersOnField || 11;
            candidateSlots = fieldCount === 9
              ? [18, 21, 7, 9, 8, 16, 17, 19, 20, 6, 10]
              : [7, 8, 9, 6, 10, 18, 21, 16, 17, 19, 20];
          }
          else if (pos === 'FWD') candidateSlots = [13, 12, 14, 11, 15];

          const occupied = new Set(next.map((s, i) => i !== index ? s.slotIndex : -1));
          const newSlot = candidateSlots.find((s) => !occupied.has(s));
          if (newSlot !== undefined) {
            next[index].slotIndex = newSlot;
          }
        }
      }

      return next;
    });
  }

  protected handlePitchPlayerSelected(data: { player: Player; event: Event }): void {
    const { player } = data;
    const activeSlot = this.selectedSlotIndex();
    if (activeSlot !== null) {
      this.assignPlayerToSlot(player.id, activeSlot);
      this.selectedSlotIndex.set(null);
      this.selectedPlayerId.set(null);
      return;
    }

    this.selectedSlotIndex.set(null);
    const currentSelection = this.selectedPlayerId();

    if (!currentSelection) {
      this.selectedPlayerId.set(player.id);
      return;
    }

    if (currentSelection === player.id) {
      this.selectedPlayerId.set(null);
      return;
    }

    // If another player selected, swap slots
    const slots = this.slots();
    const slotAIndex = slots.findIndex(s => s.playerId === currentSelection);
    const slotBIndex = slots.findIndex(s => s.playerId === player.id);

    if (slotAIndex !== -1 && slotBIndex !== -1) {
      if (this.sportName() === 'Volleyball') {
        // In Volleyball, a player's role/position travels WITH the player across zones
        this.slots.update((prev) => {
          const next = prev.map((s) => ({ ...s }));
          const slotA = next[slotAIndex];
          const slotB = next[slotBIndex];
          const tempPlayerId = slotA.playerId;
          const tempPos = slotA.positionName;
          slotA.playerId = slotB.playerId;
          slotB.playerId = tempPlayerId;
          if (slotA.slotIndex !== 99 && slotB.slotIndex !== 99) {
            slotA.positionName = slotB.positionName;
            slotB.positionName = tempPos;
          }
          return next;
        });
      } else {
        const slotAId = slots[slotAIndex].playerId;
        const slotBId = slots[slotBIndex].playerId;

        this.updateSlot(slotAIndex, 'playerId', slotBId);
        this.updateSlot(slotBIndex, 'playerId', slotAId);
      }
    } else if (slotAIndex === -1 && slotBIndex !== -1) {
      // currentSelection is on the bench, clicked player is on the field
      this.updateSlot(slotBIndex, 'playerId', currentSelection);
    } else if (slotBIndex === -1 && slotAIndex !== -1) {
      // player.id is on the bench, currentSelection is on the field
      this.updateSlot(slotAIndex, 'playerId', player.id);
    }

    this.selectedPlayerId.set(null);
  }

  protected assignPlayerToSlot(playerId: string, targetSlotIndex: number): void {
    if (targetSlotIndex === 99) {
      const isStarting = this.slots().some(s => s.slotIndex !== 99 && s.playerId === playerId);
      if (isStarting) return;
    }

    const sportName = this.team()?.sport?.name;
    const isVolleyball = sportName === 'Volleyball';
    const positionTypes = this.team()?.sport?.positionTypes || [];
    const newPositionName = getPositionFromSlot(targetSlotIndex, sportName, positionTypes);

    const ev = this.event();
    const fieldCount = ev?.playersOnField || (sportName === 'Basketball' ? 5 : isVolleyball ? 6 : 11);

    this.slots.update((prev) => {
      const next = prev.map((s) => ({ ...s }));
      const existingSlotIndex = next.findIndex((s) => s.playerId === playerId);

      if (existingSlotIndex !== -1) {
        // Selected player is ALREADY on the pitch/court: moving to targetSlotIndex
        const targetSlot = next.find((s) => s.slotIndex === targetSlotIndex);
        if (targetSlot) {
          if (targetSlot.playerId === null) {
            const movedPos = next[existingSlotIndex].positionName;
            targetSlot.playerId = playerId;
            targetSlot.positionName = isVolleyball && targetSlotIndex !== 99
              ? (movedPos || this.resolveVolleyballPositionForPlayer(playerId, targetSlot.positionName))
              : newPositionName;
            next[existingSlotIndex].playerId = null;
          } else {
            // Swap players between the two starting slots
            const tempPlayerId = targetSlot.playerId;
            const tempPos = targetSlot.positionName;
            targetSlot.playerId = playerId;
            next[existingSlotIndex].playerId = tempPlayerId;
            if (isVolleyball && targetSlot.slotIndex !== 99 && next[existingSlotIndex].slotIndex !== 99) {
              targetSlot.positionName = next[existingSlotIndex].positionName;
              next[existingSlotIndex].positionName = tempPos;
            }
          }
        } else {
          // No slot with targetSlotIndex exists yet. Reassign existing slot to targetSlotIndex and position.
          next[existingSlotIndex].slotIndex = targetSlotIndex;
          if (!isVolleyball) {
            next[existingSlotIndex].positionName = newPositionName;
          }
        }
      } else {
        // Selected player is ON THE BENCH: adding to targetSlotIndex
        const surface = (this.sportName() === 'Volleyball' || this.sportName() === 'Basketball') ? 'court' : 'field';
        const targetSlot = next.find((s) => s.slotIndex === targetSlotIndex);
        if (targetSlot) {
          if (!targetSlot.playerId && targetSlotIndex !== 99) {
            const currentStartersCount = next.filter((s) => s.slotIndex !== 99 && !!s.playerId).length;
            if (currentStartersCount >= fieldCount) {
              this.toastMessage.set(`All ${fieldCount} spots on the ${surface} are filled.`);
              return prev;
            }
          }
          targetSlot.playerId = playerId;
          targetSlot.positionName = isVolleyball
            ? (targetSlotIndex === 99 ? 'Libero' : this.resolveVolleyballPositionForPlayer(playerId, targetSlot.positionName))
            : newPositionName;
        } else {
          if (targetSlotIndex !== 99) {
            const currentStartersCount = next.filter((s) => s.slotIndex !== 99 && !!s.playerId).length;
            if (currentStartersCount >= fieldCount) {
              this.toastMessage.set(`All ${fieldCount} spots on the ${surface} are filled.`);
              return prev;
            }
          }
          // Find an empty starting slot (playerId === null)
          const emptySlot = next.find((s) => s.playerId === null && s.slotIndex !== 99);
          if (emptySlot) {
            emptySlot.slotIndex = targetSlotIndex;
            emptySlot.positionName = isVolleyball
              ? this.resolveVolleyballPositionForPlayer(playerId, emptySlot.positionName)
              : newPositionName;
            emptySlot.playerId = playerId;
          } else {
            this.toastMessage.set(`All ${fieldCount} spots on the ${surface} are filled.`);
          }
        }
      }

      return next;
    });
  }

  protected async handlePitchEmptySlotSelected(targetSlotIndex: number): Promise<void> {
    const currentSelection = this.selectedPlayerId();

    if (currentSelection) {
      this.assignPlayerToSlot(currentSelection, targetSlotIndex);
      this.selectedPlayerId.set(null);
      this.selectedSlotIndex.set(null);
      return;
    }

    this.selectedSlotIndex.set(targetSlotIndex);

    const sportName = this.team()?.sport?.name;
    const positionTypes = this.team()?.sport?.positionTypes || [];
    const slotLabel = sportName === 'Volleyball'
      ? (targetSlotIndex === 99
          ? 'Libero'
          : `Zone ${this.getVolleyballZone(targetSlotIndex).zone} (${this.getVolleyballZone(targetSlotIndex).label})`)
      : getPositionFromSlot(targetSlotIndex, sportName, positionTypes);
    const bench = this.benchPlayers();

    if (bench.length === 0) {
      this.toastMessage.set(`No bench players available for ${slotLabel}`);
      return;
    }

    const alert = await this.alertCtrl.create({
      header: `Assign ${slotLabel}`,
      message: 'Choose a player from the bench:',
      buttons: [
        ...bench.map((p) => ({
          text: this.formatPlayerOptionLabel(p),
          handler: () => {
            this.assignPlayerToSlot(p.id, targetSlotIndex);
            this.selectedSlotIndex.set(null);
          },
        })),
        {
          text: 'Cancel',
          role: 'cancel',
          handler: () => {
            // Leave selectedSlotIndex active in case coach taps a bench card below
          },
        },
      ],
    });
    await alert.present();
  }

  protected rotateStartingLineup(): void {
    this.slots.update((prev) => {
      const next = prev.map(s => ({ ...s }));
      const courtSlots = next
        .filter((s) => s.slotIndex !== 99)
        .sort((a, b) => a.slotIndex - b.slotIndex);
      if (courtSlots.length !== 6) return prev;

      const tempPlayers = courtSlots.map((s) => s.playerId);
      const tempPositions = courtSlots.map((s) => s.positionName);

      courtSlots.forEach((slot, i) => {
        const sourceIndex = (i + 1) % 6;
        slot.playerId = tempPlayers[sourceIndex];
        slot.positionName = tempPositions[sourceIndex];
      });

      return next;
    });
  }

  protected handleBenchPlayerClick(player: PlayerEntity): void {
    const activeSlot = this.selectedSlotIndex();
    if (activeSlot !== null) {
      this.assignPlayerToSlot(player.id, activeSlot);
      this.selectedSlotIndex.set(null);
      this.selectedPlayerId.set(null);
      return;
    }

    const currentSelection = this.selectedPlayerId();
    if (currentSelection === player.id) {
      this.selectedPlayerId.set(null);
    } else if (currentSelection) {
      const slots = this.slots();
      const slotIndex = slots.findIndex(s => s.playerId === currentSelection);
      if (slotIndex !== -1) {
        // Pitch player was selected, clicked bench player to swap them in
        this.updateSlot(slotIndex, 'playerId', player.id);
        this.selectedPlayerId.set(null);
      } else {
        this.selectedPlayerId.set(player.id);
      }
    } else {
      this.selectedPlayerId.set(player.id);
    }
  }

  protected async onSave(goLive = false): Promise<void> {
    const eventId = this.eventId;
    const teamId = this.teamId;
    if (!eventId || !teamId) return;

    // If entering the live console and no changes were made, navigate directly without touching the database
    if (goLive && !this.isDirty()) {
      void this.router.navigate(['/teams', teamId, 'events', eventId, 'console']);
      return;
    }

    const ev = this.event();
    const sportName = this.team()?.sport?.name;
    const fieldCount = ev?.playersOnField || (sportName === 'Basketball' ? 5 : sportName === 'Volleyball' ? 6 : 11);

    const startingStarters = this.slots().filter((s) => s.slotIndex !== 99 && !!s.playerId);
    if (startingStarters.length > fieldCount) {
      const surface = (sportName === 'Volleyball' || sportName === 'Basketball') ? 'court' : 'field';
      this.errorMessage.set(`Cannot have more than ${fieldCount} starting players on the ${surface}.`);
      return;
    }

    this.isSaving.set(true);
    try {
      const dto: SaveLineupDto = {
        entries: [
          // Starters
          ...this.slots()
            .filter((s) => !!s.playerId)
            .map((s) => ({
              playerId: s.playerId!,
              positionName: s.positionName || undefined,
              slotIndex: s.slotIndex,
              status: s.slotIndex === 99 ? ('bench' as const) : ('starting' as const),
            })),
          // Bench
          ...this.benchPlayers().map((p) => ({
            playerId: p.id,
            status: 'bench' as const,
          })),
        ],
      };

      await firstValueFrom(this.eventsService.saveLineup(teamId, eventId, dto));
      this.initialSlotsSignature.set(this.getSlotsSignature(this.slots()));
      
      if (goLive) {
        void this.router.navigate(['/teams', teamId, 'events', eventId, 'console']);
      } else {
        this.toastMessage.set('Lineup saved successfully');
      }
    } catch (err) {
      console.error('Failed to save lineup', err);
      this.errorMessage.set('Failed to save lineup. Please try again.');
    } finally {
      this.isSaving.set(false);
    }
  }

  private async loadAvailableGuests(teamId: string, event: EventEntity | null): Promise<void> {
    if (!teamId) return;
    const guestPromises: Promise<PlayerEntity[]>[] = [
      firstValueFrom(this.playersService.getGuestPlayers(teamId)).catch(() => []),
    ];
    if (event?.leagueId) {
      guestPromises.push(
        firstValueFrom(this.playersService.getGuestPlayersForLeague(teamId, event.leagueId)).catch(() => [])
      );
    }
    if (event?.seasonId) {
      guestPromises.push(
        firstValueFrom(this.playersService.getGuestPlayersForSeason(teamId, event.seasonId)).catch(() => [])
      );
    }
    const guestResults = await Promise.all(guestPromises);
    const guestMap = new Map<string, PlayerEntity>();
    guestResults.flat().forEach((gp) => {
      if (gp && gp.isActive !== false) guestMap.set(gp.id, gp);
    });
    this.availableGuestPlayers.set(Array.from(guestMap.values()));
  }

  protected async addGuestPlayer(): Promise<void> {
    // Dynamically refresh available guests from team, league, and season to guarantee fresh options
    await this.loadAvailableGuests(this.teamId, this.event());

    const currentIds = new Set(this.players().map((p) => p.id));
    const selectableGuests = this.availableGuestPlayers().filter((g) => !currentIds.has(g.id));

    if (selectableGuests.length > 0) {
      const alert = await this.alertCtrl.create({
        header: 'Add Guest Player',
        message: 'Select an existing guest player or create a new one:',
        inputs: [
          ...selectableGuests.map((g, index) => ({
            type: 'radio' as const,
            label: `${formatPlayerFullName(g)} (#${g.jerseyNumber ?? '?'})`,
            value: g.id,
            checked: index === 0,
          })),
        ],
        buttons: [
          { text: 'Cancel', role: 'cancel' },
          {
            text: 'New Guest Player',
            handler: () => {
              void this.promptCreateNewGuestPlayer();
            },
          },
          {
            text: 'Add Selected',
            handler: (selectedId) => {
              if (!selectedId) return false;
              const chosen = selectableGuests.find((g) => g.id === selectedId);
              if (chosen) {
                this.players.update((prev) => [...prev, chosen]);
                this.toastMessage.set(`Guest player ${chosen.firstName} #${chosen.jerseyNumber} added to bench.`);
              }
              return true;
            },
          },
        ],
      });
      await alert.present();
    } else if (this.availableGuestPlayers().length > 0) {
      const alert = await this.alertCtrl.create({
        header: 'Add Guest Player',
        message: 'All existing guest players are already in this game. Would you like to create a new guest player?',
        buttons: [
          { text: 'Cancel', role: 'cancel' },
          {
            text: 'New Guest Player',
            handler: () => {
              void this.promptCreateNewGuestPlayer();
            },
          },
        ],
      });
      await alert.present();
    } else {
      await this.promptCreateNewGuestPlayer();
    }
  }

  protected async removeGuestPlayerFromLineup(player: PlayerEntity): Promise<void> {
    const alert = await this.alertCtrl.create({
      header: 'Remove Guest Player',
      message: `Remove guest player ${formatPlayerFullName(player)} (#${player.jerseyNumber ?? '?'}) completely from this game?`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Remove',
          role: 'destructive',
          handler: async () => {
            this.players.update((prev) => prev.filter((p) => p.id !== player.id));
            this.slots.update((prev) => prev.map((s) => (s.playerId === player.id ? { ...s, playerId: null } : s)));
            if (this.selectedPlayerId() === player.id) {
              this.selectedPlayerId.set(null);
            }
            if (this.teamId && this.eventId) {
              await firstValueFrom(
                this.attendanceService.removePlayerFromAttendance(this.teamId, this.eventId, player.id)
              ).catch(() => undefined);
              await this.onSave(false);
            }
            this.toastMessage.set(`Guest player ${player.firstName} removed from game.`);
          },
        },
      ],
    });
    await alert.present();
  }

  private async promptCreateNewGuestPlayer(): Promise<void> {
    const alert = await this.alertCtrl.create({
      header: 'Create New Guest Player',
      inputs: [
        { name: 'firstName', type: 'text', placeholder: 'First Name' },
        { name: 'lastName', type: 'text', placeholder: 'Last Name (optional)' },
        { name: 'jerseyNumber', type: 'number', placeholder: 'Jersey Number' }
      ],
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Add',
          handler: (data) => {
            if (!data.firstName?.trim() || !data.jerseyNumber) {
              return false;
            }
            void this.performAddGuestPlayer(data.firstName.trim(), (data.lastName || '').trim(), +data.jerseyNumber);
            return true;
          }
        }
      ]
    });
    await alert.present();
  }

  private async performAddGuestPlayer(firstName: string, lastName: string, jerseyNumber: number): Promise<void> {
    try {
      const guest = await firstValueFrom(
        this.playersService.addPlayer(this.teamId, {
          firstName,
          lastName,
          jerseyNumber,
          isGuest: true,
        })
      );

      // Add the new guest player to the local players list so they can be assigned
      this.players.update((prev) => [...prev, guest]);
      this.availableGuestPlayers.update((prev) => [...prev, guest]);

      this.toastMessage.set(`Guest player #${jerseyNumber} added to bench.`);
    } catch (err) {
      console.error('Failed to add guest player:', err);
      this.errorMessage.set('Failed to add guest player.');
    }
  }
}
