export const META_CLASSIFICATIONS = [
  'Dominant meta pick',
  'Strong meta pick',
  'Popular near-even pick',
  'Overperformer',
  'Potential niche pick',
  'Popular underperformer',
  'Underperformer',
  'Balanced pick',
  'Inconclusive',
] as const;

export const META_TONES = ['positive', 'negative', 'neutral'] as const;
export const META_POPULARITIES = ['High', 'Typical', 'Low', 'Unavailable'] as const;
export const META_SAMPLES = ['Limited sample', 'Uncertain result', 'Supported estimate'] as const;
export const META_OBSERVED_WINS = ['High win', 'Near-even win', 'Low win'] as const;
export const META_OBSERVED_PICKS = ['low', 'typical', 'high'] as const;

export type MetaClassification = (typeof META_CLASSIFICATIONS)[number];
export type MetaTone = (typeof META_TONES)[number];
export type MetaPopularity = (typeof META_POPULARITIES)[number];
type ObservedPick = (typeof META_OBSERVED_PICKS)[number];
export type MetaObservedPattern = `${(typeof META_OBSERVED_WINS)[number]} / ${ObservedPick} pick`;

interface MetaHeroInput {
  hero: string;
  appearances: number;
  wins: number;
  winRate: number;
  pickRate: number;
  shrunkWinRate?: number | null;
}

type ReadableMetaHero = MetaHeroInput & { shrunkWinRate: number };
export type HeroMetaRoles = ReadonlyMap<string, { role: string | null }>;

export interface HeroMetaAssessment {
  classification: MetaClassification;
  classificationTone: MetaTone;
  observedPattern: MetaObservedPattern;
  popularity: MetaPopularity;
  roleMedianPick: number | null;
  winDelta: number;
  adjustedWinRate: number;
  expectedWinRate: number | null;
  expectedDelta: number | null;
  interval: { low: number; high: number };
  sample: (typeof META_SAMPLES)[number];
}

const MIN_APPEARANCES = 100;
const STRONG_WIN_RATE = 53;
const WEAK_WIN_RATE = 46;
const MIN_ROLE_PEERS = 3;
const MIN_FIT_PEERS = 8;
const Z = 1.96;

/** One coherent assessment for the exact data cut the existing tier list uses. The tier letters are unchanged. */
export function assessHeroMeta(
  stats: { tiers: readonly { heroes: readonly MetaHeroInput[] }[] },
  identities: HeroMetaRoles,
): ReadonlyMap<string, HeroMetaAssessment> {
  const heroes = stats.tiers.flatMap((tier) => tier.heroes).filter(isReadable);
  const byRole = new Map<string, ReadableMetaHero[]>();
  for (const hero of heroes) {
    const role = identities.get(hero.hero)?.role?.trim().toLowerCase();
    if (role && hero.appearances >= MIN_APPEARANCES) {
      const peers = byRole.get(role) ?? [];
      peers.push(hero);
      byRole.set(role, peers);
    }
  }

  return new Map(heroes.map((hero) => {
    const role = identities.get(hero.hero)?.role?.trim().toLowerCase();
    const peers = role ? byRole.get(role) ?? [] : [];
    const median = roleMedian(peers);
    const popularity = relativePopularity(hero.pickRate, median);
    const interval = wilsonInterval(hero.wins, hero.appearances);
    const sample = sampleOf(hero, interval);
    const frequency = pickFrequency(hero.pickRate, popularity);
    const classification = classify(hero, frequency, sample);
    const expected = expectedRate(hero, peers.filter((peer) => peer.hero !== hero.hero));
    return [hero.hero, {
      classification,
      classificationTone: toneOf(classification),
      observedPattern: observedPattern(hero.winRate, frequency),
      popularity,
      roleMedianPick: median,
      winDelta: hero.winRate - 50,
      adjustedWinRate: hero.shrunkWinRate,
      expectedWinRate: expected,
      expectedDelta: expected === null ? null : hero.shrunkWinRate - expected,
      interval,
      sample,
    }];
  }));
}

function isReadable(hero: MetaHeroInput): hero is ReadableMetaHero {
  return Number.isInteger(hero.appearances) && hero.appearances > 0 &&
    Number.isInteger(hero.wins) && hero.wins >= 0 && hero.wins <= hero.appearances &&
    Number.isFinite(hero.winRate) && hero.winRate >= 0 && hero.winRate <= 100 &&
    typeof hero.shrunkWinRate === 'number' && Number.isFinite(hero.shrunkWinRate) && hero.shrunkWinRate >= 0 && hero.shrunkWinRate <= 100 &&
    Number.isFinite(hero.pickRate) && hero.pickRate >= 0;
}

function roleMedian(peers: readonly ReadableMetaHero[]): number | null {
  if (peers.length < MIN_ROLE_PEERS) return null;
  const values = peers.map((hero) => hero.pickRate).sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  return values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
}

function relativePopularity(pickRate: number, median: number | null): MetaPopularity {
  if (median === null || median <= 0) return 'Unavailable';
  if (pickRate <= median / 2) return 'Low';
  if (pickRate >= median * 1.5) return 'High';
  return 'Typical';
}

/** Wilson's approximate 95% interval describes sampling uncertainty in appearances; correlated matches and players can widen it. */
function wilsonInterval(wins: number, appearances: number): HeroMetaAssessment['interval'] {
  const p = wins / appearances;
  const z2 = Z * Z;
  const denominator = 1 + z2 / appearances;
  const center = (p + z2 / (2 * appearances)) / denominator;
  const radius = Z * Math.sqrt(p * (1 - p) / appearances + z2 / (4 * appearances * appearances)) / denominator;
  return { low: Math.max(0, (center - radius) * 100), high: Math.min(100, (center + radius) * 100) };
}

function sampleOf(hero: ReadableMetaHero, interval: HeroMetaAssessment['interval']): HeroMetaAssessment['sample'] {
  if (hero.appearances < MIN_APPEARANCES) return 'Limited sample';
  if (interval.low > 50 || interval.high < 50 || (interval.low >= 47 && interval.high <= 53)) {
    return 'Supported estimate';
  }
  return 'Uncertain result';
}

function pickFrequency(pickRate: number, popularity: MetaPopularity): ObservedPick {
  if (pickRate <= 3 || (popularity === 'Low' && pickRate < 10)) return 'low';
  if (pickRate >= 10 || popularity === 'High') return 'high';
  return 'typical';
}

/** Observed direction remains visible even when the assessment has insufficient evidence. */
function observedPattern(winRate: number, frequency: ObservedPick): MetaObservedPattern {
  const level = winRate >= STRONG_WIN_RATE ? 'High win' : winRate <= 47 ? 'Low win' : 'Near-even win';
  return `${level} / ${frequency} pick`;
}

function classify(
  hero: ReadableMetaHero,
  frequency: ObservedPick,
  sample: HeroMetaAssessment['sample'],
): MetaClassification {
  if (sample !== 'Supported estimate') return 'Inconclusive';

  // Absolute anchors give small and incomplete roles the same useful interpretation; the median
  // identifies relative rarity or popularity among well-sampled heroes in this data cut.
  const rare = frequency === 'low';
  const popular = frequency === 'high';
  const veryPopular = hero.pickRate >= 25;
  const strong = hero.winRate >= STRONG_WIN_RATE && hero.shrunkWinRate >= 52;
  const weak = hero.winRate <= WEAK_WIN_RATE && hero.shrunkWinRate <= 48;

  if (strong && veryPopular) return 'Dominant meta pick';
  if (strong && rare) return 'Potential niche pick';
  if (strong && popular) return 'Strong meta pick';
  if (strong) return 'Overperformer';
  if (weak && popular) return 'Popular underperformer';
  if (weak) return 'Underperformer';
  if (hero.winRate >= STRONG_WIN_RATE || hero.winRate <= WEAK_WIN_RATE) return 'Inconclusive';
  if (popular && hero.winRate >= 47 && hero.shrunkWinRate >= 47) return 'Popular near-even pick';
  return 'Balanced pick';
}

function toneOf(classification: MetaClassification): MetaTone {
  switch (classification) {
    case 'Dominant meta pick':
    case 'Strong meta pick':
    case 'Popular near-even pick':
    case 'Overperformer':
    case 'Potential niche pick':
      return 'positive';
    case 'Popular underperformer':
    case 'Underperformer':
      return 'negative';
    default:
      return 'neutral';
  }
}

interface Fit {
  slope: number;
  intercept: number;
  rSquared: number;
}

/**
 * A leave-one-hero-out descriptive estimate from adequate same-role records, using log pick rate
 * to temper very popular heroes. Require an in-range observation, a useful association, and a
 * consistent slope after dropping any one peer. The estimate does not determine the classification.
 */
function expectedRate(hero: ReadableMetaHero, peers: readonly ReadableMetaHero[]): number | null {
  if (hero.appearances < MIN_APPEARANCES || peers.length < MIN_FIT_PEERS) return null;
  const x = Math.log1p(hero.pickRate);
  const points = peers.map((peer) => ({ x: Math.log1p(peer.pickRate), y: peer.shrunkWinRate }));
  const xs = points.map((point) => point.x);
  const minimum = Math.min(...xs);
  const maximum = Math.max(...xs);
  if (x < minimum || x > maximum || maximum - minimum < 0.5) return null;

  const fit = linearFit(points);
  if (fit === null || fit.rSquared < 0.25) return null;
  const stable = points.every((_, index) => {
    const reduced = linearFit(points.filter((__, peerIndex) => peerIndex !== index));
    return reduced !== null && reduced.rSquared >= 0.15 && Math.sign(reduced.slope) === Math.sign(fit.slope);
  });
  if (!stable) return null;

  const estimate = fit.intercept + fit.slope * x;
  return estimate >= 0 && estimate <= 100 ? estimate : null;
}

function linearFit(points: readonly { x: number; y: number }[]): Fit | null {
  const count = points.length;
  const meanX = points.reduce((sum, point) => sum + point.x, 0) / count;
  const meanY = points.reduce((sum, point) => sum + point.y, 0) / count;
  const xx = points.reduce((sum, point) => sum + (point.x - meanX) ** 2, 0);
  const yy = points.reduce((sum, point) => sum + (point.y - meanY) ** 2, 0);
  if (xx === 0 || yy === 0) return null;
  const xy = points.reduce((sum, point) => sum + (point.x - meanX) * (point.y - meanY), 0);
  const slope = xy / xx;
  return { slope, intercept: meanY - slope * meanX, rSquared: xy * xy / (xx * yy) };
}

export interface HeroMetaSeasonComparison {
  priorWinDelta: number | null;
  priorPickDelta: number | null;
  priorAppearances: number;
}

export function previousHalfSeasonOf<T extends { id: number }>(
  actual: T | null,
  available: readonly T[],
): T | null {
  return actual === null ? null : available.find((season) => season.id === actual.id - 0.5) ?? null;
}

export function compareHeroMetaSeasons(
  current: { winRate: number; pickRate: number | null },
  prior: { appearances: number; winRate: number; pickRate: number } | undefined,
): HeroMetaSeasonComparison | null {
  if (prior === undefined || !Number.isInteger(prior.appearances) || prior.appearances <= 0) return null;
  return {
    priorWinDelta: Number.isFinite(prior.winRate) && prior.winRate >= 0 && prior.winRate <= 100
      ? current.winRate - prior.winRate : null,
    priorPickDelta: Number.isFinite(prior.pickRate) && prior.pickRate >= 0 && current.pickRate !== null
      ? current.pickRate - prior.pickRate : null,
    priorAppearances: prior.appearances,
  };
}
