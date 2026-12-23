import type { HeroStatsModeId } from '../../../contracts/hero-stats.model.ts';
import type { TierName } from '../../../contracts/tier-list.model.ts';
import { COMMUNITY_BUCKET_MIN_PLAYERS } from '../../community/community-minimums';
import {
  BLENDED_PLAY_MODE_IDS,
  HERO_STATS_MIN_MATCHES,
  PLAY_MODE_IDS,
  PLAY_MODES,
  WIN_RATE_PRIOR_MATCHES,
  deriveHeroStats,
  killDeathAssistRatio,
  shrunkWinRate,
  tierForShrunkWinRate,
  type HeroAggregateRow,
  type HeroStatsSource,
  type MatchTotalsRow,
} from './hero-stats';
import { estimateWinRatePriors } from './win-rate-prior';

// Fixtures ported from the overlay's personal tier list spec (rivals_pulse,
// src/app/services/personal-tier-list/personal-tier-list.spec.ts at commit
// 97ff7eeb885acd91531370c6f6f262e5c839eaca). The overlay builds saved matches; here the same
// scenarios are written as the counts `hero_aggregates` holds for them.
const MIN = HERO_STATS_MIN_MATCHES;
const NOW = new Date('2026-10-30T12:00:00Z');
const HERO_A = 1011;
const HERO_B = 1022;
const HERO_C = 1033;
const HERO_D = 1099;
const SLUGS = new Map<number, string>([
  [HERO_A, 'hulk'],
  [HERO_B, 'captain-america'],
  [HERO_C, 'black-widow'],
  [HERO_D, 'hero-d'],
  [1057, 'deadpool'],
  [10571, 'deadpool'],
  [10572, 'deadpool'],
]);

interface Played {
  heroes: HeroAggregateRow[];
  matches: number;
}

function heroRow(
  gameHeroId: number,
  decidedLines: number,
  wins: number,
  extra: Partial<HeroAggregateRow> = {},
): HeroAggregateRow {
  return {
    halfSeason: 10.5,
    playModeId: PLAY_MODE_IDS.competitive,
    gameHeroId,
    decidedLines,
    wins,
    killsSum: 0,
    killsN: 0,
    deathsSum: 0,
    deathsN: 0,
    assistsSum: 0,
    assistsN: 0,
    finalHitsSum: 0,
    finalHitsN: 0,
    recorders: null,
    blendedRecorders: null,
    ...extra,
  };
}

/** `count` matches of `mine` against `theirs`, the first `wins` of them won by `mine`'s side. */
function record(mine: number, theirs: number, count: number, wins: number): Played {
  return { heroes: [heroRow(mine, count, wins), heroRow(theirs, count, count - wins)], matches: count };
}

function sourceOf(records: Played[], extra: Partial<HeroStatsSource> = {}): HeroStatsSource {
  const totals: MatchTotalsRow[] = [
    {
      halfSeason: 10.5,
      playModeId: PLAY_MODE_IDS.competitive,
      decidedMatches: records.reduce((sum, item) => sum + item.matches, 0),
    },
  ];

  return {
    halfSeasons: [
      { halfSeason: 10, startsAt: '2026-09-11T09:00:00Z' },
      { halfSeason: 10.5, startsAt: '2026-10-09T09:00:00Z' },
    ],
    totals,
    heroes: records.flatMap((item) => item.heroes),
    ...extra,
  };
}

function derive(source: HeroStatsSource) {
  return deriveHeroStats(source, { now: NOW, heroSlugByGameId: SLUGS });
}

function heroOf(source: HeroStatsSource, slug: string) {
  return derive(source)
    .stats.tiers.flatMap((tier) => tier.heroes)
    .find((hero) => hero.hero === slug);
}

describe('hero stat tier rule (the overlay personal tier list)', () => {
  it('counts both teams, each line winning or losing with its own team', () => {
    const source = sourceOf([record(HERO_A, HERO_B, MIN, MIN)]);

    expect(heroOf(source, 'hulk')).toEqual(jasmine.objectContaining({ appearances: MIN, wins: MIN, winRate: 100 }));
    expect(heroOf(source, 'captain-america')).toEqual(jasmine.objectContaining({ appearances: MIN, wins: 0, winRate: 0 }));
  });

  it('credits a lost match to the other team', () => {
    const source = sourceOf([record(HERO_A, HERO_B, MIN, 0)]);

    expect(heroOf(source, 'hulk')?.wins).toBe(0);
    expect(heroOf(source, 'captain-america')?.wins).toBe(MIN);
  });

  it('lists a hero under the minimum sample as below the minimum and in no tier', () => {
    const { stats } = derive(sourceOf([record(HERO_A, HERO_B, MIN - 1, MIN - 1)]));

    expect(stats.tiers).toEqual([]);
    expect(stats.belowMinimum.map((hero) => hero.hero).sort()).toEqual(['captain-america', 'hulk']);
    expect(stats.belowMinimum[0].appearances).toBe(MIN - 1);
    expect(stats.status).toBe('not-enough-data');
  });

  describe('players behind a hero', () => {
    const QUICK = PLAY_MODE_IDS.quickMatch;
    const COMPETITIVE = PLAY_MODE_IDS.competitive;
    const LINES = 3;
    const row = (
      playModeId: number,
      recorders: number | null,
      gameHeroId = HERO_A,
      blendedRecorders: number | null = recorders,
    ) => heroRow(gameHeroId, LINES, 1, { playModeId, recorders, blendedRecorders });
    const belowOf = (heroes: HeroAggregateRow[], mode?: string) =>
      deriveHeroStats(sourceOf([{ heroes, matches: MIN }]), {
        now: NOW,
        heroSlugByGameId: SLUGS,
        mode,
      }).stats.belowMinimum;

    it('states the players the community rule asks for, beside the match minimum', () => {
      expect(derive(sourceOf([])).stats.minimumPlayers).toBe(COMMUNITY_BUCKET_MIN_PLAYERS);
    });

    it('gives a hero below the minimum the players counted so far', () => {
      expect(belowOf([row(COMPETITIVE, 1)])).toEqual([{ hero: 'hulk', appearances: LINES, players: 1, soleRecorderAppearances: LINES }]);
    });

    it('reads the count made across both blended modes, never the sum or the larger of the two modes', () => {
      // One player recorded Quick Match and a different one Competitive: 2 players, though each mode has 1.
      expect(belowOf([row(QUICK, 1, HERO_A, 2), row(COMPETITIVE, 1, HERO_A, 2)])).toEqual([
        { hero: 'hulk', appearances: 2 * LINES, players: 2 },
      ]);
      // The same player in both modes: 1 player, though the modes' counts sum to 2.
      expect(belowOf([row(QUICK, 1, HERO_A, 1), row(COMPETITIVE, 1, HERO_A, 1)])[0].players).toBe(1);
    });

    it('only attributes a sole recorder when the exact game-id and mode counts prove it', () => {
      expect(belowOf([row(QUICK, 1), row(COMPETITIVE, 1)])[0].soleRecorderAppearances).toBe(2 * LINES);
      expect(belowOf([row(QUICK, 1, HERO_A, null)])[0].soleRecorderAppearances).toBe(LINES);
      expect(belowOf([row(QUICK, 1, HERO_A, null), row(COMPETITIVE, 1, HERO_A, null)])[0].soleRecorderAppearances).toBeUndefined();
      expect(belowOf([row(QUICK, 1, HERO_A, 2), row(COMPETITIVE, 1, HERO_A, 2)])[0].soleRecorderAppearances).toBeUndefined();
      expect(belowOf([row(COMPETITIVE, 1, 1057), row(COMPETITIVE, 1, 10571)])[0].soleRecorderAppearances).toBeUndefined();
      expect(belowOf([row(COMPETITIVE, 1), row(COMPETITIVE, 1)])[0].soleRecorderAppearances).toBeUndefined();
      expect(belowOf([row(QUICK, 1), row(COMPETITIVE, null, HERO_A, 1)])[0].soleRecorderAppearances).toBeUndefined();
    });

    it('reads the blended count of a hero seen in one blended mode only', () => {
      expect(belowOf([row(COMPETITIVE, 1, HERO_A, 1)])[0].players).toBe(1);
    });

    it('counts only the mode asked for, from that mode alone', () => {
      const rows = [row(QUICK, 1, HERO_A, 2), row(COMPETITIVE, 1, HERO_A, 2)];

      expect(belowOf(rows, 'competitive')[0].players).toBe(1);
      expect(belowOf(rows, 'quick-match')[0].players).toBe(1);
    });

    it('does not read the blended count for a single mode, even where it is the only one counted', () => {
      const [hero] = belowOf([row(COMPETITIVE, null, HERO_A, 3)], 'competitive');

      expect('players' in hero).toBeFalse();
    });

    it('carries no count for a hero any of whose rows was never counted, and never reads null as 0', () => {
      const [hero] = belowOf([row(QUICK, 2), row(COMPETITIVE, null)]);

      expect(hero).toEqual({ hero: 'hulk', appearances: 2 * LINES });
      expect('players' in hero).toBeFalse();
    });

    it('falls back in the blend to the largest per-mode count where no blended count was made', () => {
      expect(belowOf([row(QUICK, 2, HERO_A, null), row(COMPETITIVE, 1, HERO_A, null)])[0].players).toBe(2);
    });

    it('carries no count in the blend where a row has neither a blended nor a per-mode count', () => {
      const [hero] = belowOf([row(QUICK, 2, HERO_A, null), row(COMPETITIVE, null, HERO_A, null)]);

      expect('players' in hero).toBeFalse();
    });

    it('gives the rows of one hero split across game ids the most any one row has', () => {
      expect(belowOf([row(COMPETITIVE, 1, 1057), row(COMPETITIVE, 3, 10571)])[0].players).toBe(3);
    });

    describe('the player gate', () => {
      const withRecorders = (recorders: number | null, extra: Partial<HeroAggregateRow> = {}) =>
        derive(
          sourceOf([{ heroes: [heroRow(HERO_A, MIN, MIN, { recorders, blendedRecorders: recorders, ...extra })], matches: MIN }]),
        ).stats;

      it('holds a hero with enough matches and one player below the minimum, with both counts', () => {
        const stats = withRecorders(COMMUNITY_BUCKET_MIN_PLAYERS - 1);

        expect(stats.status).toBe('not-enough-data');
        expect(stats.tiers).toEqual([]);
        expect(stats.belowMinimum).toEqual([
          { hero: 'hulk', appearances: MIN, players: COMMUNITY_BUCKET_MIN_PLAYERS - 1, soleRecorderAppearances: MIN },
        ]);
      });

      it('places a hero with enough matches and the minimum players, with no count on its line', () => {
        const stats = withRecorders(COMMUNITY_BUCKET_MIN_PLAYERS);

        expect(stats.status).toBe('ready');
        expect(stats.tiers.flatMap((tier) => tier.heroes)[0]).toEqual(jasmine.objectContaining({ hero: 'hulk' }));
        expect(stats.belowMinimum).toEqual([]);
        expect(JSON.stringify(stats.tiers)).not.toContain('players');
      });

      it('gates the blend on the largest per-mode count where no blended count was made', () => {
        const heroes = (recorders: number) => [
          heroRow(HERO_A, MIN, MIN, { playModeId: PLAY_MODE_IDS.quickMatch, recorders, blendedRecorders: null }),
          heroRow(HERO_A, MIN, MIN, { playModeId: PLAY_MODE_IDS.competitive, recorders: 1, blendedRecorders: null }),
        ];
        const stats = (recorders: number) =>
          deriveHeroStats(sourceOf([{ heroes: heroes(recorders), matches: 2 * MIN }]), { now: NOW, heroSlugByGameId: SLUGS })
            .stats;

        expect(stats(2).tiers.flatMap((tier) => tier.heroes)).toHaveSize(1);
        expect(stats(1).belowMinimum).toEqual([{ hero: 'hulk', appearances: 2 * MIN, players: 1 }]);
      });

      it('places on the matches alone where nobody counted the players (a frozen half-season)', () => {
        const stats = withRecorders(null);

        expect(stats.status).toBe('ready');
        expect(stats.belowMinimum).toEqual([]);
      });

      it('still needs the matches when the players are enough', () => {
        const stats = deriveHeroStats(
          sourceOf([
            { heroes: [heroRow(HERO_A, MIN - 1, MIN - 1, { recorders: 5, blendedRecorders: 5 })], matches: MIN - 1 },
          ]),
          { now: NOW, heroSlugByGameId: SLUGS },
        ).stats;

        expect(stats.tiers).toEqual([]);
        expect(stats.belowMinimum).toEqual([{ hero: 'hulk', appearances: MIN - 1, players: 5 }]);
      });

      it('places in the blend a hero whose two players each recorded in a different mode', () => {
        const heroes = [
          heroRow(HERO_A, MIN, MIN, { playModeId: PLAY_MODE_IDS.quickMatch, recorders: 1, blendedRecorders: 2 }),
          heroRow(HERO_A, MIN, MIN, { playModeId: PLAY_MODE_IDS.competitive, recorders: 1, blendedRecorders: 2 }),
        ];
        const heroesIn = (mode: string) =>
          deriveHeroStats(sourceOf([{ heroes, matches: 2 * MIN }]), { now: NOW, heroSlugByGameId: SLUGS, mode }).stats;

        expect(heroesIn('all').tiers.flatMap((tier) => tier.heroes)).toHaveSize(1);
        expect(heroesIn('quick-match').belowMinimum).toEqual([{ hero: 'hulk', appearances: MIN, players: 1, soleRecorderAppearances: MIN }]);
        expect(heroesIn('competitive').belowMinimum).toEqual([{ hero: 'hulk', appearances: MIN, players: 1, soleRecorderAppearances: MIN }]);
      });

      it('holds in the blend a hero one player recorded in both modes', () => {
        const heroes = [
          heroRow(HERO_A, MIN, MIN, { playModeId: PLAY_MODE_IDS.quickMatch, recorders: 1, blendedRecorders: 1 }),
          heroRow(HERO_A, MIN, MIN, { playModeId: PLAY_MODE_IDS.competitive, recorders: 1, blendedRecorders: 1 }),
        ];
        const stats = deriveHeroStats(sourceOf([{ heroes, matches: 2 * MIN }]), { now: NOW, heroSlugByGameId: SLUGS }).stats;

        expect(stats.tiers).toEqual([]);
        expect(stats.belowMinimum).toEqual([{ hero: 'hulk', appearances: 2 * MIN, players: 1, soleRecorderAppearances: 2 * MIN }]);
      });

      it('reads the players of the modes asked for, so one mode can hold a hero the blend places', () => {
        const heroes = [
          heroRow(HERO_A, MIN, MIN, { playModeId: PLAY_MODE_IDS.quickMatch, recorders: 2, blendedRecorders: 2 }),
          heroRow(HERO_A, MIN, MIN, { playModeId: PLAY_MODE_IDS.competitive, recorders: 1, blendedRecorders: 2 }),
        ];
        const heroesIn = (mode: string) =>
          deriveHeroStats(sourceOf([{ heroes, matches: 2 * MIN }]), { now: NOW, heroSlugByGameId: SLUGS, mode }).stats;

        expect(heroesIn('all').tiers.flatMap((tier) => tier.heroes)).toHaveSize(1);
        expect(heroesIn('quick-match').tiers.flatMap((tier) => tier.heroes)).toHaveSize(1);
        expect(heroesIn('competitive').belowMinimum).toEqual([{ hero: 'hulk', appearances: MIN, players: 1, soleRecorderAppearances: MIN }]);
      });

      it('falls back to the previous half-season while the current one has no hero with enough players', () => {
        const previous = heroRow(HERO_A, MIN, MIN, { halfSeason: 10, recorders: null });
        const current = heroRow(HERO_A, MIN, MIN, { recorders: 1, blendedRecorders: 1 });
        const stats = derive(
          sourceOf([{ heroes: [previous, current], matches: MIN }], {
            totals: [
              { halfSeason: 10, playModeId: PLAY_MODE_IDS.competitive, decidedMatches: MIN },
              { halfSeason: 10.5, playModeId: PLAY_MODE_IDS.competitive, decidedMatches: MIN },
            ],
          }),
        ).stats;

        expect(stats.halfSeason?.id).toBe(10);
        expect(stats.inPlaceOf?.id).toBe(10.5);
      });
    });
  });

  it('places a hero once it reaches the minimum sample', () => {
    const source = sourceOf([record(HERO_A, HERO_B, MIN, MIN)]);

    expect(heroOf(source, 'hulk')).toBeDefined();
    expect(derive(source).stats.belowMinimum).toEqual([]);
    expect(derive(source).stats.status).toBe('ready');
  });

  it('reports the pick rate as appearances over the matches counted', () => {
    const source = sourceOf([record(HERO_A, HERO_B, MIN, MIN), record(HERO_A, HERO_C, MIN, MIN)]);

    expect(heroOf(source, 'hulk')?.pickRate).toBe(100);
    expect(heroOf(source, 'captain-america')?.pickRate).toBe(50);
  });

  it('keeps a small-sample hero out of the top tier, which a big sample at the same win rate reaches', () => {
    const source = sourceOf([record(HERO_A, HERO_D, MIN, 7), record(HERO_B, HERO_D, 100, 70)]);

    expect(heroOf(source, 'hulk')).toEqual(jasmine.objectContaining({ winRate: 70 }));
    expect(heroOf(source, 'hulk')?.tier).not.toBe('S');
    expect(heroOf(source, 'captain-america')).toEqual(jasmine.objectContaining({ winRate: 70, tier: 'S' }));
  });

  it('does not let a perfect small sample outrank a proven hero inside a tier', () => {
    const source = sourceOf([record(HERO_A, HERO_D, 20, 20), record(HERO_B, HERO_D, 200, 180)]);

    const heroes = derive(source).stats.tiers.find((tier) => tier.name === 'S')?.heroes ?? [];

    expect(heroes.map((hero) => hero.hero)).toEqual(['captain-america', 'hulk']);
  });

  it('orders tiers best first and leaves out a tier no hero reached', () => {
    const { stats } = derive(sourceOf([record(HERO_A, HERO_B, MIN, MIN)]));

    expect(stats.tiers.map((tier) => tier.name)).toEqual(['A', 'F']);
    expect(stats.tiers[0].heroes[0].tier).toBe('A');
  });

  it('is empty for no matches', () => {
    const { stats } = derive(sourceOf([]));

    expect(stats.tiers).toEqual([]);
    expect(stats.belowMinimum).toEqual([]);
    expect(stats.matchesCounted).toBe(0);
  });

  it('shrinks a record toward 50% with ten pseudo-matches', () => {
    expect(shrunkWinRate(10, 10)).toBe(0.75);
    expect(shrunkWinRate(0, 10)).toBe(0.25);
    expect(shrunkWinRate(0, 0)).toBe(0.5);
  });

  it('places the exact cut-offs in the higher tier and the value just below in the lower', () => {
    const cases: [number, TierName][] = [
      [0.62, 'S'],
      [0.6199, 'A'],
      [0.56, 'A'],
      [0.5599, 'B'],
      [0.52, 'B'],
      [0.5199, 'C'],
      [0.48, 'C'],
      [0.4799, 'D'],
      [0.44, 'D'],
      [0.4399, 'F'],
      [0, 'F'],
      [1, 'S'],
    ];

    cases.forEach(([rate, tier]) => expect(tierForShrunkWinRate(rate)).withContext(String(rate)).toBe(tier));
  });
});

describe('the win-rate prior of the hero tiers', () => {
  const GAME_IDS = [2001, 2002, 2003, 2004, 2005, 2006, 2007, 2008];
  const slugs = new Map(GAME_IDS.map((id): [number, string] => [id, `hero-${id}`]));
  const RECORDS: [number, number][] = [
    [120, 78],
    [90, 55],
    [60, 33],
    [150, 78],
    [80, 36],
    [200, 90],
    [45, 30],
    [110, 41],
  ];
  const sourceOfRecords = (): HeroStatsSource =>
    sourceOf(RECORDS.map(([matches, wins], index) => ({ heroes: [heroRow(GAME_IDS[index], matches, wins)], matches })));
  const shrunkOf = (stats: ReturnType<typeof derive>['stats'], slug: string): number | undefined =>
    stats.tiers.flatMap((tier) => tier.heroes).find((hero) => hero.hero === slug)?.shrunkWinRate;

  it('is estimated from the heroes counted, as the overlay estimates it', () => {
    const { stats } = deriveHeroStats(sourceOfRecords(), { now: NOW, heroSlugByGameId: slugs });
    const priors = estimateWinRatePriors(RECORDS.map(([matches, wins]) => ({ matches, wins })));

    expect(priors.estimated).toBeTrue();
    expect(priors.strength).not.toBe(WIN_RATE_PRIOR_MATCHES);
    RECORDS.forEach(([matches, wins], index) => {
      expect(shrunkOf(stats, `hero-${GAME_IDS[index]}`)).withContext(`hero ${index}`).toBeCloseTo(priors.estimate({ matches, wins }).rate * 100, 8);
    });
  });

  it('pulls a hero toward the average of its role once the role has enough heroes', () => {
    const roleBySlug = new Map(
      GAME_IDS.map((id, index): [string, string] => [`hero-${id}`, index < 4 ? 'Vanguard' : index < 7 ? 'Duelist' : 'Strategist']),
    );
    const { stats } = deriveHeroStats(sourceOfRecords(), { now: NOW, heroSlugByGameId: slugs, roleBySlug });
    const priors = estimateWinRatePriors(
      RECORDS.map(([matches, wins], index) => ({ matches, wins, group: roleBySlug.get(`hero-${GAME_IDS[index]}`) })),
    );
    const [matches, wins] = RECORDS[0];

    expect(shrunkOf(stats, 'hero-2001')).toBeCloseTo(priors.estimate({ matches, wins }, 'Vanguard').rate * 100, 8);
    expect(priors.priorFor('Vanguard').mean).not.toBeCloseTo(priors.priorFor().mean, 3);
  });

  it('stands at 60 pretend matches around 50% when fewer than five heroes are counted', () => {
    const source = sourceOf([record(HERO_A, HERO_B, 100, 70)]);

    expect(heroOf(source, 'hulk')?.shrunkWinRate).toBeCloseTo((70 + 30) / 160 * 100, 8);
    expect(heroOf(source, 'captain-america')?.shrunkWinRate).toBeCloseTo((30 + 30) / 160 * 100, 8);
  });

  it('counts a hero below the minimum in the estimate, weighted by its few matches', () => {
    const withShort = sourceOf([
      ...RECORDS.map(([matches, wins], index) => ({ heroes: [heroRow(GAME_IDS[index], matches, wins)], matches })),
      { heroes: [heroRow(2009, 3, 3)], matches: 3 },
    ]);
    const { stats } = deriveHeroStats(withShort, { now: NOW, heroSlugByGameId: new Map([...slugs, [2009, 'hero-2009']]) });
    const priors = estimateWinRatePriors([...RECORDS.map(([matches, wins]) => ({ matches, wins })), { matches: 3, wins: 3 }]);

    expect(stats.belowMinimum.map((hero) => hero.hero)).toEqual(['hero-2009']);
    expect(shrunkOf(stats, 'hero-2001')).toBeCloseTo(priors.estimate({ matches: 120, wins: 78 }).rate * 100, 8);
  });
});

describe('deriveHeroStats modes and heroes', () => {
  it('blends Competitive and Quick Match and leaves out Arcade, Practice and unknown mode', () => {
    expect(BLENDED_PLAY_MODE_IDS).toEqual([PLAY_MODE_IDS.quickMatch, PLAY_MODE_IDS.competitive]);

    const heroes = [
      heroRow(HERO_A, 6, 6, { playModeId: PLAY_MODE_IDS.competitive }),
      heroRow(HERO_A, 4, 4, { playModeId: PLAY_MODE_IDS.quickMatch }),
      ...[PLAY_MODE_IDS.arcade, PLAY_MODE_IDS.practice, PLAY_MODE_IDS.unknown].map((playModeId) =>
        heroRow(HERO_A, 50, 0, { playModeId }),
      ),
    ];
    const totals = [
      { halfSeason: 10.5, playModeId: PLAY_MODE_IDS.unknown, decidedMatches: 50 },
      { halfSeason: 10.5, playModeId: PLAY_MODE_IDS.quickMatch, decidedMatches: 4 },
      { halfSeason: 10.5, playModeId: PLAY_MODE_IDS.competitive, decidedMatches: 6 },
      { halfSeason: 10.5, playModeId: PLAY_MODE_IDS.arcade, decidedMatches: 50 },
      { halfSeason: 10.5, playModeId: PLAY_MODE_IDS.practice, decidedMatches: 50 },
    ];

    const { stats } = derive({ halfSeasons: [], totals, heroes });

    expect(stats.matchesCounted).toBe(10);
    expect(stats.tiers[0].heroes[0]).toEqual(
      jasmine.objectContaining({ hero: 'hulk', appearances: 10, wins: 10, pickRate: 100 }),
    );
  });

  it('leaves out a game hero id with no mapping, and reports it', () => {
    const source = sourceOf([record(HERO_A, 0, MIN, MIN)]);

    const { stats, excludedGameIds } = derive(source);

    expect(excludedGameIds).toEqual([0]);
    expect(stats.tiers.flatMap((tier) => tier.heroes).map((hero) => hero.hero)).toEqual(['hulk']);
    expect(stats.matchesCounted).toBe(MIN);
  });

  it('counts the base id and the role variants of a split hero as one hero', () => {
    const source = sourceOf([
      { heroes: [heroRow(10571, 4, 4), heroRow(10572, 4, 4), heroRow(1057, 2, 2)], matches: 10 },
    ]);

    expect(heroOf(source, 'deadpool')).toEqual(jasmine.objectContaining({ appearances: 10, wins: 10 }));
    expect(derive(source).excludedGameIds).toEqual([]);
  });
});

describe('deriveHeroStats figures', () => {
  it('takes KDA as a ratio of totals, with no deaths treated as one', () => {
    expect(killDeathAssistRatio(30, 10, 10)).toBe(4);
    expect(killDeathAssistRatio(7, 0, 3)).toBe(10);

    const figures = { killsN: MIN, deathsN: MIN, assistsN: MIN };
    const withDeaths = sourceOf([
      { heroes: [heroRow(HERO_A, MIN, 5, { ...figures, killsSum: 60, deathsSum: 20, assistsSum: 20 })], matches: MIN },
    ]);
    const noDeaths = sourceOf([
      { heroes: [heroRow(HERO_A, MIN, 5, { ...figures, killsSum: 7, deathsSum: 0, assistsSum: 3 })], matches: MIN },
    ]);

    expect(heroOf(withDeaths, 'hulk')?.kda).toBe(4);
    expect(heroOf(noDeaths, 'hulk')?.kda).toBe(10);
  });

  it('gives no KDA or final-hits average when no line carried the figure, never NaN', () => {
    const hero = heroOf(sourceOf([record(HERO_A, HERO_B, MIN, 5)]), 'hulk');

    expect(hero?.kda).toBeNull();
    expect(hero?.finalHitsAverage).toBeNull();
  });

  it('averages final hits over the lines that had them', () => {
    const source = sourceOf([{ heroes: [heroRow(HERO_A, MIN, 5, { finalHitsSum: 30, finalHitsN: 6 })], matches: MIN }]);

    expect(heroOf(source, 'hulk')?.finalHitsAverage).toBe(5);
  });

  it('has a pick rate of 0, not NaN, when no matches were counted, and skips a hero with no decided lines', () => {
    const source: HeroStatsSource = {
      halfSeasons: [],
      totals: [],
      heroes: [heroRow(HERO_A, MIN, MIN), heroRow(HERO_B, 0, 0)],
    };

    const { stats } = derive(source);
    const hero = stats.tiers[0].heroes[0];

    expect(hero.pickRate).toBe(0);
    expect(Object.values(hero).every((value) => typeof value !== 'number' || Number.isFinite(value))).toBeTrue();
    expect(stats.belowMinimum).toEqual([]);
  });
});

describe('deriveHeroStats half-seasons', () => {
  const previous = (matches: number) => ({
    heroes: [heroRow(HERO_A, matches, matches, { halfSeason: 10 }), heroRow(HERO_B, matches, 0, { halfSeason: 10 })],
    total: { halfSeason: 10, playModeId: PLAY_MODE_IDS.competitive, decidedMatches: matches },
  });

  it('shows the current half-season, with its dates, once a hero reaches the minimum', () => {
    const { stats } = derive(sourceOf([record(HERO_A, HERO_B, MIN, MIN)]));

    expect(stats.halfSeason).toEqual({
      id: 10.5,
      label: 'Season 10.5',
      startsAt: '2026-10-09T09:00:00Z',
      endsAt: null,
    });
    expect(stats.inPlaceOf).toBeNull();
  });

  it('shows the previous half-season, labelled, while the current one is below the minimum', () => {
    const old = previous(MIN);
    const source = sourceOf([record(HERO_A, HERO_B, MIN - 1, MIN - 1)], {
      totals: [{ halfSeason: 10.5, playModeId: PLAY_MODE_IDS.competitive, decidedMatches: MIN - 1 }, old.total],
    });
    source.heroes = [...source.heroes, ...old.heroes];

    const { stats } = derive(source);

    expect(stats.status).toBe('ready');
    expect(stats.halfSeason).toEqual({
      id: 10,
      label: 'Season 10',
      startsAt: '2026-09-11T09:00:00Z',
      endsAt: '2026-10-09T09:00:00Z',
    });
    expect(stats.inPlaceOf?.id).toBe(10.5);
    expect(stats.matchesCounted).toBe(MIN);
  });

  it('falls back when the current half-season has no counts yet', () => {
    const old = previous(MIN);
    const source: HeroStatsSource = {
      halfSeasons: [
        { halfSeason: 10, startsAt: '2026-09-11T09:00:00Z' },
        { halfSeason: 11, startsAt: '2026-10-29T09:00:00Z' },
      ],
      totals: [old.total],
      heroes: old.heroes,
    };

    const { stats } = derive(source);

    expect(stats.halfSeason?.id).toBe(10);
    expect(stats.inPlaceOf?.id).toBe(11);
  });

  it('reports not enough data, for the current half-season, when neither half-season has a placed hero', () => {
    const old = previous(MIN - 1);
    const source = sourceOf([record(HERO_A, HERO_B, 3, 3)], {
      totals: [{ halfSeason: 10.5, playModeId: PLAY_MODE_IDS.competitive, decidedMatches: 3 }, old.total],
    });
    source.heroes = [...source.heroes, ...old.heroes];

    const { stats } = derive(source);

    expect(stats.status).toBe('not-enough-data');
    expect(stats.halfSeason?.id).toBe(10.5);
    expect(stats.inPlaceOf).toBeNull();
    expect(stats.matchesCounted).toBe(3);
  });

  it('does not use a half-season that has not started yet', () => {
    const source = sourceOf([record(HERO_A, HERO_B, MIN, MIN)], {
      halfSeasons: [
        { halfSeason: 10.5, startsAt: '2026-10-09T09:00:00Z' },
        { halfSeason: 11, startsAt: '2026-12-01T09:00:00Z' },
      ],
    });

    expect(derive(source).stats.halfSeason?.id).toBe(10.5);
  });

  it('uses the latest half-season with counts when no start dates exist', () => {
    const { stats } = derive(sourceOf([record(HERO_A, HERO_B, MIN, MIN)], { halfSeasons: [] }));

    expect(stats.halfSeason).toEqual({ id: 10.5, label: 'Season 10.5', startsAt: null, endsAt: null });
  });

  it('is a designed empty state with no half-season at all', () => {
    const { stats } = derive({ halfSeasons: [], totals: [], heroes: [] });

    expect(stats).toEqual({
      status: 'not-enough-data',
      minimumMatches: MIN,
      minimumPlayers: COMMUNITY_BUCKET_MIN_PLAYERS,
      halfSeasons: [],
      halfSeason: null,
      inPlaceOf: null,
      mode: 'all',
      modes: PLAY_MODES.map(({ id, label }) => ({ id, label, decidedMatches: 0 })),
      matchesCounted: 0,
      tiers: [],
      belowMinimum: [],
    });
  });
});

describe('deriveHeroStats for one mode', () => {
  const inMode = (playModeId: number, halfSeason = 10.5) => ({ halfSeason, playModeId });
  const lines = (playModeId: number, hero: number, count: number, wins: number, halfSeason = 10.5) =>
    heroRow(hero, count, wins, inMode(playModeId, halfSeason));
  const matches = (playModeId: number, decidedMatches: number, halfSeason = 10.5): MatchTotalsRow => ({
    ...inMode(playModeId, halfSeason),
    decidedMatches,
  });
  const MODE_IDS = [
    PLAY_MODE_IDS.quickMatch,
    PLAY_MODE_IDS.competitive,
    PLAY_MODE_IDS.arcade,
    PLAY_MODE_IDS.practice,
    PLAY_MODE_IDS.unknown,
  ];
  // Each mode holds a different number of lines and matches, so counting another mode's rows shows.
  const source: HeroStatsSource = {
    halfSeasons: [{ halfSeason: 10.5, startsAt: '2026-10-09T09:00:00Z' }],
    totals: MODE_IDS.map((id, index) => matches(id, MIN + index)),
    heroes: MODE_IDS.map((id, index) => lines(id, HERO_A, MIN + index, MIN + index)),
  };
  const deriveMode = (mode?: string, extra: Partial<HeroStatsSource> = {}, halfSeason?: number) =>
    deriveHeroStats({ ...source, ...extra }, { now: NOW, heroSlugByGameId: SLUGS, mode, halfSeason }).stats;

  const cases: [HeroStatsModeId, number, number][] = [
    ['quick-match', PLAY_MODE_IDS.quickMatch, MIN],
    ['competitive', PLAY_MODE_IDS.competitive, MIN + 1],
    ['arcade', PLAY_MODE_IDS.arcade, MIN + 2],
    ['practice', PLAY_MODE_IDS.practice, MIN + 3],
  ];

  for (const [mode, , count] of cases) {
    it(`counts only the ${mode} rows, and its decided matches as the matches counted`, () => {
      const stats = deriveMode(mode);

      expect(stats.mode).toBe(mode);
      expect(stats.matchesCounted).toBe(count);
      expect(stats.tiers[0].heroes[0]).toEqual(jasmine.objectContaining({ appearances: count, wins: count }));
    });
  }

  it('counts the blend by default and for `all`, with the answer unchanged between them', () => {
    const blend = deriveMode();

    expect(blend.mode).toBe('all');
    expect(blend.matchesCounted).toBe(MIN + MIN + 1);
    expect(blend.tiers[0].heroes[0].appearances).toBe(MIN + MIN + 1);
    expect(deriveMode('all')).toEqual(blend);
    expect(deriveMode('  Competitive ').mode).toBe('competitive');
    expect(deriveMode('')).toEqual(blend);
  });

  it('counts the unknown mode (-1) in no option', () => {
    const only = (mode?: string) => deriveMode(mode, { totals: [matches(-1, 99)], heroes: [lines(-1, HERO_A, 99, 99)] });

    for (const mode of [undefined, 'all', ...cases.map(([id]) => id)]) {
      expect(only(mode).matchesCounted).withContext(String(mode)).toBe(0);
      expect(only(mode).tiers).withContext(String(mode)).toEqual([]);
    }
  });

  it('is the empty state for a mode that does not exist, still listing the modes on offer', () => {
    for (const mode of ['pvp', 'quick_match', '0', 'competitive,arcade']) {
      const stats = deriveMode(mode);

      expect(stats.mode).withContext(mode).toBeNull();
      expect(stats.status).withContext(mode).toBe('not-enough-data');
      expect(stats.matchesCounted).withContext(mode).toBe(0);
      expect(stats.tiers).withContext(mode).toEqual([]);
      expect(stats.modes?.length).withContext(mode).toBe(PLAY_MODES.length);
    }
  });

  it('lists every mode with its own decided matches in the half-season shown', () => {
    expect(deriveMode('arcade').modes).toEqual([
      { id: 'all', label: 'Quick Match and Competitive', decidedMatches: 2 * MIN + 1 },
      { id: 'quick-match', label: 'Quick Match', decidedMatches: MIN },
      { id: 'competitive', label: 'Competitive', decidedMatches: MIN + 1 },
      { id: 'arcade', label: 'Arcade', decidedMatches: MIN + 2 },
      { id: 'practice', label: 'Practice', decidedMatches: MIN + 3 },
    ]);
    expect(deriveMode(undefined, { totals: [] }).modes?.every((mode) => mode.decidedMatches === 0)).toBeTrue();
  });

  describe('across half-seasons', () => {
    const twoSeasons = (thinMode: string): Partial<HeroStatsSource> => {
      const thin = cases.find(([mode]) => mode === thinMode)?.[1] ?? PLAY_MODE_IDS.unknown;

      return {
        halfSeasons: [
          { halfSeason: 10, startsAt: '2026-09-11T09:00:00Z' },
          { halfSeason: 10.5, startsAt: '2026-10-09T09:00:00Z' },
        ],
        totals: [matches(thin, 3), matches(thin, MIN, 10)],
        heroes: [lines(thin, HERO_A, 3, 3), lines(thin, HERO_A, MIN, MIN, 10)],
      };
    };

    it('stands the previous half-season in for a mode that is thin in the current one, naming what it replaced', () => {
      const stats = deriveMode('arcade', twoSeasons('arcade'));

      expect(stats.halfSeason?.id).toBe(10);
      expect(stats.inPlaceOf?.id).toBe(10.5);
      expect(stats.matchesCounted).toBe(MIN);
    });

    it("decides the fall-back per mode, so another mode's data cannot keep the current half-season", () => {
      const extra = twoSeasons('arcade');
      const withCompetitive = {
        ...extra,
        heroes: [...(extra.heroes ?? []), lines(PLAY_MODE_IDS.competitive, HERO_A, MIN, MIN)],
      };

      expect(deriveMode('arcade', withCompetitive).halfSeason?.id).toBe(10);
      expect(deriveMode('competitive', withCompetitive).halfSeason?.id).toBe(10.5);
    });

    it('answers exactly the mode and half-season asked for, with no fall-back', () => {
      const stats = deriveMode('arcade', twoSeasons('arcade'), 10.5);

      expect(stats.mode).toBe('arcade');
      expect(stats.halfSeason?.id).toBe(10.5);
      expect(stats.inPlaceOf).toBeNull();
      expect(stats.status).toBe('not-enough-data');
      expect(stats.matchesCounted).toBe(3);
      expect(deriveMode('arcade', twoSeasons('arcade'), 10).matchesCounted).toBe(MIN);
    });
  });
});

describe('deriveHeroStats for one half-season', () => {
  const both = () => {
    const current = record(HERO_A, HERO_B, MIN, MIN);
    const old: Played = {
      heroes: [
        heroRow(HERO_A, MIN, 0, { halfSeason: 10 }),
        heroRow(HERO_C, MIN, MIN, { halfSeason: 10 }),
      ],
      matches: MIN,
    };

    return sourceOf([current], {
      totals: [
        { halfSeason: 10.5, playModeId: PLAY_MODE_IDS.competitive, decidedMatches: MIN },
        { halfSeason: 10, playModeId: PLAY_MODE_IDS.competitive, decidedMatches: MIN },
      ],
      heroes: [...current.heroes, ...old.heroes],
    });
  };

  const deriveOne = (source: HeroStatsSource, halfSeason: number) =>
    deriveHeroStats(source, { now: NOW, heroSlugByGameId: SLUGS, halfSeason }).stats;

  it('lists every half-season that has started, oldest first, in every answer', () => {
    const source = sourceOf([record(HERO_A, HERO_B, MIN, MIN)], {
      halfSeasons: [
        { halfSeason: 10, startsAt: '2026-09-11T09:00:00Z' },
        { halfSeason: 10.5, startsAt: '2026-10-09T09:00:00Z' },
        { halfSeason: 11, startsAt: '2026-12-01T09:00:00Z' },
      ],
    });

    expect(derive(source).stats.halfSeasons.map((season) => season.id)).toEqual([10, 10.5]);
    expect(deriveOne(source, 10).halfSeasons.map((season) => season.id)).toEqual([10, 10.5]);
  });

  it("shows an older half-season's own numbers, not the current one's", () => {
    const stats = deriveOne(both(), 10);

    expect(stats.halfSeason?.id).toBe(10);
    expect(stats.inPlaceOf).toBeNull();
    expect(stats.tiers.flatMap((tier) => tier.heroes).map((hero) => hero.hero).sort()).toEqual(['black-widow', 'hulk']);
  });

  it('does not fall back when that half-season has no placed hero', () => {
    const all = both();
    const source = {
      ...all,
      heroes: [...all.heroes.filter((row) => row.halfSeason !== 10.5), heroRow(HERO_A, 3, 3)],
    };

    const stats = deriveOne(source, 10.5);

    expect(stats.status).toBe('not-enough-data');
    expect(stats.halfSeason?.id).toBe(10.5);
    expect(stats.inPlaceOf).toBeNull();
    expect(stats.belowMinimum.map((hero) => hero.hero)).toEqual(['hulk']);
  });

  it('gives the empty state for a half-season that has not started or does not exist', () => {
    const source = sourceOf([record(HERO_A, HERO_B, MIN, MIN)], {
      halfSeasons: [
        { halfSeason: 10.5, startsAt: '2026-10-09T09:00:00Z' },
        { halfSeason: 11, startsAt: '2026-12-01T09:00:00Z' },
      ],
    });

    for (const asked of [11, 3, Number.NaN]) {
      const stats = deriveOne(source, asked);

      expect(stats.halfSeason).toBeNull();
      expect(stats.tiers).toEqual([]);
      expect(stats.status).toBe('not-enough-data');
    }
  });
});
