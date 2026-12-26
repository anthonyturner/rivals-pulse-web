import type { HeroStats, HeroStatsBelowMinimum } from '../../../../contracts/hero-stats.model';
import { heroCell, type HeroCellView, type HeroIdentities } from '../hero-identity';

interface HeroProgressRequirement {
  kind: 'appearances' | 'uploaders';
  label: string;
  status: 'Complete' | 'Waiting' | 'Unavailable';
  percent: number | null;
}

/** A hero that has appearances but not yet the minimums for a number to be shown. */
export interface HeroProgressRow extends HeroCellView {
  appearances: number;
  requirements: HeroProgressRequirement[];
  recorderDetails: string[];
}

/** What a hero needs before it is placed: appearances, and players where the players are counted. */
export interface HeroProgressMinimums {
  matches: number;
  players?: number;
}

export function minimumsOf(stats: Pick<HeroStats, 'minimumMatches' | 'minimumPlayers'>): HeroProgressMinimums {
  return { matches: stats.minimumMatches, players: stats.minimumPlayers };
}

function requirement(
  kind: HeroProgressRequirement['kind'],
  count: number | undefined,
  needed: number,
): HeroProgressRequirement {
  return {
    kind,
    label: count === undefined ? 'Uploader count unavailable' : `${count} of ${needed} ${kind}`,
    status: count === undefined ? 'Unavailable' : count >= needed ? 'Complete' : 'Waiting',
    percent: count === undefined ? null : needed > 0 ? Math.min(100, count / needed * 100) : 0,
  };
}

function recorderDetails(entry: HeroStatsBelowMinimum, minimums: HeroProgressMinimums): string[] {
  if (minimums.players === undefined || entry.players === undefined) return [];
  // The server must establish the sole recorder from exact aggregate scope. Legacy players: 1 is not enough.
  if (entry.players === 1 && entry.soleRecorderAppearances === entry.appearances &&
    Number.isSafeInteger(entry.soleRecorderAppearances) && entry.appearances > 0) {
    return [
      `Uploader 1 recorded ${entry.soleRecorderAppearances} ${entry.soleRecorderAppearances === 1 ? 'appearance' : 'appearances'}`,
      ...(minimums.players > 1 ? ['Uploader 2 waiting · 0 appearances'] : []),
    ];
  }
  return ['Individual uploader totals unavailable.'];
}

export function heroProgressRow(
  entry: HeroStatsBelowMinimum,
  minimums: HeroProgressMinimums,
  identities: HeroIdentities,
): HeroProgressRow {
  return {
    ...heroCell(entry.hero, identities),
    appearances: entry.appearances,
    requirements: [
      requirement('appearances', entry.appearances, minimums.matches),
      ...(minimums.players === undefined ? [] : [requirement('uploaders', entry.players, minimums.players)]),
    ],
    recorderDetails: recorderDetails(entry, minimums),
  };
}

/** The heroes still short of the minimums, the most appearances first. A hero never seen is left out. */
export function heroProgressRows(
  belowMinimum: readonly HeroStatsBelowMinimum[],
  minimums: HeroProgressMinimums,
  identities: HeroIdentities,
): HeroProgressRow[] {
  return belowMinimum
    .filter((entry) => entry.appearances > 0)
    .map((entry) => heroProgressRow(entry, minimums, identities))
    .sort((a, b) => b.appearances - a.appearances || a.name.localeCompare(b.name));
}
