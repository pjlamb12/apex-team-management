import { Injectable, inject, computed } from '@angular/core';
import { LiveGameStateService } from '../live-game-state.service';
import { LiveClockService } from '../live-clock.service';

@Injectable({
  providedIn: 'root',
})
export class PlaytimeService {
  private stateService = inject(LiveGameStateService);
  private clockService = inject(LiveClockService);

  /**
   * Map of player IDs to total seconds played.
   * Derived from the game event log and the live game clock.
   */
  public readonly playtimeMap = computed(() => {
    const events = this.stateService.events().filter(e => e.status !== 'deleted');
    const initialLineup = this.stateService.initialLineup();
    const currentClockMs = this.clockService.elapsedMs();
    
    const totalsMs: Record<string, number> = {};
    const stintStartMs: Record<string, number> = {};
    const onField = new Set<string>();

    // Initialize totals for all players in the lineup
    initialLineup.forEach(entry => {
      totalsMs[entry.playerId] = 0;
      if (entry.status === 'starting') {
        onField.add(entry.playerId);
        stintStartMs[entry.playerId] = 0;
      }
    });

    const endedPeriods = new Set<number>();
    let currentPeriod = 1;

    // Process event log
    events.forEach(event => {
      const eventTimeMs = event.gameTimeMs ?? (event.minuteOccurred - 1) * 60000;
      const periodNum = (event as any).period ?? (event as any).payload?.period ?? currentPeriod;

      if (event.type === 'PERIOD_END') {
        if (endedPeriods.has(periodNum)) {
          return;
        }
        endedPeriods.add(periodNum);
        // Close all stints at the end of the period
        onField.forEach(playerId => {
          const start = stintStartMs[playerId] ?? 0;
          totalsMs[playerId] = (totalsMs[playerId] || 0) + Math.max(0, eventTimeMs - start);
          stintStartMs[playerId] = 0; // Reset for next period start
        });
        currentPeriod = Math.max(currentPeriod, periodNum + 1);
      } else if (event.type === 'SUB') {
        if (event.playerIdOut) {
          const start = stintStartMs[event.playerIdOut] ?? 0;
          totalsMs[event.playerIdOut] = (totalsMs[event.playerIdOut] || 0) + Math.max(0, eventTimeMs - start);
          delete stintStartMs[event.playerIdOut];
          onField.delete(event.playerIdOut);
        }
        if (event.playerIdIn) {
          stintStartMs[event.playerIdIn] = eventTimeMs;
          onField.add(event.playerIdIn);
          if (totalsMs[event.playerIdIn] === undefined) totalsMs[event.playerIdIn] = 0;
        }
      } else if (event.type === 'SET_LINEUP') {
        const slots = (event as any).slots ?? (event as any).payload?.slots;
        if (Array.isArray(slots) && slots.length > 0) {
          const nextIds = new Set<string>(slots.map((s: any) => s.playerId).filter(Boolean));
          // Close stints for anyone leaving the court
          Array.from(onField).forEach((playerId) => {
            if (!nextIds.has(playerId)) {
              const start = stintStartMs[playerId] ?? 0;
              totalsMs[playerId] = (totalsMs[playerId] || 0) + Math.max(0, eventTimeMs - start);
              delete stintStartMs[playerId];
              onField.delete(playerId);
            }
          });
          // Open stints for anyone entering the court
          nextIds.forEach((playerId) => {
            if (!onField.has(playerId)) {
              stintStartMs[playerId] = eventTimeMs;
              onField.add(playerId);
              if (totalsMs[playerId] === undefined) totalsMs[playerId] = 0;
            }
          });
        }
      }
      // POSITION_SWAP and other events don't change playtime stints
    });

    // Add current active stint for players on the field
    onField.forEach(playerId => {
      const start = stintStartMs[playerId] ?? 0;
      totalsMs[playerId] = (totalsMs[playerId] || 0) + Math.max(0, currentClockMs - start);
    });

    // Convert to seconds
    const result: Record<string, number> = {};
    Object.keys(totalsMs).forEach(playerId => {
      result[playerId] = Math.floor(totalsMs[playerId] / 1000);
    });

    return result;
  });
}
