import { Component, Input, OnInit, inject } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { ModalController } from '@ionic/angular/standalone';
import {
  IonHeader,
  IonToolbar,
  IonTitle,
  IonButtons,
  IonButton,
  IonContent,
  IonItem,
  IonInput,
  IonSelect,
  IonSelectOption,
  IonToggle,
} from '@ionic/angular/standalone';
import { PlayerEntity } from '@apex-team/client/data-access/team';
import { formatPreferredPositions, parsePreferredPositions } from '@apex-team/shared/util/models';

@Component({
  selector: 'app-player-modal',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonContent,
    IonItem,
    IonInput,
    IonSelect,
    IonSelectOption,
    IonToggle,
  ],
  templateUrl: './player-modal.html',
  styleUrl: './player-modal.scss',
})
export class PlayerModal implements OnInit {
  @Input() player?: PlayerEntity;
  @Input() positions: string[] = [];

  private readonly fb = inject(FormBuilder);
  private readonly modalCtrl = inject(ModalController);

  protected form = this.fb.group({
    firstName: ['', [Validators.required]],
    lastName: [''],
    jerseyNumber: [null as number | null, [Validators.required, Validators.min(0), Validators.max(999)]],
    preferredPosition: [[] as string[]],
    parentEmail: ['', [Validators.email]],
    isActive: [true],
  });

  protected get availablePositions(): string[] {
    const existing = parsePreferredPositions(this.player?.preferredPosition);
    const seen = new Set<string>(this.positions);
    const extras = existing.filter((pos) => !seen.has(pos));
    return [...this.positions, ...extras];
  }

  ngOnInit(): void {
    if (this.player) {
      this.form.patchValue({
        firstName: this.player.firstName,
        lastName: this.player.lastName ?? '',
        jerseyNumber: this.player.jerseyNumber,
        preferredPosition: parsePreferredPositions(this.player.preferredPosition),
        parentEmail: this.player.parentEmail ?? '',
        isActive: this.player.isActive !== false,
      });
    }
  }

  protected get title(): string {
    return this.player ? 'Edit Player' : 'Add Player';
  }

  protected async dismiss(): Promise<void> {
    await this.modalCtrl.dismiss(null, 'cancel');
  }

  protected async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue();
    const formattedPositions = formatPreferredPositions(value.preferredPosition);
    await this.modalCtrl.dismiss(
      {
        firstName: value.firstName!.trim(),
        lastName: value.lastName?.trim() ?? '',
        jerseyNumber: value.jerseyNumber ?? undefined,
        preferredPosition: formattedPositions,
        parentEmail: value.parentEmail || undefined,
        isActive: value.isActive ?? true,
      },
      'confirm'
    );
  }
}
