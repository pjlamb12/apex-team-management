import { Component, inject, signal, effect, Input, computed } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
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
  IonSpinner,
  IonBackButton,
  IonButtons,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonDatetime,
  IonDatetimeButton,
  IonModal,
  IonLabel,
  IonIcon,
  IonSelect,
  IonSelectOption,
  IonToggle,
  ModalController,
  AlertController,
  IonTextarea,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { addOutline, trashOutline } from 'ionicons/icons';
import { ControlErrorsDisplayComponent } from 'ngx-reactive-forms-utils';
import { EventsService, EventEntity, LocationService, LocationEntity, LeaguesService, OpponentsService, TeamService } from '@apex-team/client/data-access/team';
import { LocationModal } from '@apex-team/client/ui/location-modal';
import { League, OpponentWithStats } from '@apex-team/shared/util/models';
import { CommonModule } from '@angular/common';

function toLocalISOString(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().replace('Z', '');
}

@Component({
  selector: 'app-edit-event',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    IonContent,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    IonItem,
    IonInput,
    IonButton,
    IonText,
    IonSpinner,
    IonBackButton,
    IonButtons,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonDatetime,
    IonDatetimeButton,
    IonModal,
    IonLabel,
    IonIcon,
    IonSelect,
    IonSelectOption,
    IonToggle,
    IonTextarea,
    ControlErrorsDisplayComponent,
  ],
  templateUrl: './edit-event.html',
})
export class EditEvent {
  @Input() set id(val: string) {
    this._teamId.set(val);
  }
  @Input() set eventId(val: string) {
    this._eventId.set(val);
  }

  private readonly _teamId = signal<string | null>(null);
  private readonly _eventId = signal<string | null>(null);

  protected readonly teamId = computed(() => this._teamId() || '');
  protected readonly eventIdSignal = computed(() => this._eventId() || '');

  private readonly router = inject(Router);
  private readonly eventsService = inject(EventsService);
  private readonly locationService = inject(LocationService);
  private readonly leaguesService = inject(LeaguesService);
  private readonly opponentsService = inject(OpponentsService);
  private readonly teamService = inject(TeamService);
  private readonly modalCtrl = inject(ModalController);
  private readonly alertCtrl = inject(AlertController);
  protected readonly fb = inject(FormBuilder);

  protected event = signal<EventEntity | null>(null);
  protected locations = signal<LocationEntity[]>([]);
  protected leagues = signal<League[]>([]);
  protected opponents = signal<OpponentWithStats[]>([]);
  protected sportName = signal<string>('');
  protected teamLoaded = signal(false);
  protected isVolleyball = computed(() => this.sportName() === 'Volleyball');
  protected isBasketball = computed(() => this.sportName() === 'Basketball');
  protected isIndoor = computed(() => this.isVolleyball() || this.isBasketball());
  protected isLoading = signal(false);
  protected isSaving = signal(false);
  protected errorMessage = signal<string | null>(null);

  protected form = this.fb.group({
    opponent: ['', [Validators.required, Validators.minLength(2)]],
    opponentId: [''],
    leagueId: ['', [Validators.required]],
    scheduledAt: ['', [Validators.required]],
    locationId: [''],
    locationName: [''],
    uniformColor: [''],
    status: ['scheduled' as 'scheduled' | 'in_progress' | 'completed' | 'abandoned_weather'],
    isHomeGame: [true],
    durationMinutes: [null as number | null, [Validators.min(1)]],
    notes: [''],
    goalsFor: [null as number | null, [Validators.min(0)]],
    goalsAgainst: [null as number | null, [Validators.min(0)]],
    periodCount: [null as number | null, [Validators.min(1)]],
    periodLengthMinutes: [null as number | null, [Validators.min(1)]],
    playersOnField: [null as number | null, [Validators.min(1)]],
    bestOfSets: [5 as number | null, [Validators.min(1)]],
    setScoreGoal: [25 as number | null, [Validators.min(1)]],
    winByTwo: [true as boolean | null],
    pointCap: [null as number | null, [Validators.min(1)]],
    decidingSetScoreGoal: [15 as number | null, [Validators.min(1)]],
    decidingSetPointCap: [null as number | null, [Validators.min(1)]],
  });

  constructor() {
    addIcons({ addOutline, trashOutline });
    // Load event whenever teamId or eventId changes
    effect(() => {
      const tId = this.teamId();
      const eId = this.eventIdSignal();
      if (tId && eId) {
        void this.loadTeam(tId);
        void this.loadEvent(tId, eId);
        void this.loadLocations(tId);
        void this.loadOpponents(tId);
      }
    });

    // Load leagues whenever event is loaded
    effect(() => {
      const event = this.event();
      if (event) {
        void this.loadLeagues(event.seasonId);
      }
    });
  }

  private async loadTeam(teamId: string): Promise<void> {
    try {
      const team = await this.teamService.getTeam(teamId);
      this.sportName.set(team?.sport?.name || '');
    } catch {
      // ignore
    } finally {
      this.teamLoaded.set(true);
    }
  }

  protected async loadLocations(teamId: string): Promise<void> {
    if (!teamId) return;
    try {
      const locs = await firstValueFrom(this.locationService.getLocations(teamId));
      this.locations.set(locs);
    } catch {
      console.error('Failed to load locations');
    }
  }

  protected async loadOpponents(teamId: string): Promise<void> {
    if (!teamId) return;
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
    const tId = this.teamId();
    const typedName = this.form.get('opponent')?.value?.trim();
    if (!tId || !typedName) return;

    this.isCreatingDossier.set(true);
    try {
      const opp = await firstValueFrom(
        this.opponentsService.findOrCreateOpponent(tId, {
          name: typedName,
          eventId: this.eventIdSignal() || undefined,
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

  protected async loadLeagues(seasonId: string): Promise<void> {
    try {
      const leagues = await firstValueFrom(this.leaguesService.findAllForSeason(seasonId));
      this.leagues.set(leagues);
    } catch {
      console.error('Failed to load leagues');
    }
  }

  protected async presentLocationModal(): Promise<void> {
    const tId = this.teamId();
    if (!tId) return;

    const modal = await this.modalCtrl.create({
      component: LocationModal,
      componentProps: { teamId: tId }
    });
    await modal.present();

    const { data } = await modal.onWillDismiss();
    if (data) {
      const newLoc = data as LocationEntity;
      this.locations.update((prev: LocationEntity[]) => [...prev, newLoc]);
      this.form.patchValue({ locationId: newLoc.id });
    }
  }

  protected async loadEvent(teamId: string, eventId: string): Promise<void> {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    try {
      const data = await firstValueFrom(this.eventsService.getEvent(teamId, eventId));
      this.event.set(data);
      
      let goalsFor = data.goalsFor;
      if (data.status === 'completed' && data.type === 'game' && (goalsFor === null || goalsFor === undefined)) {
        goalsFor = data.goalEventCount ?? 0;
      }

      this.form.patchValue({
        opponent: data.opponent ?? '',
        opponentId: data.opponentId ?? '',
        leagueId: data.leagueId ?? '',
        scheduledAt: toLocalISOString(new Date(data.scheduledAt)),
        locationId: data.locationId ?? '',
        locationName: data.location ?? '',
        uniformColor: data.uniformColor ?? '',
        status: data.status || 'scheduled',
        isHomeGame: data.isHomeGame ?? true,
        durationMinutes: data.durationMinutes ?? null,
        notes: data.notes ?? '',
        goalsFor: goalsFor,
        goalsAgainst: data.goalsAgainst ?? null,
        periodCount: data.periodCount ?? null,
        periodLengthMinutes: data.periodLengthMinutes ?? null,
        playersOnField: data.playersOnField ?? null,
        bestOfSets: data.bestOfSets ?? data.league?.bestOfSets ?? data.periodCount ?? 5,
        setScoreGoal: data.setScoreGoal ?? data.league?.setScoreGoal ?? 25,
        winByTwo: data.winByTwo ?? data.league?.winByTwo ?? true,
        pointCap: data.pointCap !== undefined && data.pointCap !== null ? data.pointCap : (data.league?.pointCap ?? null),
        decidingSetScoreGoal: data.decidingSetScoreGoal ?? data.league?.decidingSetScoreGoal ?? 15,
        decidingSetPointCap:
          data.decidingSetPointCap !== undefined && data.decidingSetPointCap !== null
            ? data.decidingSetPointCap
            : (data.league?.decidingSetPointCap ?? null),
      });
      
      if (data.type === 'practice') {
        this.form.get('opponent')?.clearValidators();
        this.form.get('opponent')?.updateValueAndValidity();
        this.form.get('leagueId')?.clearValidators();
        this.form.get('leagueId')?.updateValueAndValidity();
      } else {
        this.form.get('opponent')?.setValidators([Validators.required, Validators.minLength(2)]);
        this.form.get('opponent')?.updateValueAndValidity();
        this.form.get('leagueId')?.setValidators([Validators.required]);
        this.form.get('leagueId')?.updateValueAndValidity();
      }
    } catch {
      this.errorMessage.set('Failed to load event. Please try again.');
    } finally {
      this.isLoading.set(false);
    }
  }

  protected async deleteEvent(): Promise<void> {
    const event = this.event();
    const tId = this.teamId();
    if (!event || !tId) return;

    const alert = await this.alertCtrl.create({
      header: 'Delete Event?',
      message: `Are you sure you want to delete this ${event.type}?`,
      buttons: [
        'Cancel',
        {
          text: 'Delete',
          role: 'confirm',
          cssClass: 'text-red-500',
          handler: async () => {
            try {
              await firstValueFrom(this.eventsService.deleteEvent(tId, event.id));
              await this.router.navigate(['/teams', tId, 'schedule']);
            } catch {
              this.errorMessage.set('Failed to delete event.');
            }
          },
        },
      ],
    });
    await alert.present();
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const tId = this.teamId();
    const eId = this.eventIdSignal();
    if (!tId || !eId) return;

    this.isSaving.set(true);
    this.errorMessage.set(null);
    try {
      const { 
        opponent, opponentId, leagueId, scheduledAt, locationId, locationName, uniformColor, status,
        isHomeGame, durationMinutes, notes, goalsFor, goalsAgainst, 
        periodCount, periodLengthMinutes, playersOnField,
        bestOfSets, setScoreGoal, winByTwo, pointCap, decidingSetScoreGoal, decidingSetPointCap
      } = this.form.getRawValue();

      const matchedOpp = this.opponents().find(
        (o) => o.name.toLowerCase() === opponent?.trim().toLowerCase(),
      );
      
      await firstValueFrom(
        this.eventsService.updateEvent(tId, eId, {
          opponent: opponent || undefined,
          opponentId: opponentId || matchedOpp?.id || undefined,
          leagueId: leagueId || undefined,
          scheduledAt: new Date(scheduledAt!).toISOString(),
          location: locationName || undefined,
          locationId: locationId || undefined,
          uniformColor: uniformColor || undefined,
          status: status || undefined,
          isHomeGame: isHomeGame ?? true,
          durationMinutes: durationMinutes || undefined,
          notes: notes || undefined,
          goalsFor: goalsFor,
          goalsAgainst: goalsAgainst,
          periodCount: this.isVolleyball()
            ? (bestOfSets ? Number(bestOfSets) : undefined)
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
        })
      );
      // Navigate back to schedule
      await this.router.navigate(['/teams', tId, 'schedule']);
    } catch {
      this.errorMessage.set('Failed to update event. Please try again.');
    } finally {
      this.isSaving.set(false);
    }
  }
}
