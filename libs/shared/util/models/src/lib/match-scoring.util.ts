export interface ScoringEventLike {
  type?: string;
  eventType?: string;
  score?: number;
  isOverpass?: boolean;
  quality?: string;
  points?: number;
  payload?: Record<string, unknown> | null;
  [key: string]: unknown;
}

export interface VolleyballSetRules {
  bestOfSets: number;
  setScoreGoal: number;
  winByTwo: boolean;
  pointCap: number | null;
  decidingSetScoreGoal: number;
  decidingSetPointCap: number | null;
}

export const DEFAULT_VOLLEYBALL_SET_RULES: VolleyballSetRules = {
  bestOfSets: 5,
  setScoreGoal: 25,
  winByTwo: true,
  pointCap: null,
  decidingSetScoreGoal: 15,
  decidingSetPointCap: null,
};

function getEventType(event: ScoringEventLike): string {
  return event.type || event.eventType || '';
}

/**
 * Determines whether a volleyball game event awards a point and to which side.
 * Shared across the live game console, game summary, and video export so all
 * three stay strictly in sync.
 */
export function getVolleyballPointWinner(event: ScoringEventLike): 'us' | 'them' | null {
  const type = getEventType(event);
  if (type === 'KILL' || type === 'ACE' || type === 'BLOCK' || type === 'POINT_WON') {
    return 'us';
  }

  if (
    type === 'SERVICE_ERROR' ||
    type === 'HITTING_ERROR' ||
    type === 'SET_ERROR' ||
    type === 'POINT_LOST' ||
    type === 'OPPONENT_GOAL'
  ) {
    return 'them';
  }

  if (type === 'SERVE_RECEIVE') {
    const payload = (event.payload as Record<string, unknown> | undefined) || {};
    const passScore = payload['score'] !== undefined ? payload['score'] : event.score;
    const isOverpass =
      Boolean(payload['isOverpass']) ||
      Boolean(event.isOverpass) ||
      payload['quality'] === 'OVERPASS' ||
      event.quality === 'OVERPASS';

    if (passScore === 0 && !isOverpass) {
      return 'them';
    }
  }

  return null;
}

/**
 * Checks whether a volleyball set score satisfies the win condition for the given set number.
 */
export function getVolleyballSetWinner(
  teamScore: number,
  opponentScore: number,
  setNumber: number,
  rules?: Partial<VolleyballSetRules>,
): 'us' | 'them' | null {
  const resolved: VolleyballSetRules = {
    bestOfSets: rules?.bestOfSets ?? DEFAULT_VOLLEYBALL_SET_RULES.bestOfSets,
    setScoreGoal: rules?.setScoreGoal ?? DEFAULT_VOLLEYBALL_SET_RULES.setScoreGoal,
    winByTwo: rules?.winByTwo ?? DEFAULT_VOLLEYBALL_SET_RULES.winByTwo,
    pointCap: rules?.pointCap ?? DEFAULT_VOLLEYBALL_SET_RULES.pointCap,
    decidingSetScoreGoal: rules?.decidingSetScoreGoal ?? DEFAULT_VOLLEYBALL_SET_RULES.decidingSetScoreGoal,
    decidingSetPointCap: rules?.decidingSetPointCap ?? DEFAULT_VOLLEYBALL_SET_RULES.decidingSetPointCap,
  };

  const isDecidingSet = setNumber >= resolved.bestOfSets;
  const goal = isDecidingSet ? resolved.decidingSetScoreGoal : resolved.setScoreGoal;
  const cap = isDecidingSet ? resolved.decidingSetPointCap : resolved.pointCap;

  const isSetWon = (winnerScore: number, loserScore: number): boolean => {
    if (winnerScore < goal) return false;
    if (cap !== null && cap > 0 && winnerScore >= cap && winnerScore > loserScore) return true;
    if (resolved.winByTwo) return winnerScore - loserScore >= 2;
    return winnerScore > loserScore;
  };

  if (isSetWon(teamScore, opponentScore)) return 'us';
  if (isSetWon(opponentScore, teamScore)) return 'them';
  return null;
}

/**
 * Returns the point delta for a basketball game event.
 */
export function getBasketballPointDelta(event: ScoringEventLike): { team: number; opponent: number } {
  const type = getEventType(event);
  if (type === 'MADE_1PT') return { team: 1, opponent: 0 };
  if (type === 'MADE_2PT') return { team: 2, opponent: 0 };
  if (type === 'MADE_3PT') return { team: 3, opponent: 0 };
  if (type === 'OPPONENT_SCORE') {
    const payload = (event.payload as Record<string, unknown> | undefined) || {};
    const rawPts = event.points !== undefined ? event.points : payload['points'];
    const parsed = rawPts !== undefined && rawPts !== null ? Number(rawPts) : 2;
    const pts = Number.isFinite(parsed) ? parsed : 2;
    return { team: 0, opponent: pts };
  }
  return { team: 0, opponent: 0 };
}

/**
 * Returns the goal delta for a soccer game event.
 */
export function getSoccerGoalDelta(event: ScoringEventLike): { team: number; opponent: number } {
  const type = getEventType(event);
  if (type === 'GOAL' || type === 'OPPONENT_OWN_GOAL') {
    return { team: 1, opponent: 0 };
  }
  if (type === 'OPPONENT_GOAL' || type === 'OWN_GOAL') {
    return { team: 0, opponent: 1 };
  }
  return { team: 0, opponent: 0 };
}

/**
 * Produces a human-readable period label for a given sport and 1-based period number.
 */
export function getPeriodLabel(
  sportName: string | null | undefined,
  periodNumber: number,
  regulationPeriodCount?: number | null,
): string {
  const normalized = (sportName || '').trim().toLowerCase();

  if (normalized === 'volleyball') {
    return `Set ${periodNumber}`;
  }

  if (normalized === 'basketball') {
    const regCount = regulationPeriodCount || 4;
    if (periodNumber <= regCount) {
      return regCount === 2 ? `H${periodNumber}` : `Q${periodNumber}`;
    }
    return `OT${periodNumber - regCount}`;
  }

  if (normalized === 'soccer') {
    const regCount = regulationPeriodCount || 2;
    if (periodNumber <= regCount) {
      return regCount === 4 ? `Q${periodNumber}` : `${periodNumber}H`;
    }
    return `OT${periodNumber - regCount}`;
  }

  return `Period ${periodNumber}`;
}
