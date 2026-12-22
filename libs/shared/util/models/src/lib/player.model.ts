// D-11: Pure TypeScript interface — no @Entity decorators
export interface Player {
  id: string;
  teamId?: string;
  firstName: string;
  lastName?: string;
  jerseyNumber?: number | null;
  preferredPosition?: string;
  isGuest?: boolean;
  isActive?: boolean;
}

/**
 * Parses a comma-separated preferredPosition string into an ordered, deduplicated list of positions.
 */
export function parsePreferredPositions(preferredPosition?: string | null): string[] {
  if (!preferredPosition) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of preferredPosition.split(',')) {
    const trimmed = part.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

/**
 * Formats a list of selected positions into a normalized comma-separated string.
 */
export function formatPreferredPositions(positions?: readonly string[] | null): string {
  if (!positions || positions.length === 0) {
    return '';
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const pos of positions) {
    const trimmed = pos.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result.join(', ');
}

/**
 * Checks whether a player's preferredPosition string includes a specific position (case-insensitive).
 */
export function hasPreferredPosition(
  preferredPosition: string | null | undefined,
  targetPosition: string
): boolean {
  const target = targetPosition.trim().toLowerCase();
  if (!target) {
    return false;
  }
  return parsePreferredPositions(preferredPosition).some(
    (pos) => pos.toLowerCase() === target
  );
}

/**
 * Formats a player's full display name, gracefully handling an optional/missing last name.
 */
export function formatPlayerFullName(
  player?: { firstName?: string | null; lastName?: string | null } | null
): string {
  if (!player) {
    return '';
  }
  return [player.firstName?.trim(), player.lastName?.trim()].filter(Boolean).join(' ');
}
