import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ModalController } from '@ionic/angular/standalone';
import {
  EventsService,
  LocationService,
  LeaguesService,
  OpponentsService,
  TeamService,
} from '@apex-team/client/data-access/team';
import { of } from 'rxjs';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { CreateEvent } from './create-event';

describe('CreateEvent', () => {
  let mockEventsService: any;
  let mockTeamService: any;
  let mockLeaguesService: any;

  const setup = async (sportName: string): Promise<{
    fixture: ComponentFixture<CreateEvent>;
    component: CreateEvent;
  }> => {
    mockEventsService = {
      getActiveSeason: vi.fn().mockReturnValue(of({ id: 's1', teamId: 't1', name: 'Spring 2026', isActive: true })),
      createEvent: vi.fn().mockReturnValue(of({ id: 'e1' })),
    };
    mockLeaguesService = {
      findAllForSeason: vi.fn().mockReturnValue(
        of([
          {
            id: 'l1',
            seasonId: 's1',
            name: 'Spring Tournament',
            type: 'tournament',
            isActive: true,
            bestOfSets: 3,
            setScoreGoal: 25,
            winByTwo: true,
            pointCap: 27,
            decidingSetScoreGoal: 15,
            decidingSetPointCap: 17,
            periodCount: 2,
            periodLengthMinutes: 45,
            playersOnField: 11,
          },
        ])
      ),
    };
    mockTeamService = {
      getTeam: vi.fn().mockResolvedValue({
        id: 't1',
        name: `Test ${sportName}`,
        sport: { id: 'sp1', name: sportName },
      }),
    };

    await TestBed.configureTestingModule({
      imports: [CreateEvent],
      providers: [
        provideRouter([]),
        { provide: EventsService, useValue: mockEventsService },
        { provide: LocationService, useValue: { getLocations: vi.fn().mockReturnValue(of([])) } },
        { provide: LeaguesService, useValue: mockLeaguesService },
        { provide: OpponentsService, useValue: { getOpponents: vi.fn().mockReturnValue(of([])) } },
        { provide: TeamService, useValue: mockTeamService },
        { provide: ModalController, useValue: { create: vi.fn() } },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(CreateEvent);
    const component = fixture.componentInstance;
    component.id = 't1';
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, component };
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('shows volleyball sets and target score inputs (not periods/players on field) and submits them', async () => {
    const { fixture, component } = await setup('Volleyball');
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('[formControlName="bestOfSets"]')).toBeTruthy();
    expect(el.querySelector('[formControlName="setScoreGoal"]')).toBeTruthy();
    expect(el.querySelector('[formControlName="decidingSetScoreGoal"]')).toBeTruthy();
    expect(el.querySelector('[formControlName="periodCount"]')).toBeNull();
    expect(el.querySelector('[formControlName="periodLengthMinutes"]')).toBeNull();
    expect(el.querySelector('[formControlName="playersOnField"]')).toBeNull();

    (component as any).form.patchValue({
      opponent: 'Summit VBC',
      leagueId: 'l1',
      bestOfSets: 3,
      setScoreGoal: 25,
      winByTwo: true,
      pointCap: 27,
      decidingSetScoreGoal: 15,
      decidingSetPointCap: 17,
    });

    await (component as any).submit();

    expect(mockEventsService.createEvent).toHaveBeenCalledWith(
      't1',
      expect.objectContaining({
        opponent: 'Summit VBC',
        bestOfSets: 3,
        setScoreGoal: 25,
        winByTwo: true,
        pointCap: 27,
        decidingSetScoreGoal: 15,
        decidingSetPointCap: 17,
        periodCount: 3,
        playersOnField: 6,
      })
    );
    const payload = mockEventsService.createEvent.mock.calls[0][1];
    expect(payload.periodLengthMinutes).toBeUndefined();
  });

  it('shows soccer period and field inputs (not volleyball sets/target scores) for Soccer', async () => {
    const { fixture } = await setup('Soccer');
    const el: HTMLElement = fixture.nativeElement;

    const periodInput = el.querySelector('[formControlName="periodCount"]') as any;
    const playersInput = el.querySelector('[formControlName="playersOnField"]') as any;
    expect(periodInput).toBeTruthy();
    expect(periodInput.label).toBe('Number of Periods');
    expect(el.querySelector('[formControlName="periodLengthMinutes"]')).toBeTruthy();
    expect(playersInput).toBeTruthy();
    expect(playersInput.label).toBe('Number of Players on Field');
    expect(el.querySelector('[formControlName="bestOfSets"]')).toBeNull();
    expect(el.querySelector('[formControlName="setScoreGoal"]')).toBeNull();
  });
});
