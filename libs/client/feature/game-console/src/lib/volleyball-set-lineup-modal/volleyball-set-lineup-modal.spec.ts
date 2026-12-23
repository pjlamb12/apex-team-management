import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular/standalone';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  VolleyballSetLineupModalComponent,
  VolleyballSetLineupResult,
} from './volleyball-set-lineup-modal';
import { LineupEntry, Player } from '@apex-team/shared/util/models';

const makePlayer = (
  id: string,
  firstName: string,
  lastName: string,
  jerseyNumber: number,
  preferredPosition = ''
): Player => ({
  id,
  firstName,
  lastName,
  jerseyNumber,
  preferredPosition,
});

describe('VolleyballSetLineupModalComponent', () => {
  let component: VolleyballSetLineupModalComponent;
  let fixture: ComponentFixture<VolleyballSetLineupModalComponent>;
  let modalCtrlMock: { dismiss: ReturnType<typeof vi.fn> };

  const roster: Player[] = [
    makePlayer('p1', 'Jordyn', 'Poulter', 1, 'Setter'),
    makePlayer('p2', 'Alexa', 'Gray', 10, 'Outside Hitter'),
    makePlayer('p3', 'Serena', 'Gray', 11, 'Middle Blocker'),
    makePlayer('p4', 'Heidy', 'Casanova', 14, 'Opposite Hitter'),
    makePlayer('p5', 'Roni', 'Jones-Perry', 12, 'Outside Hitter'),
    makePlayer('p6', 'Tori', 'Dixon', 6, 'Middle Blocker'),
    makePlayer('p7', 'Manami', 'Kojima', 16, 'Libero'),
    makePlayer('p8', 'Skylar', 'Fields', 5, 'Opposite Hitter'),
  ];

  const activePlayers: (Player & { slotIndex?: number; preferredPosition?: string })[] = [
    { ...roster[0], slotIndex: 0, preferredPosition: 'Setter' },
    { ...roster[1], slotIndex: 1, preferredPosition: 'Outside Hitter' },
    { ...roster[2], slotIndex: 2, preferredPosition: 'Middle Blocker' },
    { ...roster[3], slotIndex: 3, preferredPosition: 'Opposite Hitter' },
    { ...roster[4], slotIndex: 4, preferredPosition: 'Outside Hitter' },
    { ...roster[5], slotIndex: 5, preferredPosition: 'Middle Blocker' },
  ];

  const initialLineup: LineupEntry[] = [
    { playerId: 'p1', player: roster[0], status: 'starting', slotIndex: 0, positionName: 'Setter' },
    { playerId: 'p2', player: roster[1], status: 'starting', slotIndex: 1, positionName: 'Outside Hitter' },
    { playerId: 'p3', player: roster[2], status: 'starting', slotIndex: 2, positionName: 'Middle Blocker' },
    { playerId: 'p4', player: roster[3], status: 'starting', slotIndex: 3, positionName: 'Opposite Hitter' },
    { playerId: 'p5', player: roster[4], status: 'starting', slotIndex: 4, positionName: 'Outside Hitter' },
    { playerId: 'p6', player: roster[5], status: 'starting', slotIndex: 5, positionName: 'Middle Blocker' },
    { playerId: 'p7', player: roster[6], status: 'bench', slotIndex: 99, positionName: 'Libero' },
    { playerId: 'p8', player: roster[7], status: 'bench', slotIndex: null, positionName: null },
  ];

  beforeEach(async () => {
    modalCtrlMock = {
      dismiss: vi.fn().mockResolvedValue(true),
    };

    await TestBed.configureTestingModule({
      imports: [VolleyballSetLineupModalComponent],
      providers: [{ provide: ModalController, useValue: modalCtrlMock }],
    }).compileComponents();

    fixture = TestBed.createComponent(VolleyballSetLineupModalComponent);
    component = fixture.componentInstance;
    component.setNumber = 2;
    component.mode = 'next-set';
    component.rosterPlayers = roster;
    component.currentActivePlayers = activePlayers;
    component.initialLineup = initialLineup;
    component.currentLiberoId = 'p7';
    fixture.detectChanges();
  });

  it('orders zone cards court-facing: FL (Z4), FM (Z3), FR (Z2), BL (Z5), BM (Z6), BR (Z1)', () => {
    const ordered = (component as any).orderedCards();
    expect(ordered.map((c: any) => c.meta.slotIndex)).toEqual([3, 2, 1, 4, 5, 0]);
  });

  it('allows changing a player role directly (e.g. Middle Blocker -> Outside Hitter)', () => {
    (component as any).onPositionChange(2, { target: { value: 'Outside Hitter' } } as unknown as Event);

    const slot2 = (component as any).slots().find((s: any) => s.slotIndex === 2);
    expect(slot2.playerId).toBe('p3');
    expect(slot2.positionName).toBe('Outside Hitter');
  });

  it('swaps players when assigning an active player into another zone while keeping each zone role', () => {
    // Move p3 (currently MB in slot 2) into slot 1 (currently OH p2)
    (component as any).onPlayerChange(1, { target: { value: 'p3' } } as unknown as Event);

    const slots = (component as any).slots();
    const slot1 = slots.find((s: any) => s.slotIndex === 1);
    const slot2 = slots.find((s: any) => s.slotIndex === 2);

    expect(slot1.playerId).toBe('p3');
    expect(slot1.positionName).toBe('Outside Hitter');
    expect(slot2.playerId).toBe('p2');
    expect(slot2.positionName).toBe('Middle Blocker');
  });

  it('rotates players AND their roles clockwise together', () => {
    (component as any).rotateClockwise();

    const slots = (component as any).slots();
    const bySlot = new Map<number, any>(slots.map((s: any) => [s.slotIndex, s]));

    // Z1 (slot 0) gets old Z2 (slot 1: p2 OH)
    expect(bySlot.get(0)).toEqual({ slotIndex: 0, playerId: 'p2', positionName: 'Outside Hitter' });
    // Z6 (slot 5) gets old Z1 (slot 0: p1 Setter)
    expect(bySlot.get(5)).toEqual({ slotIndex: 5, playerId: 'p1', positionName: 'Setter' });
    // Z2 (slot 1) gets old Z3 (slot 2: p3 MB)
    expect(bySlot.get(1)).toEqual({ slotIndex: 1, playerId: 'p3', positionName: 'Middle Blocker' });
  });

  it('clears a player from court if selected as Libero', () => {
    (component as any).onLiberoChange({ target: { value: 'p5' } } as unknown as Event);

    expect((component as any).liberoId()).toBe('p5');
    const slot4 = (component as any).slots().find((s: any) => s.slotIndex === 4);
    expect(slot4.playerId).toBeNull();
  });

  it('resets to Set 1 starting lineup and Libero', () => {
    (component as any).rotateClockwise();
    (component as any).onLiberoChange({ target: { value: 'p8' } } as unknown as Event);

    (component as any).resetToSet1();

    const slot0 = (component as any).slots().find((s: any) => s.slotIndex === 0);
    expect(slot0).toEqual({ slotIndex: 0, playerId: 'p1', positionName: 'Setter' });
    expect((component as any).liberoId()).toBe('p7');
  });

  it('dismisses with slots and liberoId on confirm', () => {
    (component as any).onPositionChange(2, { target: { value: 'Outside Hitter' } } as unknown as Event);
    (component as any).confirm();

    expect(modalCtrlMock.dismiss).toHaveBeenCalledTimes(1);
    const [data, role] = modalCtrlMock.dismiss.mock.calls[0] as [VolleyballSetLineupResult, string];
    expect(role).toBe('confirm');
    expect(data.liberoId).toBe('p7');
    expect(data.slots.find((s) => s.slotIndex === 2)).toEqual({
      slotIndex: 2,
      playerId: 'p3',
      positionName: 'Outside Hitter',
    });
  });
});
