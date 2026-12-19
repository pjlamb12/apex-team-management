import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular/standalone';
import { LocationService, TeamService } from '@apex-team/client/data-access/team';
import { of } from 'rxjs';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { LeagueModal } from './league-modal';

describe('LeagueModal', () => {
  let mockModalCtrl: { dismiss: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn> };
  let mockLocationService: { getLocations: ReturnType<typeof vi.fn> };
  let mockTeamService: { getTeam: ReturnType<typeof vi.fn> };

  const setupComponent = async (sportName: string): Promise<{
    fixture: ComponentFixture<LeagueModal>;
    component: LeagueModal;
  }> => {
    mockModalCtrl = {
      dismiss: vi.fn().mockResolvedValue(true),
      create: vi.fn(),
    };
    mockLocationService = {
      getLocations: vi.fn().mockReturnValue(of([])),
    };
    mockTeamService = {
      getTeam: vi.fn().mockResolvedValue({
        id: 'team-1',
        name: `Test ${sportName}`,
        sport: { id: 'sport-1', name: sportName },
      }),
    };

    await TestBed.configureTestingModule({
      imports: [LeagueModal],
      providers: [
        { provide: ModalController, useValue: mockModalCtrl },
        { provide: LocationService, useValue: mockLocationService },
        { provide: TeamService, useValue: mockTeamService },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(LeagueModal);
    const component = fixture.componentInstance;
    component.teamId = 'team-1';
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, component };
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('hides soccer period/field fields for Volleyball and saves volleyball-specific defaults', async () => {
    const { fixture, component } = await setupComponent('Volleyball');
    const text = fixture.nativeElement.textContent as string;

    expect(text).not.toContain('Number of Periods');
    expect(text).not.toContain('Period Length (minutes)');
    expect(text).not.toContain('Number of Players on Field');
    expect(text).not.toContain('Home Field (for Weather)');
    expect(text).toContain('Home Gym / Venue');
    expect(text).toContain('Score Winning Rules');

    (component as any).form.patchValue({
      name: 'Spring Invitational',
      type: 'tournament',
      startDate: '2026-04-10',
      endDate: '2026-04-12',
      bestOfSets: 3,
      setScoreGoal: 25,
      decidingSetScoreGoal: 15,
    });

    await (component as any).save();

    expect(mockModalCtrl.dismiss).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Spring Invitational',
        type: 'tournament',
        startDate: '2026-04-10',
        endDate: '2026-04-12',
        playersOnField: 6,
        periodCount: 3,
        bestOfSets: 3,
        setScoreGoal: 25,
      }),
      'confirm'
    );
    const dismissedPayload = mockModalCtrl.dismiss.mock.calls[0][0];
    expect(dismissedPayload.periodLengthMinutes).toBeUndefined();
  });

  it('shows soccer game format fields and weather label for Soccer teams', async () => {
    const { fixture, component } = await setupComponent('Soccer');
    const text = fixture.nativeElement.textContent as string;

    expect(text).toContain('Number of Periods');
    expect(text).toContain('Period Length (minutes)');
    expect(text).toContain('Number of Players on Field');
    expect(text).toContain('Home Field (for Weather)');
    expect(text).not.toContain('Score Winning Rules');

    (component as any).form.patchValue({
      name: 'Fall League',
      type: 'league',
      periodCount: 2,
      periodLengthMinutes: 35,
      playersOnField: 9,
    });

    await (component as any).save();

    expect(mockModalCtrl.dismiss).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Fall League',
        periodCount: 2,
        periodLengthMinutes: 35,
        playersOnField: 9,
      }),
      'confirm'
    );
    const dismissedPayload = mockModalCtrl.dismiss.mock.calls[0][0];
    expect(dismissedPayload.bestOfSets).toBeUndefined();
  });

  it('applies Basketball defaults (4 quarters, 10m, 5 on court) and indoor labels', async () => {
    const { fixture, component } = await setupComponent('Basketball');
    const text = fixture.nativeElement.textContent as string;

    expect(text).toContain('Number of Quarters / Periods');
    expect(text).toContain('Number of Players on Court');
    expect(text).toContain('Home Gym / Venue');
    expect(text).not.toContain('Score Winning Rules');

    expect((component as any).form.value.periodCount).toBe(4);
    expect((component as any).form.value.periodLengthMinutes).toBe(10);
    expect((component as any).form.value.playersOnField).toBe(5);
  });
});
