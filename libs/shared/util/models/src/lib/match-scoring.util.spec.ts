import { describe, it, expect } from 'vitest';
import {
  getVolleyballPointWinner,
  getVolleyballSetWinner,
  getBasketballPointDelta,
  getSoccerGoalDelta,
  getPeriodLabel,
} from './match-scoring.util';

describe('match-scoring.util', () => {
  describe('getVolleyballPointWinner', () => {
    it('awards us points for KILL, ACE, BLOCK, and POINT_WON', () => {
      expect(getVolleyballPointWinner({ type: 'KILL' })).toBe('us');
      expect(getVolleyballPointWinner({ eventType: 'ACE' })).toBe('us');
      expect(getVolleyballPointWinner({ eventType: 'BLOCK' })).toBe('us');
      expect(getVolleyballPointWinner({ type: 'POINT_WON' })).toBe('us');
    });

    it('awards them points for errors, POINT_LOST, and OPPONENT_GOAL', () => {
      expect(getVolleyballPointWinner({ type: 'SERVICE_ERROR' })).toBe('them');
      expect(getVolleyballPointWinner({ eventType: 'HITTING_ERROR' })).toBe('them');
      expect(getVolleyballPointWinner({ eventType: 'SET_ERROR' })).toBe('them');
      expect(getVolleyballPointWinner({ type: 'POINT_LOST' })).toBe('them');
      expect(getVolleyballPointWinner({ type: 'OPPONENT_GOAL' })).toBe('them');
    });

    it('awards them a point for SERVE_RECEIVE with score 0 when not an overpass', () => {
      expect(getVolleyballPointWinner({ eventType: 'SERVE_RECEIVE', payload: { score: 0 } })).toBe('them');
      expect(getVolleyballPointWinner({ type: 'SERVE_RECEIVE', score: 0 })).toBe('them');
      expect(
        getVolleyballPointWinner({ eventType: 'SERVE_RECEIVE', payload: { score: 0, isOverpass: true } }),
      ).toBeNull();
      expect(
        getVolleyballPointWinner({ eventType: 'SERVE_RECEIVE', payload: { score: 0, quality: 'OVERPASS' } }),
      ).toBeNull();
      expect(getVolleyballPointWinner({ eventType: 'SERVE_RECEIVE', payload: { score: 3 } })).toBeNull();
    });

    it('returns null for non-point-ending volleyball events', () => {
      for (const eventType of [
        'HIT',
        'SERVE_ATTEMPT',
        'SET_ASSIST',
        'SET_ATTEMPT',
        'BLOCK_TOUCH',
        'BLOCK_ASSIST',
        'DIG',
        'SUB',
        'POSITION_SWAP',
        'SET_LINEUP',
        'LIBERO_CHANGED',
        'PERIOD_START',
        'PERIOD_END',
      ]) {
        expect(getVolleyballPointWinner({ eventType })).toBeNull();
      }
    });
  });

  describe('getVolleyballSetWinner', () => {
    it('evaluates standard 25-point win-by-2 sets', () => {
      expect(getVolleyballSetWinner(25, 21, 1)).toBe('us');
      expect(getVolleyballSetWinner(24, 25, 1)).toBeNull();
      expect(getVolleyballSetWinner(26, 24, 1)).toBe('us');
      expect(getVolleyballSetWinner(23, 25, 2)).toBe('them');
      expect(getVolleyballSetWinner(6, 2, 1)).toBeNull();
    });

    it('evaluates deciding set and point cap rules', () => {
      expect(getVolleyballSetWinner(15, 12, 3, { bestOfSets: 3, decidingSetScoreGoal: 15 })).toBe('us');
      expect(getVolleyballSetWinner(15, 14, 3, { bestOfSets: 3, decidingSetScoreGoal: 15 })).toBeNull();
      expect(
        getVolleyballSetWinner(27, 26, 1, { setScoreGoal: 25, winByTwo: true, pointCap: 27 }),
      ).toBe('us');
    });
  });

  describe('getBasketballPointDelta', () => {
    it('calculates team and opponent points', () => {
      expect(getBasketballPointDelta({ type: 'MADE_1PT' })).toEqual({ team: 1, opponent: 0 });
      expect(getBasketballPointDelta({ eventType: 'MADE_2PT' })).toEqual({ team: 2, opponent: 0 });
      expect(getBasketballPointDelta({ eventType: 'MADE_3PT' })).toEqual({ team: 3, opponent: 0 });
      expect(getBasketballPointDelta({ eventType: 'OPPONENT_SCORE', payload: { points: 3 } })).toEqual({
        team: 0,
        opponent: 3,
      });
      expect(getBasketballPointDelta({ eventType: 'OPPONENT_SCORE', payload: {} })).toEqual({
        team: 0,
        opponent: 2,
      });
      expect(getBasketballPointDelta({ eventType: 'REBOUND' })).toEqual({ team: 0, opponent: 0 });
    });
  });

  describe('getSoccerGoalDelta', () => {
    it('calculates team and opponent goals', () => {
      expect(getSoccerGoalDelta({ type: 'GOAL' })).toEqual({ team: 1, opponent: 0 });
      expect(getSoccerGoalDelta({ eventType: 'OPPONENT_OWN_GOAL' })).toEqual({ team: 1, opponent: 0 });
      expect(getSoccerGoalDelta({ eventType: 'OPPONENT_GOAL' })).toEqual({ team: 0, opponent: 1 });
      expect(getSoccerGoalDelta({ type: 'OWN_GOAL' })).toEqual({ team: 0, opponent: 1 });
      expect(getSoccerGoalDelta({ eventType: 'SAVE' })).toEqual({ team: 0, opponent: 0 });
    });
  });

  describe('getPeriodLabel', () => {
    it('formats labels for volleyball, soccer, basketball, and generic sports', () => {
      expect(getPeriodLabel('Volleyball', 1)).toBe('Set 1');
      expect(getPeriodLabel('Soccer', 1, 2)).toBe('1H');
      expect(getPeriodLabel('Soccer', 3, 2)).toBe('OT1');
      expect(getPeriodLabel('Basketball', 2, 4)).toBe('Q2');
      expect(getPeriodLabel('Basketball', 5, 4)).toBe('OT1');
      expect(getPeriodLabel('Basketball', 2, 2)).toBe('H2');
      expect(getPeriodLabel('Lacrosse', 2)).toBe('Period 2');
    });
  });
});
