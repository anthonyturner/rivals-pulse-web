import type { HeroStatsHalfSeason } from './hero-stats.model.ts';

/*
 * Breakdowns carry whole-number percentages and minutes. The exact season total is supplied
 * independently, without publishing the count of each map, mode or day.
 */

/** One map's record in Competitive and Quick Match, from the side of the player who recorded each match. */
export interface CommunityMapRecord {
  map: string;
  /**
   * Wins as a whole percentage of the matches with a known result, pulled toward the average of the
   * maps shown while a map has few matches, so a short run of wins does not put a map on top.
   */
  winRate: number;
}

/** One game mode's share of the matches whose mode the game reported. */
export interface CommunityModeShare {
  /** The mode's id as the game numbers it, such as 0 for Quick Match. */
  playModeId: number;
  mode: string;
  /** Whole percentage from 1 to 100 of the matches in the mix. */
  share: number;
  /** Rounded to the minute; null when too few of this mode's matches carried a length. */
  averageLengthMinutes: number | null;
}

export interface CommunityDayCount {
  /** A UTC calendar day, such as `2026-10-29`. */
  day: string;
  /** Whole percentage from 1 to 100 of the matches on the days shown. */
  share: number;
}

/** The sample each section needs before it shows a figure. These are rules, not counts of data. */
export interface CommunityMatchesMinimums {
  /** Matches a dated activity bucket needs before it shows. Also the mode minimum in older responses. */
  overviewMatches: number;
  /** Matches with a reported mode before the mode mix shows. Absent in older cached responses. */
  modeMatches?: number;
  /** Matches with a win or a loss on one map before its win rate shows. */
  mapMatches: number;
  /** Matches with a known length before an average length shows. */
  lengthMatches: number;
}

/**
 * The Community Matches tab: win rate by map, the mode mix, average match length and matches per day,
 * all counted once per match and anonymous.
 *
 * `ready` means at least one section has a figure to show; `not-enough-data` is a designed state,
 * not an error. A section that is below its minimum is empty (`maps`) or null (the others).
 */
export interface CommunityMatches {
  status: 'ready' | 'not-enough-data';
  minimums: CommunityMatchesMinimums;
  /** Every half-season that has started, oldest first: the seasons a client can ask for. */
  halfSeasons: HeroStatsHalfSeason[];
  /** The half-season the numbers come from, or null before any half-season exists. */
  halfSeason: HeroStatsHalfSeason | null;
  /** Set only when `halfSeason` is the previous half-season, shown while the current one is below the minimum. */
  inPlaceOf: HeroStatsHalfSeason | null;
  /**
   * Matches counted in `halfSeason`: the site's one "matches counted" figure, the same number
   * Game Stats shows for that half-season. Null when no half-season is shown or the counts could
   * not be read.
   */
  matchesCounted: number | null;
  maps: CommunityMapRecord[];
  /** Every known map with no win rate yet, whether it has too few matches or none: named, never counted. */
  mapsBelowMinimum: string[];
  modeMix: CommunityModeShare[] | null;
  averageLengthMinutes: number | null;
  perDay: CommunityDayCount[] | null;
}
