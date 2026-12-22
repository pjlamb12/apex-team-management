import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { LineupEditor } from './lineup-editor';
import { EventsService, TeamService, PlayersService, AttendanceService, OpponentsService } from '@apex-team/client/data-access/team';
import { SocketService } from '@apex-team/client/data-access/socket';
import { RuntimeConfigLoaderService } from 'runtime-config-loader';
import { ToastController, AlertController } from '@ionic/angular/standalone';

describe('LineupEditor Pitch Layout Slot Assignment', () => {
  let component: LineupEditor;
  let fixture: ComponentFixture<LineupEditor>;
  let mockSocketService: any;

  beforeEach(async () => {
    const mockRuntimeConfig = {
      getConfigObjectKey: vi.fn().mockReturnValue('http://api.test'),
    };

    const mockEventsService = {
      getEvent: vi.fn().mockReturnValue(of({ id: 'e1', seasonId: 's1', playersOnField: 9 })),
      getLineup: vi.fn().mockReturnValue(of([
        { id: 'l1', eventId: 'e1', playerId: 'p1', slotIndex: 0, status: 'starting', positionName: 'GK', player: { id: 'p1', firstName: 'Goal', lastName: 'Keeper', jerseyNumber: 1 } },
        { id: 'l2', eventId: 'e1', playerId: 'p2', slotIndex: 2, status: 'starting', positionName: 'DEF', player: { id: 'p2', firstName: 'Def', lastName: 'One', jerseyNumber: 2 } },
        { id: 'l3', eventId: 'e1', playerId: 'p3', slotIndex: 3, status: 'starting', positionName: 'DEF', player: { id: 'p3', firstName: 'Def', lastName: 'Two', jerseyNumber: 3 } },
        { id: 'l4', eventId: 'e1', playerId: 'p4', slotIndex: 4, status: 'starting', positionName: 'DEF', player: { id: 'p4', firstName: 'Def', lastName: 'Three', jerseyNumber: 4 } },
        { id: 'l5', eventId: 'e1', playerId: 'p5', slotIndex: 7, status: 'starting', positionName: 'MID', player: { id: 'p5', firstName: 'Mid', lastName: 'One', jerseyNumber: 5 } },
        { id: 'l6', eventId: 'e1', playerId: 'p6', slotIndex: 8, status: 'starting', positionName: 'MID', player: { id: 'p6', firstName: 'Mid', lastName: 'Two', jerseyNumber: 6 } },
        { id: 'l7', eventId: 'e1', playerId: 'p7', slotIndex: 9, status: 'starting', positionName: 'MID', player: { id: 'p7', firstName: 'Mid', lastName: 'Three', jerseyNumber: 7 } },
        { id: 'l8', eventId: 'e1', playerId: 'p8', slotIndex: 12, status: 'starting', positionName: 'FWD', player: { id: 'p8', firstName: 'Fwd', lastName: 'One', jerseyNumber: 8 } },
        { id: 'l9', eventId: 'e1', playerId: 'p9', slotIndex: 14, status: 'starting', positionName: 'FWD', player: { id: 'p9', firstName: 'Fwd', lastName: 'Two', jerseyNumber: 9 } },
      ])),
      getGameEvents: vi.fn().mockReturnValue(of([])),
      saveLineup: vi.fn().mockReturnValue(of([])),
    };

    const mockTeamService = {
      getTeam: vi.fn().mockReturnValue(Promise.resolve({ id: 't1', sport: { name: 'Soccer' } })),
    };

    const mockPlayersService = {
      getPlayersForSeason: vi.fn().mockReturnValue(of([
        { id: 'p1', firstName: 'Goal', lastName: 'Keeper', jerseyNumber: 1, isActive: true },
        { id: 'p2', firstName: 'Def', lastName: 'One', jerseyNumber: 2, isActive: true },
        { id: 'p3', firstName: 'Def', lastName: 'Two', jerseyNumber: 3, isActive: true },
        { id: 'p4', firstName: 'Def', lastName: 'Three', jerseyNumber: 4, isActive: true },
        { id: 'p5', firstName: 'Mid', lastName: 'One', jerseyNumber: 5, isActive: true },
        { id: 'p6', firstName: 'Mid', lastName: 'Two', jerseyNumber: 6, isActive: true },
        { id: 'p7', firstName: 'Mid', lastName: 'Three', jerseyNumber: 7, isActive: true },
        { id: 'p8', firstName: 'Fwd', lastName: 'One', jerseyNumber: 8, isActive: true },
        { id: 'p9', firstName: 'Fwd', lastName: 'Two', jerseyNumber: 9, isActive: true },
        { id: 'p10', firstName: 'Bench', lastName: 'Player', jerseyNumber: 10, isActive: true },
      ])),
      getPlayers: vi.fn().mockReturnValue(of([])),
      getGuestPlayers: vi.fn().mockReturnValue(of([])),
      getGuestPlayersForSeason: vi.fn().mockReturnValue(of([])),
      getGuestPlayersForLeague: vi.fn().mockReturnValue(of([])),
      addPlayer: vi.fn().mockReturnValue(of({})),
    };

    const mockAttendanceService = {
      getAttendance: vi.fn().mockReturnValue(of([])),
    };

    const mockOpponentsService = {
      getOpponents: vi.fn().mockReturnValue(of([])),
      getOpponent: vi.fn().mockReturnValue(of(null)),
      findOrCreateOpponent: vi.fn().mockReturnValue(of({ id: 'opp-created', name: 'Thunder FC', headToHead: { wins: 0, draws: 0, losses: 0, winPercentage: 0 } })),
    };

    mockSocketService = {
      joinEvent: vi.fn(),
      leaveEvent: vi.fn(),
      onEvent: vi.fn(),
      offEvent: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [LineupEditor],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ToastController,
        { provide: AlertController, useValue: { create: vi.fn() } },
        { provide: RuntimeConfigLoaderService, useValue: mockRuntimeConfig },
        { provide: EventsService, useValue: mockEventsService },
        { provide: TeamService, useValue: mockTeamService },
        { provide: PlayersService, useValue: mockPlayersService },
        { provide: AttendanceService, useValue: mockAttendanceService },
        { provide: OpponentsService, useValue: mockOpponentsService },
        { provide: SocketService, useValue: mockSocketService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LineupEditor);
    component = fixture.componentInstance;
    component.id = 't1';
    component.eventId = 'e1';
    fixture.detectChanges();
  });

  it('should allow moving a starting forward (p9 at slot 14) to a 4th midfielder position (slot 6) without disappearing', async () => {
    await fixture.whenStable();

    // Select forward p9 (currently at slot 14)
    component['selectedPlayerId'].set('p9');

    // Click plus icon for empty slot 6 (MID row)
    component['handlePitchEmptySlotSelected'](6);

    const slots = component['slots']();
    const p9Slot = slots.find(s => s.playerId === 'p9');

    expect(p9Slot).toBeDefined();
    expect(p9Slot?.slotIndex).toBe(6);
    expect(p9Slot?.positionName).toBe('MID');
    expect(p9Slot?.playerId).toBe('p9');
  });

  it('should allow placing a bench player (p10) into an empty starting spot at slot 6', async () => {
    await fixture.whenStable();

    // Clear slot 14 (now 8 players starting, 1 empty spot)
    component['slots'].update(slots => slots.map(s => s.slotIndex === 14 ? { ...s, playerId: null } : s));

    // Select bench player p10
    component['selectedPlayerId'].set('p10');

    // Click plus icon for empty slot 6
    component['handlePitchEmptySlotSelected'](6);

    const slots = component['slots']();
    const p10Slot = slots.find(s => s.playerId === 'p10');

    expect(p10Slot).toBeDefined();
    expect(p10Slot?.slotIndex).toBe(6);
    expect(p10Slot?.positionName).toBe('MID');
    expect(p10Slot?.playerId).toBe('p10');
  });

  it('should preserve 4 midfielders (slot 6, 7, 8, 9) and 1 striker (slot 13) when loading saved lineup', async () => {
    // Re-trigger loadData with a custom 1-3-4-1 formation lineup
    const customLineup = [
      { id: 'l1', eventId: 'e1', playerId: 'p1', slotIndex: 0, status: 'starting', positionName: 'GK', player: { id: 'p1', firstName: 'Goal', lastName: 'Keeper', jerseyNumber: 1 } },
      { id: 'l2', eventId: 'e1', playerId: 'p2', slotIndex: 2, status: 'starting', positionName: 'DEF', player: { id: 'p2', firstName: 'Def', lastName: 'One', jerseyNumber: 2 } },
      { id: 'l3', eventId: 'e1', playerId: 'p3', slotIndex: 3, status: 'starting', positionName: 'DEF', player: { id: 'p3', firstName: 'Def', lastName: 'Two', jerseyNumber: 3 } },
      { id: 'l4', eventId: 'e1', playerId: 'p4', slotIndex: 4, status: 'starting', positionName: 'DEF', player: { id: 'p4', firstName: 'Def', lastName: 'Three', jerseyNumber: 4 } },
      { id: 'l5', eventId: 'e1', playerId: 'p5', slotIndex: 6, status: 'starting', positionName: 'MID', player: { id: 'p5', firstName: 'Mid', lastName: 'One', jerseyNumber: 5 } },
      { id: 'l6', eventId: 'e1', playerId: 'p6', slotIndex: 7, status: 'starting', positionName: 'MID', player: { id: 'p6', firstName: 'Mid', lastName: 'Two', jerseyNumber: 6 } },
      { id: 'l7', eventId: 'e1', playerId: 'p7', slotIndex: 8, status: 'starting', positionName: 'MID', player: { id: 'p7', firstName: 'Mid', lastName: 'Three', jerseyNumber: 7 } },
      { id: 'l8', eventId: 'e1', playerId: 'p8', slotIndex: 9, status: 'starting', positionName: 'MID', player: { id: 'p8', firstName: 'Mid', lastName: 'Four', jerseyNumber: 8 } },
      { id: 'l9', eventId: 'e1', playerId: 'p9', slotIndex: 13, status: 'starting', positionName: 'FWD', player: { id: 'p9', firstName: 'Fwd', lastName: 'Solo', jerseyNumber: 9 } },
    ];

    const eventsService = TestBed.inject(EventsService);
    vi.spyOn(eventsService, 'getLineup').mockReturnValue(of(customLineup as any));

    await component['loadData']('t1', 'e1');

    const slots = component['slots']();
    expect(slots.length).toBe(9);

    const slotIndices = slots.map(s => s.slotIndex);
    expect(slotIndices).toEqual([0, 2, 3, 4, 6, 7, 8, 9, 13]);

    const midSlots = slots.filter(s => s.positionName === 'MID');
    expect(midSlots.length).toBe(4);
    expect(midSlots.map(s => s.slotIndex)).toEqual([6, 7, 8, 9]);

    const fwdSlots = slots.filter(s => s.positionName === 'FWD');
    expect(fwdSlots.length).toBe(1);
    expect(fwdSlots[0].slotIndex).toBe(13);
    expect(fwdSlots[0].playerId).toBe('p9');
  });

  it('should create single-game guest player without leagueId', async () => {
    const playersService = TestBed.inject(PlayersService);
    const addPlayerSpy = vi.spyOn(playersService, 'addPlayer').mockReturnValue(of({
      id: 'guest-1',
      firstName: 'Guest',
      lastName: 'Player',
      jerseyNumber: 99,
      isGuest: true,
      teamId: 't1',
    } as any));

    await component['performAddGuestPlayer']('Guest', 'Player', 99);

    expect(addPlayerSpy).toHaveBeenCalledWith('t1', {
      firstName: 'Guest',
      lastName: 'Player',
      jerseyNumber: 99,
      isGuest: true,
    });
  });

  it('should create opponent dossier and update state when createOpponentDossier is invoked', async () => {
    const oppService = TestBed.inject(OpponentsService);
    component['event'].set({ id: 'e1', type: 'game', opponent: 'Thunder FC' } as any);

    await component['createOpponentDossier']();

    expect(oppService.findOrCreateOpponent).toHaveBeenCalledWith('t1', {
      name: 'Thunder FC',
      eventId: 'e1',
    });
    expect(component['opponentDossier']()).toEqual(expect.objectContaining({
      id: 'opp-created',
      name: 'Thunder FC',
    }));
    expect(component['showOpponentIntel']()).toBe(true);
  });

  it('should support 1-2-5-1 formation (2 DEF, 5 MID, 1 FWD)', async () => {
    const customLineup = [
      { id: 'l1', eventId: 'e1', playerId: 'p1', slotIndex: 0, status: 'starting', positionName: 'GK', player: { id: 'p1', firstName: 'Goal', lastName: 'Keeper', jerseyNumber: 1 } },
      { id: 'l2', eventId: 'e1', playerId: 'p2', slotIndex: 2, status: 'starting', positionName: 'DEF', player: { id: 'p2', firstName: 'Def', lastName: 'One', jerseyNumber: 2 } },
      { id: 'l3', eventId: 'e1', playerId: 'p3', slotIndex: 4, status: 'starting', positionName: 'DEF', player: { id: 'p3', firstName: 'Def', lastName: 'Two', jerseyNumber: 4 } },
      { id: 'l4', eventId: 'e1', playerId: 'p4', slotIndex: 6, status: 'starting', positionName: 'MID', player: { id: 'p4', firstName: 'Mid', lastName: 'One', jerseyNumber: 5 } },
      { id: 'l5', eventId: 'e1', playerId: 'p5', slotIndex: 7, status: 'starting', positionName: 'MID', player: { id: 'p5', firstName: 'Mid', lastName: 'Two', jerseyNumber: 6 } },
      { id: 'l6', eventId: 'e1', playerId: 'p6', slotIndex: 8, status: 'starting', positionName: 'MID', player: { id: 'p6', firstName: 'Mid', lastName: 'Three', jerseyNumber: 7 } },
      { id: 'l7', eventId: 'e1', playerId: 'p7', slotIndex: 9, status: 'starting', positionName: 'MID', player: { id: 'p7', firstName: 'Mid', lastName: 'Four', jerseyNumber: 8 } },
      { id: 'l8', eventId: 'e1', playerId: 'p8', slotIndex: 10, status: 'starting', positionName: 'MID', player: { id: 'p8', firstName: 'Mid', lastName: 'Five', jerseyNumber: 9 } },
      { id: 'l9', eventId: 'e1', playerId: 'p9', slotIndex: 13, status: 'starting', positionName: 'FWD', player: { id: 'p9', firstName: 'Fwd', lastName: 'Solo', jerseyNumber: 10 } },
    ];

    const eventsService = TestBed.inject(EventsService);
    vi.spyOn(eventsService, 'getLineup').mockReturnValue(of(customLineup as any));

    await component['loadData']('t1', 'e1');

    const slots = component['slots']();
    expect(slots.length).toBe(9);
    expect(slots.map(s => s.slotIndex)).toEqual([0, 2, 4, 6, 7, 8, 9, 10, 13]);
    expect(slots.filter(s => s.positionName === 'DEF').length).toBe(2);
    expect(slots.filter(s => s.positionName === 'MID').length).toBe(5);
    expect(slots.filter(s => s.positionName === 'FWD').length).toBe(1);
  });

  it('should support 3-2-2-1 formation with CDM and CAM slot indices', async () => {
    const customLineup = [
      { id: 'l1', eventId: 'e1', playerId: 'p1', slotIndex: 0, status: 'starting', positionName: 'GK', player: { id: 'p1', firstName: 'GK', lastName: 'Keeper', jerseyNumber: 1 } },
      { id: 'l2', eventId: 'e1', playerId: 'p2', slotIndex: 2, status: 'starting', positionName: 'DEF', player: { id: 'p2', firstName: 'D', lastName: '1', jerseyNumber: 2 } },
      { id: 'l3', eventId: 'e1', playerId: 'p3', slotIndex: 3, status: 'starting', positionName: 'DEF', player: { id: 'p3', firstName: 'D', lastName: '2', jerseyNumber: 3 } },
      { id: 'l4', eventId: 'e1', playerId: 'p4', slotIndex: 4, status: 'starting', positionName: 'DEF', player: { id: 'p4', firstName: 'D', lastName: '3', jerseyNumber: 4 } },
      { id: 'l5', eventId: 'e1', playerId: 'p5', slotIndex: 16, status: 'starting', positionName: 'MID', player: { id: 'p5', firstName: 'CDM', lastName: '1', jerseyNumber: 5 } },
      { id: 'l6', eventId: 'e1', playerId: 'p6', slotIndex: 17, status: 'starting', positionName: 'MID', player: { id: 'p6', firstName: 'CDM', lastName: '2', jerseyNumber: 6 } },
      { id: 'l7', eventId: 'e1', playerId: 'p7', slotIndex: 19, status: 'starting', positionName: 'MID', player: { id: 'p7', firstName: 'CAM', lastName: '1', jerseyNumber: 7 } },
      { id: 'l8', eventId: 'e1', playerId: 'p8', slotIndex: 20, status: 'starting', positionName: 'MID', player: { id: 'p8', firstName: 'CAM', lastName: '2', jerseyNumber: 8 } },
      { id: 'l9', eventId: 'e1', playerId: 'p9', slotIndex: 13, status: 'starting', positionName: 'FWD', player: { id: 'p9', firstName: 'Fwd', lastName: 'Solo', jerseyNumber: 9 } },
    ];

    const eventsService = TestBed.inject(EventsService);
    vi.spyOn(eventsService, 'getLineup').mockReturnValue(of(customLineup as any));

    await component['loadData']('t1', 'e1');

    const slots = component['slots']();
    expect(slots.length).toBe(9);
    expect(slots.map(s => s.slotIndex)).toEqual([0, 2, 3, 4, 13, 16, 17, 19, 20]);
    expect(slots.filter(s => s.positionName === 'MID').length).toBe(4);
  });

  it('should not load a phantom 10th player into slots when database has 10 starters for a 9v9 event', async () => {
    const tenStarters = Array.from({ length: 10 }, (_, i) => ({
      id: `l${i + 1}`,
      eventId: 'e1',
      playerId: `p${i + 1}`,
      slotIndex: i,
      status: 'starting' as const,
      positionName: 'MID',
      player: { id: `p${i + 1}`, firstName: `P`, lastName: `${i + 1}`, jerseyNumber: i + 1 },
    }));

    const eventsService = TestBed.inject(EventsService);
    vi.spyOn(eventsService, 'getLineup').mockReturnValue(of(tenStarters as any));

    await component['loadData']('t1', 'e1');

    const slots = component['slots']();
    // Must be capped at fieldCount (9)
    expect(slots.length).toBe(9);
  });

  it('should dynamically refresh available guests and present radio selection alert when unassigned guest exists', async () => {
    const playersService = TestBed.inject(PlayersService);
    const alertCtrl = TestBed.inject(AlertController);
    const createAlertSpy = vi.spyOn(alertCtrl, 'create').mockResolvedValue({
      present: vi.fn().mockResolvedValue(undefined),
    } as any);

    vi.spyOn(playersService, 'getGuestPlayers').mockReturnValue(of([
      { id: 'gwen-1', firstName: 'Gwen', lastName: 'Stacy', jerseyNumber: 15, isGuest: true, isActive: true },
    ] as any));

    await component['addGuestPlayer']();

    expect(playersService.getGuestPlayers).toHaveBeenCalledWith('t1');
    expect(createAlertSpy).toHaveBeenCalledWith(expect.objectContaining({
      header: 'Add Guest Player',
      message: 'Select an existing guest player or create a new one:',
      inputs: expect.arrayContaining([
        expect.objectContaining({ value: 'gwen-1', label: 'Gwen Stacy (#15)' }),
      ]),
    }));
  });

  it('should present informative alert when all existing guests are already in lineup', async () => {
    const playersService = TestBed.inject(PlayersService);
    const alertCtrl = TestBed.inject(AlertController);
    const createAlertSpy = vi.spyOn(alertCtrl, 'create').mockResolvedValue({
      present: vi.fn().mockResolvedValue(undefined),
    } as any);

    // Gwen is already in component players
    component['players'].set([
      { id: 'gwen-1', firstName: 'Gwen', lastName: 'Stacy', jerseyNumber: 15, isGuest: true, isActive: true } as any,
    ]);

    vi.spyOn(playersService, 'getGuestPlayers').mockReturnValue(of([
      { id: 'gwen-1', firstName: 'Gwen', lastName: 'Stacy', jerseyNumber: 15, isGuest: true, isActive: true },
    ] as any));

    await component['addGuestPlayer']();

    expect(createAlertSpy).toHaveBeenCalledWith(expect.objectContaining({
      header: 'Add Guest Player',
      message: 'All existing guest players are already in this game. Would you like to create a new guest player?',
    }));
  });

  it('should default to 3-4-1 formation (slots 0, 2, 3, 4, 7, 9, 13, 18, 21) when no custom lineup exists', async () => {
    const eventsService = TestBed.inject(EventsService);
    // Return empty lineup so defaultSlots are applied
    vi.spyOn(eventsService, 'getLineup').mockReturnValue(of([]));

    await component.loadData('t1', 'e1', true);

    const slots = component['slots']();
    expect(slots.length).toBe(9);
    expect(slots.map(s => s.slotIndex)).toEqual([0, 2, 3, 4, 7, 9, 13, 18, 21]);
    expect(component['currentFormation']()).toBe('3-4-1');

    const defs = slots.filter(s => s.positionName === 'DEF');
    const mids = slots.filter(s => s.positionName === 'MID');
    const fwds = slots.filter(s => s.positionName === 'FWD');
    expect(defs.length).toBe(3);
    expect(mids.length).toBe(4);
    expect(fwds.length).toBe(1);
  });

  it('should switch formations between 3-4-1 and 3-3-2 using applyFormationPreset', async () => {
    const eventsService = TestBed.inject(EventsService);
    vi.spyOn(eventsService, 'getLineup').mockReturnValue(of([]));
    await component.loadData('t1', 'e1', true);

    expect(component['currentFormation']()).toBe('3-4-1');

    // Switch to 3-3-2
    component['applyFormationPreset']('3-3-2');
    expect(component['slots']().map(s => s.slotIndex)).toEqual([0, 2, 3, 4, 7, 8, 9, 12, 14]);
    expect(component['currentFormation']()).toBe('3-3-2');

    // Switch back to 3-4-1
    component['applyFormationPreset']('3-4-1');
    expect(component['slots']().map(s => s.slotIndex)).toEqual([0, 2, 3, 4, 7, 9, 13, 18, 21]);
    expect(component['currentFormation']()).toBe('3-4-1');
  });

  it('should assign on-field player to empty slot when clicking empty slot first then clicking on-field player', async () => {
    await fixture.whenStable();

    // Select empty slot index 18 (e.g. CDM)
    component['selectedSlotIndex'].set(18);

    // Now tap an on-field player (e.g. p8 who is at slot 12)
    const p8 = component['players']().find(p => p.id === 'p8')!;
    component['handlePitchPlayerSelected']({ player: p8 as any, event: new MouseEvent('click') });

    const p8Slot = component['slots']().find(s => s.playerId === 'p8');
    expect(p8Slot).toBeDefined();
    expect(p8Slot?.slotIndex).toBe(18);
    expect(component['selectedSlotIndex']()).toBeNull();
  });

  it('should start with isDirty as false after loading and navigate without saving when Go Live is clicked', async () => {
    await fixture.whenStable();

    expect(component.isDirty()).toBe(false);

    const eventsService = TestBed.inject(EventsService);
    const router = TestBed.inject(Router);
    const saveSpy = vi.spyOn(eventsService, 'saveLineup');
    const navigateSpy = vi.spyOn(router, 'navigate');

    await component['onSave'](true);

    expect(saveSpy).not.toHaveBeenCalled();
    expect(navigateSpy).toHaveBeenCalledWith(['/teams', 't1', 'events', 'e1', 'console']);
  });

  it('should mark isDirty as true when modifying lineup and call saveLineup when saving', async () => {
    await fixture.whenStable();

    // Modify a slot
    component['updateSlot'](1, 'playerId', 'p10');
    expect(component.isDirty()).toBe(true);

    const eventsService = TestBed.inject(EventsService);
    const saveSpy = vi.spyOn(eventsService, 'saveLineup').mockReturnValue(of([]));

    await component['onSave'](false);

    expect(saveSpy).toHaveBeenCalled();
    expect(component.isDirty()).toBe(false);
  });

  describe('Basketball Lineup and Formation Support', () => {
    beforeEach(() => {
      (component as any).team.set({
        id: 't-bball',
        name: 'Hoop Stars',
        sport: {
          name: 'Basketball',
          positionTypes: ['PG', 'SG', 'SF', 'PF', 'C'],
        },
      });
      (component as any).event.set({
        id: 'e-bball',
        playersOnField: 5,
        periodCount: 4,
      });
    });

    it('should return basketball positions [PG, SG, SF, PF, C]', () => {
      expect((component as any).positionOptions()).toEqual(['PG', 'SG', 'SF', 'PF', 'C']);
    });

    it('should return basketball formation sets in availableFormations', () => {
      const formations = (component as any).availableFormations();
      expect(formations.length).toBeGreaterThan(0);
      expect(formations.some((f: any) => f.name === '5-Out Motion')).toBe(true);
      expect(formations.some((f: any) => f.name === 'Standard (PG, SG, SF, PF, C)')).toBe(true);
      expect(formations.some((f: any) => f.name === 'Horns (Pick & Roll)')).toBe(true);
    });

    it('should update basketballFormation when applyFormationPreset is called', () => {
      expect((component as any).currentFormation()).toBe('Standard (PG, SG, SF, PF, C)');

      (component as any).applyFormationPreset('5-Out Motion');
      expect((component as any).basketballFormation()).toBe('5-Out Motion');
      expect((component as any).currentFormation()).toBe('5-Out Motion');

      (component as any).applyFormationPreset('2-3 Zone');
      expect((component as any).basketballFormation()).toBe('2-3 Zone');
      expect((component as any).currentFormation()).toBe('2-3 Zone');
    });
  });

  describe('Volleyball Starting Lineup & Rotation', () => {
    const vbPlayers = [
      { id: 'vb-s', firstName: 'Jordyn', lastName: 'Poulter', jerseyNumber: 1, preferredPosition: 'Setter', isActive: true },
      { id: 'vb-oh1', firstName: 'Alexa', lastName: 'Gray', jerseyNumber: 10, preferredPosition: 'Outside Hitter', isActive: true },
      { id: 'vb-mb1', firstName: 'Serena', lastName: 'Gray', jerseyNumber: 11, preferredPosition: 'Middle Blocker', isActive: true },
      { id: 'vb-opp', firstName: 'Heidy', lastName: 'Casanova', jerseyNumber: 14, preferredPosition: 'Opposite Hitter, Outside Hitter', isActive: true },
      { id: 'vb-oh2', firstName: 'Roni', lastName: 'Jones-Perry', jerseyNumber: 12, preferredPosition: 'Outside Hitter', isActive: true },
      { id: 'vb-mb2', firstName: 'Tori', lastName: 'Dixon', jerseyNumber: 6, preferredPosition: 'Middle Blocker', isActive: true },
      { id: 'vb-lib', firstName: 'Manami', lastName: 'Kojima', jerseyNumber: 16, preferredPosition: 'Libero', isActive: true },
      { id: 'vb-ds', firstName: 'Skylar', lastName: 'Fields', jerseyNumber: 5, preferredPosition: 'Defensive Specialist', isActive: true },
    ];

    beforeEach(() => {
      (component as any).team.set({
        id: 't-vb',
        name: 'Apex Spikers VB',
        sport: {
          name: 'Volleyball',
          positionTypes: ['Setter', 'Outside Hitter', 'Opposite Hitter', 'Middle Blocker', 'Libero', 'Defensive Specialist'],
        },
      });
      (component as any).event.set({
        id: 'e-vb',
        playersOnField: 6,
      });
      (component as any).players.set(vbPlayers);
      (component as any).slots.set([
        { slotIndex: 0, positionName: 'Setter', playerId: 'vb-s' },
        { slotIndex: 1, positionName: 'Middle Blocker', playerId: 'vb-mb1' },
        { slotIndex: 2, positionName: 'Outside Hitter', playerId: 'vb-oh1' },
        { slotIndex: 3, positionName: 'Opposite Hitter', playerId: 'vb-opp' },
        { slotIndex: 4, positionName: 'Outside Hitter', playerId: 'vb-oh2' },
        { slotIndex: 5, positionName: 'Middle Blocker', playerId: 'vb-mb2' },
        { slotIndex: 99, positionName: 'Libero', playerId: 'vb-lib' },
      ]);
    });

    it('should move positionName WITH the player when swapping two Volleyball court players', () => {
      // Select Serena Gray (MB at Z2/slot 1)
      component['handlePitchPlayerSelected']({ player: vbPlayers[2] as any, event: new MouseEvent('click') });
      // Tap Alexa Gray (OH at Z3/slot 2) to swap
      component['handlePitchPlayerSelected']({ player: vbPlayers[1] as any, event: new MouseEvent('click') });

      const slots = component['slots']();
      const z2 = slots.find((s) => s.slotIndex === 1);
      const z3 = slots.find((s) => s.slotIndex === 2);

      expect(z2?.playerId).toBe('vb-oh1');
      expect(z2?.positionName).toBe('Outside Hitter');
      expect(z3?.playerId).toBe('vb-mb1');
      expect(z3?.positionName).toBe('Middle Blocker');
    });

    it('should preserve player positionName when moving to an empty Volleyball zone', () => {
      // Clear Z3 (slot 2)
      component['updateSlotBySlotIndex'](2, 'playerId', null);
      // Select Serena Gray (MB at Z2/slot 1) and move to empty Z3 (slot 2)
      component['assignPlayerToSlot']('vb-mb1', 2);

      const slots = component['slots']();
      const z2 = slots.find((s) => s.slotIndex === 1);
      const z3 = slots.find((s) => s.slotIndex === 2);

      expect(z2?.playerId).toBeNull();
      expect(z3?.playerId).toBe('vb-mb1');
      expect(z3?.positionName).toBe('Middle Blocker');
    });

    it('should auto-fill a player preferred position when assigned to a Volleyball zone', () => {
      // Assign Skylar Fields (Defensive Specialist) to Z5 (currently Outside Hitter)
      component['updateSlotBySlotIndex'](4, 'playerId', 'vb-ds');
      const z5 = component['slots']().find((s) => s.slotIndex === 4);
      expect(z5?.playerId).toBe('vb-ds');
      expect(z5?.positionName).toBe('Defensive Specialist');
    });

    it('should rotate both players and roles clockwise and update rotation label', () => {
      expect((component as any).volleyballRotationLabel()).toBe('R1 · Setter Z1');

      component['rotateStartingLineup']();

      const slots = component['slots']();
      // Z1 (slot 0) receives old Z2 (slot 1: vb-mb1 / Middle Blocker)
      expect(slots.find((s) => s.slotIndex === 0)).toEqual({
        slotIndex: 0,
        playerId: 'vb-mb1',
        positionName: 'Middle Blocker',
      });
      // Z6 (slot 5) receives old Z1 (slot 0: vb-s / Setter)
      expect(slots.find((s) => s.slotIndex === 5)).toEqual({
        slotIndex: 5,
        playerId: 'vb-s',
        positionName: 'Setter',
      });
      expect((component as any).volleyballRotationLabel()).toBe('R2 · Setter Z6');
    });

    it('should exclude Libero (slot 99) from volleyballCourtPlayers so it never overlaps Z5', () => {
      const courtPlayers = (component as any).volleyballCourtPlayers();
      expect(courtPlayers.length).toBe(6);
      expect(courtPlayers.some((p: any) => p.slotIndex === 99 || p.id === 'vb-lib')).toBe(false);
    });

    it('should order volleyballListSlots clockwise as BR (Z1), BM (Z6), BL (Z5), LF (Z4), MF (Z3), FR (Z2)', () => {
      const ordered = (component as any).volleyballListSlots().map((s: any) => s.slotIndex);
      expect(ordered).toEqual([0, 5, 4, 3, 2, 1]);
    });

    it('should auto-fill empty Volleyball slots into standard 5-1 rotation from player preferred positions', () => {
      (component as any).slots.set([
        { slotIndex: 0, positionName: 'Setter', playerId: null },
        { slotIndex: 1, positionName: 'Outside Hitter', playerId: null },
        { slotIndex: 2, positionName: 'Middle Blocker', playerId: null },
        { slotIndex: 3, positionName: 'Opposite Hitter', playerId: null },
        { slotIndex: 4, positionName: 'Outside Hitter', playerId: null },
        { slotIndex: 5, positionName: 'Middle Blocker', playerId: null },
        { slotIndex: 99, positionName: 'Libero', playerId: null },
      ]);

      component['autoFillVolleyballLineup']();

      const slots = component['slots']();
      expect(slots.find((s) => s.slotIndex === 0)?.playerId).toBe('vb-s');
      expect(slots.find((s) => s.slotIndex === 1)?.playerId).toBe('vb-oh1');
      expect(slots.find((s) => s.slotIndex === 2)?.playerId).toBe('vb-mb1');
      expect(slots.find((s) => s.slotIndex === 3)?.playerId).toBe('vb-opp');
      expect(slots.find((s) => s.slotIndex === 4)?.playerId).toBe('vb-oh2');
      expect(slots.find((s) => s.slotIndex === 5)?.playerId).toBe('vb-mb2');
      expect(slots.find((s) => s.slotIndex === 99)?.playerId).toBe('vb-lib');
    });
  });
});
