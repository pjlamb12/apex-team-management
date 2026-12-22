import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular/standalone';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { PlayerModal } from './player-modal';

describe('PlayerModal', () => {
  let component: PlayerModal;
  let fixture: ComponentFixture<PlayerModal>;
  let mockModalCtrl: { dismiss: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    mockModalCtrl = {
      dismiss: vi.fn().mockResolvedValue(true),
    };

    await TestBed.configureTestingModule({
      imports: [PlayerModal],
      providers: [{ provide: ModalController, useValue: mockModalCtrl }],
    }).compileComponents();

    fixture = TestBed.createComponent(PlayerModal);
    component = fixture.componentInstance;
    component.positions = ['Goalkeeper', 'Defender', 'Midfielder', 'Forward'];
    fixture.detectChanges();
  });

  it('allows saving a new player without a last name and with multiple preferred positions', async () => {
    (component as any).form.patchValue({
      firstName: 'Sam',
      lastName: '',
      jerseyNumber: 7,
      preferredPosition: ['Midfielder', 'Forward'],
    });

    await (component as any).save();

    expect(mockModalCtrl.dismiss).toHaveBeenCalledWith(
      expect.objectContaining({
        firstName: 'Sam',
        lastName: '',
        jerseyNumber: 7,
        preferredPosition: 'Midfielder, Forward',
        isActive: true,
      }),
      'confirm'
    );
  });

  it('pre-populates comma-separated positions into the multi-select form control on edit', () => {
    const editFixture = TestBed.createComponent(PlayerModal);
    const editComponent = editFixture.componentInstance;
    editComponent.positions = ['Goalkeeper', 'Defender', 'Midfielder', 'Forward'];
    editComponent.player = {
      id: 'p1',
      teamId: 't1',
      firstName: 'Jordan',
      lastName: '',
      jerseyNumber: 12,
      preferredPosition: 'Defender, Midfielder',
      isActive: true,
    };

    editFixture.detectChanges();

    expect((editComponent as any).form.value.lastName).toBe('');
    expect((editComponent as any).form.value.preferredPosition).toEqual([
      'Defender',
      'Midfielder',
    ]);
  });

  it('preserves legacy custom positions in availablePositions when editing', () => {
    const editFixture = TestBed.createComponent(PlayerModal);
    const editComponent = editFixture.componentInstance;
    editComponent.positions = ['Goalkeeper', 'Defender', 'Midfielder', 'Forward'];
    editComponent.player = {
      id: 'p2',
      teamId: 't1',
      firstName: 'Taylor',
      lastName: 'Lee',
      jerseyNumber: 9,
      preferredPosition: 'Striker, Midfielder',
      isActive: true,
    };

    editFixture.detectChanges();

    expect((editComponent as any).availablePositions).toEqual([
      'Goalkeeper',
      'Defender',
      'Midfielder',
      'Forward',
      'Striker',
    ]);
  });

  it('still requires firstName and jerseyNumber', async () => {
    (component as any).form.patchValue({
      firstName: '',
      lastName: '',
      jerseyNumber: null,
    });

    await (component as any).save();

    expect(mockModalCtrl.dismiss).not.toHaveBeenCalled();
  });
});
