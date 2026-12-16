/**
 * Two separate rules over the row of the rating (one player, league and season):
 *  - Low sample (the tag on screen): fewer than 10′ per match her TEAM has played in that league and season.
 *  - Few minutes (order of the lists): under 450′ or 3 matches, per-90 rating with little data → after the rest when
 *    sorting by rating. Same thresholds as pipeline/config.py (MIN_MINUTOS_NOTA, MIN_PARTIDOS_NOTA).
 */
export const MIN_MINUTES_PER_TEAM_MATCH = 10;
export const MIN_MINUTES_RATING = 450;
export const MIN_MATCHES_RATING = 3;

/** `teamMatches`: matches of her team with data (lib/teamMatches). Unknown → the matches she has played. */
export function isLowSample(minutes?: number | null, teamMatches?: number | null, matches?: number | null): boolean {
  const games = Math.max(Number(teamMatches) || 0, Number(matches) || 0, 1);
  return (Number(minutes) || 0) < MIN_MINUTES_PER_TEAM_MATCH * games;
}

export const LOW_SAMPLE_LABEL = `Low sample: under ${MIN_MINUTES_PER_TEAM_MATCH}′ per match of her team`;

export function hasFewMinutes(minutes?: number | null, matches?: number | null): boolean {
  return (Number(minutes) || 0) < MIN_MINUTES_RATING || (Number(matches) || 0) < MIN_MATCHES_RATING;
}

export const FEW_MINUTES_LABEL = `Under ${MIN_MINUTES_RATING}′ or ${MIN_MATCHES_RATING} matches: listed after the rest when sorting by score`;

/** Sort comparator helper for ratings: players with few minutes always go after the rest. */
export function fewMinutesLast(a: { fewMinutes?: boolean }, b: { fewMinutes?: boolean }): number {
  return (a.fewMinutes ? 1 : 0) - (b.fewMinutes ? 1 : 0);
}
