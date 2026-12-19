import { Component, inject, signal, effect, Input, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  IonContent,
  IonList,
  IonItem,
  IonLabel,
  IonBadge,
  IonItemSliding,
  IonItemOptions,
  IonItemOption,
  IonIcon,
  IonFab,
  IonFabButton,
  IonSpinner,
  IonText,
  IonSelect,
  IonSelectOption,
  IonButton,
  IonSegment,
  IonSegmentButton,
  ModalController,
  AlertController,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { 
  addOutline, 
  pencilOutline, 
  trashOutline, 
  statsChartOutline, 
  buildOutline, 
  peopleOutline, 
  personCircleOutline,
  checkmarkCircleOutline,
  pauseCircleOutline,
  refreshOutline,
  removeCircleOutline,
  flagOutline,
  gitMergeOutline,
} from 'ionicons/icons';
import { 
  AnalyticsService, 
  ParticipationStats, 
  PlayersService, 
  PlayerEntity, 
  CreatePlayerDto, 
  UpdatePlayerDto,
  SeasonsService,
  CandidatesService,
  CandidateEntity,
  TeamService
} from '@apex-team/client/data-access/team';
import { PlayerModal } from '../../player-modal/player-modal';
import { formatPlayerFullName } from '@apex-team/shared/util/models';
import { ManageSeasonRosterModal } from './manage-roster-modal/manage-roster-modal';
import { MergePlayerModal } from '../../merge-player-modal/merge-player-modal';

@Component({
  selector: 'app-roster',
  standalone: true,
  imports: [
    CommonModule,
    IonContent,
    IonList,
    IonItem,
    IonLabel,
    IonBadge,
    IonItemSliding,
    IonItemOptions,
    IonItemOption,
    IonIcon,
    IonFab,
    IonFabButton,
    IonSpinner,
    IonText,
    IonSelect,
    IonSelectOption,
    IonButton,
    IonSegment,
    IonSegmentButton,
  ],
  templateUrl: './roster.html',
  styleUrl: './roster.scss',
})
export class Roster {
  @Input() set id(val: string) {
    this._teamId.set(val);
  }

  private _teamId = signal<string | null>(null);
  public get teamId(): string {
    return this._teamId() ?? '';
  }

  private readonly router = inject(Router);
  private readonly playersService = inject(PlayersService);
  private readonly analyticsService = inject(AnalyticsService);
  private readonly seasonsService = inject(SeasonsService);
  private readonly candidatesService = inject(CandidatesService);
  private readonly teamService = inject(TeamService);
  private readonly modalCtrl = inject(ModalController);
  private readonly alertCtrl = inject(AlertController);

  protected players = signal<PlayerEntity[]>([]);
  protected positions = signal<string[]>([]);
  protected activeFilter = signal<'active' | 'inactive' | 'all'>('active');

  protected activePlayerCount = computed(() => this.players().filter(p => p.isActive !== false).length);
  protected inactivePlayerCount = computed(() => this.players().filter(p => p.isActive === false).length);

  protected sortedPlayers = computed(() => {
    const filter = this.activeFilter();
    let list = this.players();
    if (filter === 'active') {
      list = list.filter(p => p.isActive !== false);
    } else if (filter === 'inactive') {
      list = list.filter(p => p.isActive === false);
    }

    return [...list].sort((a, b) => {
      const aNum = a.jerseyNumber !== null && a.jerseyNumber !== undefined ? a.jerseyNumber : Infinity;
      const bNum = b.jerseyNumber !== null && b.jerseyNumber !== undefined ? b.jerseyNumber : Infinity;
      return aNum - bNum;
    });
  });
  protected seasons = this.seasonsService.seasons;
  protected selectedSeasonId = this.seasonsService.selectedSeasonId;
  protected participationStats = signal<Record<string, ParticipationStats>>({});
  protected isLoading = signal(false);
  protected errorMessage = signal<string | null>(null);

  constructor() {
    addIcons({ 
      addOutline, 
      pencilOutline, 
      trashOutline, 
      statsChartOutline, 
      buildOutline, 
      peopleOutline, 
      personCircleOutline,
      checkmarkCircleOutline,
      pauseCircleOutline,
      refreshOutline,
      removeCircleOutline,
      flagOutline,
      gitMergeOutline,
    });

    // Load players whenever teamId or selectedSeasonId changes
    effect(() => {
      const id = this._teamId();
      const seasonId = this.selectedSeasonId();
      if (id) {
        void this.loadPlayers(id, seasonId);
      }
    });
  }

  ionViewWillEnter(): void {
    const id = this._teamId();
    if (id) {
      void this.seasonsService.initialize(id);
    }
  }

  protected onSeasonChange(event: any): void {
    this.seasonsService.selectedSeasonId.set(event.detail.value);
  }

  protected onFilterChange(event: any): void {
    const val = event.detail.value as 'active' | 'inactive' | 'all';
    if (val) {
      this.activeFilter.set(val);
    }
  }

  protected async loadPlayers(teamId: string, seasonId: string | null): Promise<void> {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    try {
      let players: PlayerEntity[] = [];
      if (seasonId) {
        players = await firstValueFrom(this.playersService.getPlayersForSeason(teamId, seasonId, true));
      } else {
        players = await firstValueFrom(this.playersService.getPlayers(teamId, true));
      }
      this.players.set(players || []);

      try {
        const team = await this.teamService.getTeam(teamId);
        if (team?.sport?.positionTypes) {
          this.positions.set(team.sport.positionTypes);
        }
      } catch {
        // Ignored when offline
      }

      try {
        const stats = await firstValueFrom(this.analyticsService.getParticipationStats(teamId, seasonId ?? undefined));
        if (stats && stats.length > 0) {
          const statsMap: Record<string, ParticipationStats> = {};
          stats.forEach(s => (statsMap[s.playerId] = s));
          this.participationStats.set(statsMap);
        }
      } catch {
        // Ignored when offline
      }
    } catch {
      this.errorMessage.set('Failed to load roster. Please try again.');
    } finally {
      this.isLoading.set(false);
    }
  }

  protected getParticipation(playerId: string): number {
    return this.participationStats()[playerId]?.percentage ?? 0;
  }

  protected getParticipationColor(playerId: string): string {
    const stats = this.participationStats()[playerId];
    if (!stats || stats.totalEvents === 0) {
      return 'warning';
    }
    const p = stats.percentage;
    if (p >= 90) return 'success';
    if (p >= 75) return 'primary';
    if (p >= 50) return 'warning';
    return 'danger';
  }

  protected async deactivatePlayer(player: PlayerEntity): Promise<void> {
    const teamId = this.teamId;
    if (!teamId) return;

    const alert = await this.alertCtrl.create({
      header: 'Player Stepping Away?',
      message: `Remove ${formatPlayerFullName(player)} from active roster? They will stop appearing on attendance screens and substitute lists, but their past game history and statistics will be preserved.`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Step Away',
          role: 'confirm',
          handler: async () => {
            try {
              const updated = await firstValueFrom(this.playersService.deactivatePlayer(teamId, player.id));
              this.players.update((list) =>
                list.map((p) => (p.id === player.id ? { ...p, ...updated, isActive: false } : p))
              );
            } catch {
              this.errorMessage.set('Failed to update player status. Please try again.');
            }
          },
        },
      ],
    });

    await alert.present();
  }

  protected async reactivatePlayer(player: PlayerEntity): Promise<void> {
    const teamId = this.teamId;
    if (!teamId) return;

    const alert = await this.alertCtrl.create({
      header: 'Reactivate Player?',
      message: `Add ${formatPlayerFullName(player)} back to the active roster?`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Reactivate',
          role: 'confirm',
          handler: async () => {
            try {
              const updated = await firstValueFrom(this.playersService.reactivatePlayer(teamId, player.id));
              this.players.update((list) =>
                list.map((p) => (p.id === player.id ? { ...p, ...updated, isActive: true } : p))
              );
            } catch {
              this.errorMessage.set('Failed to reactivate player. Please try again.');
            }
          },
        },
      ],
    });

    await alert.present();
  }

  protected async removeFromSeason(player: PlayerEntity): Promise<void> {
    const teamId = this.teamId;
    const seasonId = this.selectedSeasonId();
    if (!teamId || !seasonId) return;

    const alert = await this.alertCtrl.create({
      header: 'Remove from Season?',
      message: `Remove ${formatPlayerFullName(player)} from this season's roster? They will remain in your overall team roster pool.`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Remove',
          role: 'confirm',
          handler: async () => {
            try {
              await firstValueFrom(this.playersService.removePlayerFromSeason(teamId, seasonId, player.id));
              this.players.update((list) => list.filter((p) => p.id !== player.id));
            } catch {
              this.errorMessage.set('Failed to remove player from season. Please try again.');
            }
          },
        },
      ],
    });

    await alert.present();
  }

  protected async deletePermanently(player: PlayerEntity): Promise<void> {
    const teamId = this.teamId;
    if (!teamId) return;

    const alert = await this.alertCtrl.create({
      header: 'Delete Player Permanently?',
      message: `This action is permanent and will delete ${formatPlayerFullName(player)}'s profile and all historical records.`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Delete Permanently',
          role: 'confirm',
          handler: async () => {
            try {
              await firstValueFrom(this.playersService.deletePlayer(teamId, player.id));
              this.players.update((list) => list.filter((p) => p.id !== player.id));
            } catch {
              this.errorMessage.set('Failed to delete player. Please try again.');
            }
          },
        },
      ],
    });

    await alert.present();
  }

  protected async deletePlayer(playerId: string): Promise<void> {
    const player = this.players().find((p) => p.id === playerId);
    if (!player) return;
    if (this.selectedSeasonId()) {
      return this.removeFromSeason(player);
    }
    return this.deletePermanently(player);
  }

  protected async openPlayerModal(player?: PlayerEntity): Promise<void> {
    const modal = await this.modalCtrl.create({
      component: PlayerModal,
      componentProps: player 
        ? { player, positions: this.positions() } 
        : { positions: this.positions() },
    });
    await modal.present();
    const { data, role } = await modal.onWillDismiss<CreatePlayerDto>();
    if (role !== 'confirm' || !data) return;

    try {
      if (player?.id) {
        const updated = await firstValueFrom(
          this.playersService.updatePlayer(this.teamId, player.id, data as UpdatePlayerDto)
        );
        this.players.update((list) =>
          list.map((p) => (p.id === player.id ? updated : p))
        );
      } else {
        const created = await firstValueFrom(
          this.playersService.addPlayer(this.teamId, {
            ...data,
            seasonId: this.selectedSeasonId() ?? undefined
          } as CreatePlayerDto)
        );
        this.players.update((list) => [...list, created]);
      }
    } catch {
      this.errorMessage.set('Failed to save player. Please try again.');
    }
  }

  protected async manageSeasonRoster() {
    const seasonId = this.selectedSeasonId();
    if (!seasonId) return;

    const modal = await this.modalCtrl.create({
      component: ManageSeasonRosterModal,
      componentProps: {
        teamId: this.teamId,
        seasonId: seasonId,
        currentRosterPlayerIds: this.players().map(p => p.id)
      }
    });
    await modal.present();

    const { data, role } = await modal.onWillDismiss();
    if (role === 'confirm' && data) {
      const { players, candidates } = data as { players: PlayerEntity[], candidates: CandidateEntity[] };
      
      this.isLoading.set(true);
      try {
        // 1. Add historical / pool players to season and reactivate if inactive
        for (const p of players) {
          await firstValueFrom(this.playersService.addPlayerToSeason(this.teamId, seasonId, p.id));
          if (p.isActive === false) {
            await firstValueFrom(this.playersService.reactivatePlayer(this.teamId, p.id));
          }
        }

        // 2. Promote candidates to season
        for (const c of candidates) {
          await firstValueFrom(this.candidatesService.promoteCandidate(this.teamId, c.id, seasonId));
        }

        void this.loadPlayers(this.teamId, seasonId);
      } catch {
        this.errorMessage.set('Failed to update season roster.');
      } finally {
        this.isLoading.set(false);
      }
    }
  }

  protected openPlayerAnalytics(
    player: PlayerEntity,
    tab: 'overview' | 'idp' | 'history' = 'overview',
  ): void {
    void this.router.navigate(['/teams', this.teamId, 'players', player.id], {
      queryParams: {
        tab,
        seasonId: this.selectedSeasonId() ?? undefined,
      },
    });
  }

  protected async openMergeModal(preselectedTargetId?: string): Promise<void> {
    const modal = await this.modalCtrl.create({
      component: MergePlayerModal,
      componentProps: {
        teamId: this.teamId,
        preselectedTargetId,
      },
    });
    await modal.present();

    const { data } = await modal.onWillDismiss();
    if (data?.merged) {
      void this.loadPlayers(this.teamId, this.selectedSeasonId());
    }
  }
}
