import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular/standalone';
import { Player } from '@apex-team/shared/util/models';
import { VolleyballFocusModalComponent } from './volleyball-focus-modal';
import { DEFAULT_VOLLEYBALL_FOCUS } from './volleyball-focus.model';

describe('VolleyballFocusModalComponent', () => {
  let component: VolleyballFocusModalComponent;
  let fixture: ComponentFixture<VolleyballFocusModalComponent>;
  let modalCtrlMock: { dismiss: ReturnType<typeof vi.fn> };

  const players: Player[] = [
    { id: 'p2', firstName: 'Alexa', lastName: 'Gray', jerseyNumber: 10, preferredPosition: 'Outside Hitter' },
    { id: 'p1', firstName: 'Jordyn', lastName: 'Poulter', jerseyNumber: 1, preferredPosition: 'Setter' },
  ];

  beforeEach(async () => {
    modalCtrlMock = { dismiss: vi.fn().mockResolvedValue(true) };

    await TestBed.configureTestingModule({
      imports: [VolleyballFocusModalComponent],
      providers: [{ provide: ModalController, useValue: modalCtrlMock }],
    }).compileComponents();

    fixture = TestBed.createComponent(VolleyballFocusModalComponent);
    component = fixture.componentInstance;
    component.players = players;
    component.currentConfig = DEFAULT_VOLLEYBALL_FOCUS;
    component.currentSetNumber = 2;
    fixture.detectChanges();
  });

  it('should create and sort players by jersey number', () => {
    expect(component).toBeTruthy();
    expect(component['sortedPlayers']().map((p) => p.id)).toEqual(['p1', 'p2']);
  });

  it('should allow selecting stat focus presets and dismiss with selected sections', () => {
    component['setMode']('stats');
    component['applyPreset'](['passing', 'defense']);
    expect(component['canApply']()).toBe(true);

    component['apply']();
    expect(modalCtrlMock.dismiss).toHaveBeenCalledWith(
      {
        mode: 'stats',
        sections: ['passing', 'defense'],
        focusedPlayerId: null,
      },
      'confirm'
    );
  });

  it('should disable Apply in stats mode when no sections are selected', () => {
    component['setMode']('stats');
    component['applyPreset']([]);
    expect(component['canApply']()).toBe(false);
  });

  it('should auto-select first player and dismiss with player config in single-player mode', () => {
    component['setMode']('single-player');
    expect(component['selectedPlayerId']()).toBe('p1');

    component['selectPlayer']('p2');
    component['toggleSection']('setting'); // remove setting
    component['apply']();

    expect(modalCtrlMock.dismiss).toHaveBeenCalledWith(
      {
        mode: 'single-player',
        sections: ['attacking', 'serving', 'passing', 'defense'],
        focusedPlayerId: 'p2',
      },
      'confirm'
    );
  });

  it('should hide match-controls option and score-only preset when isPractice is true', () => {
    fixture.componentRef.setInput('isPractice', true);
    component.ngOnInit();
    fixture.detectChanges();

    expect(component['sectionOptions'].some((o) => o.id === 'match-controls')).toBe(false);
    expect(component['presets'].some((p) => p.id === 'score-only')).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Focus Mode · Practice');
  });
});
