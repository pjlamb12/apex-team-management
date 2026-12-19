export type GoalCategory =
  | 'technical'
  | 'tactical'
  | 'physical'
  | 'mental'
  | 'positional'
  | 'general';

export type GoalStatus = 'in_progress' | 'mastered' | 'achieved' | 'deferred';

export type GoalMasteryStage = 'emerging' | 'developing' | 'mastered';

export type GoalTimeframe =
  | 'pre_season'
  | 'mid_season'
  | 'post_season'
  | 'full_season'
  | 'custom';

export type ObservationContext = 'game' | 'practice' | 'one_on_one' | 'general';

export interface GoalPresetDefinition {
  title: string;
  category: GoalCategory;
  description: string;
  defaultTimeframe: GoalTimeframe;
  suggestedFocus: string;
}

export interface PlayerGoalNote {
  id: string;
  goalId: string;
  teamId: string;
  playerId: string;
  eventId?: string | null;
  stage?: GoalMasteryStage | null;
  note: string;
  observedAt: string;
  createdAt: string;
  updatedAt: string;
  event?: {
    id: string;
    type: string;
    opponent?: string | null;
    scheduledAt: string;
  } | null;
}

export interface PlayerGoal {
  id: string;
  teamId: string;
  playerId: string;
  seasonId?: string | null;
  title: string;
  category: GoalCategory;
  status: GoalStatus;
  masteryStage: GoalMasteryStage;
  timeframe: GoalTimeframe;
  targetDate?: string | null;
  description?: string | null;
  baselineAssessment?: string | null;
  notes?: PlayerGoalNote[];
  createdAt: string;
  updatedAt: string;
  player?: {
    id: string;
    firstName: string;
    lastName: string;
    jerseyNumber?: number | null;
    preferredPosition?: string | null;
  };
}

export interface CreatePlayerGoalDto {
  playerId: string;
  seasonId?: string | null;
  title: string;
  category: GoalCategory;
  timeframe?: GoalTimeframe;
  targetDate?: string | null;
  description?: string | null;
  baselineAssessment?: string | null;
  masteryStage?: GoalMasteryStage;
}

export interface UpdatePlayerGoalDto {
  title?: string;
  category?: GoalCategory;
  status?: GoalStatus;
  masteryStage?: GoalMasteryStage;
  timeframe?: GoalTimeframe;
  targetDate?: string | null;
  description?: string | null;
  baselineAssessment?: string | null;
}

export interface CreateGoalNoteDto {
  eventId?: string | null;
  stage?: GoalMasteryStage | null;
  note: string;
  observedAt?: string;
}

export interface TeamGoalsSummary {
  totalGoals: number;
  activeGoals: number;
  masteredGoals: number;
  goalsByCategory: Record<GoalCategory, number>;
  goalsByStage: Record<GoalMasteryStage, number>;
  playerGoalsCount: Array<{
    playerId: string;
    firstName: string;
    lastName: string;
    jerseyNumber?: number | null;
    totalGoals: number;
    masteredGoals: number;
  }>;
}

export const DEFAULT_GOAL_PRESETS: GoalPresetDefinition[] = [
  {
    title: 'Scan Field Before Receiving',
    category: 'tactical',
    description: 'Look over shoulders and check passing lanes prior to touching the ball to speed up decision making.',
    defaultTimeframe: 'mid_season',
    suggestedFocus: 'Tactical awareness & Scanning speed',
  },
  {
    title: 'Weak-Foot Passing Accuracy',
    category: 'technical',
    description: 'Confidently receive, control, and distribute short-to-medium range passes using non-dominant foot.',
    defaultTimeframe: 'full_season',
    suggestedFocus: 'Technical balance & Dual-foot competency',
  },
  {
    title: '1v1 Defensive Body Stance & Patience',
    category: 'tactical',
    description: 'Stay low, jockey on balls of feet, delay attacker, and poke-tackle without diving in or fouling.',
    defaultTimeframe: 'mid_season',
    suggestedFocus: 'Defensive fundamentals & Composure',
  },
  {
    title: 'First-Touch into Open Space',
    category: 'technical',
    description: 'Direct first touch away from incoming pressure into attacking space rather than killing ball dead.',
    defaultTimeframe: 'pre_season',
    suggestedFocus: 'Cushioned touch & Positive momentum',
  },
  {
    title: 'Finishing Composure & Shot Selection',
    category: 'technical',
    description: 'Place shots into low corners with inside foot rather than blasting with power in 1v1 keeper moments.',
    defaultTimeframe: 'mid_season',
    suggestedFocus: 'Composure in final third & Target placement',
  },
  {
    title: 'Vocal Communication & Field Leadership',
    category: 'mental',
    description: 'Actively call "man on", "time", "turn", organize defensive shape, and encourage teammates positively.',
    defaultTimeframe: 'full_season',
    suggestedFocus: 'Leadership, Team cohesion, & Voice',
  },
  {
    title: 'High-Workrate Transition Recovery',
    category: 'physical',
    description: 'Immediately sprint back into defensive position upon turnover without hesitation or head drops.',
    defaultTimeframe: 'full_season',
    suggestedFocus: 'Work rate, Pressing stamina, & Resilience',
  },
  {
    title: 'Goalkeeper Command of Box & Distribution',
    category: 'positional',
    description: 'Loudly claim aerial crosses with "Keeper!", organize wall on set pieces, and bowl/throw accurate counters.',
    defaultTimeframe: 'full_season',
    suggestedFocus: 'Box dominance & Quick counter-attack release',
  },
];

export const VOLLEYBALL_GOAL_PRESETS: GoalPresetDefinition[] = [
  {
    title: 'Serve Receive Platform Consistency',
    category: 'technical',
    description: 'Establish an early, angled platform and pass float/topspin serves cleanly to target zone (2.3+ pass avg).',
    defaultTimeframe: 'mid_season',
    suggestedFocus: 'Early footwork, quiet platform, & target control',
  },
  {
    title: 'Approach Timing & High Contact Point',
    category: 'technical',
    description: 'Wait for setter release, execute an explosive 3-step approach, and contact the ball at peak reach.',
    defaultTimeframe: 'full_season',
    suggestedFocus: 'Explosive approach, arm swing mechanics, & shot range',
  },
  {
    title: 'Aggressive Tough Serving & Low Errors',
    category: 'technical',
    description: 'Hit designated seam zones consistently with a repeatable toss while keeping service errors under 10%.',
    defaultTimeframe: 'mid_season',
    suggestedFocus: 'Consistent toss, flat float contact, & zone accuracy',
  },
  {
    title: 'Block Closing & Net Penetration',
    category: 'tactical',
    description: 'Read setter cues early, close seams with pin/middle blockers, and press hands over the net without netting.',
    defaultTimeframe: 'full_season',
    suggestedFocus: 'Eye sequencing, lateral footwork, & hand seal',
  },
  {
    title: 'Back-Row Defensive Readiness & Pursuit',
    category: 'physical',
    description: 'Hold balanced base position at contact, read hitter shoulder angle, and pursue every tip or deflection.',
    defaultTimeframe: 'mid_season',
    suggestedFocus: 'Defensive stance, anticipation, & relentless pursuit',
  },
  {
    title: 'Court Communication & Next-Ball Mentality',
    category: 'mental',
    description: 'Call seams loudly ("Mine!", "Free!", "Short!"), celebrate teammates, and immediately reset after errors.',
    defaultTimeframe: 'full_season',
    suggestedFocus: 'Vocal leadership, court awareness, & composure',
  },
];

export const BASKETBALL_GOAL_PRESETS: GoalPresetDefinition[] = [
  {
    title: 'Free Throw Routine & Consistency',
    category: 'technical',
    description: 'Use the same pre-shot routine every trip to the line with balanced base and high follow-through.',
    defaultTimeframe: 'full_season',
    suggestedFocus: 'Shooting mechanics, focus, & pressure composure',
  },
  {
    title: 'Weak-Hand Ball Handling Under Pressure',
    category: 'technical',
    description: 'Keep head up and comfortably attack, protect, and finish with the off-hand against ball pressure.',
    defaultTimeframe: 'full_season',
    suggestedFocus: 'Off-hand confidence, low dribble, & court vision',
  },
  {
    title: 'Help-Side Defensive Positioning & Closeouts',
    category: 'tactical',
    description: 'See ball and man in help position, rotate early on drives, and close out under control with high hands.',
    defaultTimeframe: 'mid_season',
    suggestedFocus: 'Help rotation, stance discipline, & closeout balance',
  },
  {
    title: 'Box-Out Discipline & Rebounding',
    category: 'physical',
    description: 'Find a body on every shot release, make contact before pursuing the ball, and secure rebounds with two hands.',
    defaultTimeframe: 'mid_season',
    suggestedFocus: 'Contact first, effort, & defensive glass control',
  },
  {
    title: 'Decision Making & Low Turnovers',
    category: 'tactical',
    description: 'Jump-stop in the paint, read weak-side kickouts, and value every possession under press pressure.',
    defaultTimeframe: 'full_season',
    suggestedFocus: 'Spacing awareness, poise, & passing accuracy',
  },
  {
    title: 'Vocal Defensive Leadership & Communication',
    category: 'mental',
    description: 'Call screens ("Left!", "Switch!", "Help!"), encourage teammates, and maintain energy through runs.',
    defaultTimeframe: 'full_season',
    suggestedFocus: 'Floor communication, toughness, & team leadership',
  },
];

export function getGoalPresetsForSport(sportName?: string | null): GoalPresetDefinition[] {
  const normalized = (sportName || '').trim().toLowerCase();
  if (normalized === 'volleyball') {
    return VOLLEYBALL_GOAL_PRESETS;
  }
  if (normalized === 'basketball') {
    return BASKETBALL_GOAL_PRESETS;
  }
  return DEFAULT_GOAL_PRESETS;
}
