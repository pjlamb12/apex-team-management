export type VolleyballFocusModeType = 'full' | 'stats' | 'single-player';

export type VolleyballStatSection =
  | 'match-controls'
  | 'attacking'
  | 'serving'
  | 'passing'
  | 'setting'
  | 'defense';

export interface VolleyballFocusConfig {
  mode: VolleyballFocusModeType;
  sections: VolleyballStatSection[];
  focusedPlayerId: string | null;
}

export interface VolleyballStatSectionOption {
  id: VolleyballStatSection;
  label: string;
  shortLabel: string;
  description: string;
}

export const ALL_VOLLEYBALL_SECTIONS: VolleyballStatSection[] = [
  'match-controls',
  'attacking',
  'serving',
  'passing',
  'setting',
  'defense',
];

export const PLAYER_VOLLEYBALL_SECTIONS: VolleyballStatSection[] = [
  'attacking',
  'serving',
  'passing',
  'setting',
  'defense',
];

export const VOLLEYBALL_STAT_SECTION_OPTIONS: VolleyballStatSectionOption[] = [
  {
    id: 'match-controls',
    label: 'Score & Match Controls',
    shortLabel: 'Score & Ops',
    description: '+ Pt Us, + Pt Opp, Rotate, Libero Swap, Undo',
  },
  {
    id: 'attacking',
    label: 'Attacking / Hitting',
    shortLabel: 'Attacking',
    description: 'Kill (+Pt), Hit Attempt, Hit Error',
  },
  {
    id: 'serving',
    label: 'Serving',
    shortLabel: 'Serving',
    description: 'Ace (+Pt), Serve Attempt, Service Error',
  },
  {
    id: 'passing',
    label: 'Passing (Serve Receive)',
    shortLabel: 'Passing',
    description: 'Pass 3, 2, 1, Overpass, Pass 0',
  },
  {
    id: 'setting',
    label: 'Setting',
    shortLabel: 'Setting',
    description: 'Assist, Set Attempt, Set Error',
  },
  {
    id: 'defense',
    label: 'Defense & Blocking',
    shortLabel: 'Defense',
    description: 'Block (+Pt), Block Touch, Dig',
  },
];

export interface VolleyballFocusPreset {
  id: string;
  label: string;
  sections: VolleyballStatSection[];
}

export const VOLLEYBALL_FOCUS_PRESETS: VolleyballFocusPreset[] = [
  {
    id: 'score-only',
    label: 'Score Only',
    sections: ['match-controls'],
  },
  {
    id: 'serve-pass',
    label: 'Serve & Pass',
    sections: ['serving', 'passing', 'defense'],
  },
  {
    id: 'offense',
    label: 'Offense & Net',
    sections: ['attacking', 'setting', 'defense'],
  },
  {
    id: 'all',
    label: 'All Sections',
    sections: [...ALL_VOLLEYBALL_SECTIONS],
  },
];

export const DEFAULT_VOLLEYBALL_FOCUS: VolleyballFocusConfig = {
  mode: 'full',
  sections: [...ALL_VOLLEYBALL_SECTIONS],
  focusedPlayerId: null,
};
