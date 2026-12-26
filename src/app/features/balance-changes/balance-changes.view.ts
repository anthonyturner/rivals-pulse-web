import { StringUtility } from '../../shared/utilities/string-utility';
import type { HomeContent } from '../home/home-content.model';

interface BalanceChange {
  ability: string;
  summary: string;
  before?: string;
  after?: string;
  teamUp?: string;
}

interface HeroBalanceChanges {
  id: string;
  name: string;
  direction: string;
  changes: readonly BalanceChange[];
}

export interface ReviewedBalancePatch {
  season: string;
  date: string;
  sourceUrl: string;
  heroes: readonly HeroBalanceChanges[];
}

interface HeroOption {
  id: string;
  name: string;
}

type SourceStatus =
  | { kind: 'unavailable' }
  | { kind: 'stale' | 'current'; lastChecked: string }
  | { kind: 'newer'; date: string; sourceUrl: string; lastChecked: string };

function isoDay(value: string): boolean {
  const time = Date.parse(value + 'T00:00:00Z');
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(time)
    && new Date(time).toISOString().slice(0, 10) === value;
}

export function reviewedSourceStatus(
  home: Pick<HomeContent, 'latestTuning' | 'lastChecked' | 'sourceMode'>,
  newestReviewedDate: string,
  today: string,
): SourceStatus {
  const version = home.latestTuning?.title.match(/\bVersion\s+(\d{4})(\d{2})(\d{2})\b/i);
  const date = version?.slice(1).join('-');
  const sourceUrl = home.latestTuning?.sourceUrl;
  if (home.sourceMode !== 'database' || !date || !isoDay(date) || !sourceUrl ||
      !/^https:\/\/www\.marvelrivals\.com\/(?!\/)/i.test(sourceUrl) || !isoDay(home.lastChecked)) {
    return { kind: 'unavailable' };
  }

  const lastChecked = home.lastChecked;
  if (date > newestReviewedDate) return { kind: 'newer', date, sourceUrl, lastChecked };

  const age = Date.parse(today) - Date.parse(lastChecked);
  return { kind: age > 2 * 86_400_000 || date < newestReviewedDate ? 'stale' : 'current', lastChecked };
}

export function reviewedHeroCount(patch: ReviewedBalancePatch): number {
  return new Set(patch.heroes.map((hero) => hero.id)).size;
}

export function heroOptions(patches: readonly ReviewedBalancePatch[], roster: readonly HeroOption[]): HeroOption[] {
  const options = new Map<string, HeroOption>();
  for (const patch of patches) {
    for (const entry of patch.heroes) {
      options.set(entry.id, { id: entry.id, name: entry.name });
      for (const change of entry.changes) {
        if (change.teamUp) {
          const id = StringUtility.heroSlug(change.teamUp);
          options.set(id, { id, name: change.teamUp });
        }
      }
    }
  }
  for (const hero of roster) options.set(hero.id, { id: hero.id, name: hero.name });
  return [...options.values()].sort((first, second) => first.name.localeCompare(second.name, 'en'));
}

export function heroChanges(patch: ReviewedBalancePatch, selected: HeroOption): HeroBalanceChanges[] {
  const selectedName = StringUtility.heroSlug(selected.name);
  return patch.heroes.flatMap((entry) => {
    if (entry.id === selected.id) return [entry];
    const partnerChanges = entry.changes.filter((change) =>
      change.teamUp && StringUtility.heroSlug(change.teamUp) === selectedName,
    );
    return partnerChanges.length ? [{ ...entry, direction: 'Team-Up adjustment', changes: partnerChanges }] : [];
  });
}
