import type { HeroStatsHero } from '../../../../contracts/hero-stats.model';
import { heroIdentities } from '../../insights/hero-identity';
import { statsHero, statsOf } from '../../insights/hero-stats.fixtures';
import { assessHeroMeta } from '../../../../contracts/hero-meta-assessment';

function roster(heroes: readonly HeroStatsHero[]) {
  return heroIdentities(heroes.map((hero) => ({
    id: hero.hero, name: hero.hero, role: 'Duelist', imageUrl: null,
  })));
}

function assess(heroes: HeroStatsHero[]) {
  return assessHeroMeta(statsOf([{ name: 'B', heroes }]), roster(heroes));
}

describe('hero meta assessments', () => {
  it('distinguishes broadly effective, rare, observed underperforming and popular near-even picks', () => {
    const heroes = [
      statsHero('dracula', 10000, 5388, 50.74),
      statsHero('invisible-woman', 10000, 5030, 42),
      statsHero('thor', 10000, 5400, 10),
      statsHero('cyclops', 10000, 4500, 10),
      statsHero('peni-parker', 10000, 5737, 1.52),
    ];
    const result = assess(heroes);
    expect(result.get('dracula')?.classification).toBe('Dominant meta pick');
    expect(result.get('invisible-woman')?.classification).toBe('Popular near-even pick');
    expect(result.get('thor')?.classification).toBe('Strong meta pick');
    expect(result.get('cyclops')?.classification).toBe('Popular underperformer');
    expect(result.get('peni-parker')?.classification).toBe('Potential niche pick');
    expect(result.get('thor')?.winDelta).toBeCloseTo(4);
    expect(result.get('cyclops')?.winDelta).toBeCloseTo(-5);
    expect(result.get('peni-parker')?.classificationTone).toBe('positive');
  });

  it('retains the observed figures but does not classify a tiny or uncertain sample as strong', () => {
    const result = assess([
      statsHero('tiny', 10, 9, 1),
      statsHero('wide', 100, 54, 20),
    ]);
    expect(result.get('tiny')).toEqual(jasmine.objectContaining({
      classification: 'Inconclusive', sample: 'Limited sample', winDelta: 40, observedPattern: 'High win / low pick',
    }));
    expect(result.get('wide')?.classification).toBe('Inconclusive');
    expect(result.get('wide')?.sample).toBe('Uncertain result');
    expect(result.get('wide')?.observedPattern).toBe('High win / high pick');
    expect(result.get('wide')?.interval.low).toBeLessThan(50);
    expect(result.get('wide')?.interval.high).toBeGreaterThan(50);
  });

  it('requires corresponding adjusted evidence for a strong or weak observed label', () => {
    const result = assess([
      { ...statsHero('shrunk-up', 1000, 600, 10), shrunkWinRate: 51 },
      { ...statsHero('shrunk-down', 1000, 400, 10), shrunkWinRate: 49 },
    ]);
    expect(result.get('shrunk-up')?.classification).toBe('Inconclusive');
    expect(result.get('shrunk-down')?.classification).toBe('Inconclusive');
  });

  it('uses adequately sampled same-role peers for relative popularity even when role filters later exclude peers', () => {
    const heroes = [
      statsHero('rare', 200, 130, 2), statsHero('typical', 1000, 550, 10),
      statsHero('popular', 1000, 510, 20), statsHero('tiny', 10, 9, 100),
    ];
    const results = assess(heroes);
    expect(results.get('rare')?.roleMedianPick).toBe(10);
    expect(results.get('rare')?.popularity).toBe('Low');
    expect(results.get('typical')?.popularity).toBe('Typical');
    expect(results.get('popular')?.popularity).toBe('High');
    expect(assess(heroes.slice(0, 2)).get('rare')?.popularity).toBe('Unavailable');
  });

  it('reports an in-range leave-one-out fit only when same-role peers support a stable association', () => {
    const peers = Array.from({ length: 9 }, (_, i) => {
      const pick = 2 + i * 2;
      const observed = 65 - 4 * Math.log1p(pick);
      return statsHero(`peer-${i}`, 10000, Math.round(observed * 100), pick);
    });
    const target = statsHero('target', 10000, 5600, 9);
    const results = assess([target, ...peers]);
    expect(results.get('target')?.expectedWinRate).toBeCloseTo(65 - 4 * Math.log1p(9), 1);
    expect(results.get('target')?.expectedDelta).toBeGreaterThan(0);
    expect(assess([target, ...peers.slice(0, 7)]).get('target')?.expectedWinRate).toBeNull();
    const outOfRange = statsHero('out', 10000, 5600, 100);
    expect(assess([outOfRange, ...peers]).get('out')?.expectedWinRate).toBeNull();
    const flat = peers.map((peer) => ({ ...peer, shrunkWinRate: 50 }));
    expect(assess([target, ...flat]).get('target')?.expectedWinRate).toBeNull();
  });

  it('ignores malformed records and permits pick rates over 100 when both teams pick a hero', () => {
    const result = assess([
      { ...statsHero('broken', 1000, 540, 10), pickRate: NaN },
      { ...statsHero('bad-wins', 1000, 540, 10), wins: 2000 },
      statsHero('mirrored', 10000, 5000, 120),
    ]);
    expect(result.has('broken')).toBeFalse();
    expect(result.has('bad-wins')).toBeFalse();
    expect(result.get('mirrored')?.classification).toBe('Popular near-even pick');
  });
});
