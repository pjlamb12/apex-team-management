import { Component, Input, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  IonHeader,
  IonToolbar,
  IonTitle,
  IonButtons,
  IonButton,
  IonContent,
  IonFooter,
  IonIcon,
  ModalController,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  appsOutline,
  checkmarkCircle,
  closeOutline,
  funnelOutline,
  personOutline,
} from 'ionicons/icons';
import { Player, formatPlayerFullName } from '@apex-team/shared/util/models';
import {
  ALL_VOLLEYBALL_SECTIONS,
  DEFAULT_VOLLEYBALL_FOCUS,
  PLAYER_VOLLEYBALL_SECTIONS,
  VOLLEYBALL_FOCUS_PRESETS,
  VOLLEYBALL_STAT_SECTION_OPTIONS,
  VolleyballFocusConfig,
  VolleyballFocusModeType,
  VolleyballStatSection,
} from './volleyball-focus.model';

@Component({
  selector: 'app-volleyball-focus-modal',
  standalone: true,
  imports: [
    CommonModule,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonContent,
    IonFooter,
    IonIcon,
  ],
  templateUrl: './volleyball-focus-modal.html',
  styleUrl: './volleyball-focus-modal.scss',
})
export class VolleyballFocusModalComponent implements OnInit {
  private readonly modalCtrl = inject(ModalController);

  @Input() currentConfig: VolleyballFocusConfig = DEFAULT_VOLLEYBALL_FOCUS;
  @Input() players: Player[] = [];
  @Input() currentSetNumber = 1;
  @Input() isPractice = false;

  protected readonly playerSectionOptions = VOLLEYBALL_STAT_SECTION_OPTIONS.filter(
    (opt) => opt.id !== 'match-controls'
  );

  protected get sectionOptions() {
    return this.isPractice ? this.playerSectionOptions : VOLLEYBALL_STAT_SECTION_OPTIONS;
  }

  protected get presets() {
    if (!this.isPractice) return VOLLEYBALL_FOCUS_PRESETS;
    return VOLLEYBALL_FOCUS_PRESETS
      .filter((p) => p.id !== 'score-only')
      .map((p) => ({
        ...p,
        sections: p.sections.filter((s) => s !== 'match-controls'),
      }));
  }

  protected selectedMode = signal<VolleyballFocusModeType>('full');
  protected selectedSections = signal<VolleyballStatSection[]>([...ALL_VOLLEYBALL_SECTIONS]);
  protected selectedPlayerId = signal<string | null>(null);

  protected sortedPlayers = computed(() => {
    return [...this.players].sort((a, b) => {
      const numA = a.jerseyNumber ?? Number.POSITIVE_INFINITY;
      const numB = b.jerseyNumber ?? Number.POSITIVE_INFINITY;
      if (numA !== numB) return numA - numB;
      return formatPlayerFullName(a).localeCompare(formatPlayerFullName(b));
    });
  });

  protected canApply = computed(() => {
    const mode = this.selectedMode();
    if (mode === 'full') return true;
    if (mode === 'stats') return this.selectedSections().length > 0;
    if (mode === 'single-player') {
      const hasPlayer = !!this.selectedPlayerId();
      const hasStatSection = this.selectedSections().some((s) => s !== 'match-controls');
      return hasPlayer && hasStatSection;
    }
    return false;
  });

  constructor() {
    addIcons({
      appsOutline,
      checkmarkCircle,
      closeOutline,
      funnelOutline,
      personOutline,
    });
  }

  ngOnInit(): void {
    const cfg = this.currentConfig || DEFAULT_VOLLEYBALL_FOCUS;
    const defaultSections = this.isPractice ? PLAYER_VOLLEYBALL_SECTIONS : ALL_VOLLEYBALL_SECTIONS;
    const initialSections = (cfg.sections && cfg.sections.length > 0 ? cfg.sections : defaultSections).filter(
      (s) => !this.isPractice || s !== 'match-controls'
    );
    this.selectedMode.set(cfg.mode);
    this.selectedSections.set(initialSections.length > 0 ? [...initialSections] : [...defaultSections]);
    this.selectedPlayerId.set(cfg.focusedPlayerId || null);
  }

  protected setMode(mode: VolleyballFocusModeType): void {
    this.selectedMode.set(mode);
    const defaultSections = this.isPractice ? PLAYER_VOLLEYBALL_SECTIONS : ALL_VOLLEYBALL_SECTIONS;
    if (mode === 'full') {
      this.selectedSections.set([...defaultSections]);
    } else if (mode === 'single-player') {
      // Ensure at least player stat sections are selected when switching into single-player mode
      const playerSections = this.selectedSections().filter((s) => s !== 'match-controls');
      this.selectedSections.set(
        playerSections.length > 0 ? playerSections : [...PLAYER_VOLLEYBALL_SECTIONS]
      );
      if (!this.selectedPlayerId() && this.sortedPlayers().length > 0) {
        this.selectedPlayerId.set(this.sortedPlayers()[0].id);
      }
    } else if (mode === 'stats' && this.selectedSections().length === 0) {
      this.selectedSections.set(this.isPractice ? ['passing', 'defense'] : ['match-controls']);
    }
  }

  protected isSectionSelected(id: VolleyballStatSection): boolean {
    return this.selectedSections().includes(id);
  }

  protected toggleSection(id: VolleyballStatSection): void {
    this.selectedSections.update((prev) => {
      if (prev.includes(id)) {
        return prev.filter((s) => s !== id);
      }
      return [...prev, id];
    });
  }

  protected applyPreset(sections: VolleyballStatSection[]): void {
    this.selectedSections.set([...sections]);
  }

  protected selectPlayer(playerId: string): void {
    this.selectedPlayerId.set(playerId);
  }

  protected formatName(player: Player): string {
    return formatPlayerFullName(player);
  }

  protected cancel(): void {
    void this.modalCtrl.dismiss(null, 'cancel');
  }

  protected apply(): void {
    if (!this.canApply()) return;
    const mode = this.selectedMode();
    const defaultSections = this.isPractice ? PLAYER_VOLLEYBALL_SECTIONS : ALL_VOLLEYBALL_SECTIONS;
    const result: VolleyballFocusConfig = {
      mode,
      sections:
        mode === 'full'
          ? [...defaultSections]
          : mode === 'single-player' || this.isPractice
            ? this.selectedSections().filter((s) => s !== 'match-controls')
            : [...this.selectedSections()],
      focusedPlayerId: mode === 'single-player' ? this.selectedPlayerId() : null,
    };
    void this.modalCtrl.dismiss(result, 'confirm');
  }
}
