import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AlertController, ModalController } from '@ionic/angular/standalone';
import {
  EventsService,
  LocationService,
  LeaguesService,
  OpponentsService,
  TeamService,
} from '@apex-team/client/data-access/team';
import { of } from 'rxjs';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { EditEvent } from './edit-event';

describe('EditEvent', () => {
  let mockEventsService: any;
  let mockTeamService: any;

  const setup = async (sportName: string): Promise<{
    fixture: ComponentFixture<EditEvent>;
    component: EditEvent;
  }> => {
    mockEventsService = {
      getEvent: vi.fn().mockReturnValue(
        of({
          id: 'e1',
          type: 'game',
          seasonId: 's1',
          leagueId: 'l1',
          opponent: 'Summit VBC',
          scheduledAt: '2026-04-12T18:00:00.000Z',
          location: 'Court 1',
          uniformColor: 'Blue',
          isHomeGame: true,
          status: 'scheduled',
          periodCount: 3,
          bestOfSets: 3,
          setScoreGoal: 25,
          winByTwo: true,
          pointCap: 27,
          decidingSetScoreGoal: 15,
          decidingSetPointCap: null,
        })
      ),
      updateEvent: vi.fn().mockReturnValue(of({ id: 'e1' })),
    };
    mockTeamService = {
      getTeam: vi.fn().mockResolvedValue({
        id: 't1',
        name: `Test ${sportName}`,
        sport: { id: 'sp1', name: sportName },
      }),
    };

    await TestBed.configureTestingModule({
      imports: [EditEvent],
      providers: [
        provideRouter([]),
        { provide: EventsService, useValue: mockEventsService },
        { provide: LocationService, useValue: { getLocations: vi.fn().mockReturnValue(of([])) } },
        { provide: LeaguesService, useValue: { findAllForSeason: vi.fn().mockReturnValue(of([])) } },
        { provide: OpponentsService, useValue: { getOpponents: vi.fn().mockReturnValue(of([])) } },
        { provide: TeamService, useValue: mockTeamService },
        { provide: ModalController, useValue: { create: vi.fn() } },
        { provide: AlertController, useValue: { create: vi.fn() } },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(EditEvent);
    const component = fixture.componentInstance;
    component.id = 't1';
    component.eventId = 'e1';
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, component };
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('shows volleyball sets and target score inputs (not periods/players on field) and saves updates', async () => {
    const { fixture, component } = await setup('Volleyball');
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('[formControlName="bestOfSets"]')).toBeTruthy();
    expect(el.querySelector('[formControlName="setScoreGoal"]')).toBeTruthy();
    expect(el.querySelector('[formControlName="decidingSetScoreGoal"]')).toBeTruthy();
    expect(el.querySelector('[formControlName="periodCount"]')).toBeNull();
    expect(el.querySelector('[formControlName="periodLengthMinutes"]')).toBeNull();
    expect(el.querySelector('[formControlName="playersOnField"]')).toBeNull();

    (component as any).form.patchValue({
      bestOfSets: 5,
      setScoreGoal: 25,
      decidingSetScoreGoal: 15,
      pointCap: 30,
    });

    await (component as any).submit();

    expect(mockEventsService.updateEvent).toHaveBeenCalledWith(
      't1',
      'e1',
      expect.objectContaining({
        bestOfSets: 5,
        setScoreGoal: 25,
        decidingSetScoreGoal: 15,
        pointCap: 30,
        periodCount: 5,
        playersOnField: 6,
      })
    );
    const payload = mockEventsService.updateEvent.mock.calls[0][2];
    expect(payload.periodLengthMinutes).toBeUndefined();
  });

  it('shows soccer period and field inputs (not volleyball sets/target scores) for Soccer', async () => {
    const { fixture } = await setup('Soccer');
    const el: HTMLElement = fixture.nativeElement;

    const playersInput = el.querySelector('[formControlName="playersOnField"]') as any;
    expect(el.querySelector('[formControlName="periodCount"]')).toBeTruthy();
    expect(el.querySelector('[formControlName="periodLengthMinutes"]')).toBeTruthy();
    expect(playersInput).toBeTruthy();
    expect(playersInput.label).toBe('Number of Players on Field');
    expect(el.querySelector('[formControlName="bestOfSets"]')).toBeNull();
    expect(el.querySelector('[formControlName="setScoreGoal"]')).toBeNull();
  });
});
