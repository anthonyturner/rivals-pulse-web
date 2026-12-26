import type { HeroStats } from '../../../../../contracts/hero-stats.model';
import { modeCaveat, modeLabelOf, nonDefaultModeLabel, scopeLabel } from '../../../../shared/utilities/play-modes';
import {
  countLabel,
  decidedMatchesLabel,
  finalHitsLabel,
  halfSeasonFallbackNotice,
  kdaLabel,
  percentLabel,
  placementRequirementLabel,
  sideOfFifty,
  uploaderCountLabel,
  type RateSide,
} from '../../../../shared/utilities/stat-labels';
import { seasonView, type SeasonView } from '../../../insights/half-season-view';
import { heroCell, type HeroCellView, type HeroIdentities } from '../../../insights/hero-identity';
import { heroProgressRows, minimumsOf, type HeroProgressRow } from '../../../insights/hero-progress-list/hero-progress';

export interface WinRateRowView extends HeroCellView {
  rank: number;
  winRate: number;
  winRateLabel: string;
  pickRate: number | null;
  pickRateLabel: string;
  kda: number | null;
  kdaLabel: string;
  finalHitsAverage: number | null;
  finalHitsLabel: string;
  /** Where the bar's fill ends, as a share of its width. */
  barPercent: number;
  tone: RateSide;
  appearances: number;
  /** "11 / 14": wins, then games. */
  winsGamesLabel: string;
  /** What a screen reader says for the same cell: "11 wins in 14 games". */
  winsGamesSpoken: string;
  uploaderLabel: string | null;
}

/**
 * - `full`: at least one hero has reached the minimum.
 * - `partial`: matches are counted, but no hero has reached the minimum yet.
 * - `empty`: nothing is counted for the half-season shown.
 */
export type WinRatesState = 'full' | 'partial' | 'empty';

export type HeroStatsSortColumn = 'win' | 'pick' | 'kda' | 'final';
export type HeroStatsSort = `${HeroStatsSortColumn}-${'desc' | 'asc'}`;

export function selectHeroStatsRows(
  rows: readonly WinRateRowView[],
  search: string,
  role: string,
  sort: HeroStatsSort,
): WinRateRowView[] {
  const query = search.trim().toLocaleLowerCase();
  const metric = sort.startsWith('pick')
    ? 'pickRate'
    : sort.startsWith('kda')
      ? 'kda'
      : sort.startsWith('final')
        ? 'finalHitsAverage'
        : 'winRate';
  const direction = sort.endsWith('asc') ? 1 : -1;

  return rows
    .filter((row) => (!role || row.role === role) && row.name.toLocaleLowerCase().includes(query))
    .sort((a, b) => {
      const left = a[metric];
      const right = b[metric];

      if (left === null || right === null) {
        return left === right ? a.name.localeCompare(b.name) : left === null ? 1 : -1;
      }

      return direction * (left - right) || b.appearances - a.appearances || a.name.localeCompare(b.name);
    })
    .map((row, index) => ({ ...row, rank: index + 1 }));
}

export interface WinRatesView {
  state: WinRatesState;
  /** The half-season the numbers come from; null before any half-season exists. */
  season: SeasonView | null;
  /** The mode the numbers count, such as "Competitive" or "Quick Match and Competitive". */
  modeLabel: string;
  /** Set for a mode whose numbers do not mean what Quick Match and Competitive do. */
  modeCaveat: string | null;
  /** Set when the numbers are the previous half-season's, shown until the current one has enough data. */
  fallbackNotice: string | null;
  minimumMatches: number;
  /** "10 appearances", or "1 appearance". */
  minimumLabel: string;
  /** What a hero needs to be listed: "10 appearances and 2 players", or the appearances alone. */
  placementLabel: string;
  decidedMatchesLabel: string;
  /** The toolbar's facts in reading order; empty when there is no table or progress list to describe. */
  metaParts: string[];
  /** "in Competitive for Season 10.5": names the mode and half-season that a count or an empty state is about. */
  scopeLabel: string;
  ranked: WinRateRowView[];
  building: HeroProgressRow[];
}

/**
 * Turns the hero stats into what the hero stats table draws. Every label is built here, so a template
 * never formats a number and a missing figure can never reach the screen as NaN.
 */
export function buildWinRatesView(stats: HeroStats, identities: HeroIdentities): WinRatesView {
  const season = stats.halfSeason === null ? null : seasonView(stats.halfSeason);
  const modeLabel = modeLabelOf(stats);
  const base = {
    season,
    modeLabel,
    modeCaveat: modeCaveat(stats.mode),
    fallbackNotice: null,
    minimumMatches: stats.minimumMatches,
    minimumLabel: countLabel(stats.minimumMatches, 'appearance', 'appearances'),
    placementLabel: placementRequirementLabel(stats),
    decidedMatchesLabel: decidedMatchesLabel(stats.matchesCounted),
    metaParts: [],
    scopeLabel: scopeLabel(modeLabel, season?.label ?? null),
    ranked: [],
    building: [],
  };

  if (stats.halfSeason === null) {
    return { ...base, state: 'empty' };
  }

  const ranked = stats.tiers
    .flatMap((tier) => tier.heroes)
    .filter(
      (hero) => hero.appearances > 0 && Number.isFinite(hero.winRate) && Number.isFinite(hero.wins),
    )
    .map((hero) => rankedRow(hero, identities))
    .sort(
      (a, b) =>
        b.winRate - a.winRate || b.appearances - a.appearances || a.name.localeCompare(b.name),
    )
    .map((row, index) => ({ ...row, rank: index + 1 }));
  const building = heroProgressRows(stats.belowMinimum, minimumsOf(stats), identities);
  const fallbackNotice =
    stats.inPlaceOf === null
      ? null
      : halfSeasonFallbackNotice(stats.inPlaceOf.label, season?.label ?? null, nonDefaultModeLabel(stats));
  const state: WinRatesState =
    ranked.length > 0 ? 'full' : building.length > 0 || stats.matchesCounted > 0 ? 'partial' : 'empty';
  const metaParts =
    state === 'empty'
      ? []
      : [
          season?.label,
          season?.dateRange,
          base.decidedMatchesLabel,
          `Heroes need ${base.placementLabel} to be listed`,
          state === 'full' ? 'Bars show win rate; the line marks 50%.' : null,
        ].filter((part): part is string => !!part);

  return { ...base, state, fallbackNotice, metaParts, ranked, building };
}

function rankedRow(
  hero: HeroStats['tiers'][number]['heroes'][number],
  identities: HeroIdentities,
): Omit<WinRateRowView, 'rank'> {
  const wins = countLabel(hero.wins, 'win', 'wins');
  const games = countLabel(hero.appearances, 'game', 'games');
  const kda = recordedFigure(hero.kda);
  const finalHitsAverage = recordedFigure(hero.finalHitsAverage);

  return {
    ...heroCell(hero.hero, identities),
    winRate: hero.winRate,
    winRateLabel: percentLabel(hero.winRate),
    pickRate: Number.isFinite(hero.pickRate) && hero.pickRate >= 0 ? hero.pickRate : null,
    pickRateLabel: Number.isFinite(hero.pickRate) && hero.pickRate >= 0 ? percentLabel(hero.pickRate) : 'Not available',
    kda,
    kdaLabel: kdaLabel(kda),
    finalHitsAverage,
    finalHitsLabel: finalHitsLabel(finalHitsAverage),
    barPercent: Math.min(100, Math.max(0, hero.winRate)),
    tone: sideOfFifty(hero.winRate),
    appearances: hero.appearances,
    winsGamesLabel: `${hero.wins} / ${hero.appearances}`,
    winsGamesSpoken: `${wins} in ${games}`,
    uploaderLabel: uploaderCountLabel(hero.players),
  };
}

function recordedFigure(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}
