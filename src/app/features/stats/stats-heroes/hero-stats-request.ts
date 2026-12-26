import type { ParamMap } from '@angular/router';

import type { HeroStatsModeId } from '../../../../contracts/hero-stats.model';
import { DEFAULT_MODE_ID } from '../../../shared/utilities/play-modes';

/** The former Heroes tab layout, read only to redirect legacy tier links. */
export type HeroStatsViewId = 'table' | 'tiers';

/** The legacy layout parameter and the current hero statistics scope parameters. */
export const HERO_STATS_VIEW_PARAM = 'view';
export const HERO_STATS_SEASON_PARAM = 'season';
export const HERO_STATS_MODE_PARAM = 'mode';

export const DEFAULT_HERO_STATS_VIEW: HeroStatsViewId = 'table';

/** Which numbers to count: a half-season (`undefined` for the current one) and a game mode. */
export interface HeroStatsScope {
  season: number | undefined;
  mode: HeroStatsModeId;
}

const MODE_IDS: readonly HeroStatsModeId[] = ['all', 'quick-match', 'competitive', 'arcade', 'practice'];

/** Only the former tiers layout redirects; a missing or unknown view stays on Hero Stats. */
export function heroStatsView(params: ParamMap): HeroStatsViewId {
  return params.get(HERO_STATS_VIEW_PARAM) === 'tiers' ? 'tiers' : DEFAULT_HERO_STATS_VIEW;
}

/**
 * The half-season and mode the address names. A half-season id is a positive whole or half number
 * such as 10 or 10.5; anything else is ignored, as is a mode the site does not count, so a mistyped
 * address shows the current numbers instead of an error.
 */
export function heroStatsScope(params: ParamMap): HeroStatsScope {
  const season = params.get(HERO_STATS_SEASON_PARAM);
  const mode = params.get(HERO_STATS_MODE_PARAM);

  return {
    season: season !== null && /^(?:[1-9]\d*(?:\.5)?|0\.5)$/.test(season) ? Number(season) : undefined,
    mode: MODE_IDS.find((id) => id === mode) ?? DEFAULT_MODE_ID,
  };
}

export function sameHeroStatsScope(a: HeroStatsScope, b: HeroStatsScope): boolean {
  return a.season === b.season && a.mode === b.mode;
}

/**
 * The query parameters for a choice, to merge into the address. A choice that is the default is
 * `null`, which removes it, so the plain address uses the current half-season and the default mode.
 */
export function heroStatsQuery(choice: {
  season?: number | undefined;
  mode?: HeroStatsModeId;
}): Record<string, string | null> {
  const query: Record<string, string | null> = {};

  if ('season' in choice) {
    query[HERO_STATS_SEASON_PARAM] = choice.season === undefined ? null : String(choice.season);
  }

  if (choice.mode !== undefined) {
    query[HERO_STATS_MODE_PARAM] = choice.mode === DEFAULT_MODE_ID ? null : choice.mode;
  }

  return query;
}

/** Pages that read the same season and game mode choices. */
export function isHeroStatsPage(path: string): boolean {
  return path === '/stats/heroes' || path === '/stats/tier-list' || path === '/stats/meta';
}

export function heroStatsLinkQuery(from: string, to: string, params: ParamMap): Record<string, string | null> | null {
  return isHeroStatsPage(from) && isHeroStatsPage(to) ? heroStatsQuery(heroStatsScope(params)) : null;
}
