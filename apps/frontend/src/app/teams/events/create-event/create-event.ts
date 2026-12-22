import { Component, inject, signal, computed, effect, Input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { CommonModule } from '@angular/common';
import {
  IonContent,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardContent,
  IonItem,
  IonInput,
  IonButton,
  IonText,
  IonBackButton,
  IonButtons,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonDatetime,
  IonDatetimeButton,
  IonModal,
  IonLabel,
  IonToggle,
  IonSelect,
  IonSelectOption,
  IonList,
  IonNote,
  IonSpinner,
  IonIcon,
  ModalController,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { addOutline } from 'ionicons/icons';
import { ControlErrorsDisplayComponent } from 'ngx-reactive-forms-utils';
import { EventsService, LocationEntity, LocationService, LeaguesService, OpponentsService, TeamService } from '@apex-team/client/data-access/team';
import { LocationModal } from '@apex-team/client/ui/location-modal';
import { Season, League, OpponentWithStats } from '@apex-team/shared/util/models';

function toLocalISOString(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().replace('Z', '');
}

@Component({
  selector: 'app-create-event',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    IonContent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    IonItem,
    IonInput,
    IonButton,
    IonText,
    IonBackButton,
    IonButtons,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonDatetime,
    IonDatetimeButton,
    IonModal,
    IonLabel,
    IonToggle,
    IonSelect,
    IonSelectOption,
    IonList,
    IonNote,
    IonSpinner,
    IonIcon,
    ControlErrorsDisplayComponent,
  ],
  templateUrl: './create-event.html',
})
export class CreateEvent {
  @Input() set id(val: string) {
    this._teamId.set(val);
  }

  private _teamId = signal<string | null>(null);
  public get teamId(): string {
    return this._teamId() ?? '';
  }

  private readonly router = inject(Router);
  private readonly eventsService = inject(EventsService);
  private readonly locationService = inject(LocationService);
  private readonly leaguesService = inject(LeaguesService);
  private readonly opponentsService = inject(OpponentsService);
  private readonly teamService = inject(TeamService);
  private readonly modalCtrl = inject(ModalController);
  protected readonly fb = inject(FormBuilder);

  protected isSaving = signal(false);
  protected errorMessage = signal<string | null>(null);
  protected activeSeason = signal<Season | null>(null);
  protected leagues = signal<League[]>([]);
  protected opponents = signal<OpponentWithStats[]>([]);
  protected sportName = signal<string>('');
  protected teamLoaded = signal(false);
  protected isVolleyball = computed(() => this.sportName() === 'Volleyball');
  protected isBasketball = computed(() => this.sportName() === 'Basketball');
  protected isIndoor = computed(() => this.isVolleyball() || this.isBasketball());
  
  protected locations = signal<LocationEntity[]>([]);

  protected form = this.fb.group({
    opponent: ['', [Validators.required, Validators.minLength(2)]],
    opponentId: [''],
    leagueId: ['', [Validators.required]],
    scheduledAt: [toLocalISOString(new Date()), [Validators.required]],
    locationId: [''],
    locationName: [''], // Field/Venue name within the location
    uniformColor: [''],
    isHomeGame: [true],
    periodCount: [2, [Validators.min(1)]],
    periodLengthMinutes: [45 as number | null, [Validators.min(1)]],
    playersOnField: [11, [Validators.min(1)]],
    bestOfSets: [5, [Validators.min(1)]],
    setScoreGoal: [25, [Validators.min(1)]],
    winByTwo: [true],
    pointCap: [null as number | null, [Validators.min(1)]],
    decidingSetScoreGoal: [15, [Validators.min(1)]],
    decidingSetPointCap: [null as number | null, [Validators.min(1)]],
    repeat: ['none'],
  });

  constructor() {
    addIcons({ addOutline });

    // Load data whenever teamId changes
    effect(() => {
      const id = this._teamId();
      if (id) {
        void this.loadTeam(id);
        void this.loadSeason(id);
        void this.loadLocations(id);
        void this.loadOpponents(id);
      }
    });

    // Load leagues whenever season changes
    effect(() => {
      const season = this.activeSeason();
      if (season) {
        void this.loadLeagues(season.id);
      }
    });

    // Reactively update location and color based on isHomeGame toggle and leagueId selection
    this.form.get('isHomeGame')?.valueChanges.subscribe((isHome) => {
      this.applyLeagueDefaults(isHome ?? true, this.form.value.leagueId ?? '');
    });
    this.form.get('leagueId')?.valueChanges.subscribe((leagueId) => {
      this.applyLeagueDefaults(this.form.value.isHomeGame ?? true, leagueId ?? '');
    });
  }

  ionViewWillEnter(): void {
    this.isSaving.set(false);
    this.errorMessage.set(null);
    const defaultLeagueId = this.leagues().length > 0 ? this.leagues()[0].id : '';
    this.form.reset({
      opponent: '',
      leagueId: defaultLeagueId,
      scheduledAt: toLocalISOString(new Date()),
      locationId: '',
      locationName: '',
      uniformColor: '',
      isHomeGame: true,
      periodCount: this.isVolleyball() ? 5 : this.isBasketball() ? 4 : 2,
      periodLengthMinutes: this.isVolleyball() ? null : this.isBasketball() ? 10 : 45,
      playersOnField: this.isVolleyball() ? 6 : this.isBasketball() ? 5 : 11,
      bestOfSets: 5,
      setScoreGoal: 25,
      winByTwo: true,
      pointCap: null,
      decidingSetScoreGoal: 15,
      decidingSetPointCap: null,
      repeat: 'none',
    });
    if (defaultLeagueId) {
      this.applyLeagueDefaults(true, defaultLeagueId);
    }
    const id = this._teamId();
    if (id) {
      void this.loadTeam(id);
      void this.loadSeason(id);
    }
  }

  protected async loadSeason(teamId: string): Promise<void> {
    try {
      const season = await firstValueFrom(this.eventsService.getActiveSeason(teamId));
      this.activeSeason.set(season);
    } catch {
      console.warn('Failed to load active season for defaults');
    }
  }

  protected async loadLeagues(seasonId: string): Promise<void> {
    try {
      const leagues = await firstValueFrom(this.leaguesService.findAllForSeason(seasonId));
      this.leagues.set(leagues);
      if (leagues.length > 0) {
        const defaultLeagueId = leagues[0].id;
        this.form.patchValue({ leagueId: defaultLeagueId });
        this.applyLeagueDefaults(this.form.value.isHomeGame ?? true, defaultLeagueId);
      }
    } catch {
      console.error('Failed to load leagues');
    }
  }

  protected async loadLocations(teamId: string): Promise<void> {
    try {
      const locs = await firstValueFrom(this.locationService.getLocations(teamId));
      this.locations.set(locs);
    } catch {
      console.error('Failed to load locations');
    }
  }

  protected async loadOpponents(teamId: string): Promise<void> {
    try {
      const opps = await firstValueFrom(this.opponentsService.getOpponents(teamId));
      this.opponents.set(opps);
    } catch {
      console.error('Failed to load opponents');
    }
  }

  protected hasExactOpponentMatch(): boolean {
    const typed = this.form.get('opponent')?.value?.trim().toLowerCase();
    if (!typed) return true;
    return this.opponents().some((o) => o.name.trim().toLowerCase() === typed);
  }

  protected isCreatingDossier = signal(false);

  protected async createDossierForTypedOpponent(): Promise<void> {
    const tId = this.teamId;
    const typedName = this.form.get('opponent')?.value?.trim();
    if (!tId || !typedName) return;

    this.isCreatingDossier.set(true);
    try {
      const opp = await firstValueFrom(
        this.opponentsService.findOrCreateOpponent(tId, {
          name: typedName,
        })
      );
      this.opponents.update((prev) => {
        if (prev.some((o) => o.id === opp.id)) return prev;
        return [...prev, opp];
      });
      this.form.patchValue({
        opponent: opp.name,
        opponentId: opp.id,
      });
    } catch (err) {
      console.error('Failed to create opponent dossier', err);
    } finally {
      this.isCreatingDossier.set(false);
    }
  }

  protected selectOpponent(opp: OpponentWithStats): void {
    this.form.patchValue({
      opponent: opp.name,
      opponentId: opp.id,
    });
  }

  protected async presentLocationModal(): Promise<void> {
    const teamId = this.teamId;
    if (!teamId) return;

    const modal = await this.modalCtrl.create({
      component: LocationModal,
      componentProps: { teamId }
    });
    await modal.present();

    const { data } = await modal.onWillDismiss();
    if (data) {
      const newLoc = data as LocationEntity;
      this.locations.update(prev => [...prev, newLoc]);
      this.form.patchValue({ locationId: newLoc.id });
    }
  }

  private async loadTeam(teamId: string): Promise<void> {
    try {
      const team = await this.teamService.getTeam(teamId);
      const sport = team?.sport?.name || '';
      this.sportName.set(sport);
      if (sport === 'Volleyball') {
        this.form.patchValue({ playersOnField: 6, periodCount: 5 });
      } else if (sport === 'Basketball') {
        this.form.patchValue({ playersOnField: 5, periodCount: 4, periodLengthMinutes: 10 });
      }
    } catch {
      // ignore
    } finally {
      this.teamLoaded.set(true);
    }
  }

  private applyLeagueDefaults(isHome: boolean, leagueId: string): void {
    if (!leagueId) return;
    const league = this.leagues().find((l) => l.id === leagueId);
    if (!league) return;

    const isVb = this.isVolleyball();
    const isBb = this.isBasketball();
    const patches: any = {
      periodCount: isVb
        ? (league.bestOfSets || league.periodCount || 5)
        : (league.periodCount || (isBb ? 4 : 2)),
      periodLengthMinutes: isVb
        ? null
        : (league.periodLengthMinutes || (isBb ? 10 : 45)),
      playersOnField: isVb ? 6 : (league.playersOnField || (isBb ? 5 : 11)),
      bestOfSets: league.bestOfSets ?? 5,
      setScoreGoal: league.setScoreGoal ?? 25,
      winByTwo: league.winByTwo ?? true,
      pointCap: league.pointCap ?? null,
      decidingSetScoreGoal: league.decidingSetScoreGoal ?? 15,
      decidingSetPointCap: league.decidingSetPointCap ?? null,
    };

    const season = this.activeSeason();
    if (isHome) {
      patches.uniformColor = league.defaultHomeColor || season?.defaultHomeColor || '';
      patches.locationId = league.homeLocationId ?? '';
      patches.locationName = league.defaultHomeVenue ?? '';
    } else {
      patches.uniformColor = league.defaultAwayColor || season?.defaultAwayColor || '';
      patches.locationId = '';
      patches.locationName = '';
    }

    this.form.patchValue(patches);
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const teamId = this.teamId;
    if (!teamId) return;

    this.isSaving.set(true);
    this.errorMessage.set(null);
    try {
      const { 
        opponent, opponentId, leagueId, scheduledAt, locationId, locationName, uniformColor, 
        isHomeGame, periodCount, periodLengthMinutes, playersOnField,
        bestOfSets, setScoreGoal, winByTwo, pointCap, decidingSetScoreGoal, decidingSetPointCap,
        repeat 
      } = this.form.getRawValue();

      // Find matching opponent if opponentId is not explicitly set
      const matchedOpp = this.opponents().find(
        (o) => o.name.toLowerCase() === opponent?.trim().toLowerCase(),
      );

      let recurrenceRule: string | undefined = undefined;
      if (repeat && repeat !== 'none') {
        const date = new Date(scheduledAt!);
        const days = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
        const day = days[date.getDay()];
        if (repeat === 'weekly') {
          recurrenceRule = `FREQ=WEEKLY;BYDAY=${day}`;
        } else if (repeat === 'biweekly') {
          recurrenceRule = `FREQ=WEEKLY;INTERVAL=2;BYDAY=${day}`;
        }
      }

      await firstValueFrom(
        this.eventsService.createEvent(teamId, {
          type: 'game',
          opponent: opponent!,
          opponentId: opponentId || matchedOpp?.id || undefined,
          leagueId: leagueId || undefined,
          scheduledAt: new Date(scheduledAt!).toISOString(),
          location: locationName || undefined,
          locationId: locationId || undefined,
          uniformColor: uniformColor || undefined,
          isHomeGame: isHomeGame ?? true,
          periodCount: this.isVolleyball()
            ? (bestOfSets ? Number(bestOfSets) : (this.leagues().find((l) => l.id === leagueId)?.bestOfSets || 5))
            : (periodCount ? Number(periodCount) : undefined),
          periodLengthMinutes: this.isVolleyball()
            ? undefined
            : (periodLengthMinutes ? Number(periodLengthMinutes) : undefined),
          playersOnField: this.isVolleyball()
            ? 6
            : (playersOnField ? Number(playersOnField) : undefined),
          ...(this.isVolleyball()
            ? {
                bestOfSets: bestOfSets ? Number(bestOfSets) : 5,
                setScoreGoal: setScoreGoal ? Number(setScoreGoal) : 25,
                winByTwo: winByTwo ?? true,
                pointCap: pointCap ? Number(pointCap) : null,
                decidingSetScoreGoal: decidingSetScoreGoal ? Number(decidingSetScoreGoal) : 15,
                decidingSetPointCap: decidingSetPointCap ? Number(decidingSetPointCap) : null,
              }
            : {}),
          recurrenceRule,
        })
      );
      await this.router.navigate(['/teams', teamId, 'schedule']);
    } catch {
      this.errorMessage.set('Failed to create game. Please try again.');
    } finally {
      this.isSaving.set(false);
    }
  }
}
