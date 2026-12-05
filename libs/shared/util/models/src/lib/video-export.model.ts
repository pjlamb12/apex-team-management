export interface MatchVideoExportRosterEntry {
  playerId: string;
  firstName: string;
  lastName: string;
  jersey: string | null;
  position: string | null;
}

export interface MatchVideoExportEvent {
  id: string;
  type: string;
  playerId: string | null;
  timestamp: number;
  minuteOccurred?: number | null;
  gameTimeMs?: number | null;
  payload: Record<string, unknown>;
}

export interface MatchVideoExportRally {
  index: number;
  winner: 'us' | 'them';
  scoreAfter: [number, number];
  endedAt: number;
  events: MatchVideoExportEvent[];
}

export interface MatchVideoExportPeriod {
  number: number;
  label: string;
  start: number | null;
  end: number | null;
  finalScore: [number, number];
  events: MatchVideoExportEvent[];
  rallies?: MatchVideoExportRally[];
  trailing?: MatchVideoExportEvent[];
}

export interface MatchVideoExportMatch {
  eventId: string;
  team: string;
  opponent: string;
  scheduledAt: string | null;
  isHome: boolean;
  status: string;
  result: 'win' | 'loss' | 'draw' | null;
  score: [number, number];
  setsWon?: [number, number];
  everyPointLogged?: boolean;
  shootoutScore?: [number, number];
}

export interface MatchVideoExport {
  format: 'apex-match-events';
  version: 1;
  sport: string;
  exportedAt: string;
  match: MatchVideoExportMatch;
  roster: MatchVideoExportRosterEntry[];
  periods: MatchVideoExportPeriod[];
}
