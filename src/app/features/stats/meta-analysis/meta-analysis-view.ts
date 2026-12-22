import type { HeroStats, HeroStatsHalfSeason, HeroStatsHero, HeroStatsModeId } from '../../../../contracts/hero-stats.model';
import { DEFAULT_MODE_ID } from '../../../shared/utilities/play-modes';
import { percentLabel } from '../../../shared/utilities/stat-labels';
import type { HeroIdentities } from '../../insights/hero-identity';
import { buildHeroScatterView, type HeroScatterView } from '../stats-heroes/hero-scatter/hero-scatter-view';
import { buildWinRatesView, type WinRateRowView } from '../stats-heroes/hero-table/win-rates-view';
import { assessHeroMeta, type HeroMetaAssessment, type MetaClassification, type MetaObservedPattern } from './hero-meta-assessment';

export interface MetaAnalysisRow extends WinRateRowView, HeroMetaAssessment {
  adjustedLabel: string;
  deltaLabel: string;
  expectedLabel: string;
  expectedDeltaLabel: string;
  intervalLabel: string;
  roleMedianLabel: string;
  priorWinDelta: number | null;
  priorPickDelta: number | null;
  priorWinLabel: string;
  priorPickLabel: string;
  priorAppearancesLabel: string;
}

export type MetaSort = 'win' | 'pick' | 'adjusted' | 'expected-delta' | 'season-win-delta' | 'low-win';

export const META_SORT_OPTIONS = [
  { value: 'win', label: 'Highest win rate' },
  { value: 'low-win', label: 'Lowest win rate' },
  { value: 'pick', label: 'Most picked' },
  { value: 'adjusted', label: 'Highest adjusted win rate' },
  { value: 'expected-delta', label: 'Above expected' },
  { value: 'season-win-delta', label: 'Win rate gain' },
] as const;

export function previousSeasonOf(stats: HeroStats): HeroStatsHalfSeason | null {
  const shown = stats.halfSeason;
  if (shown === null) return null;
  return stats.halfSeasons.find((season) => season.id === shown.id - 0.5) ?? null;
}

export function matchesPreviousScope(
  current: HeroStats,
  previous: HeroStats | null,
  mode: HeroStatsModeId,
): previous is HeroStats {
  return previous !== null &&
    previous.status === 'ready' &&
    previous.tiers.some((tier) => tier.heroes.length > 0) &&
    previous.inPlaceOf === null &&
    current.halfSeason !== null &&
    previous.halfSeason !== null &&
    previous.halfSeason.id === previousSeasonOf(current)?.id &&
    (current.mode === undefined ? DEFAULT_MODE_ID : current.mode) === mode &&
    (previous.mode === undefined ? DEFAULT_MODE_ID : previous.mode) === mode;
}

export function buildMetaRows(
  stats: HeroStats,
  identities: HeroIdentities,
  previous: HeroStats | null,
  mode: HeroStatsModeId,
): MetaAnalysisRow[] {
  const assessments = assessHeroMeta(stats, identities);
  const baseline = matchesPreviousScope(stats, previous, mode)
    ? new Map(previous.tiers.flatMap((tier) => tier.heroes).map((hero) => [hero.hero, hero]))
    : new Map<string, HeroStatsHero>();

  return buildWinRatesView(stats, identities).ranked.flatMap((row) => {
    const assessment = assessments.get(row.hero);
    if (assessment === undefined) return [];
    const prior = baseline.get(row.hero);
    const priorReadable = prior !== undefined && Number.isInteger(prior.appearances) && prior.appearances > 0;
    const priorWinDelta = priorReadable && Number.isFinite(prior.winRate) && prior.winRate >= 0 && prior.winRate <= 100
      ? row.winRate - prior.winRate : null;
    const priorPickDelta = priorReadable && Number.isFinite(prior.pickRate) && prior.pickRate >= 0 && row.pickRate !== null
      ? row.pickRate - prior.pickRate : null;
    return [{
      ...row,
      ...assessment,
      adjustedLabel: percentLabel(assessment.adjustedWinRate),
      deltaLabel: pointsLabel(assessment.winDelta),
      expectedLabel: assessment.expectedWinRate === null ? 'Unavailable' : percentLabel(assessment.expectedWinRate),
      expectedDeltaLabel: pointsLabel(assessment.expectedDelta),
      intervalLabel: `${percentLabel(assessment.interval.low)} to ${percentLabel(assessment.interval.high)}`,
      roleMedianLabel: assessment.roleMedianPick === null ? 'Unavailable' : percentLabel(assessment.roleMedianPick),
      priorWinDelta,
      priorPickDelta,
      priorWinLabel: pointsLabel(priorWinDelta),
      priorPickLabel: pointsLabel(priorPickDelta),
      priorAppearancesLabel: priorReadable ? String(prior.appearances) : 'Unavailable',
    }];
  });
}

function pointsLabel(value: number | null): string {
  if (value === null) return 'Unavailable';
  const rounded = Math.round(value * 10) / 10;
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)} pp`;
}

export function selectMetaRows(
  rows: readonly MetaAnalysisRow[],
  search: string,
  role: string,
  classification: MetaClassification | '',
  sort: MetaSort,
  pattern: MetaObservedPattern | '' = '',
): MetaAnalysisRow[] {
  const query = search.trim().toLowerCase();
  return rows.filter((row) =>
    (!role || row.role === role) &&
    (!classification || row.classification === classification) &&
    (!pattern || row.observedPattern === pattern) &&
    row.name.toLowerCase().includes(query),
  ).sort((a, b) => {
    const left = sortValue(a, sort);
    const right = sortValue(b, sort);
    if (left === null || right === null) return left === right ? 0 : left === null ? 1 : -1;
    return (sort === 'low-win' ? left - right : right - left) ||
      b.appearances - a.appearances || a.name.localeCompare(b.name);
  });
}

function sortValue(row: MetaAnalysisRow, sort: MetaSort): number | null {
  switch (sort) {
    case 'pick': return row.pickRate;
    case 'adjusted': return row.adjustedWinRate;
    case 'expected-delta': return row.expectedDelta;
    case 'season-win-delta': return row.priorWinDelta;
    default: return row.winRate;
  }
}

/** Reuses the same plotted figures as the hero table, adding the selected meta classifications. */
export function buildMetaScatter(rows: readonly MetaAnalysisRow[]): HeroScatterView | null {
  const chart = buildHeroScatterView(rows);
  if (chart === null) return null;
  const byHero = new Map(rows.map((row) => [row.hero, row]));
  return {
    ...chart,
    points: chart.points.map((point) => {
      const row = byHero.get(point.id);
      return row === undefined ? point : {
        ...point,
        figures: [...point.figures, row.classification, row.observedPattern, row.sample],
        description: `${point.description}. ${row.classification}. ${row.observedPattern}. ${row.sample}.`,
      };
    }),
  };
}
