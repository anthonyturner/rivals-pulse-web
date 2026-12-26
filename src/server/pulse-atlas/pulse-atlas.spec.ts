import curatedTeamUpMembership from '../../../data/pulse-atlas/team-up-membership.json';
import curatedHeroGameIds from '../../../data/pulse-atlas/hero-game-ids.json';
import curatedHeroStyles from '../../../data/pulse-atlas/hero-styles.json';
import curatedStrategistTags from '../../../data/pulse-atlas/strategist-tags.json';
import {
  assembleCommunityHeroStats,
  assembleCommunityStats,
  buildPulseAtlas,
  findHeroGameIdProblems,
  findHeroStyleProblems,
  parseManifest,
  PULSE_ATLAS_DATASETS,
  PulseAtlasFile,
  PulseAtlasInput,
  assembleCommunityTierList,
  communityHalfSeasonRequests,
  resolveCommunityStats,
  resolveHeroScores,
  assembleHeroScores,
  assembleTeamLineups,
  assembleHeroSpecialists,
  resolveHeroSpecialists,
  resolveTeamLineups,
  verifyPulseAtlas,
} from './pulse-atlas';
import { findStrategistTagProblems } from './strategist-tags';

const BASE_DATASETS = PULSE_ATLAS_DATASETS.filter((dataset) => dataset !== 'team-up-membership');

const GENERATED_AT = '2026-10-26T12:00:00.000Z';
// Covers the whole text, so a one-character change anywhere changes the hash.
const fakeSha256 = (text: string): string => {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 16777619) >>> 0;
  }
  return `sha:${text.length}:${hash.toString(16)}`;
};

const THOR_GAME_ID = 1039;
const thorEntry = { id: 'thor', gameId: THOR_GAME_ID };
// The game splits Deadpool into a base id and one id per role.
const DEADPOOL = {
  id: 'deadpool',
  gameId: 1057,
  gameIdVariants: [
    { gameId: 10571, role: 'Vanguard' },
    { gameId: 10572, role: 'Duelist' },
    { gameId: 10573, role: 'Strategist' },
  ],
};

function heroRow(heroId = THOR_GAME_ID, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    heroId,
    winRate: 55.12345678,
    pickRate: 7.777777,
    matches: 1000,
    wins: 551,
    ...extra,
  };
}

const validMeta = {
  classification: 'Inconclusive', classificationTone: 'neutral', observedPattern: 'High win / typical pick',
  popularity: 'Unavailable', roleMedianPick: null, winDelta: 5.1234, adjustedWinRate: 58.3456,
  expectedWinRate: null, expectedDelta: null, interval: { low: 52.0123, high: 58.4567 },
  sample: 'Limited sample', wins: 551,
};

const PROVENANCE = 'rivals-pulse-community';
const ALL_RANKS = { value: '99', label: 'All Ranks' };

function tierList(heroesFor: (seasonId: number) => unknown[] = () => [heroRow()]): Record<string, unknown> {
  return {
    provenance: PROVENANCE,
    currentSeasonId: 2,
    rankFilters: [ALL_RANKS],
    seasons: [1, 2].map((id) => ({
      id,
      label: `Season ${id}`,
      startTime: `2026-0${id}-01T00:00:00+00:00`,
      ranks: {
        '99': { tiers: heroesFor(id).length === 0 ? [] : [{ name: 'S', heroes: heroesFor(id) }], matchesCounted: 1500 },
      },
    })),
  };
}

/** A hero below the minimum: only its appearances, and a game id that heroes.json does not know. */
const BELOW_MINIMUM_CELL = {
  heroId: 1016,
  appearances: 4,
  enoughData: false,
  winRate: null,
  pickRate: null,
  kda: null,
  finalHitsAverage: null,
};

/** The hero-stats dataset as `assembleCommunityHeroStats` returns it, trimmed to Thor. */
function heroStatsTable(seasonOverrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    provenance: PROVENANCE,
    minimumMatches: 10,
    currentSeasonId: 2,
    seasons: [1, 2].map((id) => ({
      id,
      label: `Season ${id}`,
      startTime: `2026-0${id}-01T00:00:00+00:00`,
      decidedMatches: 40,
      heroes: [
        {
          heroId: THOR_GAME_ID,
          appearances: 30,
          enoughData: true,
          winRate: 66.666666,
          pickRate: 75,
          kda: 3.456789,
          finalHitsAverage: 4.5,
        },
      ],
      ...seasonOverrides,
    })),
  };
}

const LOKI_GAME_ID = 1016;

/** An older community-stats file that remains valid for fallback. */
function communityStatsData(overrides: Record<string, unknown> = {}, band: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    provenance: PROVENANCE,
    minimumMatches: 10,
    minimumPlayers: 2,
    currentSeasonId: 2,
    season: { id: 2, label: 'Season 2' },
    bands: [
      {
        key: 'all',
        label: 'All Ranks',
        decidedMatches: 80,
        heroes: [
          { heroId: LOKI_GAME_ID, appearances: 30, wins: 14 },
          { heroId: THOR_GAME_ID, appearances: 40, wins: 22 },
        ],
        counters: [{ heroId: THOR_GAME_ID, enemyHeroId: LOKI_GAME_ID, matches: 12, appearances: 14, wins: 9 }],
        synergies: [{ heroId: LOKI_GAME_ID, allyHeroId: THOR_GAME_ID, matches: 11, appearances: 11, wins: 6 }],
        ...band,
      },
    ],
    ...overrides,
  };
}

// The valid inputs' community stats pair two heroes that heroes.json does not list, which warns.
function heroScoreCollecting(label: string): Record<string, unknown> {
  return { status: 'collecting', score: null, label, matches: 5, contributors: 2, oneContributorAboveHalf: false, measures: null };
}

function heroScoresData(overrides: Record<string, unknown> = {}, damage: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    provenance: PROVENANCE,
    minimums: { matches: 10, contributors: 3, busiestContributorShare: 0.5, rankedHeroes: 5 },
    qualifiedHeroes: { damage: 1, sustain: 0, ultimate: 0, utility: 0 },
    currentSeasonId: 2,
    season: { id: 2, label: 'Season 1' },
    heroes: [
      {
        heroId: THOR_GAME_ID,
        damage: {
          status: 'scored',
          score: 7,
          label: 'measured',
          matches: 42,
          contributors: null,
          oneContributorAboveHalf: null,
          measures: { damagePerMinute: 812.5 },
          ...damage,
        },
        sustain: heroScoreCollecting('measured'),
        ultimate: heroScoreCollecting('estimated'),
        utility: { status: 'no-measurable-ability', score: null, label: 'estimated', matches: 0, contributors: null, oneContributorAboveHalf: null, measures: null },
        abilities: [{ slot: 'ability_0', ability: 'Hammer Throw', alsoIncludes: ['Vibranium Volley'], tag: 'Damage', cooldownSeconds: 6, usesPerTenMinutes: 12.5, takedownsPerUse: 0.4, matches: 42 }],
      },
    ],
    ...overrides,
  };
}

const READY_SHAPE = { shape: '2-2-2', vanguards: 2, duelists: 2, strategists: 2, status: 'ready', teams: 67, wins: 37 };
const THIN_SHAPE = { shape: '1-2-3', vanguards: 1, duelists: 2, strategists: 3, status: 'not-enough-data', teams: null, wins: null };
const COUNTED_THIN_SHAPE = { ...THIN_SHAPE, teams: 12 };

function teamLineupsData(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    provenance: PROVENANCE,
    status: 'ready',
    minimumTeams: 50,
    minimumPlayers: 2,
    mode: 'competitive',
    currentSeasonId: 21,
    season: { id: 21, label: 'Season 10.5' },
    classifiedTeams: 110,
    unclassifiedTeams: 2,
    shapes: [READY_SHAPE, THIN_SHAPE],
    ...overrides,
  };
}

const DEFINITION = {
  specialistMinShare: 0.5,
  specialistMinHeroMatches: 10,
  flexMaxTopShare: 0.25,
  flexMinHeroes: 5,
  flexMinMatches: 20,
};
const READY_SPECIALIST_HERO = {
  heroId: THOR_GAME_ID,
  status: 'ready',
  specialist: { winRate: 58.2, shrunkWinRate: 55.1, matchesBand: '50+' },
  flex: { winRate: 49, shrunkWinRate: 50.3, matchesBand: '100+' },
};
const THIN_SPECIALIST_HERO = { heroId: 1011, status: 'not-enough-data' };

function heroSpecialistsData(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    provenance: PROVENANCE,
    status: 'ready',
    mode: 'all',
    definition: DEFINITION,
    minimumMatches: 50,
    minimumPlayers: 2,
    currentSeasonId: 21,
    season: { id: 21, label: 'Season 10.5' },
    heroes: [THIN_SPECIALIST_HERO, READY_SPECIALIST_HERO],
    ...overrides,
  };
}

const notAboutCommunityStats = (warning: string): boolean => !warning.startsWith('community-stats:');

function validInputs(): PulseAtlasInput[] {
  return [
    { dataset: 'heroes', source: 'test', data: [{ id: 'thor', name: 'Thor' }] },
    {
      dataset: 'tier-list',
      source: 'test',
      data: tierList(),
    },
    { dataset: 'glossary', source: 'test', data: [{ id: 'dive', term: 'Dive' }] },
    { dataset: 'maps', source: 'test', data: [{ id: 1032, name: 'Yggdrasill Path' }] },
    { dataset: 'hero-styles', source: 'test', data: [{ heroId: 'thor', poke: 10, dive: 20, brawl: 70 }] },
    { dataset: 'strategist-tags', source: 'test', data: [{ heroId: 'luna-snow', tag: 'healer' }, { heroId: 'deadpool', tag: 'healer' }] },
    { dataset: 'hero-stats', source: 'test', data: heroStatsTable() },
    { dataset: 'community-stats', source: 'test', data: communityStatsData() },
    { dataset: 'hero-scores', source: 'test', data: heroScoresData() },
    { dataset: 'team-lineups', source: 'test', data: teamLineupsData() },
    { dataset: 'hero-specialists', source: 'test', data: heroSpecialistsData() },
    { dataset: 'hero-game-ids', source: 'test', data: [thorEntry] },
  ];
}

function withData(dataset: PulseAtlasInput['dataset'], data: unknown): PulseAtlasInput[] {
  return validInputs().map((input) => (input.dataset === dataset ? { ...input, data } : input));
}

describe('buildPulseAtlas', () => {
  it('wraps each dataset in the versioned envelope under pulse-atlas/v1', () => {
    const files = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);
    const heroes = files.find((file) => file.path === 'pulse-atlas/v1/heroes.json');

    expect(JSON.parse(heroes?.content ?? 'null')).toEqual({
      schemaVersion: 1,
      generatedAt: GENERATED_AT,
      source: 'test',
      data: [{ id: 'thor', name: 'Thor', gameId: THOR_GAME_ID }],
    });
    expect(files.map((file) => file.path)).toEqual([
      'pulse-atlas/v1/heroes.json',
      'pulse-atlas/v1/tier-list.json',
      'pulse-atlas/v1/glossary.json',
      'pulse-atlas/v1/maps.json',
      'pulse-atlas/v1/hero-styles.json',
      'pulse-atlas/v1/strategist-tags.json',
      'pulse-atlas/v1/hero-stats.json',
      'pulse-atlas/v1/community-stats.json',
      'pulse-atlas/v1/hero-scores.json',
      'pulse-atlas/v1/team-lineups.json',
      'pulse-atlas/v1/hero-specialists.json',
      'pulse-atlas/v1/tier-list/seasons/1.json',
      'pulse-atlas/v1/tier-list/seasons/2.json',
      'pulse-atlas/v1/manifest.json',
    ]);
  });

  it('lists every dataset file in the manifest with its hash and size', () => {
    const files = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);
    const manifest = JSON.parse(files[files.length - 1].content);

    expect(manifest.generatedAt).toBe(GENERATED_AT);
    expect(manifest.files.map((entry: { dataset: string }) => entry.dataset)).toEqual([
      ...BASE_DATASETS,
    ]);

    for (const entry of manifest.files) {
      const file = files.find((candidate) => candidate.path === entry.path);

      expect(entry.sha256).toBe(fakeSha256(file?.content ?? ''));
      expect(entry.bytes).toBe(new TextEncoder().encode(file?.content ?? '').length);
    }
  });

  it('keeps the file shape when only the source label changes', () => {
    const moved = validInputs().map((input) => ({ ...input, source: 'supabase' }));
    const shape = (inputs: PulseAtlasInput[]): string[] =>
      buildPulseAtlas(inputs, GENERATED_AT, fakeSha256).map((file) =>
        Object.keys(JSON.parse(file.content)).join(','),
      );

    expect(shape(moved)).toEqual(shape(validInputs()));
  });

  it('refuses an empty or missing dataset instead of publishing a broken file', () => {
    expect(() => buildPulseAtlas(withData('heroes', []), GENERATED_AT, fakeSha256)).toThrowError(
      /heroes: expected a non-empty list/,
    );
    expect(() => buildPulseAtlas(withData('glossary', null), GENERATED_AT, fakeSha256)).toThrowError(
      /glossary: expected a non-empty list/,
    );
    expect(() =>
      buildPulseAtlas(validInputs().slice(0, 3), GENERATED_AT, fakeSha256),
    ).toThrowError(/maps: expected exactly one input, got 0/);
  });

  it('strips counter picks from every hero before publishing', () => {
    const heroes = [
      { id: 'thor', name: 'Thor', counters: ['hulk'] },
      { id: 'loki', name: 'Loki', counters: [] },
    ];
    const styles = [
      { heroId: 'thor', poke: 10, dive: 20, brawl: 70 },
      { heroId: 'loki', poke: 40, dive: 10, brawl: 50 },
    ];
    const files = buildPulseAtlas(
      withData('heroes', heroes).map((input) => (input.dataset === 'hero-styles' ? { ...input, data: styles } : input)),
      GENERATED_AT,
      fakeSha256,
    );
    const published = JSON.parse(files[0].content).data;

    expect(published).toEqual([
      { id: 'thor', name: 'Thor', gameId: THOR_GAME_ID },
      { id: 'loki', name: 'Loki' },
    ]);
    expect(files[0].content).not.toContain('counters');
  });

  it('refuses a counters key anywhere else in the data', () => {
    const leaky = tierList(() => [heroRow(THOR_GAME_ID, { counters: ['hulk'] })]);

    expect(() =>
      buildPulseAtlas(withData('tier-list', leaky), GENERATED_AT, fakeSha256),
    ).toThrowError(/tier-list\.seasons\[0\]\.ranks\.99\.tiers\[0\]\.heroes\[0\]\.counters/);
  });

  it('refuses a dataset given twice and an empty source label', () => {
    expect(() =>
      buildPulseAtlas([...validInputs(), ...validInputs().slice(0, 1)], GENERATED_AT, fakeSha256),
    ).toThrowError(/heroes: expected exactly one input, got 2/);
    expect(() =>
      buildPulseAtlas(
        validInputs().map((input) => (input.dataset === 'maps' ? { ...input, source: '  ' } : input)),
        GENERATED_AT,
        fakeSha256,
      ),
    ).toThrowError(/maps: source label is empty/);
  });

  it('refuses malformed entries', () => {
    expect(() =>
      buildPulseAtlas(withData('maps', [{ id: 'x', name: 'Y' }]), GENERATED_AT, fakeSha256),
    ).toThrowError(/maps: item 0 needs an integer id/);
  });

  it('refuses data that looks like player data, a secret or counter-source data', () => {
    const leaks: [string, unknown][] = [
      ['key', [{ id: 'thor', name: 'Thor', playerId: '42' }]],
      ['key', [{ id: 'thor', name: 'Thor', apiToken: 'x' }]],
      ['value', [{ id: 'thor', name: 'Thor', note: 'sb_secret_abc123' }]],
      ['value', [{ id: 'thor', name: 'Thor', note: 'from Counter Watch' }]],
    ];

    for (const [kind, data] of leaks) {
      expect(() => buildPulseAtlas(withData('heroes', data), GENERATED_AT, fakeSha256))
        .withContext(`${kind} leak`)
        .toThrowError(/heroes\[0\]/);
    }
  });
});

describe('tier-list coverage', () => {
  it('accepts a season that lists no hero, and says so', () => {
    const warnings: string[] = [];
    const files = buildPulseAtlas(
      withData('tier-list', tierList((seasonId) => (seasonId === 2 ? [] : [heroRow()]))),
      GENERATED_AT,
      fakeSha256,
      [],
      (warning) => warnings.push(warning),
    );

    expect(warnings.filter(notAboutCommunityStats)).toEqual(['tier-list: season 2 lists no hero yet, so it is published with empty tiers']);
    expect(() => verifyPulseAtlas(files, fakeSha256)).not.toThrow();
  });

  it('accepts a feed in which no season lists a hero yet', () => {
    expect(() => buildPulseAtlas(withData('tier-list', tierList(() => [])), GENERATED_AT, fakeSha256)).not.toThrow();
  });

  it('refuses a season that lacks one of the listed ranks', () => {
    const data = tierList() as { seasons: { ranks: Record<string, unknown> }[] };
    delete data.seasons[1].ranks['99'];

    expect(() => buildPulseAtlas(withData('tier-list', data), GENERATED_AT, fakeSha256)).toThrowError(
      /tier-list: season 2 has no tiers for rank 99/,
    );
  });
});

describe('the tier-list provenance', () => {
  it('is refused when the list does not carry the community provenance', () => {
    const { provenance: _provenance, ...bare } = tierList();
    const elsewhere = { ...bare, provenance: 'rivals-meta' };

    for (const data of [bare, elsewhere]) {
      expect(() => buildPulseAtlas(withData('tier-list', data), GENERATED_AT, fakeSha256)).toThrowError(
        /tier-list: provenance must be "rivals-pulse-community"/,
      );
    }
  });

  it('is refused for a list that still names Rivals Meta as its source', () => {
    const upstream = { ...tierList(), sourceName: 'Rivals Meta', sourceUrl: 'https://rivalsmeta.com/tier-list' };

    expect(() => buildPulseAtlas(withData('tier-list', upstream), GENERATED_AT, fakeSha256)).toThrowError(
      /tier-list\.sourceName/,
    );
  });
});

describe('the tier list split by season', () => {
  const SLIM_ROW = {
    heroId: THOR_GAME_ID,
    winRate: 55.12,
    pickRate: 7.78,
    matches: 1000,
    wins: 551,
  };
  const SNAPSHOT = { tiers: [{ name: 'S', heroes: [SLIM_ROW] }], matchesCounted: 1500 };

  interface Snapshot {
    tiers: { name: string; heroes: Record<string, unknown>[] }[];
    matchesCounted?: number;
    belowMinimum?: { heroId: number; matches: number }[];
    fallbackFromSeasonId?: number;
  }

  interface Season {
    provenance?: string;
    id: number;
    label?: string;
    startTime?: string;
    path?: string;
    sha256?: string;
    ranks?: Record<string, Snapshot>;
  }

  function fileAt(files: PulseAtlasFile[], path: string): PulseAtlasFile | undefined {
    return files.find((file) => file.path === path);
  }

  function envelopeOf<T>(files: PulseAtlasFile[], path: string): { schemaVersion: number; generatedAt: string; source: string; data: T } {
    return JSON.parse(fileAt(files, path)?.content ?? 'null');
  }

  function indexOf(files: PulseAtlasFile[]): { provenance?: string; currentSeasonId: number; seasons: Season[] } {
    return envelopeOf<{ provenance?: string; currentSeasonId: number; seasons: Season[] }>(
      files,
      'pulse-atlas/v1/tier-list.json',
    ).data;
  }

  const seasonPath = (id: number): string => `pulse-atlas/v1/tier-list/seasons/${id}.json`;

  it("keeps the current season's ranks on its own entry and gives every season a path and hash", () => {
    const files = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);
    const index = indexOf(files);

    expect(index.currentSeasonId).toBe(2);
    expect(index.seasons[0]).toEqual({
      id: 1,
      label: 'Season 1',
      startTime: '2026-01-01T00:00:00+00:00',
      path: seasonPath(1),
      sha256: fakeSha256(fileAt(files, seasonPath(1))?.content ?? ''),
    });
    expect(index.seasons[1].ranks).toEqual({ '99': SNAPSHOT });
    expect(index.seasons[1].path).toBe(seasonPath(2));
    expect(index.seasons[1].sha256).toBe(fakeSha256(fileAt(files, seasonPath(2))?.content ?? ''));
  });

  it('publishes each season in the standard envelope, with its ranks, at tier-list/seasons/<id>.json', () => {
    const files = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);

    expect(envelopeOf(files, seasonPath(1))).toEqual({
      schemaVersion: 1,
      generatedAt: GENERATED_AT,
      source: 'test',
      data: {
        provenance: PROVENANCE,
        id: 1,
        label: 'Season 1',
        startTime: '2026-01-01T00:00:00+00:00',
        ranks: { '99': SNAPSHOT },
      },
    });
  });

  it('carries the community provenance at the top of the index and of every season file', () => {
    const files = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);

    expect(indexOf(files).provenance).toBe(PROVENANCE);
    expect(envelopeOf<Season>(files, seasonPath(1)).data.provenance).toBe(PROVENANCE);
    expect(envelopeOf<Season>(files, seasonPath(2)).data.provenance).toBe(PROVENANCE);
  });

  describe('the tier-list source', () => {
    const TIER_LIST_PATHS = ['pulse-atlas/v1/tier-list.json', seasonPath(1), seasonPath(2)];

    it('is neither named nor linked in the index or any season file', () => {
      const files = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);

      for (const path of TIER_LIST_PATHS) {
        const content = fileAt(files, path)?.content ?? '';

        expect(content).withContext(path).not.toMatch(/rivals\s*-?meta|rivalsmeta|sourceName|sourceUrl/i);
      }
    });

    it('publishes only the provenance, current season, rank filters and seasons in the index', () => {
      const files = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);

      expect(Object.keys(indexOf(files))).toEqual(['provenance', 'currentSeasonId', 'rankFilters', 'seasons']);
    });

    it('is refused if a season detail ever names it', () => {
      const named = {
        ...(tierList() as { seasons: object[] }),
        seasons: (tierList() as { seasons: object[] }).seasons.map((season) => ({ ...season, name: 'Rivals Meta S1' })),
      };

      expect(() => buildPulseAtlas(withData('tier-list', named), GENERATED_AT, fakeSha256)).toThrowError(
        /tier-list\.seasons\[0\]\.name/,
      );
    });

    it('is not named by another dataset either', () => {
      const named = [{ id: 'thor', name: 'Thor', note: 'see https://rivalsmeta.com/characters' }];

      expect(() => buildPulseAtlas(withData('heroes', named), GENERATED_AT, fakeSha256)).toThrowError(/heroes\[0\]/);
    });

    it('is caught by its proper name in another dataset', () => {
      const named = [{ id: 'thor', name: 'Thor', note: 'ranked S by Rivals Meta' }];

      expect(() => buildPulseAtlas(withData('heroes', named), GENERATED_AT, fakeSha256)).toThrowError(/heroes\[0\]/);
    });

    it('lets the everyday phrase "Marvel Rivals meta" through', () => {
      const everyday = [{ id: 'thor', name: 'Thor', note: 'a staple of the current Marvel Rivals meta' }];

      expect(() => buildPulseAtlas(withData('heroes', everyday), GENERATED_AT, fakeSha256)).not.toThrow();
    });

    it('rewrites a published index that lacks the provenance and keeps the season files that are unchanged', () => {
      const before = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);
      const { provenance: _provenance, ...oldIndex } = indexOf(before);
      const published = before.map((file) =>
        file.path === 'pulse-atlas/v1/tier-list.json'
          ? { ...file, content: `${JSON.stringify({ ...envelopeOf<object>(before, file.path), data: oldIndex })}\n` }
          : file,
      );
      const after = buildPulseAtlas(validInputs(), '2026-10-27T12:00:00.000Z', fakeSha256, published);

      expect(fileAt(after, seasonPath(1))).toEqual(fileAt(before, seasonPath(1)));
      expect(indexOf(after).provenance).toBe(PROVENANCE);
    });
  });

  it('does not list the season files in the manifest', () => {
    const files = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);
    const manifest = JSON.parse(files[files.length - 1].content);

    expect(manifest.files.map((entry: { path: string }) => entry.path)).not.toContain(seasonPath(1));
    expect(manifest.files.length).toBe(BASE_DATASETS.length);
  });

  it('publishes a hero row as the id and its four numbers, and keeps rates to two decimals', () => {
    const rows = tierList(() => [
      heroRow(THOR_GAME_ID, { winRate: 59.999, pickRate: 0.005, name: 'Thor', role: 'Vanguard', banRate: 3, score: 9 }),
    ]);
    const files = buildPulseAtlas(withData('tier-list', rows), GENERATED_AT, fakeSha256);

    for (const path of ['pulse-atlas/v1/tier-list.json', seasonPath(1), seasonPath(2)]) {
      expect(fileAt(files, path)?.content).withContext(path).not.toMatch(/"(?:role|imageUrl|banRate|score)":|Thor/);
    }
    expect(envelopeOf<Season>(files, seasonPath(1)).data.ranks?.['99'].tiers[0].heroes[0]).toEqual({
      ...SLIM_ROW,
      winRate: 60,
      pickRate: 0.01,
    });
  });

  it('adds the optional adjusted win rate rounded like the raw rate to every published copy and retains schema v1', () => {
    const data = tierList((id) => [
      heroRow(THOR_GAME_ID, id === 1 ? { shrunkWinRate: 52.3456 } : { shrunkWinRate: null }),
      heroRow(1057, { shrunkWinRate: 0 }),
      heroRow(1016),
    ]);
    const files = buildPulseAtlas(withData('tier-list', data), GENERATED_AT, fakeSha256);
    const first = envelopeOf<Season>(files, seasonPath(1));
    const second = envelopeOf<Season>(files, seasonPath(2));
    const index = envelopeOf<{ seasons: Season[] }>(files, 'pulse-atlas/v1/tier-list.json');
    const firstRows = first.data.ranks!['99'].tiers[0].heroes;
    const secondRows = second.data.ranks!['99'].tiers[0].heroes;

    expect([first.schemaVersion, second.schemaVersion, index.schemaVersion]).toEqual([1, 1, 1]);
    expect(firstRows[0]['shrunkWinRate']).toBe(52.35);
    expect(secondRows[0]['shrunkWinRate']).toBeNull();
    expect(firstRows[1]['shrunkWinRate']).toBe(0);
    expect(firstRows[2]['shrunkWinRate']).toBeUndefined();
    expect(index.data.seasons[1].ranks).toEqual(second.data.ranks);
    expect(() => verifyPulseAtlas(files, fakeSha256)).not.toThrow();
  });

  it('refuses malformed or out-of-range optional adjusted win rates in tier rows', () => {
    for (const shrunkWinRate of [-0.1, 100.1, Number.NaN, Number.POSITIVE_INFINITY, '60']) {
      const data = tierList(() => [heroRow(THOR_GAME_ID, { shrunkWinRate })]);
      expect(() => buildPulseAtlas(withData('tier-list', data), GENERATED_AT, fakeSha256)).toThrowError(/shrunkWinRate/);
    }
  });

  it('republishes changed season hashes for the new adjusted field and reuses identical bytes on later runs', () => {
    const previous = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);
    const data = tierList((id) => [heroRow(THOR_GAME_ID, id === 1 ? { shrunkWinRate: 54.126 } : {})]);
    const inputs = withData('tier-list', data);
    const added = buildPulseAtlas(inputs, '2026-10-27T00:00:00.000Z', fakeSha256, previous);
    const repeated = buildPulseAtlas(inputs, '2026-10-28T00:00:00.000Z', fakeSha256, added);
    expect(indexOf(added).seasons[0].sha256).not.toBe(indexOf(previous).seasons[0].sha256);
    expect(indexOf(added).seasons[1].sha256).toBe(indexOf(previous).seasons[1].sha256);
    expect(fileAt(added, 'pulse-atlas/v1/tier-list.json')).not.toEqual(fileAt(previous, 'pulse-atlas/v1/tier-list.json'));
    expect(repeated).toEqual(added);
    expect(() => verifyPulseAtlas(repeated, fakeSha256)).not.toThrow();
  });

  it('keeps the matches counted, the heroes below the minimum and the season a snapshot stands in for', () => {
    const data = tierList() as { seasons: { ranks: Record<string, Snapshot> }[] };
    data.seasons[1].ranks['99'] = {
      tiers: [],
      matchesCounted: 12,
      belowMinimum: [{ heroId: THOR_GAME_ID, matches: 3 }],
      fallbackFromSeasonId: 1,
    };
    const files = buildPulseAtlas(withData('tier-list', data), GENERATED_AT, fakeSha256);

    expect(indexOf(files).seasons[1].ranks?.['99']).toEqual({
      tiers: [],
      matchesCounted: 12,
      belowMinimum: [{ heroId: THOR_GAME_ID, matches: 3 }],
      fallbackFromSeasonId: 1,
    });
  });

  it('refuses a snapshot whose extra fields are not numbers', () => {
    const bad: Record<string, unknown>[] = [
      { matchesCounted: -1 },
      { fallbackFromSeasonId: 1.5 },
      { belowMinimum: 'thor' },
      { belowMinimum: [{ heroId: 'thor', matches: 3 }] },
    ];

    for (const extra of bad) {
      const data = tierList() as { seasons: { ranks: Record<string, Snapshot> }[] };
      data.seasons[0].ranks['99'] = { tiers: [], ...extra };

      expect(() => buildPulseAtlas(withData('tier-list', data), GENERATED_AT, fakeSha256))
        .withContext(JSON.stringify(extra))
        .toThrowError(/tier-list: season 1 rank 99 (needs|belowMinimum)/);
    }
  });

  describe('hero rows that heroes.json does not know', () => {
    const heroes = [
      { id: 'thor', name: 'Thor' },
      { id: 'deadpool', name: 'Deadpool' },
    ];

    function build(rows: unknown[], warn: (warning: string) => void = () => undefined): PulseAtlasFile[] {
      return buildPulseAtlas(
        withData('heroes', heroes).map((input) => {
          if (input.dataset === 'tier-list') {
            return { ...input, data: tierList(() => rows) };
          }

          return input.dataset === 'hero-game-ids' ? { ...input, data: [thorEntry, DEADPOOL] } : input;
        }),
        GENERATED_AT,
        fakeSha256,
        [],
        warn,
      );
    }

    function tierListWarnings(rows: unknown[]): string[] {
      const warnings: string[] = [];
      build(rows, (warning) => warnings.push(warning));

      return warnings.filter((warning) => warning.startsWith('tier-list:'));
    }

    it('warns once per hero, and still publishes the row', () => {
      const newcomer = heroRow(1099);
      const warnings = tierListWarnings([heroRow(), newcomer]);

      expect(warnings.length).toBe(1);
      expect(warnings[0]).toContain('heroId 1099');
      expect(envelopeOf<Season>(build([newcomer]), seasonPath(1)).data.ranks?.['99'].tiers[0].heroes[0]['heroId']).toBe(
        1099,
      );
    });

    it('matches a row to Deadpool through his base id or any of his role ids', () => {
      expect(tierListWarnings([heroRow(1057), heroRow(10571), heroRow(10572), heroRow(10573)])).toEqual([]);
      expect(tierListWarnings([heroRow(10574)]).length).toBe(1);
    });
  });

  it('refuses a current season that the list does not contain', () => {
    const data = { ...tierList(), currentSeasonId: 9 };

    expect(() => buildPulseAtlas(withData('tier-list', data), GENERATED_AT, fakeSha256)).toThrowError(
      /tier-list: currentSeasonId 9 is not one of the listed seasons/,
    );
  });

  it('refuses a hero row without a heroId or with a rate that is not a number', () => {
    const noId = tierList(() => [heroRow(THOR_GAME_ID, { heroId: undefined })]);
    const noRate = tierList(() => [heroRow(THOR_GAME_ID, { winRate: '55%' })]);

    for (const data of [noId, noRate]) {
      expect(() => buildPulseAtlas(withData('tier-list', data), GENERATED_AT, fakeSha256)).toThrowError(
        /tier-list: season 1 rank 99 tier S hero 0 needs an integer heroId and numbers for winRate/,
      );
    }
  });

  it('still refuses player-level keys, even in a season with no hero', () => {
    const data = tierList(() => []) as { seasons: { ranks: Record<string, Record<string, unknown>> }[] };
    data.seasons[0].ranks['99']['playerCount'] = 7;

    expect(() => buildPulseAtlas(withData('tier-list', data), GENERATED_AT, fakeSha256)).toThrowError(
      /tier-list\.seasons\[0\]\.ranks\.99\.playerCount/,
    );
  });

  describe('against the published files', () => {
    const LATER_RUN = '2026-10-27T12:00:00.000Z';

    it('keeps every file, and so every hash, when nothing changed', () => {
      const before = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);

      expect(buildPulseAtlas(validInputs(), LATER_RUN, fakeSha256, before)).toEqual(before);
    });

    it('rewrites only the season that changed, plus the index that holds its hash', () => {
      const before = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);
      const changed = tierList((seasonId) => [heroRow(THOR_GAME_ID, seasonId === 1 ? { wins: 1 } : {})]);
      const after = buildPulseAtlas(withData('tier-list', changed), LATER_RUN, fakeSha256, before);

      expect(fileAt(after, seasonPath(2))).toEqual(fileAt(before, seasonPath(2)));
      expect(envelopeOf<Season>(after, seasonPath(1)).generatedAt).toBe(LATER_RUN);
      expect(indexOf(after).seasons[0].sha256).not.toBe(indexOf(before).seasons[0].sha256);
      expect(indexOf(after).seasons[1].sha256).toBe(indexOf(before).seasons[1].sha256);
      expect(envelopeOf<Season>(after, 'pulse-atlas/v1/tier-list.json').generatedAt).toBe(LATER_RUN);
    });
  });
});

describe('verifyPulseAtlas on the season files', () => {
  const seasonPath = (id: number): string => `pulse-atlas/v1/tier-list/seasons/${id}.json`;
  const TIER_LIST_PATH = 'pulse-atlas/v1/tier-list.json';
  const built = (): PulseAtlasFile[] => buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);

  function contentOf(files: PulseAtlasFile[], path: string): string {
    return files.find((file) => file.path === path)?.content ?? '';
  }

  function replacing(files: PulseAtlasFile[], path: string, content: string): PulseAtlasFile[] {
    return files.map((file) => (file.path === path ? { ...file, content } : file));
  }

  it('accepts season files whose hashes match the index', () => {
    expect(() => verifyPulseAtlas(built(), fakeSha256)).not.toThrow();
  });

  it('rejects a season file changed after the index was built', () => {
    const files = built();

    expect(() =>
      verifyPulseAtlas(replacing(files, seasonPath(1), `${contentOf(files, seasonPath(1))} `), fakeSha256),
    ).toThrowError(/tier-list: season 1 file does not match its hash in tier-list\.json/);
  });

  it('rejects an index that points at a season file that was not written', () => {
    const files = built().filter((file) => file.path !== seasonPath(2));

    expect(() => verifyPulseAtlas(files, fakeSha256)).toThrowError(
      /tier-list: season 2 has no file at pulse-atlas\/v1\/tier-list\/seasons\/2\.json/,
    );
  });

  it("rejects an index entry whose path is not the season's file", () => {
    const files = built();
    const moved = contentOf(files, TIER_LIST_PATH).replace(seasonPath(1), 'pulse-atlas/v1/tier-list/seasons/one.json');

    expect(() => verifyPulseAtlas(replacing(files, TIER_LIST_PATH, moved), fakeSha256)).toThrowError(
      /tier-list: season 1 path is not pulse-atlas\/v1\/tier-list\/seasons\/1\.json/,
    );
  });

  // Rewrites the tier-list index in place; the manifest is left alone, so its own hash check also fires.
  function withIndex(
    files: PulseAtlasFile[],
    change: (index: { seasons?: { ranks?: unknown; sha256?: string }[] }) => void,
  ): PulseAtlasFile[] {
    const envelope = JSON.parse(contentOf(files, TIER_LIST_PATH));
    change(envelope.data);

    return replacing(files, TIER_LIST_PATH, `${JSON.stringify(envelope)}\n`);
  }

  it('rejects ranks on a season that is not the current one', () => {
    const files = withIndex(built(), (index) => {
      index.seasons![0].ranks = {};
    });

    expect(() => verifyPulseAtlas(files, fakeSha256)).toThrowError(
      /tier-list: season 1 must have ranks in the index if and only if it is the current season/,
    );
  });

  it('rejects a current season whose index entry has no ranks', () => {
    const files = withIndex(built(), (index) => {
      delete index.seasons![1].ranks;
    });

    expect(() => verifyPulseAtlas(files, fakeSha256)).toThrowError(
      /tier-list: season 2 must have ranks in the index if and only if it is the current season/,
    );
  });

  it("rejects a season file that does not hold that season's ranks", () => {
    const files = built();
    const envelope = JSON.parse(contentOf(files, seasonPath(1)));
    delete envelope.data.ranks;
    const content = `${JSON.stringify(envelope)}\n`;
    const indexed = withIndex(replacing(files, seasonPath(1), content), (index) => {
      index.seasons![0].sha256 = fakeSha256(content);
    });

    expect(() => verifyPulseAtlas(indexed, fakeSha256)).toThrowError(
      /tier-list: season 1 file does not hold that season's ranks/,
    );
  });

  it('rejects an index without the community provenance', () => {
    const files = withIndex(built(), (index) => {
      delete (index as { provenance?: string }).provenance;
    });

    expect(() => verifyPulseAtlas(files, fakeSha256)).toThrowError(/tier-list: the index does not carry provenance/);
  });

  it('rejects a season file without the community provenance', () => {
    const files = built();
    const envelope = JSON.parse(contentOf(files, seasonPath(1)));
    delete envelope.data.provenance;
    const content = `${JSON.stringify(envelope)}
`;
    const indexed = withIndex(replacing(files, seasonPath(1), content), (index) => {
      index.seasons![0].sha256 = fakeSha256(content);
    });

    expect(() => verifyPulseAtlas(indexed, fakeSha256)).toThrowError(
      /tier-list: season 1 file does not carry provenance/,
    );
  });

  it('rejects an index that lists no seasons', () => {
    const files = withIndex(built(), (index) => {
      delete index.seasons;
    });

    expect(() => verifyPulseAtlas(files, fakeSha256)).toThrowError(/tier-list: has no seasons index/);
  });
});

describe('communityHalfSeasonRequests and assembleCommunityTierList', () => {
  interface StatsSeason {
    id: number;
    label: string;
    startsAt: string;
    endsAt: string | null;
  }

  const OLD: StatsSeason = { id: 10, label: 'Season 10', startsAt: '2026-09-11T09:00:00Z', endsAt: '2026-10-09T09:00:00Z' };
  const NEW: StatsSeason = { id: 10.5, label: 'Season 10.5', startsAt: '2026-10-09T09:00:00Z', endsAt: null };
  const GAME_IDS = [thorEntry, DEADPOOL, { id: 'loki', gameId: 1016 }];

  const line = (hero: string, appearances: number, wins: number) => ({
    hero,
    tier: 'S',
    appearances,
    wins,
    winRate: (wins / appearances) * 100,
    pickRate: 50.5,
    shrunkWinRate: 60,
    kda: 3,
    finalHitsAverage: null,
  });

  /** A `/api/hero-stats` answer: `shown` is the half-season the numbers are from. */
  function answer(shown: StatsSeason | null, extra: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      status: shown ? 'ready' : 'not-enough-data',
      minimumMatches: 10,
      halfSeasons: [OLD, NEW],
      halfSeason: shown,
      inPlaceOf: null,
      matchesCounted: 40,
      tiers: shown ? [{ name: 'S', heroes: [line('thor', 30, 20), line('deadpool', 12, 6)] }] : [],
      belowMinimum: [{ hero: 'loki', appearances: 4 }],
      ...extra,
    };
  }

  const others = [{ halfSeason: 10, response: answer(OLD) }];

  interface Assembled {
    provenance: string;
    currentSeasonId: number;
    rankFilters: unknown[];
    seasons: { id: number; label: string; startTime?: string; endTime?: string; ranks: Record<string, Record<string, unknown>> }[];
  }

  const assemble = (current = answer(NEW), rest = others, warn?: (warning: string) => void): Assembled => {
    const exactCurrent = current['inPlaceOf'] === null
      ? current : answer(NEW, { status: 'not-enough-data', tiers: [], belowMinimum: [], matchesCounted: 0 });
    const exact = rest.some((item) => item.halfSeason === NEW.id)
      ? rest : [...rest, { halfSeason: NEW.id, response: exactCurrent }];
    return assembleCommunityTierList(current, exact, GAME_IDS, warn) as Assembled;
  };

  it('asks for every started half-season, the current one included', () => {
    expect(communityHalfSeasonRequests(answer(NEW))).toEqual([10, 10.5]);
  });

  it('counts the half-season the default answer stands in for as the current one', () => {
    const standingIn = answer(OLD, { inPlaceOf: NEW });

    expect(communityHalfSeasonRequests(standingIn)).toEqual([10, 10.5]);
    expect(assemble(standingIn).currentSeasonId).toBe(21);
  });

  it('makes a season of each half-season, with the id twice the half-season number', () => {
    const data = assemble();

    expect(data.seasons.map(({ id, label }) => ({ id, label }))).toEqual([
      { id: 20, label: 'Season 10' },
      { id: 21, label: 'Season 10.5' },
    ]);
    expect(data.currentSeasonId).toBe(21);
    expect(data.seasons[1].startTime).toBe('2026-10-09T09:00:00Z');
    expect(data.seasons[1].endTime).toBeUndefined();
    expect(data.seasons[0].endTime).toBe('2026-10-09T09:00:00Z');
  });

  it('carries the community provenance and offers only All Ranks', () => {
    const data = assemble();

    expect(data.provenance).toBe('rivals-pulse-community');
    expect(data.rankFilters).toEqual([{ value: '99', label: 'All Ranks' }]);
    expect(Object.keys(data.seasons[0].ranks)).toEqual(['99']);
  });

  it('turns each hero into the game id and the numbers, with appearances as matches', () => {
    const snapshot = assemble().seasons[1].ranks['99'];

    expect(snapshot['tiers']).toEqual([
      {
        name: 'S',
        heroes: [
          { heroId: THOR_GAME_ID, winRate: (20 / 30) * 100, shrunkWinRate: 60, pickRate: 50.5, matches: 30, wins: 20 },
          { heroId: 1057, winRate: 50, shrunkWinRate: 60, pickRate: 50.5, matches: 12, wins: 6 },
        ],
      },
    ]);
    expect(snapshot['matchesCounted']).toBe(40);
    expect(snapshot['belowMinimum']).toEqual([{ heroId: 1016, matches: 4 }]);
    expect(snapshot['fallbackFromSeasonId']).toBeUndefined();
  });

  it('publishes the shared meta model for the full public role cohort and exact predecessor across both datasets', () => {
    const earliest = { ...OLD, id: 9.5, label: 'Season 9.5' };
    const halfSeasons = [earliest, OLD, NEW];
    const roster = ['thor', 'unknown-one', 'unknown-two', 'deadpool'].map((id) => ({ id, role: 'Vanguard' }));
    const early = answer(earliest, {
      halfSeasons, mode: 'all', tiers: [{ name: 'S', heroes: [{ ...line('thor', 1000, 500), pickRate: 60 }] }],
    });
    const historic = answer(OLD, {
      halfSeasons, mode: 'all', tiers: [{ name: 'S', heroes: [{ ...line('thor', 1000, 520), pickRate: 80 }] }],
    });
    const current = answer(NEW, {
      halfSeasons, mode: 'all', tiers: [{ name: 'S', heroes: [
        { ...line('thor', 1000, 540), pickRate: 120, shrunkWinRate: 54.1245 },
        { ...line('unknown-one', 1000, 510), pickRate: 20 },
        { ...line('unknown-two', 1000, 510), pickRate: 40 },
        { ...line('deadpool', 1000, 510), shrunkWinRate: null },
      ] }],
    });
    const exact = [
      { halfSeason: earliest.id, response: early },
      { halfSeason: OLD.id, response: historic },
      { halfSeason: NEW.id, response: current },
    ];
    function publish(defaultAnswer: unknown, answers = exact) {
      const tierData = assembleCommunityTierList(defaultAnswer, answers, GAME_IDS, undefined, [], roster);
      const statsData = assembleCommunityHeroStats(defaultAnswer, answers, GAME_IDS, undefined, roster);
      const files = buildPulseAtlas(withData('tier-list', tierData).map((input) =>
        input.dataset === 'hero-stats' ? { ...input, data: statsData } : input,
      ), GENERATED_AT, fakeSha256);
      expect(() => verifyPulseAtlas(files, fakeSha256)).not.toThrow();
      return (path: string) => JSON.parse(files.find((file) => file.path.endsWith(path))?.content ?? '{}').data;
    }

    const staleDefault = answer(NEW, {
      halfSeasons, mode: 'all', tiers: [{ name: 'F', heroes: [
        { ...line('thor', 1000, 450), pickRate: 10, shrunkWinRate: 45 },
      ] }],
    });
    const published = publish(staleDefault);
    const currentSeason = published('/tier-list/seasons/21.json').ranks['99'];
    const meta = currentSeason.tiers[0].heroes[0].meta;
    expect(meta).toEqual(jasmine.objectContaining({
      classification: 'Dominant meta pick',
      observedPattern: 'High win / high pick',
      popularity: 'High',
      roleMedianPick: 40,
      adjustedWinRate: 54.12,
      wins: 540,
      comparison: { previousSeasonId: 20, priorWinDelta: 2, priorPickDelta: 40, priorAppearances: 1000 },
    }));
    expect(currentSeason.tiers[0].name).toBe('S');
    expect(currentSeason.tiers[0].heroes[0].winRate).toBe(54);
    expect(currentSeason.tiers[0].heroes[0].pickRate).toBe(120);
    expect(currentSeason.tiers[0].heroes[1].meta).toBeUndefined();
    expect(currentSeason.belowMinimum[0].meta).toBeUndefined();
    const stats = published('/hero-stats.json');
    const cell = stats.seasons[2].heroes.find((hero: Record<string, unknown>) => hero['heroId'] === THOR_GAME_ID);
    expect(cell.meta).toEqual(meta);
    expect(stats.seasons[2].heroes.find((hero: Record<string, unknown>) => hero['heroId'] === 1016).meta).toBeUndefined();
    expect(published('/tier-list.json').seasons[2].ranks['99']).toEqual(currentSeason);
    expect(stats.seasons[0].heroes.find((hero: Record<string, unknown>) => hero['heroId'] === THOR_GAME_ID).meta.comparison).toBeUndefined();

    const sparse = answer(NEW, {
      halfSeasons, mode: 'all', status: 'not-enough-data', tiers: [],
      matchesCounted: 3, belowMinimum: [{ hero: 'thor', appearances: 3 }],
    });
    const staleFallback = { ...historic, inPlaceOf: NEW,
      tiers: [{ name: 'F', heroes: [{ ...line('thor', 1000, 450), pickRate: 10, shrunkWinRate: 45 }] }],
    };
    const nowReady = publish(staleFallback);
    expect(nowReady('/tier-list.json').seasons[2].ranks['99']).toEqual(currentSeason);
    const fallback = publish(staleFallback, [...exact.slice(0, 2), { halfSeason: NEW.id, response: sparse }]);
    const fallbackSnapshot = fallback('/tier-list.json').seasons[2].ranks['99'];
    expect(fallbackSnapshot.fallbackFromSeasonId).toBe(20);
    expect(fallbackSnapshot.tiers[0].heroes[0].winRate).toBe(52);
    expect(fallbackSnapshot.tiers[0].heroes[0].meta).toEqual(fallback('/hero-stats.json').seasons[1].heroes.find((hero: Record<string, unknown>) => hero['heroId'] === THOR_GAME_ID).meta);
    expect(fallbackSnapshot.tiers[0].heroes[0].meta.comparison).toEqual({
      previousSeasonId: 19, priorWinDelta: 2, priorPickDelta: 20, priorAppearances: 1000,
    });
    expect(fallback('/hero-stats.json').seasons[2].heroes[0].meta).toBeUndefined();

    const heldPrior = answer(OLD, {
      halfSeasons, mode: 'all', status: 'not-enough-data', tiers: [],
      belowMinimum: [{ hero: 'thor', appearances: 4 }],
    });
    const unavailable = publish(current, [exact[0], { halfSeason: OLD.id, response: heldPrior }, exact[2]]);
    expect(unavailable('/tier-list.json').seasons[2].ranks['99'].tiers[0].heroes[0].meta.comparison).toBeUndefined();

    const noPopulatedFallback = publish(staleFallback, [
      exact[0], { halfSeason: OLD.id, response: heldPrior }, { halfSeason: NEW.id, response: sparse },
    ]);
    const emptySnapshot = noPopulatedFallback('/tier-list.json').seasons[2].ranks['99'];
    expect(emptySnapshot.tiers).toEqual([]);
    expect(emptySnapshot.fallbackFromSeasonId).toBeUndefined();
  });

  it('publishes the same adjusted rate from each exact API season in the tier-list copies and hero-stats cells', () => {
    const historic = answer(OLD, { mode: 'all', tiers: [{ name: 'S', heroes: [{ ...line('thor', 30, 20), shrunkWinRate: 51.23456 }] }] });
    const current = answer(NEW, { mode: 'all', tiers: [{ name: 'S', heroes: [{ ...line('thor', 30, 20), shrunkWinRate: 62.34567 }] }] });
    const exact = [{ halfSeason: OLD.id, response: historic }, { halfSeason: NEW.id, response: current }];
    const tierData = assembleCommunityTierList(current, exact, GAME_IDS);
    const statsData = assembleCommunityHeroStats(current, exact, GAME_IDS);
    const inputs = withData('tier-list', tierData).map((input) =>
      input.dataset === 'hero-stats' ? { ...input, data: statsData } : input,
    );
    const files = buildPulseAtlas(inputs, GENERATED_AT, fakeSha256);
    const published = (path: string) => JSON.parse(files.find((file) => file.path.endsWith(path))?.content ?? '{}');
    const stats = published('/hero-stats.json');
    expect(stats.schemaVersion).toBe(1);
    for (const [index, expected] of [51.23, 62.35].entries()) {
      const seasonId = 20 + index;
      const tier = published(`/tier-list/seasons/${seasonId}.json`);
      const cell = stats.data.seasons[index].heroes.find((hero: Record<string, unknown>) => hero['heroId'] === THOR_GAME_ID);
      expect(tier.data.ranks['99'].tiers[0].heroes[0].shrunkWinRate).toBe(expected);
      expect(cell.shrunkWinRate).toBe(expected);
      expect(cell.winRate).toBe(66.67);
    }
    expect(published('/tier-list.json').data.seasons[1].ranks['99'].tiers[0].heroes[0].shrunkWinRate).toBe(62.35);
    expect(() => verifyPulseAtlas(files, fakeSha256)).not.toThrow();

    // The current tier snapshot may display the previous season, while the hero-stats file remains literal.
    const fallback = { ...historic, inPlaceOf: NEW };
    const sparse = answer(NEW, { mode: 'all', tiers: [], matchesCounted: 3, belowMinimum: [{ hero: 'thor', appearances: 3, shrunkWinRate: 90 }] });
    const fallbackExact = [exact[0], { halfSeason: NEW.id, response: sparse }];
    const fallbackTiers = assemble(fallback, fallbackExact);
    const fallbackStats = assembleCommunityHeroStats(fallback, fallbackExact, GAME_IDS);
    const fallbackFiles = buildPulseAtlas(withData('tier-list', fallbackTiers).map((input) =>
      input.dataset === 'hero-stats' ? { ...input, data: fallbackStats } : input,
    ), GENERATED_AT, fakeSha256);
    const fallbackPublished = (path: string) => JSON.parse(fallbackFiles.find((file) => file.path.endsWith(path))?.content ?? '{}').data;
    const snapshot = fallbackPublished('/tier-list.json').seasons[1].ranks['99'];
    expect(snapshot.fallbackFromSeasonId).toBe(20);
    expect(snapshot.tiers[0].heroes[0].shrunkWinRate).toBe(51.23);
    expect(fallbackPublished('/tier-list/seasons/21.json').ranks['99']).toEqual(snapshot);
    expect(fallbackPublished('/hero-stats.json').seasons[1].heroes).toEqual([
      { heroId: THOR_GAME_ID, appearances: 3, enoughData: false, winRate: null, pickRate: null, kda: null, finalHitsAverage: null },
    ]);
    expect(() => verifyPulseAtlas(fallbackFiles, fakeSha256)).not.toThrow();
  });

  it('validates and rounds optional placed meta without modifying legacy tier rows', () => {
    const row = heroRow(THOR_GAME_ID, { shrunkWinRate: 58.3456, meta: validMeta });
    const files = buildPulseAtlas(withData('tier-list', tierList(() => [row])), GENERATED_AT, fakeSha256);
    const part = JSON.parse(files.find((file) => file.path.endsWith('/seasons/1.json'))?.content ?? '{}');
    expect(part.data.ranks['99'].tiers[0].heroes[0].meta).toEqual({
      ...validMeta, adjustedWinRate: 58.35, winDelta: 5.12, interval: { low: 52.01, high: 58.46 },
    });
    for (const meta of [null, { ...validMeta, classification: 'Best ever' }, { ...validMeta, wins: 1001 },
      { ...validMeta, adjustedWinRate: 0 }, { ...validMeta, interval: { low: 65, high: 10 } },
      { ...validMeta, expectedDelta: 4 }, { ...validMeta, unknown: 1 },
      { ...validMeta, comparison: { previousSeasonId: 9, priorWinDelta: 1, priorPickDelta: 2, priorAppearances: 20 } },
    ]) {
      expect(() => buildPulseAtlas(withData('tier-list', tierList(() => [{ ...row, meta }])), GENERATED_AT, fakeSha256)).toThrow();
    }
    const below = tierList(() => [row]);
    const seasons = below['seasons'] as { ranks: Record<string, Record<string, unknown>> }[];
    seasons[0].ranks['99']['belowMinimum'] = [{ heroId: 1016, matches: 2, meta: validMeta }];
    expect(() => buildPulseAtlas(withData('tier-list', below), GENERATED_AT, fakeSha256)).toThrowError(/belowMinimum.*meta assessment/);
  });

  it('accepts absent and null API adjusted rates, but refuses bad rates and a mismatched game-mode cut', () => {
    const { shrunkWinRate: _shrunk, ...older } = line('thor', 30, 20);
    const legacy = answer(NEW, { tiers: [{ name: 'S', heroes: [older] }] });
    const nullable = answer(NEW, { tiers: [{ name: 'S', heroes: [{ ...older, shrunkWinRate: null }] }] });
    expect(JSON.stringify(assemble(legacy).seasons[1].ranks['99'])).not.toContain('shrunkWinRate');
    expect(JSON.stringify(assemble(nullable).seasons[1].ranks['99'])).toContain('"shrunkWinRate":null');
    for (const shrunkWinRate of [-1, 101, Number.NaN, '60']) {
      const invalid = answer(NEW, { tiers: [{ name: 'S', heroes: [{ ...older, shrunkWinRate }] }] });
      expect(() => assemble(invalid)).toThrowError(/shrunkWinRate must be a percentage/);
    }
    expect(() => assemble(answer(NEW, { mode: 'competitive' }))).toThrowError(/expected the Quick Match and Competitive blend/);
    expect(() => assemble(answer(NEW, { mode: 'all' }), [{ halfSeason: OLD.id, response: answer(OLD, { mode: 'quick-match' }) }]))
      .toThrowError(/expected the Quick Match and Competitive blend/);
  });

  it('publishes no ban rate, score or hero name', () => {
    expect(JSON.stringify(assemble())).not.toMatch(/banRate|score|"hero"|"tier"|kda/i);
  });

  it('names the season a snapshot stands in from when the current half-season has no placed hero', () => {
    const data = assemble(answer(OLD, { inPlaceOf: NEW }));

    expect(data.seasons[1].ranks['99']['fallbackFromSeasonId']).toBe(20);
    expect(data.seasons[0].ranks['99']['fallbackFromSeasonId']).toBeUndefined();
  });

  it('keeps the stand-in snapshot when the exact answer for the current half-season has no placed hero', () => {
    const noHeroYet = answer(NEW, { status: 'not-enough-data', tiers: [], matchesCounted: 3, belowMinimum: [] });
    const asRequested = [
      { halfSeason: 10, response: answer(OLD) },
      { halfSeason: 10.5, response: noHeroYet },
    ];
    const data = assemble(answer(OLD, { inPlaceOf: NEW }), asRequested);
    const current = data.seasons[1].ranks['99'];

    expect(current['fallbackFromSeasonId']).toBe(20);
    expect(current['matchesCounted']).toBe(40);
    expect(JSON.stringify(current['tiers'])).toContain(String(THOR_GAME_ID));
  });

  it('keeps a half-season with no hero as an empty season rather than leaving it out', () => {
    const empty = answer(NEW, { status: 'not-enough-data', tiers: [], matchesCounted: 3, belowMinimum: [] });
    const data = assemble(empty);

    expect(data.seasons[1].ranks['99']).toEqual({ tiers: [], matchesCounted: 3, minimumMatches: 10, belowMinimum: [] });
    expect(() =>
      buildPulseAtlas(withData('tier-list', data), GENERATED_AT, fakeSha256),
    ).not.toThrow();
  });

  it('leaves out a hero with no game id, and says which', () => {
    const warnings: string[] = [];
    const data = assemble(
      answer(NEW, { tiers: [{ name: 'S', heroes: [line('thor', 30, 20), line('newcomer', 12, 6)] }] }),
      others,
      (warning) => warnings.push(warning),
    );

    expect(JSON.stringify(data.seasons[1].ranks['99']['tiers'])).not.toContain('newcomer');
    expect(warnings.length).toBe(1);
    expect(warnings[0]).toContain('newcomer');
  });

  it('fails when the API answers with the old shape, as before the web app was deployed', () => {
    const old = { status: 'ready', minimumMatches: 10, halfSeason: NEW, tiers: [] };

    expect(() => communityHalfSeasonRequests(old)).toThrowError(/not the hero-stats shape.*deployed/);
    expect(() => assembleCommunityTierList(old, [], GAME_IDS)).toThrowError(/not the hero-stats shape/);
    expect(() => communityHalfSeasonRequests(null)).toThrowError(/not the hero-stats shape/);
  });

  it('fails when the API lists no half-season yet', () => {
    expect(() => communityHalfSeasonRequests(answer(null, { halfSeasons: [] }))).toThrowError(/no half-season yet/);
  });

  it('fails when the answer for another half-season is missing or is for a different one', () => {
    expect(() => assemble(answer(NEW), [])).toThrowError(/hero-stats\?halfSeason=10 is not the hero-stats shape/);
    expect(() => assembleCommunityTierList(answer(NEW), others, GAME_IDS)).toThrowError(/hero-stats\?halfSeason=10.5 is not the hero-stats shape/);
    expect(() => assemble(answer(NEW), [{ halfSeason: 10, response: answer(NEW) }])).toThrowError(
      /answered for half-season 10\.5, not 10/,
    );
    expect(() => assemble(answer(NEW), [{ halfSeason: 10, response: answer(OLD, { inPlaceOf: NEW }) }])).toThrowError(
      /answered for half-season 10 in place of 10\.5, not 10/,
    );
  });

  it('fails for a half-season that is not a whole or a half number', () => {
    const odd: StatsSeason = { id: 10.25, label: 'Season 10.25', startsAt: '2026-10-09T09:00:00Z', endsAt: null };

    expect(() => assembleCommunityTierList(answer(odd, { halfSeasons: [odd] }), [], GAME_IDS)).toThrowError(
      /no season id/,
    );
  });
});

describe('hero game ids', () => {
  const HERO_IDS = ['thor', 'deadpool'];
  const complete = (): object[] => [thorEntry, DEADPOOL];

  // Deadpool has a Strategist form only through his game-id entry, and is tagged only then.
  function build(map: unknown, warnings: string[] = [], tagDeadpool = true): PulseAtlasFile[] {
    const tags = [{ heroId: 'luna-snow', tag: 'healer' }, ...(tagDeadpool ? [{ heroId: 'deadpool', tag: 'healer' }] : [])];

    return buildPulseAtlas(
      withData('heroes', [
        { id: 'thor', name: 'Thor' },
        { id: 'deadpool', name: 'Deadpool' },
      ]).map((input) => {
        switch (input.dataset) {
          case 'hero-game-ids':
            return { ...input, data: map };
          case 'strategist-tags':
            return { ...input, data: tags };
          default:
            return input;
        }
      }),
      GENERATED_AT,
      fakeSha256,
      [],
      (warning) => warning.startsWith('hero-game-ids:') && warnings.push(warning),
    );
  }

  function publishedHeroes(files: PulseAtlasFile[]): unknown {
    return JSON.parse(files.find((file) => file.path.endsWith('/heroes.json'))?.content ?? 'null').data;
  }

  it('gives each hero its gameId, and Deadpool his role variants, in heroes.json', () => {
    const warnings: string[] = [];

    expect(publishedHeroes(build(complete(), warnings))).toEqual([
      { id: 'thor', name: 'Thor', gameId: THOR_GAME_ID },
      { ...DEADPOOL, name: 'Deadpool' },
    ]);
    expect(warnings).toEqual([]);
    expect(findHeroGameIdProblems(complete(), HERO_IDS)).toEqual({ errors: [], warnings: [] });
  });

  it('does not publish the map as a file of its own', () => {
    const files = build(complete());

    expect(files.some((file) => file.path.includes('hero-game-ids'))).toBeFalse();
    expect(files.filter((file) => !file.path.includes('/seasons/')).length).toBe(BASE_DATASETS.length + 1);
  });

  it('publishes every dataset, with a warning, when a hero has no gameId', () => {
    const warnings: string[] = [];

    expect(publishedHeroes(build([thorEntry], warnings, false))).toEqual([
      { id: 'thor', name: 'Thor', gameId: THOR_GAME_ID },
      { id: 'deadpool', name: 'Deadpool' },
    ]);
    expect(warnings).toContain(
      'hero-game-ids: deadpool: no entry in hero-game-ids.json, so the hero is published without a gameId',
    );
  });

  it('leaves out, with a warning, an entry for a hero that is not in heroes.json', () => {
    const warnings: string[] = [];

    expect(publishedHeroes(build([...complete(), { id: 'hulk', gameId: 1011 }], warnings))).toEqual(
      publishedHeroes(build(complete())),
    );
    expect(warnings).toEqual(['hero-game-ids: hulk: not a hero in heroes.json, so its gameId is left out of the feed']);
  });

  it('still refuses when no entry names any hero, rather than stripping every id', () => {
    expect(() => build([{ id: 'hulk', gameId: 1011 }])).toThrowError(
      /hero-game-ids: no entry names a hero in heroes\.json/,
    );
  });

  it('refuses an input that is missing or empty', () => {
    expect(() => buildPulseAtlas(validInputs().slice(0, 5), GENERATED_AT, fakeSha256)).toThrowError(
      /hero-game-ids: expected exactly one input, got 0/,
    );
    expect(() => build([])).toThrowError(/hero-game-ids: expected a non-empty list/);
  });

  it('refuses a hero listed twice, or a gameId that is not a whole number above 0', () => {
    expect(findHeroGameIdProblems([...complete(), { id: 'thor', gameId: 1 }], HERO_IDS).errors).toEqual([
      'thor: listed more than once',
    ]);

    for (const gameId of [0, -1039, 1039.5, '1039', null, undefined]) {
      expect(findHeroGameIdProblems([{ id: 'thor', gameId }, DEADPOOL], HERO_IDS).errors)
        .withContext(String(gameId))
        .toEqual(['thor: gameId must be a whole number above 0']);
    }
    expect(() => build([{ id: 'thor', gameId: 0 }, DEADPOOL])).toThrowError(/hero-game-ids: thor: gameId must be/);
  });

  it('refuses one numeric id for two heroes, or for a hero and its own variant', () => {
    expect(findHeroGameIdProblems([thorEntry, { id: 'deadpool', gameId: THOR_GAME_ID }], HERO_IDS).errors).toEqual([
      "deadpool: gameId 1039 is already thor's",
    ]);
    expect(
      findHeroGameIdProblems(
        [thorEntry, { id: 'deadpool', gameId: 1057, gameIdVariants: [{ gameId: 1057, role: 'Duelist' }] }],
        HERO_IDS,
      ).errors,
    ).toEqual(['deadpool: gameId 1057 is already used twice by this hero']);
  });

  it('refuses a key the feed does not publish, instead of passing it onto the hero', () => {
    expect(findHeroGameIdProblems([{ ...thorEntry, name: 'Thor' }, DEADPOOL], HERO_IDS).errors).toEqual([
      'thor: unknown key name; an entry holds only id, gameId, gameIdVariants',
    ]);
    expect(() => build([{ ...thorEntry, counters: ['hulk'] }, DEADPOOL])).toThrowError(/hero-game-ids: thor: unknown key counters/);
  });

  it('refuses malformed variants', () => {
    const variants = (gameIdVariants: unknown): object[] => [
      thorEntry,
      { id: 'deadpool', gameId: 1057, gameIdVariants },
    ];

    expect(findHeroGameIdProblems(variants([]), HERO_IDS).errors).toEqual([
      'deadpool: gameIdVariants must be a non-empty list when present',
    ]);

    for (const bad of [{ gameId: 10571, role: 'Tank' }, { gameId: 10571 }, { gameId: 'x', role: 'Duelist' }, null]) {
      expect(findHeroGameIdProblems(variants([bad]), HERO_IDS).errors)
        .withContext(JSON.stringify(bad))
        .toEqual([
          'deadpool: every gameIdVariants entry needs a whole gameId above 0 and a role of Vanguard, Duelist, Strategist',
        ]);
    }
  });

  it('keeps the committed map sound: every hero once, each numeric id once, Deadpool covered', () => {
    const slugs = curatedHeroGameIds.map((entry) => entry.id);

    expect(findHeroGameIdProblems(curatedHeroGameIds, slugs)).toEqual({ errors: [], warnings: [] });
    expect(curatedHeroGameIds.find((entry) => entry.id === 'peni-parker')?.gameId).toBe(1042);
    expect(curatedHeroGameIds.find((entry) => entry.id === 'deadpool')).toEqual(DEADPOOL);
  });

  // The live hero list is only known at publish time (where a dangling slug warns), so this is the
  // build-time gate: both files are hand-maintained and list every hero the overlay knows.
  it('fails on a slug that is not in the committed playstyle mix, so a typo cannot ship', () => {
    const styled = curatedHeroStyles.map((style) => style.heroId);
    const dangling = curatedHeroGameIds.map((entry) => entry.id).filter((slug) => !styled.includes(slug));

    expect(dangling).toEqual([]);
  });
});

describe('strategist tags', () => {
  const UTILITY = { heroId: 'mantis', tag: 'utility' };
  const HEALER = { heroId: 'luna-snow', tag: 'healer' };
  const strategist = (id: string): Record<string, unknown> => ({ id, name: id, role: 'Strategist' });
  const vanguard = { id: 'thor', name: 'Thor', role: 'Vanguard' };

  function inputsWith(heroes: unknown[], tags: unknown): PulseAtlasInput[] {
    return validInputs().map((input) => {
      switch (input.dataset) {
        case 'heroes':
          return { ...input, data: heroes };
        case 'strategist-tags':
          return { ...input, data: tags };
        default:
          return input;
      }
    });
  }

  it('makes exactly Mantis, Adam Warlock and Ultron utility, and every other entry names a hero with a game id', () => {
    const utility = curatedStrategistTags.filter((entry) => entry.tag === 'utility');
    const gameIdSlugs = curatedHeroGameIds.map((entry) => entry.id);

    expect(utility.map((entry) => entry.heroId).sort()).toEqual(['adam-warlock', 'mantis', 'ultron']);
    expect(curatedStrategistTags.every((entry) => gameIdSlugs.includes(entry.heroId))).toBeTrue();
    expect(curatedStrategistTags.filter((entry) => entry.tag !== 'utility').every((entry) => entry.tag === 'healer')).toBeTrue();
    expect(findStrategistTagProblems(curatedStrategistTags)).toEqual([]);
  });

  it('tags Loki, White Fox and the Strategist form of Deadpool as healers', () => {
    for (const heroId of ['loki', 'white-fox', 'deadpool']) {
      expect(curatedStrategistTags).toContain({ heroId, tag: 'healer' });
    }
  });

  it('accepts a list that tags every Strategist once and nobody else', () => {
    const heroes = [strategist('mantis'), strategist('luna-snow'), vanguard];

    expect(findStrategistTagProblems([UTILITY, HEALER], heroes, [])).toEqual([]);
  });

  it('refuses a Strategist with no tag', () => {
    const heroes = [strategist('mantis'), strategist('luna-snow'), strategist('loki')];

    expect(findStrategistTagProblems([UTILITY, HEALER], heroes, [])).toEqual([
      'loki: a Strategist needs exactly one entry in strategist-tags.json',
    ]);
  });

  it('counts a hero with a Strategist form as a Strategist, and refuses it without a tag', () => {
    const heroes = [{ id: 'deadpool', name: 'Deadpool', role: 'Vanguard' }];
    const gameIds = [{ id: 'deadpool', gameId: 1057, gameIdVariants: [{ gameId: 10573, role: 'Strategist' }] }];

    expect(findStrategistTagProblems([UTILITY], heroes, gameIds)).toContain(
      'deadpool: a Strategist needs exactly one entry in strategist-tags.json',
    );
    expect(findStrategistTagProblems([{ heroId: 'deadpool', tag: 'healer' }], heroes, gameIds)).toEqual([]);
  });

  it('refuses a tag on a hero who is not a Strategist', () => {
    expect(findStrategistTagProblems([{ heroId: 'thor', tag: 'healer' }], [vanguard], [])).toEqual([
      'thor: is not a Strategist, so it must not have a tag',
    ]);
  });

  it('refuses a hero listed twice, a tag that is neither, a stray key and an entry with no hero', () => {
    const errors = findStrategistTagProblems([
      HEALER,
      HEALER,
      { heroId: 'a', tag: 'tank' },
      { heroId: 'b', tag: 'healer', extra: 1 },
      {},
    ]);

    expect(errors).toEqual([
      'luna-snow: listed more than once',
      'a: tag must be healer or utility',
      'b: unknown key extra; an entry holds only heroId, tag',
      'entry 4 needs a non-empty string heroId',
    ]);
  });

  it('refuses an empty list', () => {
    expect(findStrategistTagProblems([])).toEqual(['expected a non-empty list']);
    expect(findStrategistTagProblems(null)).toEqual(['expected a non-empty list']);
  });

  it('ignores a tag for a hero that is not in heroes.json, so a removed hero cannot freeze the feed', () => {
    expect(findStrategistTagProblems([UTILITY, HEALER], [strategist('luna-snow')], [])).toEqual([]);
  });

  it('publishes the tags as strategist-tags.json, unchanged, and leaves heroes.json alone', () => {
    const files = buildPulseAtlas(inputsWith([strategist('mantis'), strategist('luna-snow'), vanguard], [UTILITY, HEALER]), GENERATED_AT, fakeSha256);
    const published = (name: string): { data: unknown } =>
      JSON.parse(files.find((file) => file.path === `pulse-atlas/v1/${name}.json`)?.content ?? 'null');

    expect(published('strategist-tags').data).toEqual([UTILITY, HEALER]);
    expect(JSON.stringify(published('heroes').data)).not.toContain('utility');
  });

  it('refuses to build when a Strategist has no tag, and publishes nothing', () => {
    expect(() =>
      buildPulseAtlas(inputsWith([strategist('mantis'), strategist('luna-snow'), strategist('loki')], [UTILITY, HEALER]), GENERATED_AT, fakeSha256),
    ).toThrowError(/strategist-tags: loki: a Strategist needs exactly one entry/);
  });

  it('refuses to build without the dataset', () => {
    expect(() =>
      buildPulseAtlas(validInputs().filter((input) => input.dataset !== 'strategist-tags'), GENERATED_AT, fakeSha256),
    ).toThrowError(/strategist-tags: expected exactly one input, got 0/);
  });
});

describe('hero-styles validation', () => {
  const HERO_IDS = ['thor', 'loki'];
  const entry = (heroId: string, poke: number, dive: number, brawl: number): object => ({
    heroId,
    poke,
    dive,
    brawl,
  });
  const complete = (): object[] => [entry('thor', 10, 20, 70), entry('loki', 40, 10, 50)];

  function build(data: unknown, warnings: string[] = []): PulseAtlasFile[] {
    return buildPulseAtlas(
      withData('heroes', [
        { id: 'thor', name: 'Thor' },
        { id: 'loki', name: 'Loki' },
      ]).map((input) => {
        if (input.dataset === 'hero-styles') {
          return { ...input, data };
        }

        return input.dataset === 'hero-game-ids'
          ? { ...input, data: [{ id: 'thor', gameId: THOR_GAME_ID }, { id: 'loki', gameId: 1016 }] }
          : input;
      }),
      GENERATED_AT,
      fakeSha256,
      [],
      (warning) => warnings.push(warning),
    );
  }

  function publishedStyles(files: PulseAtlasFile[]): unknown {
    return JSON.parse(files.find((file) => file.path.endsWith('/hero-styles.json'))?.content ?? 'null').data;
  }

  it('publishes a list that covers every hero exactly once, with no warning', () => {
    const warnings: string[] = [];

    expect(publishedStyles(build(complete(), warnings))).toEqual(complete());
    expect(warnings).toEqual([]);
    expect(findHeroStyleProblems(complete(), HERO_IDS)).toEqual({ errors: [], warnings: [] });
  });

  it('publishes every dataset, with a warning, when a hero in heroes.json has no entry', () => {
    const warnings: string[] = [];
    const files = build([entry('thor', 10, 20, 70)], warnings);

    expect(publishedStyles(files)).toEqual([entry('thor', 10, 20, 70)]);
    expect(files.filter((file) => !file.path.includes('/seasons/')).length).toBe(BASE_DATASETS.length + 1);
    expect(warnings).toEqual([
      'hero-styles: loki: no entry in hero-styles.json, so the hero has no playstyle weights yet',
    ]);
  });

  it('leaves out, with a warning, an entry for a hero that is not in heroes.json', () => {
    const warnings: string[] = [];

    expect(publishedStyles(build([...complete(), entry('hulk', 5, 25, 70)], warnings))).toEqual(complete());
    expect(warnings).toEqual([
      'hero-styles: hulk: not a hero in heroes.json, so it is left out of hero-styles.json',
    ]);
  });

  it('warns about a missing hero and an unknown entry in the same run', () => {
    const warnings: string[] = [];

    expect(publishedStyles(build([entry('hulk', 5, 25, 70), entry('thor', 10, 20, 70)], warnings))).toEqual([
      entry('thor', 10, 20, 70),
    ]);
    expect(warnings.length).toBe(2);
  });

  it('still refuses when no entry names any hero, rather than publishing an empty file', () => {
    expect(() => build([entry('hulk', 5, 25, 70)])).toThrowError(
      /hero-styles: no entry names a hero in heroes\.json/,
    );
  });

  it('refuses a hero listed twice', () => {
    expect(findHeroStyleProblems([...complete(), entry('thor', 0, 0, 100)], HERO_IDS).errors).toEqual([
      'thor: listed more than once',
    ]);
    expect(() => build([...complete(), entry('thor', 0, 0, 100)])).toThrowError(
      /hero-styles: thor: listed more than once/,
    );
  });

  it('refuses negative, fractional or non-numeric weights', () => {
    for (const bad of [entry('thor', -10, 40, 70), entry('thor', 10.5, 19.5, 70), entry('thor', 10, 20, NaN)]) {
      expect(findHeroStyleProblems([bad, entry('loki', 40, 10, 50)], HERO_IDS).errors)
        .withContext(JSON.stringify(bad))
        .toEqual(['thor: poke, dive, brawl must each be a whole number of 0 or more']);
    }

    expect(
      findHeroStyleProblems([{ heroId: 'thor', poke: '10', dive: 20, brawl: 70 }, entry('loki', 40, 10, 50)], HERO_IDS).errors,
    ).toEqual(['thor: poke, dive, brawl must each be a whole number of 0 or more']);
    expect(() => build([entry('thor', -10, 40, 70), entry('loki', 40, 10, 50)])).toThrowError(
      /hero-styles: thor: poke, dive, brawl must each be a whole number/,
    );
  });

  it('refuses weights that do not add up to exactly 100', () => {
    for (const bad of [entry('thor', 10, 20, 69), entry('thor', 10, 20, 71), entry('thor', 0, 0, 0)]) {
      expect(findHeroStyleProblems([bad, entry('loki', 40, 10, 50)], HERO_IDS).errors)
        .withContext(JSON.stringify(bad))
        .toEqual(['thor: poke + dive + brawl must add up to exactly 100']);
    }
  });

  it('accepts a weight of zero', () => {
    expect(findHeroStyleProblems([entry('thor', 0, 80, 20), entry('loki', 40, 10, 50)], HERO_IDS)).toEqual({
      errors: [],
      warnings: [],
    });
  });

  it('refuses an empty list and an entry without a hero', () => {
    expect(findHeroStyleProblems([], HERO_IDS).errors).toEqual(['expected a non-empty list']);
    expect(findHeroStyleProblems([{ poke: 100, dive: 0, brawl: 0 }], HERO_IDS).errors).toContain(
      'entry 0 needs a non-empty string heroId',
    );
  });

  it('checks only the entries when the hero list itself is malformed', () => {
    expect(() =>
      buildPulseAtlas(
        withData('heroes', []).map((input) =>
          input.dataset === 'hero-styles' ? { ...input, data: [entry('thor', 1, 2, 3)] } : input,
        ),
        GENERATED_AT,
        fakeSha256,
      ),
    ).toThrowError(/heroes: expected a non-empty list[\s\S]*hero-styles: thor: poke \+ dive \+ brawl must add up/);
  });

  it('keeps the curated file sound: unique slugs and whole weights summing to 100', () => {
    const heroIds = curatedHeroStyles.map((style) => style.heroId);

    expect(curatedHeroStyles.length).toBe(55);
    expect(findHeroStyleProblems(curatedHeroStyles, heroIds)).toEqual({ errors: [], warnings: [] });
  });
});

describe('buildPulseAtlas against the published files', () => {
  const FIRST_RUN = '2026-10-26T12:00:00.000Z';
  const LATER_RUN = '2026-10-27T12:00:00.000Z';

  function published(): PulseAtlasFile[] {
    return buildPulseAtlas(validInputs(), FIRST_RUN, fakeSha256);
  }

  function fileAt(files: PulseAtlasFile[], name: string): PulseAtlasFile | undefined {
    return files.find((file) => file.path === `pulse-atlas/v1/${name}.json`);
  }

  it('reuses unchanged files byte for byte, so generatedAt and hashes stay the same', () => {
    const before = published();
    const after = buildPulseAtlas(validInputs(), LATER_RUN, fakeSha256, before);

    expect(after).toEqual(before);
  });

  it('treats the same data with reordered keys as unchanged', () => {
    const before = published();
    const reordered = withData('maps', [{ name: 'Yggdrasill Path', id: 1032 }]);
    const after = buildPulseAtlas(reordered, LATER_RUN, fakeSha256, before);

    expect(fileAt(after, 'maps')).toEqual(fileAt(before, 'maps'));
  });

  it('rebuilds only the dataset whose data changed', () => {
    const before = published();
    const changed = withData('maps', [{ id: 1032, name: 'Renamed' }]);
    const after = buildPulseAtlas(changed, LATER_RUN, fakeSha256, before);

    expect(fileAt(after, 'heroes')).toEqual(fileAt(before, 'heroes'));
    expect(JSON.parse(fileAt(after, 'maps')?.content ?? 'null').generatedAt).toBe(LATER_RUN);
  });

  it('dates the manifest by the latest dataset change', () => {
    const before = published();
    const unchanged = buildPulseAtlas(validInputs(), LATER_RUN, fakeSha256, before);
    const changed = buildPulseAtlas(
      withData('maps', [{ id: 1032, name: 'Renamed' }]),
      LATER_RUN,
      fakeSha256,
      before,
    );

    expect(JSON.parse(unchanged[unchanged.length - 1].content).generatedAt).toBe(FIRST_RUN);
    expect(JSON.parse(changed[changed.length - 1].content).generatedAt).toBe(LATER_RUN);
  });

  it('builds fresh when nothing usable is published', () => {
    const garbage: PulseAtlasFile[] = [
      { path: 'pulse-atlas/v1/heroes.json', content: 'not json' },
      { path: 'pulse-atlas/v1/maps.json', content: '{"data":[]}' },
    ];
    const after = buildPulseAtlas(validInputs(), LATER_RUN, fakeSha256, garbage);

    expect(JSON.parse(fileAt(after, 'heroes')?.content ?? 'null').generatedAt).toBe(LATER_RUN);
    expect(JSON.parse(fileAt(after, 'maps')?.content ?? 'null').generatedAt).toBe(LATER_RUN);
  });

  it('builds fresh when the source label changed, even if the data did not', () => {
    const before = published();
    const moved = validInputs().map((input) => ({ ...input, source: 'supabase' }));
    const after = buildPulseAtlas(moved, LATER_RUN, fakeSha256, before);

    expect(JSON.parse(fileAt(after, 'heroes')?.content ?? 'null').source).toBe('supabase');
  });
});

describe('verifyPulseAtlas', () => {
  it('accepts files whose hashes match the manifest', () => {
    const files = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);

    expect(() => verifyPulseAtlas(files, fakeSha256)).not.toThrow();
  });

  it('rejects a file changed after the manifest was built', () => {
    const files = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256).map((file) =>
      file.path.endsWith('/maps.json') ? { ...file, content: `${file.content}\n ` } : file,
    );

    expect(() => verifyPulseAtlas(files, fakeSha256)).toThrowError(/maps: hash does not match/);
  });

  it('rejects a manifest whose byte count is wrong', () => {
    const files = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);
    const manifestFile = files[files.length - 1];
    const manifest = JSON.parse(manifestFile.content);
    manifest.files[3].bytes += 1;
    const tampered = [...files.slice(0, -1), { ...manifestFile, content: JSON.stringify(manifest) }];

    expect(() => verifyPulseAtlas(tampered, fakeSha256)).toThrowError(/maps: bytes does not match/);
  });

  it('rejects a manifest that is not shaped as documented', () => {
    const files = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);
    const withManifest = (content: string): PulseAtlasFile[] => [
      ...files.slice(0, -1),
      { path: 'pulse-atlas/v1/manifest.json', content },
    ];

    expect(() => verifyPulseAtlas(withManifest('nope'), fakeSha256)).toThrowError(/not shaped/);
    expect(() =>
      verifyPulseAtlas(
        withManifest(JSON.stringify({ schemaVersion: 1, generatedAt: 'x', files: [{ dataset: 'heroes' }] })),
        fakeSha256,
      ),
    ).toThrowError(/file entry without dataset, path, sha256 and bytes/);
  });

  it('rejects a missing manifest', () => {
    const files = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256).filter(
      (file) => !file.path.endsWith('/manifest.json'),
    );

    expect(() => verifyPulseAtlas(files, fakeSha256)).toThrowError(/no pulse-atlas\/v1\/manifest\.json/);
  });
});

describe('the hero-stats dataset', () => {
  const published = (inputs = validInputs()): PulseAtlasFile[] => buildPulseAtlas(inputs, GENERATED_AT, fakeSha256);
  const heroStatsOf = (files: PulseAtlasFile[]) =>
    JSON.parse(files.find((file) => file.path === 'pulse-atlas/v1/hero-stats.json')?.content ?? 'null');
  const withHeroStats = (data: unknown): PulseAtlasInput[] => withData('hero-stats', data);
  const withCell = (cell: Record<string, unknown>): Record<string, unknown> => {
    const table = heroStatsTable();
    const [season] = table['seasons'] as { heroes: Record<string, unknown>[] }[];
    season.heroes = [{ ...season.heroes[0], ...cell }];
    return table;
  };

  it('is one file in the manifest, in the standard envelope, with the provenance at the top of data', () => {
    const files = published();
    const manifest = JSON.parse(files[files.length - 1].content);
    const envelope = heroStatsOf(files);

    expect(manifest.files.map((entry: { dataset: string }) => entry.dataset)).toContain('hero-stats');
    expect(envelope.schemaVersion).toBe(1);
    expect(envelope.source).toBe('test');
    expect(Object.keys(envelope.data)).toEqual(['provenance', 'minimumMatches', 'currentSeasonId', 'seasons']);
    expect(envelope.data.provenance).toBe(PROVENANCE);
  });

  it('keeps a cell to its seven allow-listed keys, rates to two decimals, cells in hero id order', () => {
    const table = heroStatsTable();
    const [season] = table['seasons'] as { heroes: unknown[] }[];
    season.heroes.push(BELOW_MINIMUM_CELL);
    season.heroes.reverse();

    const [first, second] = heroStatsOf(published(withHeroStats(table))).data.seasons[0].heroes;

    expect(second).toEqual({
      heroId: THOR_GAME_ID,
      appearances: 30,
      enoughData: true,
      winRate: 66.67,
      pickRate: 75,
      kda: 3.46,
      finalHitsAverage: 4.5,
    });
    expect(Object.keys(second)).toEqual(['heroId', 'appearances', 'enoughData', 'winRate', 'pickRate', 'kda', 'finalHitsAverage']);
    expect(first.heroId).toBe(1016);
  });

  it('rejects invalid, mismatched and privacy-held meta assessments in hero-stats', () => {
    const meta = { ...validMeta, wins: 20 };
    const valid = { shrunkWinRate: 58.3456, meta };
    const publishedCell = heroStatsOf(published(withHeroStats(withCell(valid)))).data.seasons[0].heroes[0];
    expect(publishedCell.meta.wins).toBe(20);
    expect(publishedCell.meta.adjustedWinRate).toBe(58.35);
    for (const malformed of [
      { ...meta, interval: { low: -1, high: 100 } }, { ...meta, wins: 31 },
      { ...meta, sample: 'Certain' }, { ...meta, expectedWinRate: 50 },
      { ...meta, comparison: { previousSeasonId: 9, priorWinDelta: 2, priorPickDelta: 3, priorAppearances: 20 } },
      { ...meta, roleMedianPick: '50' }, { ...meta, unknown: 1 },
    ]) {
      expect(() => published(withHeroStats(withCell({ ...valid, meta: malformed })))).toThrowError(/meta/);
    }
    expect(() => published(withHeroStats(withCell({ ...valid, shrunkWinRate: null })))).toThrowError(/meta/);
    expect(() => published(withHeroStats(withCell({ ...BELOW_MINIMUM_CELL, meta })))).toThrowError(/meta/);
  });

  it('rounds a valid optional adjusted rate in a hero-stats cell and retains null or absence', () => {
    const adjusted = heroStatsOf(published(withHeroStats(withCell({ shrunkWinRate: 58.3456 }))));
    expect(adjusted.schemaVersion).toBe(1);
    expect(adjusted.data.seasons[0].heroes[0].shrunkWinRate).toBe(58.35);
    expect(heroStatsOf(published(withHeroStats(withCell({ shrunkWinRate: 100 })))).data.seasons[0].heroes[0].shrunkWinRate).toBe(100);
    expect(heroStatsOf(published(withHeroStats(withCell({ shrunkWinRate: null })))).data.seasons[0].heroes[0].shrunkWinRate).toBeNull();
    expect(heroStatsOf(published()).data.seasons[0].heroes[0].shrunkWinRate).toBeUndefined();
  });

  it('rejects an invalid or privacy-held adjusted rate while allowing null for a held cell', () => {
    for (const shrunkWinRate of [-1, 101, Number.NaN, Number.POSITIVE_INFINITY, '60']) {
      expect(() => published(withHeroStats(withCell({ shrunkWinRate })))).toThrowError(/shrunkWinRate/);
    }
    const held = { ...BELOW_MINIMUM_CELL, appearances: 12, players: 1 };
    const table = (shrunkWinRate: number | null) => ({ ...withCell({ ...held, shrunkWinRate }), minimumPlayers: 2 });
    expect(() => published(withHeroStats(table(58)))).toThrowError(/has a shrunkWinRate without enough data/);
    expect(() => published(withHeroStats(table(null)))).not.toThrow();
  });

  it('republishes the hero-stats file when adjusted rates first arrive and reuses its bytes afterwards', () => {
    const previous = published();
    const data = withHeroStats(withCell({ shrunkWinRate: 58.1234 }));
    const added = buildPulseAtlas(data, '2026-10-27T00:00:00.000Z', fakeSha256, previous);
    const repeated = buildPulseAtlas(data, '2026-10-28T00:00:00.000Z', fakeSha256, added);
    const file = (files: PulseAtlasFile[]) => files.find((item) => item.path.endsWith('/hero-stats.json'));
    expect(file(added)).not.toEqual(file(previous));
    expect(file(repeated)).toEqual(file(added));
    expect(() => verifyPulseAtlas(repeated, fakeSha256)).not.toThrow();
  });

  it('flags a cell below the minimum and still carries its appearances', () => {
    const table = heroStatsTable();
    (table['seasons'] as { heroes: unknown[] }[])[0].heroes.push(BELOW_MINIMUM_CELL);

    const [below] = heroStatsOf(published(withHeroStats(table))).data.seasons[0].heroes;

    expect(below).toEqual(BELOW_MINIMUM_CELL);
  });

  it('is valid with no match at all: seasons with no hero and no decided match', () => {
    const empty = heroStatsTable({ decidedMatches: 0, heroes: [] });
    const files = published(withHeroStats(empty));

    expect(heroStatsOf(files).data.seasons.map((season: { heroes: unknown[] }) => season.heroes)).toEqual([[], []]);
    expect(() =>
      verifyPulseAtlas(
        files.map((file) => ({ path: file.path, content: file.content })),
        fakeSha256,
      ),
    ).not.toThrow();
  });

  it('refuses a table without the community provenance, or with another one', () => {
    const { provenance: _provenance, ...without } = heroStatsTable();

    expect(() => published(withHeroStats(without))).toThrowError(/hero-stats: provenance must be "rivals-pulse-community"/);
    expect(() => published(withHeroStats({ ...heroStatsTable(), provenance: 'rivalsmeta' }))).toThrowError(/provenance must be/);
  });

  describe('the allow-list and the privacy check', () => {
    it('refuses a key the file does not publish, at the top, on a season and on a cell', () => {
      const onSeason = heroStatsTable({ rank: 99 });
      const onCell = withCell({ tier: 'S' });

      expect(() => published(withHeroStats({ ...heroStatsTable(), source: 'x' }))).toThrowError(/the file has a key outside the allow-list: source/);
      expect(() => published(withHeroStats(onSeason))).toThrowError(/season 1 has a key outside the allow-list: rank/);
      expect(() => published(withHeroStats(onCell))).toThrowError(/season 1 hero 0 has a key outside the allow-list: tier/);
    });

    it('refuses player-level keys, however they are spelled', () => {
      for (const key of ['player', 'playerName', 'account_id', 'uid_token', 'email', 'sessionId']) {
        expect(() => published(withHeroStats(withCell({ [key]: 'x' })))).toThrowError(/hero-stats/);
      }
    });

    it('refuses a value that looks like a credential', () => {
      expect(() => published(withHeroStats(heroStatsTable({ label: 'sb_secret_abc' })))).toThrowError(/looks like a credential/);
    });

    it('publishes nothing but numbers, booleans and null in a cell, and only the season, count and time fields around them', () => {
      const data = heroStatsOf(published()).data;
      const keys = new Set<string>();
      const walk = (value: unknown): void => {
        if (Array.isArray(value)) {
          value.forEach(walk);
        } else if (value !== null && typeof value === 'object') {
          Object.entries(value).forEach(([key, child]) => {
            keys.add(key);
            walk(child);
          });
        }
      };
      walk(data);

      expect([...keys].sort()).toEqual(
        [
          'appearances', 'currentSeasonId', 'decidedMatches', 'enoughData', 'finalHitsAverage', 'heroId', 'heroes', 'id',
          'kda', 'label', 'minimumMatches', 'pickRate', 'provenance', 'seasons', 'startTime', 'winRate',
        ].sort(),
      );
      expect(JSON.stringify(data)).not.toMatch(/player|account|session|steam|email|token|secret|uid|rivalsmeta/i);
    });
  });

  describe('a malformed table', () => {
    it('refuses an empty season list, an unlisted current season and a season listed twice', () => {
      expect(() => published(withHeroStats({ ...heroStatsTable(), seasons: [] }))).toThrowError(/non-empty seasons list/);
      expect(() => published(withHeroStats({ ...heroStatsTable(), currentSeasonId: 9 }))).toThrowError(/currentSeasonId 9 is not one of the listed seasons/);

      const twice = heroStatsTable();
      (twice['seasons'] as { id: number }[])[1].id = 1;
      expect(() => published(withHeroStats(twice))).toThrowError(/season 1 is listed more than once/);
    });

    it('refuses a minimum that is not a whole number above 0 and a decided-match count that is negative', () => {
      expect(() => published(withHeroStats({ ...heroStatsTable(), minimumMatches: 0 }))).toThrowError(/minimumMatches must be a whole number above 0/);
      expect(() => published(withHeroStats(heroStatsTable({ decidedMatches: -1 })))).toThrowError(/decidedMatches to be a non-negative whole number/);
    });

    it('refuses a cell whose enoughData disagrees with the minimum, in either direction', () => {
      expect(() => published(withHeroStats(withCell({ appearances: 9 })))).toThrowError(/says enoughData true with 9 appearances and no player count, against a minimum of 10 appearances/);
      expect(() =>
        published(withHeroStats(withCell({ appearances: 10, enoughData: false }))),
      ).toThrowError(/says enoughData false with 10 appearances/);
    });

    describe('with a minimum of players', () => {
      const withPlayers = (cell: Record<string, unknown>): Record<string, unknown> => ({ ...withCell(cell), minimumPlayers: 2 });
      const held = { appearances: 12, enoughData: false, winRate: null, pickRate: null, kda: null, finalHitsAverage: null };

      it('accepts a hero with enough matches that one player holds back, with the players that hold it', () => {
        expect(() => published(withHeroStats(withPlayers({ ...held, players: 1 })))).not.toThrow();
      });

      it('refuses a hero with enough matches held back with no count, or with players that do not hold it', () => {
        expect(() => published(withHeroStats(withPlayers(held)))).toThrowError(/says enoughData false with 12 appearances and no player count, against a minimum of 10 appearances and 2 players/);
        expect(() => published(withHeroStats(withPlayers({ ...held, players: 2 })))).toThrowError(/says enoughData false with 12 appearances and 2 players/);
      });

      it('accepts a placed hero, which carries no count, and one below the matches whatever its players', () => {
        expect(() => published(withHeroStats(withPlayers({})))).not.toThrow();
        expect(() => published(withHeroStats(withPlayers({ ...held, appearances: 4, players: 5 })))).not.toThrow();
      });
    });

    it('refuses a cell with enough data but no win rate or pick rate', () => {
      expect(() => published(withHeroStats(withCell({ winRate: null })))).toThrowError(/has enough data but no winRate and pickRate/);
    });

    it('refuses a rate that is negative, not finite or not a number, and a cell without a hero id', () => {
      expect(() => published(withHeroStats(withCell({ kda: -1 })))).toThrowError(/kda to be a number of 0 or more, or null/);
      expect(() => published(withHeroStats(withCell({ pickRate: Number.NaN })))).toThrowError(/pickRate to be a number/);
      expect(() => published(withHeroStats(withCell({ winRate: '55' })))).toThrowError(/winRate to be a number/);
      expect(() => published(withHeroStats(withCell({ heroId: 'thor' })))).toThrowError(/needs an integer heroId/);
    });

    it('refuses a hero listed twice in a season', () => {
      const table = heroStatsTable();
      const [season] = table['seasons'] as { heroes: Record<string, unknown>[] }[];
      season.heroes.push({ ...season.heroes[0] });

      expect(() => published(withHeroStats(table))).toThrowError(/season 1 lists heroId 1039 more than once/);
    });
  });

  it('publishes a hero id that no hero in heroes.json has, with a warning', () => {
    const warnings: string[] = [];
    const table = heroStatsTable();
    (table['seasons'] as { heroes: unknown[] }[])[0].heroes.push(BELOW_MINIMUM_CELL);

    buildPulseAtlas(withHeroStats(table), GENERATED_AT, fakeSha256, [], (warning) => warnings.push(warning));

    expect(warnings.filter(notAboutCommunityStats)).toEqual([
      'hero-stats: heroId 1016 is the gameId of no hero in heroes.json, so it is published without one to join to',
    ]);
  });

  it('keeps the published bytes, and so the hash, when the table has not changed', () => {
    const first = published();
    const again = buildPulseAtlas(validInputs(), '2026-10-27T00:00:00.000Z', fakeSha256, first);
    const path = 'pulse-atlas/v1/hero-stats.json';

    expect(again.find((file) => file.path === path)).toEqual(first.find((file) => file.path === path));
  });

  it('fails verification when the written file lost its provenance', () => {
    const files = published().map((file) =>
      file.path === 'pulse-atlas/v1/hero-stats.json'
        ? { ...file, content: file.content.replace('"provenance":"rivals-pulse-community",', '') }
        : file,
    );

    expect(() => verifyPulseAtlas(files, fakeSha256)).toThrowError(/hero-stats/);
  });
});

describe('assembleCommunityHeroStats', () => {
  interface StatsSeason {
    id: number;
    label: string;
    startsAt: string;
    endsAt: string | null;
  }

  const OLD: StatsSeason = { id: 10, label: 'Season 10', startsAt: '2026-09-11T09:00:00Z', endsAt: '2026-10-09T09:00:00Z' };
  const NEW: StatsSeason = { id: 10.5, label: 'Season 10.5', startsAt: '2026-10-09T09:00:00Z', endsAt: null };
  const GAME_IDS = [thorEntry, DEADPOOL, { id: 'loki', gameId: 1016 }];

  const placed = (hero: string, appearances: number, wins: number) => ({
    hero,
    tier: 'S',
    appearances,
    wins,
    winRate: (wins / appearances) * 100,
    pickRate: (appearances / 40) * 100,
    shrunkWinRate: 60,
    kda: 3.5,
    finalHitsAverage: null,
  });

  /** A `/api/hero-stats` answer: `shown` is the half-season the numbers are from. */
  function answer(shown: StatsSeason | null, extra: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      status: shown ? 'ready' : 'not-enough-data',
      minimumMatches: 10,
      halfSeasons: [OLD, NEW],
      halfSeason: shown,
      inPlaceOf: null,
      matchesCounted: 40,
      tiers: shown ? [{ name: 'S', heroes: [placed('thor', 30, 20), placed('deadpool', 12, 6)] }] : [],
      belowMinimum: [{ hero: 'loki', appearances: 4 }],
      ...extra,
    };
  }

  const exact = [
    { halfSeason: 10, response: answer(OLD) },
    { halfSeason: 10.5, response: answer(NEW) },
  ];

  interface Assembled {
    provenance: string;
    minimumMatches: number;
    currentSeasonId: number;
    seasons: { id: number; label: string; decidedMatches: number; startTime?: string; endTime?: string; heroes: Record<string, unknown>[] }[];
  }

  const assemble = (current = answer(NEW), answers = exact, warn?: (warning: string) => void): Assembled =>
    assembleCommunityHeroStats(current, answers, GAME_IDS, warn) as Assembled;

  it('makes a season of each half-season, with the id twice the half-season number and the matches it counted', () => {
    const data = assemble();

    expect(data.provenance).toBe(PROVENANCE);
    expect(data.minimumMatches).toBe(10);
    expect(data.currentSeasonId).toBe(21);
    expect(data.seasons.map(({ id, label, decidedMatches }) => ({ id, label, decidedMatches }))).toEqual([
      { id: 20, label: 'Season 10', decidedMatches: 40 },
      { id: 21, label: 'Season 10.5', decidedMatches: 40 },
    ]);
    expect(data.seasons[0].endTime).toBe('2026-10-09T09:00:00Z');
    expect(data.seasons[1].endTime).toBeUndefined();
  });

  it('publishes a ready cell with one appearance and one uploader', () => {
    const oneUploader = (season: StatsSeason) => answer(season, {
      minimumMatches: 1,
      minimumPlayers: 1,
      matchesCounted: 1,
      tiers: [{ name: 'C', heroes: [{ ...placed('thor', 1, 1), pickRate: 100, players: 1 }] }],
      belowMinimum: [],
    });
    const data = assemble(oneUploader(NEW), [
      { halfSeason: 10, response: oneUploader(OLD) },
      { halfSeason: 10.5, response: oneUploader(NEW) },
    ]);
    const files = buildPulseAtlas(withData('hero-stats', data), GENERATED_AT, fakeSha256);
    const published = JSON.parse(files.find((file) => file.path.endsWith('/hero-stats.json'))?.content ?? 'null').data;
    expect(published.seasons[1].heroes[0]).toEqual(jasmine.objectContaining({
      heroId: THOR_GAME_ID, appearances: 1, players: 1, enoughData: true, winRate: 100,
    }));
  });

  it('gives a hero with enough data its numbers, and one below the minimum only its appearances', () => {
    const [thor, deadpool, loki] = assemble().seasons[1].heroes;

    expect(thor).toEqual({
      heroId: THOR_GAME_ID,
      appearances: 30,
      enoughData: true,
      winRate: (20 / 30) * 100,
      shrunkWinRate: 60,
      pickRate: 75,
      kda: 3.5,
      finalHitsAverage: null,
    });
    expect(deadpool['heroId']).toBe(1057);
    expect(loki).toEqual({
      heroId: 1016,
      appearances: 4,
      enoughData: false,
      winRate: null,
      pickRate: null,
      kda: null,
      finalHitsAverage: null,
    });
  });

  it("uses the current half-season's own answer even when the default answer shows the previous one", () => {
    const standingIn = answer(OLD, { inPlaceOf: NEW });
    const emptyNew = answer(NEW, { tiers: [], belowMinimum: [], matchesCounted: 0 });
    const data = assemble(standingIn, [exact[0], { halfSeason: 10.5, response: emptyNew }]);

    expect(data.currentSeasonId).toBe(21);
    expect(data.seasons[1].heroes).toEqual([]);
    expect(data.seasons[1].decidedMatches).toBe(0);
  });

  it('is valid, and passes the gate, with zero matches in every half-season', () => {
    const none = (shown: StatsSeason) => answer(shown, { status: 'not-enough-data', tiers: [], belowMinimum: [], matchesCounted: 0 });
    const data = assemble(none(NEW), [
      { halfSeason: 10, response: none(OLD) },
      { halfSeason: 10.5, response: none(NEW) },
    ]);

    expect(data.seasons.map((season) => season.heroes)).toEqual([[], []]);
    expect(() => buildPulseAtlas(withData('hero-stats', data), GENERATED_AT, fakeSha256)).not.toThrow();
  });

  it('builds a table the gate accepts, on the real shape', () => {
    expect(() => buildPulseAtlas(withData('hero-stats', assemble()), GENERATED_AT, fakeSha256)).not.toThrow();
  });

  it('leaves out a hero with no game id, and says which', () => {
    const warnings: string[] = [];
    const data = assembleCommunityHeroStats(answer(NEW), exact, [thorEntry], (warning) => warnings.push(warning)) as Assembled;

    expect(data.seasons[1].heroes.map((hero) => hero['heroId'])).toEqual([THOR_GAME_ID]);
    expect(warnings.sort()).toEqual([
      'deadpool: no gameId in hero-game-ids.json, so the hero is left out of hero-stats',
      'loki: no gameId in hero-game-ids.json, so the hero is left out of hero-stats',
    ]);
  });

  it('fails when the answer for a half-season is missing, is for another one, or stands in for it', () => {
    expect(() => assemble(answer(NEW), [exact[0]])).toThrowError(/hero-stats\?halfSeason=10.5 is not the hero-stats shape/);
    expect(() => assemble(answer(NEW), [exact[0], { halfSeason: 10.5, response: answer(OLD) }])).toThrowError(
      /answered for half-season 10, not 10.5/,
    );
    expect(() => assemble(answer(NEW), [exact[0], { halfSeason: 10.5, response: answer(OLD, { inPlaceOf: NEW }) }])).toThrowError(
      /answered for half-season 10 in place of 10.5, not 10.5/,
    );
  });

  it('fails when the API answers with the shape from before a hero carried its KDA', () => {
    const { kda: _kda, ...noKda } = placed('thor', 30, 20);

    expect(() =>
      assemble(
        answer(NEW),
        [exact[0], { halfSeason: 10.5, response: answer(NEW, { tiers: [{ name: 'S', heroes: [noKda] }] }) }],
      ),
    ).toThrowError(/kda is not a number/);
  });

  it('fails when the API lists no half-season yet', () => {
    expect(() => assemble(answer(null, { halfSeasons: [] }), [])).toThrowError(/no half-season yet/);
  });
});

describe('the community-stats dataset', () => {
  const PATH = 'pulse-atlas/v1/community-stats.json';
  const published = (inputs = validInputs()): PulseAtlasFile[] => buildPulseAtlas(inputs, GENERATED_AT, fakeSha256);
  const without = (inputs: PulseAtlasInput[]): PulseAtlasInput[] => inputs.filter((input) => input.dataset !== 'community-stats');
  const withStats = (data: unknown): PulseAtlasInput[] => withData('community-stats', data);
  const statsOf = (files: PulseAtlasFile[]) => JSON.parse(files.find((file) => file.path === PATH)?.content ?? 'null');
  const bandWith = (band: Record<string, unknown>): unknown => communityStatsData({}, band);
  const PAIR = { matches: 12, appearances: 12, wins: 6 };

  it('is one file in the manifest, in the standard envelope, with the provenance at the top of data', () => {
    const files = published();
    const manifest = JSON.parse(files[files.length - 1].content);
    const envelope = statsOf(files);

    expect(manifest.files.map((entry: { dataset: string }) => entry.dataset)).toContain('community-stats');
    expect(envelope.schemaVersion).toBe(1);
    expect(envelope.source).toBe('test');
    expect(Object.keys(envelope.data)).toEqual([
      'provenance',
      'minimumMatches',
      'minimumPlayers',
      'currentSeasonId',
      'season',
      'bands',
    ]);
    expect(envelope.data.provenance).toBe(PROVENANCE);
  });

  it('keeps its counters, which no other dataset may carry', () => {
    expect(statsOf(published()).data.bands[0].counters.length).toBe(1);
    expect(() =>
      buildPulseAtlas(withData('glossary', [{ id: 'dive', term: 'Dive', counters: ['x'] }]), GENERATED_AT, fakeSha256),
    ).toThrowError(/counters: key is private or counter data/);
  });

  it('orders the rows by hero id and publishes only the allow-listed keys of each', () => {
    const data = communityStatsData(
      {},
      {
        heroes: [
          { heroId: 1039, appearances: 40, wins: 22 },
          { heroId: 1016, appearances: 30, wins: 14 },
        ],
        counters: [
          { heroId: 1039, enemyHeroId: 1016, ...PAIR },
          { heroId: 1016, enemyHeroId: 1039, ...PAIR },
        ],
      },
    );

    const [band] = statsOf(published(withStats(data))).data.bands;

    expect(band.heroes.map((hero: { heroId: number }) => hero.heroId)).toEqual([1016, 1039]);
    expect(band.counters.map((row: { heroId: number }) => row.heroId)).toEqual([1016, 1039]);
    expect(Object.keys(band.counters[0])).toEqual(['heroId', 'enemyHeroId', 'matches', 'appearances', 'wins']);
    expect(Object.keys(band.synergies[0])).toEqual(['heroId', 'allyHeroId', 'matches', 'appearances', 'wins']);
  });

  it('names the current season when the previous one stands in for it', () => {
    const data = communityStatsData({ currentSeasonId: 3, inPlaceOfSeasonId: 3, season: { id: 2, label: 'Season 2' } });

    expect(statsOf(published(withStats(data))).data).toEqual(
      jasmine.objectContaining({ currentSeasonId: 3, inPlaceOfSeasonId: 3, season: { id: 2, label: 'Season 2' } }),
    );
  });

  it('is valid with no pair at all', () => {
    const files = published(withStats(bandWith({ heroes: [], counters: [], synergies: [], decidedMatches: 0 })));

    expect(statsOf(files).data.bands[0].counters).toEqual([]);
    expect(() => verifyPulseAtlas(files, fakeSha256)).not.toThrow();
  });

  describe('as an optional dataset', () => {
    it('can be left out of a run: no file, no manifest entry, and the feed still verifies', () => {
      const files = published(without(validInputs()));
      const manifest = JSON.parse(files[files.length - 1].content);

      expect(files.map((file) => file.path)).not.toContain(PATH);
      expect(manifest.files.map((entry: { dataset: string }) => entry.dataset)).not.toContain('community-stats');
      expect(() => verifyPulseAtlas(files, fakeSha256)).not.toThrow();
    });

    it('fails verification when the manifest lists it and the file is missing, or the reverse', () => {
      const files = published();
      const noFile = files.filter((file) => file.path !== PATH);
      const manifestFile = files[files.length - 1];
      const manifest = JSON.parse(manifestFile.content);
      manifest.files = manifest.files.filter((entry: { dataset: string }) => entry.dataset !== 'community-stats');
      const noEntry = [...files.slice(0, -1), { ...manifestFile, content: JSON.stringify(manifest) }];

      expect(() => verifyPulseAtlas(noFile, fakeSha256)).toThrowError(/community-stats: missing from the manifest or the published files/);
      expect(() => verifyPulseAtlas(noEntry, fakeSha256)).toThrowError(/community-stats: missing from the manifest or the published files/);
    });

    it('still requires every other dataset', () => {
      expect(() =>
        buildPulseAtlas(validInputs().filter((input) => input.dataset !== 'maps'), GENERATED_AT, fakeSha256),
      ).toThrowError(/maps: expected exactly one input, got 0/);
    });
  });

  describe('the allow-list and the privacy check', () => {
    it('refuses a key the file does not publish, at the top, on a season, a band and a row', () => {
      expect(() => published(withStats({ ...communityStatsData(), source: 'x' }))).toThrowError(
        /the file has a key outside the allow-list: source/,
      );
      expect(() => published(withStats(communityStatsData({ season: { id: 2, label: 'S', start: 'x' } })))).toThrowError(
        /season has a key outside the allow-list: start/,
      );
      expect(() => published(withStats(bandWith({ minScore: 0 })))).toThrowError(/band all has a key outside the allow-list: minScore/);
      expect(() => published(withStats(bandWith({ heroes: [{ heroId: 1039, appearances: 3, wins: 1, winRate: 33 }] })))).toThrowError(
        /band all heroes item 0 has a key outside the allow-list: winRate/,
      );
    });

    it('refuses player-level keys, however they are spelled', () => {
      for (const key of ['player', 'playerName', 'account_id', 'uid_token', 'email', 'sessionId']) {
        const counter = { heroId: 1039, enemyHeroId: 1016, ...PAIR, [key]: 'x' };

        expect(() => published(withStats(bandWith({ counters: [counter] })))).toThrowError(/community-stats/);
      }
    });

    it('refuses a value that looks like a credential', () => {
      expect(() => published(withStats(bandWith({ label: 'sb_secret_abc' })))).toThrowError(/looks like a credential/);
    });

    it('publishes nothing but whole numbers, the labels and the provenance', () => {
      const keys = new Set<string>();
      const walk = (value: unknown): void => {
        if (Array.isArray(value)) {
          value.forEach(walk);
        } else if (value !== null && typeof value === 'object') {
          Object.entries(value).forEach(([key, child]) => {
            keys.add(key);
            walk(child);
          });
        }
      };
      const data = statsOf(published()).data;
      walk(data);

      expect([...keys].sort()).toEqual(
        [
          'allyHeroId', 'appearances', 'bands', 'counters', 'currentSeasonId', 'decidedMatches', 'enemyHeroId', 'heroId',
          'heroes', 'id', 'key', 'label', 'matches', 'minimumMatches', 'minimumPlayers', 'provenance', 'season', 'synergies', 'wins',
        ].sort(),
      );
      // `minimumPlayers` is the one key that names players: a count of how many, never which.
      expect(JSON.stringify(data).replace('"minimumPlayers":2', '')).not.toMatch(/player|account|session|steam|email|token|secret|uid|rivalsmeta/i);
    });
  });

  describe('a malformed file', () => {
    it('refuses a file without the community provenance, or with another one', () => {
      const { provenance: _provenance, ...missing } = communityStatsData();

      expect(() => published(withStats(missing))).toThrowError(/community-stats: provenance must be "rivals-pulse-community"/);
      expect(() => published(withStats(communityStatsData({ provenance: 'rivalsmeta' })))).toThrowError(/provenance must be/);
    });

    it('refuses no band, a band listed twice and a file without the all band', () => {
      const [band] = (communityStatsData() as { bands: Record<string, unknown>[] }).bands;

      expect(() => published(withStats(communityStatsData({ bands: [] })))).toThrowError(/non-empty bands list/);
      expect(() => published(withStats(communityStatsData({ bands: [band, band] })))).toThrowError(/band all is listed more than once/);
      expect(() => published(withStats(communityStatsData({ bands: [{ ...band, key: 'gold' }] })))).toThrowError(/there is no "all" band/);
    });

    it('refuses a minimum that is not a whole number above 0, and a season id that is not whole', () => {
      expect(() => published(withStats(communityStatsData({ minimumMatches: 0 })))).toThrowError(/minimumMatches must be a whole number above 0/);
      expect(() => published(withStats(communityStatsData({ currentSeasonId: 2.5 })))).toThrowError(/currentSeasonId must be a whole number/);
    });

    it('accepts a file published with priorMatches, and publishes it without', () => {
      const data = statsOf(published(withStats(communityStatsData({ priorMatches: 10 })))).data;

      expect(Object.keys(data)).not.toContain('priorMatches');
    });

    it('refuses a season that does not agree with inPlaceOfSeasonId', () => {
      expect(() => published(withStats(communityStatsData({ season: { id: 1, label: 'Season 1' } })))).toThrowError(
        /season must be the current season/,
      );
      expect(() => published(withStats(communityStatsData({ inPlaceOfSeasonId: 2 })))).toThrowError(
        /season must be the current season, or another one/,
      );
      expect(() => published(withStats(communityStatsData({ inPlaceOfSeasonId: 9 })))).toThrowError(
        /inPlaceOfSeasonId must be the currentSeasonId/,
      );
    });

    it('refuses a pair below the minimum, a hero paired with itself and a synergy in the wrong order', () => {
      expect(() => published(withStats(bandWith({ counters: [{ heroId: 1039, enemyHeroId: 1016, ...PAIR, matches: 9 }] })))).toThrowError(
        /with 9 matches, below the minimum of 10/,
      );
      expect(() => published(withStats(bandWith({ counters: [{ heroId: 1039, enemyHeroId: 1039, ...PAIR }] })))).toThrowError(
        /pairs hero 1039 with itself/,
      );
      expect(() => published(withStats(bandWith({ synergies: [{ heroId: 1039, allyHeroId: 1016, ...PAIR }] })))).toThrowError(
        /not once with the lower id first/,
      );
    });

    it('refuses a row listed twice, more wins than appearances and a count that is not a whole number', () => {
      const pair = { heroId: 1039, enemyHeroId: 1016, ...PAIR };

      expect(() => published(withStats(bandWith({ counters: [pair, pair] })))).toThrowError(/lists 1039 and 1016 more than once/);
      expect(() => published(withStats(bandWith({ counters: [{ ...pair, wins: 13 }] })))).toThrowError(/more wins than appearances/);
      expect(() => published(withStats(bandWith({ counters: [{ ...pair, matches: 12.5 }] })))).toThrowError(
        /matches to be a non-negative whole number/,
      );
      expect(() => published(withStats(bandWith({ heroes: [{ heroId: 'thor', appearances: 3, wins: 1 }] })))).toThrowError(
        /heroId to be a non-negative whole number/,
      );
    });
  });

  it('publishes a hero id that no hero in heroes.json has, with a warning', () => {
    const warnings: string[] = [];

    buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256, [], (warning) => warnings.push(warning));

    expect(warnings).toEqual([
      'community-stats: heroId 1016 is the gameId of no hero in heroes.json, so it is published without one to join to',
    ]);
  });

  it('keeps the published bytes, and so the hash, when the data has not changed', () => {
    const first = published();
    const again = buildPulseAtlas(validInputs(), '2026-10-27T00:00:00.000Z', fakeSha256, first);

    expect(again.find((file) => file.path === PATH)).toEqual(first.find((file) => file.path === PATH));
  });

  it('fails verification when the written file lost its provenance', () => {
    const files = published().map((file) =>
      file.path === PATH ? { ...file, content: file.content.replace('"provenance":"rivals-pulse-community",', '') } : file,
    );

    expect(() => verifyPulseAtlas(files, fakeSha256)).toThrowError(/community-stats/);
  });
});

describe('assembleCommunityStats', () => {
  const NEW = { id: 10.5, label: 'Season 10.5', startsAt: '2026-10-09T09:00:00Z', endsAt: null };
  const OLD = { id: 10, label: 'Season 10', startsAt: '2026-09-11T09:00:00Z', endsAt: '2026-10-09T09:00:00Z' };
  const bands = [{ key: 'all', label: 'All Ranks', decidedMatches: 0, heroes: [], counters: [], synergies: [] }];
  const answer = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
    status: 'ready',
    minimumMatches: 10,
    halfSeason: NEW,
    inPlaceOf: null,
    bands,
    ...overrides,
  });

  it('turns the half-season into a season id (twice its number) and carries the bands as they are', () => {
    expect(assembleCommunityStats(answer())).toEqual({
      provenance: PROVENANCE,
      minimumMatches: 10,
      minimumPlayers: 1,
      currentSeasonId: 21,
      season: { id: 21, label: 'Season 10.5' },
      bands,
    });
  });

  it('leaves out the prior the hero-pairs API still carries, which readers now estimate for themselves', () => {
    expect(Object.keys(assembleCommunityStats(answer({ priorMatches: 10 })) as object)).not.toContain('priorMatches');
  });

  it('names the current season in inPlaceOfSeasonId when the previous half-season stands in for it', () => {
    expect(assembleCommunityStats(answer({ halfSeason: OLD, inPlaceOf: NEW }))).toEqual(
      jasmine.objectContaining({ currentSeasonId: 21, season: { id: 20, label: 'Season 10' }, inPlaceOfSeasonId: 21 }),
    );
  });

  it('has no inPlaceOfSeasonId when the current half-season is shown', () => {
    expect(Object.keys(assembleCommunityStats(answer()) as object)).not.toContain('inPlaceOfSeasonId');
  });

  it('throws when the API names no half-season yet, so the caller can fall back', () => {
    expect(() => assembleCommunityStats(answer({ halfSeason: null, bands: [] }))).toThrowError(/no half-season yet/);
  });

  it('throws, asking whether the web app is deployed, when the answer is not the hero-pairs shape', () => {
    expect(() => assembleCommunityStats({ error: 'x' })).toThrowError(/not the hero-pairs shape.*Has the web app been deployed/);
    expect(() => assembleCommunityStats(answer({ halfSeason: { id: 'x', label: 'y' } }))).toThrowError(
      /a half-season needs an id and a label/,
    );
    expect(() => assembleCommunityStats(answer({ halfSeason: { id: 10.25, label: 'Season 10.25' } }))).toThrowError(
      /has no season id/,
    );
  });
});

describe('the hero-scores dataset', () => {
  const buildWith = (data: unknown): (() => PulseAtlasFile[]) => () => buildPulseAtlas(withData('hero-scores', data), GENERATED_AT, fakeSha256);
  const withStray = (extra: Record<string, unknown>): Record<string, unknown> => heroScoresData({}, extra);

  it('may omit qualifiedHeroes, as a file published before it existed does', () => {
    const { qualifiedHeroes: _omitted, ...without } = heroScoresData();

    expect(buildWith(without)).not.toThrow();
  });

  it('may omit alsoIncludes on an ability, as an answer or file from before it existed does', () => {
    const hero = (heroScoresData()['heroes'] as Record<string, unknown>[])[0];
    const [{ alsoIncludes: _omitted, ...ability }] = hero['abilities'] as Record<string, unknown>[];

    expect(buildWith(heroScoresData({ heroes: [{ ...hero, abilities: [ability] }] }))).not.toThrow();
  });

  it('may omit cooldownSeconds on an ability, as an answer or file from before it existed does', () => {
    const hero = (heroScoresData()['heroes'] as Record<string, unknown>[])[0];
    const [{ cooldownSeconds: _omitted, ...ability }] = hero['abilities'] as Record<string, unknown>[];

    expect(buildWith(heroScoresData({ heroes: [{ ...hero, abilities: [ability] }] }))).not.toThrow();
  });

  it('allows a null cooldownSeconds and refuses one that is not a positive number', () => {
    const hero = (heroScoresData()['heroes'] as Record<string, unknown>[])[0];
    const [ability] = hero['abilities'] as Record<string, unknown>[];
    const withCooldown = (cooldownSeconds: unknown) => heroScoresData({ heroes: [{ ...hero, abilities: [{ ...ability, cooldownSeconds }] }] });

    expect(buildWith(withCooldown(null))).not.toThrow();
    expect(buildWith(withCooldown(180))).not.toThrow();
    expect(buildWith(withCooldown(0))).toThrowError(/cooldownSeconds/);
    expect(buildWith(withCooldown(-5))).toThrowError(/cooldownSeconds/);
    expect(buildWith(withCooldown('6'))).toThrowError(/cooldownSeconds/);
  });

  it('refuses alsoIncludes that is not a list of ability names', () => {
    const hero = (heroScoresData()['heroes'] as Record<string, unknown>[])[0];
    const [ability] = hero['abilities'] as Record<string, unknown>[];
    const withAlsoIncludes = (alsoIncludes: unknown) => heroScoresData({ heroes: [{ ...hero, abilities: [{ ...ability, alsoIncludes }] }] });

    expect(buildWith(withAlsoIncludes('Vibranium Volley'))).toThrowError(/is not a slot, ability, alsoIncludes/);
    expect(buildWith(withAlsoIncludes(['']))).toThrowError(/is not a slot, ability, alsoIncludes/);
    expect(buildWith(withAlsoIncludes(null))).toThrowError(/is not a slot, ability, alsoIncludes/);
  });

  it('refuses qualifiedHeroes that is not four counts of heroes', () => {
    expect(buildWith(heroScoresData({ qualifiedHeroes: { damage: 1, sustain: 0, ultimate: 0 } }))).toThrowError(/qualifiedHeroes needs a non-negative whole number for each stat/);
    expect(buildWith(heroScoresData({ qualifiedHeroes: { damage: -1, sustain: 0, ultimate: 0, utility: 0 } }))).toThrowError(/qualifiedHeroes needs a non-negative whole number/);
    expect(buildWith(heroScoresData({ qualifiedHeroes: { damage: 1, sustain: 0, ultimate: 0, utility: 0, mobility: 2 } }))).toThrowError(/qualifiedHeroes has a key outside the allow-list: mobility/);
    expect(buildWith(heroScoresData({ qualifiedHeroes: 4 }))).toThrowError(/qualifiedHeroes must be an object/);
  });

  it('is published and listed in the manifest', () => {
    const files = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);
    const manifest = parseManifest(files[files.length - 1].content);
    const file = files.find((candidate) => candidate.path === 'pulse-atlas/v1/hero-scores.json');

    expect(manifest.files.map((entry) => entry.dataset)).toContain('hero-scores');
    expect(JSON.parse(file?.content ?? '{}').data).toEqual(heroScoresData());
  });

  it('is valid with no hero at all, which is the launch state', () => {
    expect(buildWith(heroScoresData({ heroes: [] }))).not.toThrow();
  });

  it('may be left out of a run, and the feed is still valid', () => {
    const inputs = validInputs().filter((input) => input.dataset !== 'hero-scores');
    const files = buildPulseAtlas(inputs, GENERATED_AT, fakeSha256);

    expect(files.some((file) => file.path.endsWith('hero-scores.json'))).toBeFalse();
    expect(() => verifyPulseAtlas(files, fakeSha256)).not.toThrow();
  });

  it('refuses a key outside the allow-list at every level', () => {
    expect(buildWith(heroScoresData({ note: 'x' }))).toThrowError(/the file has a key outside the allow-list: note/);
    expect(buildWith(heroScoresData({ minimums: { matches: 10, contributors: 3, busiestContributorShare: 0.5, rankedHeroes: 5, extra: 1 } }))).toThrowError(/minimums has a key outside the allow-list/);
    expect(buildWith(withStray({ names: 'x' }))).toThrowError(/damage has a key outside the allow-list: names/);
    expect(buildWith(withStray({ measures: { damagePerMinute: 1, rank: 2 } }))).toThrowError(/measures has a key outside the allow-list: rank/);
    const hero = (heroScoresData()['heroes'] as Record<string, unknown>[])[0];
    expect(buildWith(heroScoresData({ heroes: [{ ...hero, role: 'Vanguard' }] }))).toThrowError(/has a key outside the allow-list: role/);
    expect(buildWith(heroScoresData({ heroes: [{ ...hero, abilities: [{ slot: 'x', ability: null, tag: null, usesPerTenMinutes: 1, takedownsPerUse: null, matches: 1, uid: 'x' }] }] }))).toThrowError(/has a key outside the allow-list: uid/);
  });

  it('refuses a key naming something private', () => {
    expect(buildWith(heroScoresData({ playerCount: 3 }))).toThrowError(/playerCount/);
  });

  it('refuses a score below the minimum matches, or off the scale', () => {
    expect(buildWith(withStray({ matches: 9 }))).toThrowError(/score with fewer than the minimum matches/);
    expect(buildWith(withStray({ score: 11 }))).toThrowError(/whole number from 1 to 10/);
    expect(buildWith(withStray({ score: 0 }))).toThrowError(/whole number from 1 to 10/);
    expect(buildWith(withStray({ score: 5.5 }))).toThrowError(/whole number from 1 to 10/);
  });

  it('refuses a hero below the rule that carries a score or a figure', () => {
    const collecting = { status: 'collecting', contributors: 2, oneContributorAboveHalf: false };

    expect(buildWith(withStray({ ...collecting, score: 3, measures: null }))).toThrowError(/has a score but its status is collecting/);
    expect(buildWith(withStray({ ...collecting, score: null, measures: { damagePerMinute: 1 } }))).toThrowError(/may carry no measures before it passes the rule/);
  });

  it('refuses an exact count below the rule, since it could be one person\'s own games', () => {
    const collecting = { status: 'collecting', score: null, contributors: 1, oneContributorAboveHalf: true, measures: null };

    expect(buildWith(withStray({ ...collecting, matches: 7 }))).toThrowError(/only in steps of 5/);
    expect(buildWith(withStray({ ...collecting, matches: 5 }))).not.toThrow();
  });

  it('refuses an inPlaceOfSeasonId that is not the current season', () => {
    expect(buildWith(heroScoresData({ inPlaceOfSeasonId: 1 }))).toThrowError(/inPlaceOfSeasonId must be the currentSeasonId/);
  });

  it('refuses to name contributors once a hero passes the rule', () => {
    expect(buildWith(withStray({ contributors: 3 }))).toThrowError(/may name contributors only while collecting/);
  });

  it('keeps the labels fixed, so an estimate can never read as measured', () => {
    const hero = (heroScoresData()['heroes'] as Record<string, unknown>[])[0];

    expect(buildWith(heroScoresData({ heroes: [{ ...hero, utility: heroScoreCollecting('measured') }] }))).toThrowError(/utility must be labelled estimated/);
  });

  it('refuses a file that is not the community data', () => {
    expect(buildWith(heroScoresData({ provenance: 'elsewhere' }))).toThrowError(/provenance must be/);
  });

  it('warns about a hero id heroes.json does not know, and publishes it', () => {
    const warnings: string[] = [];

    buildPulseAtlas(withData('hero-scores', heroScoresData({ heroes: [{ ...(heroScoresData()['heroes'] as Record<string, unknown>[])[0], heroId: 424242 }] })), GENERATED_AT, fakeSha256, [], (warning) => warnings.push(warning));

    expect(warnings.some((warning) => warning.startsWith('hero-scores:') && warning.includes('424242'))).toBeTrue();
  });

  it('fails read-back when the written file loses its community marker', () => {
    const files = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256).map((file) =>
      file.path.endsWith('hero-scores.json') ? { ...file, content: file.content.replace(PROVENANCE, 'other') } : file,
    );
    const rehashed = files.map((file) => {
      if (!file.path.endsWith('manifest.json')) {
        return file;
      }

      const manifest = parseManifest(file.content);
      const scores = files.find((one) => one.path.endsWith('hero-scores.json'));

      return {
        ...file,
        content: JSON.stringify({
          ...manifest,
          files: manifest.files.map((entry) =>
            entry.dataset === 'hero-scores'
              ? { ...entry, sha256: fakeSha256(scores?.content ?? ''), bytes: new TextEncoder().encode(scores?.content ?? '').length }
              : entry,
          ),
        }),
      };
    });

    expect(() => verifyPulseAtlas(rehashed, fakeSha256)).toThrowError(/hero-scores: the file does not carry provenance/);
  });
});

describe('assembleHeroScores', () => {
  const answer = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
    status: 'not-enough-data',
    minimums: { matches: 10, contributors: 3, busiestContributorShare: 0.5, rankedHeroes: 5 },
    halfSeasons: [],
    halfSeason: { id: 10.5, label: 'Season 10.5', startsAt: null, endsAt: null },
    inPlaceOf: null,
    heroes: [{ hero: 'thor', damage: { status: 'collecting' } }, { hero: 'nobody', damage: { status: 'collecting' } }],
    ...overrides,
  });

  it('turns hero slugs into game ids and half-seasons into season ids, leaving out what it cannot map', () => {
    const warnings: string[] = [];
    const data = assembleHeroScores(answer(), [thorEntry], (warning) => warnings.push(warning)) as Record<string, unknown>;

    expect(data).toEqual({
      provenance: PROVENANCE,
      minimums: answer()['minimums'],
      qualifiedHeroes: { damage: 0, sustain: 0, ultimate: 0, utility: 0 },
      currentSeasonId: 21,
      season: { id: 21, label: 'Season 10.5' },
      heroes: [{ heroId: THOR_GAME_ID, damage: { status: 'collecting' } }],
    });
    expect(warnings.length).toBe(1);
    expect(warnings[0]).toContain('nobody');
  });

  it('counts the heroes that pass the rule for each stat, whether or not enough do to rank them, and not the ones still collecting', () => {
    const data = assembleHeroScores(
      answer({
        heroes: [
          { hero: 'thor', damage: { status: 'scored' }, sustain: { status: 'ranking-too-small' }, ultimate: { status: 'collecting' }, utility: { status: 'no-measurable-ability' } },
          { hero: 'nobody', damage: { status: 'scored' }, sustain: { status: 'collecting' } },
        ],
      }),
      [thorEntry],
    ) as Record<string, unknown>;

    expect(data['qualifiedHeroes']).toEqual({ damage: 2, sustain: 1, ultimate: 0, utility: 0 });
  });

  it('leaves the busiest-player flag as the API sent it, whatever the published share', () => {
    const flagged = { hero: 'thor', damage: { status: 'collecting', oneContributorAboveHalf: true } };
    const data = assembleHeroScores(
      answer({ minimums: { matches: 10, contributors: 1, busiestContributorShare: 1, rankedHeroes: 5 }, heroes: [flagged] }),
      [thorEntry],
    ) as { heroes: { damage: { oneContributorAboveHalf: boolean } }[] };

    expect(data.heroes[0].damage.oneContributorAboveHalf).toBeTrue();
  });

  it('names the current half-season when the previous one stands in for it', () => {
    const data = assembleHeroScores(
      answer({ halfSeason: { id: 10, label: 'Season 10' }, inPlaceOf: { id: 10.5, label: 'Season 10.5' }, heroes: [] }),
      [thorEntry],
    ) as Record<string, unknown>;

    expect(data['currentSeasonId']).toBe(21);
    expect(data['season']).toEqual({ id: 20, label: 'Season 10' });
    expect(data['inPlaceOfSeasonId']).toBe(21);
  });

  it('throws on an answer of another shape, or with no half-season', () => {
    expect(() => assembleHeroScores({ nope: true }, [thorEntry])).toThrowError(/not the hero-scores shape/);
    expect(() => assembleHeroScores(answer({ halfSeason: null }), [thorEntry])).toThrowError(/no half-season yet/);
  });
});

describe('resolveHeroScores', () => {
  const PATH = 'pulse-atlas/v1/hero-scores.json';
  const liveAnswer = (): Record<string, unknown> => ({
    minimums: { matches: 10, contributors: 3, busiestContributorShare: 0.5, rankedHeroes: 5 },
    halfSeason: { id: 1, label: 'Season 1' },
    inPlaceOf: null,
    heroes: [],
  });

  async function resolve(read: () => Promise<unknown>, published: PulseAtlasFile[] = []) {
    const warnings: string[] = [];
    const input = await resolveHeroScores({ read, published, source: 'live', heroGameIds: [thorEntry], warn: (warning) => warnings.push(warning) });

    return { input, warnings };
  }

  it('builds the dataset from the live answer, with no warning', async () => {
    const { input, warnings } = await resolve(async () => liveAnswer());

    expect(input?.dataset).toBe('hero-scores');
    expect(warnings).toEqual([]);
  });

  it('leaves the dataset out, with a warning, when the endpoint is not there yet and none was ever published', async () => {
    const { input, warnings } = await resolve(() => Promise.reject(new Error('Could not fetch: Error: HTTP 404')));

    expect(input).toBeUndefined();
    expect(warnings[0]).toMatch(/hero-scores could not be built.*HTTP 404.*left out of this publish/);
  });

  it('keeps the last published file when the endpoint fails', async () => {
    const previous = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);
    const { input, warnings } = await resolve(() => Promise.reject(new Error('HTTP 500')), previous);

    expect(input).toEqual({ dataset: 'hero-scores', source: 'test', data: heroScoresData() });
    expect(warnings[0]).toMatch(/last published file is kept/);
    expect(previous.some((file) => file.path === PATH)).toBeTrue();
  });

  it('takes the fallback when the answer fails the gate, so a bad answer cannot stop the feed', async () => {
    const { input, warnings } = await resolve(async () => ({ ...liveAnswer(), heroes: [{ hero: 'thor', playerName: 'x' }] }));

    expect(input).toBeUndefined();
    expect(warnings[0]).toMatch(/left out of this publish/);
  });
});

describe('the team-lineups dataset', () => {
  const buildWith = (data: unknown): (() => PulseAtlasFile[]) => () => buildPulseAtlas(withData('team-lineups', data), GENERATED_AT, fakeSha256);
  const shapesWith = (...shapes: Record<string, unknown>[]): Record<string, unknown> => teamLineupsData({ shapes });

  it('is published and listed in the manifest', () => {
    const files = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);
    const manifest = parseManifest(files[files.length - 1].content);
    const file = files.find((candidate) => candidate.path === 'pulse-atlas/v1/team-lineups.json');

    expect(manifest.files.map((entry) => entry.dataset)).toContain('team-lineups');
    expect(JSON.parse(file?.content ?? '{}').data).toEqual(teamLineupsData());
  });

  it('may be left out of a run, and the feed is still valid', () => {
    const inputs = validInputs().filter((input) => input.dataset !== 'team-lineups');
    const files = buildPulseAtlas(inputs, GENERATED_AT, fakeSha256);

    expect(files.some((file) => file.path.endsWith('team-lineups.json'))).toBeFalse();
    expect(() => verifyPulseAtlas(files, fakeSha256)).not.toThrow();
  });

  it('is valid with no shape at all, which is the launch state', () => {
    expect(buildWith(teamLineupsData({ status: 'not-enough-data', classifiedTeams: 0, unclassifiedTeams: 0, shapes: [] }))).not.toThrow();
  });

  it('publishes the teams counted so far for a shape under the minimum, and nothing else about it', () => {
    const file = buildWith(shapesWith(READY_SHAPE, COUNTED_THIN_SHAPE))().find((candidate) => candidate.path.endsWith('team-lineups.json'));
    const shapes = (JSON.parse(file?.content ?? '{}').data as { shapes: Record<string, unknown>[] }).shapes;

    expect(shapes[1]).toEqual(COUNTED_THIN_SHAPE);
  });

  it('refuses a shape under the minimum that carries wins, or a count that is not under the minimum', () => {
    expect(buildWith(shapesWith(READY_SHAPE, { ...COUNTED_THIN_SHAPE, wins: 5 }))).toThrowError(/shape 1-2-3 is not enough data, so it may carry no wins/);
    expect(buildWith(shapesWith(READY_SHAPE, { ...THIN_SHAPE, teams: 50 }))).toThrowError(/shape 1-2-3 is not enough data, so its teams must be null or a whole number under the minimum/);
    expect(buildWith(shapesWith(READY_SHAPE, { ...THIN_SHAPE, teams: 0 }))).toThrowError(/so its teams must be null or a whole number under the minimum/);
    expect(buildWith(shapesWith(READY_SHAPE, { ...THIN_SHAPE, teams: 12.5 }))).toThrowError(/so its teams must be null or a whole number under the minimum/);
    expect(buildWith(shapesWith(READY_SHAPE, { ...THIN_SHAPE, teams: 12 }))).not.toThrow();
  });

  it('refuses a thin shape with more teams than the classified teams', () => {
    expect(buildWith(teamLineupsData({ classifiedTeams: 10, shapes: [COUNTED_THIN_SHAPE] }))).toThrowError(/shape 1-2-3 has more teams than classifiedTeams/);
  });

  it('may state the minimum number of players, and refuses one that is not a count', () => {
    const { minimumPlayers: _omitted, ...without } = teamLineupsData();

    expect(buildWith(without)).not.toThrow();
    expect(buildWith(teamLineupsData({ minimumPlayers: 0 }))).toThrowError(/minimumPlayers must be a whole number above 0/);
    expect(buildWith(teamLineupsData({ minimumPlayers: '2' }))).toThrowError(/minimumPlayers must be a whole number above 0/);
  });

  it('refuses a ready shape under the minimum, or with wins above its teams', () => {
    expect(buildWith(shapesWith({ ...READY_SHAPE, teams: 49, wins: 20 }))).toThrowError(/shape 2-2-2 is ready with fewer than the minimum teams/);
    expect(buildWith(shapesWith({ ...READY_SHAPE, wins: 68 }))).toThrowError(/shape 2-2-2 needs wins as a whole number from 0 to its teams/);
    expect(buildWith(shapesWith({ ...READY_SHAPE, wins: null }))).toThrowError(/shape 2-2-2 needs wins as a whole number from 0 to its teams/);
    expect(buildWith(shapesWith({ ...READY_SHAPE, teams: 111, wins: 60 }))).toThrowError(/shape 2-2-2 has more teams than classifiedTeams/);
  });

  it('refuses a status that disagrees with its shapes', () => {
    expect(buildWith(teamLineupsData({ status: 'not-enough-data' }))).toThrowError(/status must be ready if and only if a shape is ready/);
    expect(buildWith(shapesWith(THIN_SHAPE))).toThrowError(/status must be ready if and only if a shape is ready/);
  });

  it('refuses a shape whose name does not match its counts, or one listed twice', () => {
    expect(buildWith(shapesWith({ ...READY_SHAPE, shape: '3-2-1' }))).toThrowError(/shape 3-2-1 does not match its vanguards, duelists and strategists/);
    expect(buildWith(shapesWith(READY_SHAPE, READY_SHAPE))).toThrowError(/shape 2-2-2 is listed more than once/);
  });

  it('refuses a key outside the allow-list at every level', () => {
    expect(buildWith(teamLineupsData({ note: 'x' }))).toThrowError(/the file has a key outside the allow-list: note/);
    expect(buildWith(teamLineupsData({ season: { id: 21, label: 'Season 10.5', startsAt: 'x' } }))).toThrowError(/season has a key outside the allow-list: startsAt/);
    expect(buildWith(shapesWith({ ...READY_SHAPE, pickRate: 0.6 }))).toThrowError(/shape 2-2-2 has a key outside the allow-list: pickRate/);
  });

  it('refuses a key naming something private', () => {
    expect(buildWith(teamLineupsData({ playerCount: 3 }))).toThrowError(/playerCount/);
    expect(buildWith(teamLineupsData({ players: 3 }))).toThrowError(/players/);
    expect(buildWith(shapesWith({ ...READY_SHAPE, steamId: 'x' }))).toThrowError(/steamId/);
  });

  it('refuses a credential-shaped value even when the shape is otherwise sound, by the unsafe-content check on its own', () => {
    expect(buildWith(teamLineupsData({ season: { id: 21, label: 'sb_secret_abc' } }))).toThrowError(
      /team-lineups\.season\.label: value looks like a credential/,
    );
  });

  it('is gated by the unsafe-content check before a build, so a fallback can be chosen', async () => {
    const warnings: string[] = [];
    const input = await resolveTeamLineups({
      read: async () => ({
        status: 'ready',
        minimumTeams: 50,
        halfSeason: { id: 10.5, label: 'sb_secret_abc' },
        inPlaceOf: null,
        mode: 'competitive',
        classifiedTeams: 110,
        unclassifiedTeams: 2,
        shapes: [READY_SHAPE],
      }),
      published: [],
      source: 'live',
      warn: (warning) => warnings.push(warning),
    });

    expect(input).toBeUndefined();
    expect(warnings[0]).toMatch(/value looks like a credential/);
  });

  it('refuses an unknown shape status', () => {
    expect(buildWith(shapesWith(READY_SHAPE, { ...THIN_SHAPE, status: 'collecting' }))).toThrowError(/shape 1-2-3 has an unknown status/);
  });

  it('refuses a mode that is not named', () => {
    expect(buildWith(teamLineupsData({ mode: null }))).toThrowError(/mode must name the mode the counts use/);
  });

  it('accepts one published team and still honors an older payload minimum', () => {
    const oneTeam = { ...READY_SHAPE, teams: 1, wins: 0 };
    expect(buildWith(teamLineupsData({ minimumTeams: 1, minimumPlayers: 1, shapes: [oneTeam] }))).not.toThrow();
    expect(buildWith(teamLineupsData({ minimumTeams: 0 }))).toThrowError(/minimumTeams must be a whole number of at least 1/);
    expect(buildWith(teamLineupsData({ minimumTeams: 50, shapes: [oneTeam] }))).toThrowError(
      /shape 2-2-2 is ready with fewer than the minimum teams/,
    );
  });

  it('refuses an inPlaceOfSeasonId that is not the current season', () => {
    expect(buildWith(teamLineupsData({ inPlaceOfSeasonId: 20 }))).toThrowError(/inPlaceOfSeasonId must be the currentSeasonId/);
    expect(buildWith(teamLineupsData({ inPlaceOfSeasonId: 21 }))).not.toThrow();
  });

  it('refuses a file that is not the community data', () => {
    expect(buildWith(teamLineupsData({ provenance: 'elsewhere' }))).toThrowError(/provenance must be/);
  });

  it('fails read-back when the written file loses its community marker', () => {
    const files = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256).map((file) =>
      file.path.endsWith('team-lineups.json') ? { ...file, content: file.content.replace(PROVENANCE, 'other') } : file,
    );
    const lineups = files.find((one) => one.path.endsWith('team-lineups.json'));
    const rehashed = files.map((file) => {
      if (!file.path.endsWith('manifest.json')) {
        return file;
      }

      const manifest = parseManifest(file.content);

      return {
        ...file,
        content: JSON.stringify({
          ...manifest,
          files: manifest.files.map((entry) =>
            entry.dataset === 'team-lineups'
              ? { ...entry, sha256: fakeSha256(lineups?.content ?? ''), bytes: new TextEncoder().encode(lineups?.content ?? '').length }
              : entry,
          ),
        }),
      };
    });

    expect(() => verifyPulseAtlas(rehashed, fakeSha256)).toThrowError(/team-lineups: the file does not carry provenance/);
  });
});

describe('the hero-specialists dataset', () => {
  const buildWith = (data: unknown): (() => PulseAtlasFile[]) => () =>
    buildPulseAtlas(withData('hero-specialists', data), GENERATED_AT, fakeSha256);
  const heroesWith = (...heroes: Record<string, unknown>[]): Record<string, unknown> =>
    heroSpecialistsData({ heroes });
  const PATH = 'pulse-atlas/v1/hero-specialists.json';

  it('is published and listed in the manifest', () => {
    const files = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);
    const manifest = parseManifest(files[files.length - 1].content);
    const file = files.find((candidate) => candidate.path === PATH);

    expect(manifest.files.map((entry) => entry.dataset)).toContain('hero-specialists');
    expect(JSON.parse(file?.content ?? '{}').data).toEqual(heroSpecialistsData());
  });

  it('may be left out of a run, and the feed is still valid', () => {
    const inputs = validInputs().filter((input) => input.dataset !== 'hero-specialists');
    const files = buildPulseAtlas(inputs, GENERATED_AT, fakeSha256);

    expect(files.some((file) => file.path === PATH)).toBeFalse();
    expect(() => verifyPulseAtlas(files, fakeSha256)).not.toThrow();
  });

  it('is valid with no ready hero at all, which is the launch state', () => {
    expect(buildWith(heroSpecialistsData({ status: 'not-enough-data', heroes: [THIN_SPECIALIST_HERO] }))).not.toThrow();
    expect(buildWith(heroSpecialistsData({ status: 'not-enough-data', heroes: [] }))).not.toThrow();
  });

  it('refuses a figure on a hero that is not ready, and a ready hero with no figure', () => {
    expect(buildWith(heroesWith(READY_SPECIALIST_HERO, { ...THIN_SPECIALIST_HERO, specialist: READY_SPECIALIST_HERO['specialist'] }))).toThrowError(
      /hero 1011 is not enough data, so it may carry no figure/,
    );
    expect(buildWith(heroesWith({ heroId: 1039, status: 'ready' }))).toThrowError(/hero 1039 specialist needs a specialist and a flex bucket when ready/);
    expect(buildWith(heroesWith({ ...READY_SPECIALIST_HERO, flex: undefined }))).toThrowError(/hero 1039 flex needs a specialist and a flex bucket when ready/);
  });

  it('refuses an exact count, a rate off the scale and a band that is not a step', () => {
    const bucket = { winRate: 58.2, shrunkWinRate: 55.1, matchesBand: '50+' };

    expect(buildWith(heroesWith({ ...READY_SPECIALIST_HERO, specialist: { ...bucket, matches: 53 } }))).toThrowError(
      /hero 1039 specialist has a key outside the allow-list: matches/,
    );
    expect(buildWith(heroesWith({ ...READY_SPECIALIST_HERO, specialist: { ...bucket, winRate: 101 } }))).toThrowError(
      /winRate must be a percentage from 0 to 100/,
    );
    expect(buildWith(heroesWith({ ...READY_SPECIALIST_HERO, flex: { ...bucket, matchesBand: '53' } }))).toThrowError(
      /matchesBand must be 50\+, 100\+, 250\+ or 500\+/,
    );
  });

  it('refuses a status that disagrees with the heroes', () => {
    expect(buildWith(heroSpecialistsData({ status: 'not-enough-data' }))).toThrowError(/status must be ready if and only if a hero is ready/);
    expect(buildWith(heroSpecialistsData({ status: 'ready', heroes: [THIN_SPECIALIST_HERO] }))).toThrowError(
      /status must be ready if and only if a hero is ready/,
    );
    expect(buildWith(heroSpecialistsData({ status: 'busy' }))).toThrowError(/status must be ready or not-enough-data/);
  });

  it('refuses a minimum below the site\'s own rule, so a lowered answer cannot publish a thin bucket', () => {
    expect(buildWith(heroSpecialistsData({ minimumMatches: 10 }))).toThrowError(/minimumMatches must be a whole number of at least 50/);
    expect(buildWith(heroSpecialistsData({ minimumPlayers: 1 }))).toThrowError(/minimumPlayers must be a whole number of at least 2/);
    expect(buildWith(heroSpecialistsData({ minimumPlayers: '2' }))).toThrowError(/minimumPlayers must be a whole number of at least 2/);
  });

  it('refuses a key outside the allow-list, in the file, the definition, the season, a hero and a bucket', () => {
    expect(buildWith(heroSpecialistsData({ note: 'x' }))).toThrowError(/the file has a key outside the allow-list: note/);
    expect(buildWith(heroSpecialistsData({ definition: { ...DEFINITION, extra: 1 } }))).toThrowError(/definition has a key outside the allow-list: extra/);
    expect(buildWith(heroSpecialistsData({ season: { id: 21, label: 'Season 10.5', startsAt: 'x' } }))).toThrowError(/season has a key outside the allow-list: startsAt/);
    expect(buildWith(heroesWith({ ...READY_SPECIALIST_HERO, matches: 9 }))).toThrowError(/hero 1039 has a key outside the allow-list: matches/);
  });

  it('refuses a key that names a player, an uid or a count of people', () => {
    expect(buildWith(heroSpecialistsData({ playerCount: 3 }))).toThrowError(/playerCount/);
    expect(buildWith(heroSpecialistsData({ players: 3 }))).toThrowError(/players/);
    expect(buildWith(heroesWith({ ...READY_SPECIALIST_HERO, uid: 'a' }))).toThrowError(/uid/);
  });

  it('refuses a value that looks like a credential', () => {
    expect(buildWith(heroSpecialistsData({ season: { id: 21, label: 'sb_secret_abc' } }))).toThrowError(
      /hero-specialists\.season\.label: value looks like a credential/,
    );
  });

  it('refuses a hero listed twice, a hero id that is not a whole number and a mode other than the blend', () => {
    expect(buildWith(heroesWith(READY_SPECIALIST_HERO, READY_SPECIALIST_HERO))).toThrowError(/hero 1039 is listed more than once/);
    expect(buildWith(heroesWith({ ...THIN_SPECIALIST_HERO, heroId: 'thor' }))).toThrowError(/hero 0 needs a heroId that is a whole number above 0/);
    expect(buildWith(heroSpecialistsData({ mode: 'competitive' }))).toThrowError(/mode must be "all"/);
  });

  it('needs the season, the definition and a current season id', () => {
    expect(buildWith(heroSpecialistsData({ season: { id: 'x' } }))).toThrowError(/season needs an id and a label/);
    expect(buildWith(heroSpecialistsData({ definition: { specialistMinShare: 0.5 } }))).toThrowError(/definition needs the five rule values/);
    expect(buildWith(heroSpecialistsData({ currentSeasonId: 'x' }))).toThrowError(/currentSeasonId must be a whole number/);
    expect(buildWith(heroSpecialistsData({ inPlaceOfSeasonId: 20 }))).toThrowError(/inPlaceOfSeasonId must be the currentSeasonId/);
    expect(buildWith(heroSpecialistsData({ inPlaceOfSeasonId: 21 }))).not.toThrow();
  });

  it('refuses a file that is not the community\'s', () => {
    expect(buildWith(heroSpecialistsData({ provenance: 'elsewhere' }))).toThrowError(/provenance must be/);
  });
});

describe('assembleHeroSpecialists', () => {
  const answer = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
    status: 'ready',
    definition: DEFINITION,
    minimumMatches: 50,
    minimumPlayers: 2,
    halfSeason: { id: 10.5, label: 'Season 10.5', startsAt: '2026-10-09T09:00:00Z', endsAt: null },
    inPlaceOf: null,
    heroes: [
      { hero: 'thor', status: 'ready', specialist: READY_SPECIALIST_HERO['specialist'], flex: READY_SPECIALIST_HERO['flex'] },
      { hero: 'hulk', status: 'not-enough-data' },
    ],
    ...overrides,
  });
  const gameIds = [thorEntry, { id: 'hulk', gameId: 1011 }];

  it('folds the answer into the dataset: hero ids as game ids in order, the half-season as a season id', () => {
    expect(assembleHeroSpecialists(answer(), gameIds)).toEqual(heroSpecialistsData());
  });

  it('names the current half-season being replaced when the previous one is shown', () => {
    const data = assembleHeroSpecialists(
      answer({ halfSeason: { id: 10, label: 'Season 10' }, inPlaceOf: { id: 10.5, label: 'Season 10.5' } }),
      gameIds,
    );

    expect(data).toEqual(heroSpecialistsData({ currentSeasonId: 21, season: { id: 20, label: 'Season 10' }, inPlaceOfSeasonId: 21 }));
  });

  it('takes only the named fields, so nothing else in the answer reaches the file', () => {
    const data = assembleHeroSpecialists(
      answer({
        note: 'x',
        heroes: [
          { hero: 'thor', status: 'ready', matches: 53, uid: 'a', specialist: { ...(READY_SPECIALIST_HERO['specialist'] as object), matches: 53 }, flex: READY_SPECIALIST_HERO['flex'] },
        ],
      }),
      gameIds,
    );

    expect(data).toEqual(heroSpecialistsData({ heroes: [READY_SPECIALIST_HERO] }));
  });

  it('leaves a hero with no game id out, with a warning', () => {
    const warnings: string[] = [];
    const data = assembleHeroSpecialists(answer(), [thorEntry], (warning) => warnings.push(warning));

    expect(data).toEqual(heroSpecialistsData({ heroes: [READY_SPECIALIST_HERO] }));
    expect(warnings).toEqual(['hulk: no gameId in hero-game-ids.json, so the hero is left out of hero-specialists']);
  });

  it('refuses an answer that is not the shape, or that names no half-season', () => {
    expect(() => assembleHeroSpecialists({ nope: true }, gameIds)).toThrowError(/not the hero-specialists shape/);
    expect(() => assembleHeroSpecialists(answer({ definition: undefined }), gameIds)).toThrowError(/not the hero-specialists shape/);
    expect(() => assembleHeroSpecialists(answer({ minimumPlayers: undefined }), gameIds)).toThrowError(/not the hero-specialists shape/);
    expect(() => assembleHeroSpecialists(answer({ heroes: [{ status: 'ready' }] }), gameIds)).toThrowError(/a hero needs an id/);
    expect(() => assembleHeroSpecialists(answer({ halfSeason: { id: 10.5 } }), gameIds)).toThrowError(/a half-season needs an id and a label/);
    expect(() => assembleHeroSpecialists(answer({ halfSeason: null }), gameIds)).toThrowError(/no half-season yet/);
  });
});

describe('resolveHeroSpecialists', () => {
  const PATH = 'pulse-atlas/v1/hero-specialists.json';
  const gameIds = [thorEntry, { id: 'hulk', gameId: 1011 }];

  async function resolve(read: () => Promise<unknown>, published: PulseAtlasFile[] = []) {
    const warnings: string[] = [];
    const input = await resolveHeroSpecialists({
      read,
      published,
      source: 'live',
      heroGameIds: gameIds,
      warn: (warning) => warnings.push(warning),
    });

    return { input, warnings };
  }

  const liveAnswer = (): Record<string, unknown> => ({
    status: 'ready',
    definition: DEFINITION,
    minimumMatches: 50,
    minimumPlayers: 2,
    halfSeason: { id: 10.5, label: 'Season 10.5' },
    inPlaceOf: null,
    heroes: [
      { hero: 'thor', status: 'ready', specialist: READY_SPECIALIST_HERO['specialist'], flex: READY_SPECIALIST_HERO['flex'] },
      { hero: 'hulk', status: 'not-enough-data' },
    ],
  });

  it('builds the dataset from the live answer, with no warning', async () => {
    const { input, warnings } = await resolve(async () => liveAnswer());

    expect(input).toEqual({ dataset: 'hero-specialists', source: 'live', data: heroSpecialistsData() });
    expect(warnings).toEqual([]);
  });

  it('leaves the dataset out, with a warning, when the endpoint fails and none was ever published', async () => {
    const { input, warnings } = await resolve(() => Promise.reject(new Error('HTTP 404')));

    expect(input).toBeUndefined();
    expect(warnings[0]).toMatch(/hero-specialists could not be built.*HTTP 404.*left out of this publish/);
  });

  it('keeps the last published file when the endpoint fails', async () => {
    const previous = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);
    const { input, warnings } = await resolve(() => Promise.reject(new Error('HTTP 500')), previous);

    expect(input).toEqual({ dataset: 'hero-specialists', source: 'test', data: heroSpecialistsData() });
    expect(warnings[0]).toMatch(/last published file is kept/);
    expect(previous.some((file) => file.path === PATH)).toBeTrue();
  });

  it('takes the fallback when the answer would publish a thin bucket, or an exact count', async () => {
    const thin = await resolve(async () => ({ ...liveAnswer(), minimumMatches: 10 }));
    const exact = await resolve(async () => ({
      ...liveAnswer(),
      heroes: [{ hero: 'thor', status: 'ready', specialist: { ...(READY_SPECIALIST_HERO['specialist'] as object), matchesBand: '53' }, flex: READY_SPECIALIST_HERO['flex'] }],
    }));

    expect(thin.input).toBeUndefined();
    expect(thin.warnings[0]).toMatch(/minimumMatches must be a whole number of at least 50.*left out of this publish/);
    expect(exact.input).toBeUndefined();
    expect(exact.warnings[0]).toMatch(/matchesBand must be/);
  });

  it('is gated by the unsafe-content check before a build, so a fallback can be chosen', async () => {
    const { input, warnings } = await resolve(async () => ({ ...liveAnswer(), halfSeason: { id: 10.5, label: 'sb_secret_abc' } }));

    expect(input).toBeUndefined();
    expect(warnings[0]).toMatch(/value looks like a credential/);
  });
});

describe('assembleTeamLineups', () => {
  const answer = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
    status: 'ready',
    minimumTeams: 50,
    halfSeason: { id: 10.5, label: 'Season 10.5', startsAt: '2026-10-09T09:00:00+00:00', endsAt: null },
    inPlaceOf: null,
    halfSeasons: [],
    mode: 'competitive',
    modes: [{ id: 'competitive', label: 'Competitive', decidedMatches: 56 }],
    classifiedTeams: 110,
    unclassifiedTeams: 2,
    shapes: [
      { ...READY_SHAPE, pickRate: 0.6091, winRate: 0.5522 },
      { ...THIN_SHAPE, pickRate: null, winRate: null },
    ],
    ...overrides,
  });

  it('keeps the counts and drops everything else, turning the half-season into a season id', () => {
    expect(assembleTeamLineups(answer())).toEqual(teamLineupsData({ minimumPlayers: 1 }));
  });

  it('keeps the teams counted so far for a thin shape and drops its rates', () => {
    const data = assembleTeamLineups(answer({ shapes: [READY_SHAPE, { ...COUNTED_THIN_SHAPE, pickRate: null, winRate: null }] }));

    expect(data).toEqual(teamLineupsData({ minimumPlayers: 1, shapes: [READY_SHAPE, COUNTED_THIN_SHAPE] }));
  });

  it('names the current half-season when the previous one stands in for it', () => {
    const data = assembleTeamLineups(
      answer({ halfSeason: { id: 10, label: 'Season 10' }, inPlaceOf: { id: 10.5, label: 'Season 10.5' } }),
    ) as Record<string, unknown>;

    expect(data['currentSeasonId']).toBe(21);
    expect(data['season']).toEqual({ id: 20, label: 'Season 10' });
    expect(data['inPlaceOfSeasonId']).toBe(21);
  });

  it('throws on an answer of another shape, with no mode, or with no half-season', () => {
    expect(() => assembleTeamLineups({ nope: true })).toThrowError(/not the team-lineups shape/);
    expect(() => assembleTeamLineups(answer({ mode: undefined }))).toThrowError(/not the team-lineups shape/);
    expect(() => assembleTeamLineups(answer({ mode: null }))).toThrowError(/not the team-lineups shape/);
    expect(() => assembleTeamLineups(answer({ halfSeason: { id: 10.5 } }))).toThrowError(/a half-season needs an id and a label/);
    expect(() => assembleTeamLineups(answer({ shapes: [{ vanguards: 2 }] }))).toThrowError(/not the team-lineups shape/);
    expect(() => assembleTeamLineups(answer({ halfSeason: null }))).toThrowError(/no half-season yet/);
  });
});

describe('resolveTeamLineups', () => {
  const PATH = 'pulse-atlas/v1/team-lineups.json';

  async function resolve(read: () => Promise<unknown>, published: PulseAtlasFile[] = []) {
    const warnings: string[] = [];
    const input = await resolveTeamLineups({ read, published, source: 'live', warn: (warning) => warnings.push(warning) });

    return { input, warnings };
  }

  const liveAnswer = (): Record<string, unknown> => ({
    status: 'ready',
    minimumTeams: 50,
    halfSeason: { id: 10.5, label: 'Season 10.5' },
    inPlaceOf: null,
    mode: 'competitive',
    classifiedTeams: 110,
    unclassifiedTeams: 2,
    shapes: [READY_SHAPE, COUNTED_THIN_SHAPE],
  });

  it('builds the dataset from the live answer, with no warning', async () => {
    const { input, warnings } = await resolve(async () => liveAnswer());

    expect(input).toEqual({ dataset: 'team-lineups', source: 'live', data: teamLineupsData({ minimumPlayers: 1, shapes: [READY_SHAPE, COUNTED_THIN_SHAPE] }) });
    expect(warnings).toEqual([]);
  });

  it('leaves the dataset out, with a warning, when the endpoint fails and none was ever published', async () => {
    const { input, warnings } = await resolve(() => Promise.reject(new Error('HTTP 404')));

    expect(input).toBeUndefined();
    expect(warnings[0]).toMatch(/team-lineups could not be built.*HTTP 404.*left out of this publish/);
  });

  it('keeps the last published file when the endpoint fails', async () => {
    const previous = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);
    const { input, warnings } = await resolve(() => Promise.reject(new Error('HTTP 500')), previous);

    expect(input).toEqual({ dataset: 'team-lineups', source: 'test', data: teamLineupsData() });
    expect(warnings[0]).toMatch(/last published file is kept/);
    expect(previous.some((file) => file.path === PATH)).toBeTrue();
  });

  it('takes the fallback when the answer names a malformed half-season', async () => {
    const { input, warnings } = await resolve(async () => ({ ...liveAnswer(), halfSeason: { id: 'ten', label: 'Season 10.5' } }));

    expect(input).toBeUndefined();
    expect(warnings[0]).toMatch(/a half-season needs an id and a label.*left out of this publish/);
  });

  it('takes the fallback when the answer would publish wins for a thin shape', async () => {
    const { input, warnings } = await resolve(async () => ({ ...liveAnswer(), shapes: [READY_SHAPE, { ...COUNTED_THIN_SHAPE, wins: 5 }] }));

    expect(input).toBeUndefined();
    expect(warnings[0]).toMatch(/may carry no wins/);
  });
});

describe('resolveCommunityStats', () => {
  const PATH = 'pulse-atlas/v1/community-stats.json';
  const liveAnswer = (): Record<string, unknown> => ({
    minimumMatches: 10,
    halfSeason: { id: 1, label: 'Season 1', startsAt: null, endsAt: null },
    inPlaceOf: null,
    bands: (communityStatsData() as { bands: unknown[] }).bands,
  });
  const failing = (message: string) => () => Promise.reject(new Error(message));
  const publishedFiles = (): PulseAtlasFile[] => buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);

  async function resolve(read: () => Promise<unknown>, previous: PulseAtlasFile[] = []) {
    const warnings: string[] = [];
    const input = await resolveCommunityStats({ read, published: previous, source: 'live', warn: (warning) => warnings.push(warning) });

    return { input, warnings };
  }

  it('builds the dataset from the live answer, with no warning', async () => {
    const { input, warnings } = await resolve(async () => liveAnswer());

    expect(input).toEqual({
      dataset: 'community-stats',
      source: 'live',
      data: jasmine.objectContaining({ minimumPlayers: 1, currentSeasonId: 2, season: { id: 2, label: 'Season 1' } }),
    });
    expect(warnings).toEqual([]);
  });

  it('leaves the dataset out, with a warning, when the endpoint is not there (404) and none was ever published', async () => {
    const { input, warnings } = await resolve(failing('Could not fetch https://x/api/hero-pairs: Error: HTTP 404'));

    expect(input).toBeUndefined();
    expect(warnings.length).toBe(1);
    expect(warnings[0]).toMatch(/HTTP 404.*none was ever published.*left out of this publish/);
  });

  it('reuses the last published file, as it is, when the endpoint fails (500)', async () => {
    const previous = publishedFiles();
    const { input, warnings } = await resolve(failing('Could not fetch https://x/api/hero-pairs: Error: HTTP 500'), previous);

    expect(input).toEqual({ dataset: 'community-stats', source: 'test', data: communityStatsData() });
    expect(warnings[0]).toMatch(/HTTP 500.*last published file is kept/);

    const rebuilt = buildPulseAtlas(
      [...validInputs().filter((candidate) => candidate.dataset !== 'community-stats'), input as PulseAtlasInput],
      '2026-10-27T00:00:00.000Z',
      fakeSha256,
      previous,
    );

    expect(rebuilt.find((file) => file.path === PATH)).toEqual(previous.find((file) => file.path === PATH));
  });

  it('reuses the published file when the answer names no half-season or is not the hero-pairs shape', async () => {
    const previous = publishedFiles();
    const noSeason = await resolve(async () => ({ ...liveAnswer(), halfSeason: null, bands: [] }), previous);
    const wrongShape = await resolve(async () => ({ message: 'not found' }), previous);

    expect(noSeason.input?.source).toBe('test');
    expect(wrongShape.input?.source).toBe('test');
  });

  it('reuses the published file when the live answer fails the gate, such as a pair below the minimum', async () => {
    const thin = {
      ...liveAnswer(),
      bands: [
        {
          key: 'all',
          label: 'All Ranks',
          decidedMatches: 5,
          heroes: [],
          counters: [{ heroId: 1039, enemyHeroId: 1016, matches: 3, appearances: 3, wins: 1 }],
          synergies: [],
        },
      ],
    };

    const { input, warnings } = await resolve(async () => thin, publishedFiles());

    expect(input?.source).toBe('test');
    expect(warnings[0]).toMatch(/below the minimum of 10/);
  });

  it('leaves the dataset out when the published file no longer passes the gate', async () => {
    const stale: PulseAtlasFile = {
      path: PATH,
      content: `${JSON.stringify({ schemaVersion: 1, generatedAt: GENERATED_AT, source: 'test', data: { provenance: 'rivalsmeta' } })}\n`,
    };

    const { input, warnings } = await resolve(failing('HTTP 500'), [stale]);

    expect(input).toBeUndefined();
    expect(warnings[0]).toMatch(/the published file is unusable/);
  });

  it('takes the fallback when the live answer holds a credential-like value, as the build would refuse it', async () => {
    const leaky = { ...liveAnswer(), halfSeason: { id: 1, label: 'Bearer abc123', startsAt: null, endsAt: null } };

    const { input, warnings } = await resolve(async () => leaky, publishedFiles());

    expect(input?.source).toBe('test');
    expect(warnings[0]).toMatch(/credential/);
  });

  it('leaves the dataset out when the published file holds a credential-like value', async () => {
    const data = communityStatsData({ season: { id: 2, label: 'sb_secret_abc' } });
    const unsafe: PulseAtlasFile = {
      path: PATH,
      content: `${JSON.stringify({ schemaVersion: 1, generatedAt: GENERATED_AT, source: 'test', data })}
`,
    };

    const { input, warnings } = await resolve(failing('HTTP 500'), [unsafe]);

    expect(input).toBeUndefined();
    expect(warnings[0]).toMatch(/the published file is unusable/);
  });

  it('publishes, with no warning, a current half-season that has no pair at the minimum yet', async () => {
    const bare = {
      ...liveAnswer(),
      bands: [{ key: 'all', label: 'All Ranks', decidedMatches: 3, heroes: [], counters: [], synergies: [] }],
    };

    const { input, warnings } = await resolve(async () => bare, publishedFiles());

    expect(input?.source).toBe('live');
    expect(warnings).toEqual([]);
  });

  it('never throws, whatever the read does', async () => {
    await expectAsync(resolve(() => Promise.reject('a string'))).toBeResolved();
    await expectAsync(resolve(async () => null)).toBeResolved();
  });
});

describe('the minimums a figure waits on', () => {
  const tierListWith = (snapshot: Record<string, unknown>): PulseAtlasInput[] =>
    withData('tier-list', {
      ...tierList(),
      seasons: [1, 2].map((id) => ({ id, label: `Season ${id}`, ranks: { '99': { tiers: [], matchesCounted: 3, ...snapshot } } })),
    });
  const seasonFile = (inputs: PulseAtlasInput[]): Record<string, unknown> => {
    const file = buildPulseAtlas(inputs, GENERATED_AT, fakeSha256).find((candidate) => candidate.path.endsWith('tier-list/seasons/1.json'));

    return JSON.parse(file?.content ?? '{}').data as Record<string, unknown>;
  };

  it('publishes the minimum matches of a tier-list snapshot beside its below-minimum rows, in the season files and the index', () => {
    const inputs = tierListWith({ minimumMatches: 10, belowMinimum: [{ heroId: LOKI_GAME_ID, matches: 4 }] });
    const files = buildPulseAtlas(inputs, GENERATED_AT, fakeSha256);
    const index = JSON.parse(files.find((file) => file.path.endsWith('/tier-list.json'))?.content ?? '{}').data;
    const season = seasonFile(inputs) as { ranks: Record<string, Record<string, unknown>> };

    expect(season.ranks['99']['minimumMatches']).toBe(10);
    expect(season.ranks['99']['belowMinimum']).toEqual([{ heroId: LOKI_GAME_ID, matches: 4 }]);
    expect(index.seasons[1].ranks['99'].minimumMatches).toBe(10);
  });

  it('refuses a tier-list minimum that is not a whole number above 0', () => {
    expect(() => buildPulseAtlas(tierListWith({ minimumMatches: 0 }), GENERATED_AT, fakeSha256)).toThrowError(/minimumMatches to be a whole number above 0/);
    expect(() => buildPulseAtlas(tierListWith({ minimumMatches: '10' }), GENERATED_AT, fakeSha256)).toThrowError(/minimumMatches to be a whole number above 0/);
  });

  it('publishes the minimum players of community-stats, which the private-key check lets through only under that name', () => {
    const published = (data: unknown) =>
      JSON.parse(
        buildPulseAtlas(withData('community-stats', data), GENERATED_AT, fakeSha256).find((file) => file.path.endsWith('community-stats.json'))?.content ?? '{}',
      ).data;

    expect(published(communityStatsData()).minimumPlayers).toBe(2);

    const counters = [{ heroId: THOR_GAME_ID, enemyHeroId: LOKI_GAME_ID, matches: 1, appearances: 1, wins: 0 }];
    const oneMatch = communityStatsData({ minimumMatches: 1 }, { decidedMatches: 1, heroes: [], counters, synergies: [] });
    const data = assembleCommunityStats({ ...oneMatch, halfSeason: { id: 1, label: 'Season 1' }, inPlaceOf: null });
    expect(published(data)).toEqual(jasmine.objectContaining({
      minimumMatches: 1,
      minimumPlayers: 1,
      bands: [jasmine.objectContaining({ key: 'all', counters })],
    }));
    expect(() => buildPulseAtlas(withData('community-stats', communityStatsData({ minimumPlayers: 0 })), GENERATED_AT, fakeSha256)).toThrowError(
      /minimumPlayers must be a whole number above 0/,
    );
    expect(() => buildPulseAtlas(withData('community-stats', communityStatsData({ players: 2 })), GENERATED_AT, fakeSha256)).toThrowError(/players/);
  });

  it('reports one player for the lineup file', () => {
    const lineups = assembleTeamLineups({
      status: 'not-enough-data',
      minimumTeams: 50,
      halfSeason: { id: 1, label: 'Season 1' },
      inPlaceOf: null,
      mode: 'competitive',
      classifiedTeams: 0,
      unclassifiedTeams: 0,
      shapes: [],
    }) as Record<string, unknown>;

    expect(lineups['minimumPlayers']).toBe(1);
  });
});

describe('the players behind a hero', () => {
  const OLD = { id: 10, label: 'Season 10', startsAt: '2026-09-11T09:00:00Z', endsAt: '2026-10-09T09:00:00Z' };
  const NEW = { id: 10.5, label: 'Season 10.5', startsAt: '2026-10-09T09:00:00Z', endsAt: null };
  const GAME_IDS = [thorEntry, { id: 'loki', gameId: LOKI_GAME_ID }, { id: 'hulk', gameId: 1011 }];
  const placed = {
    hero: 'thor',
    tier: 'S',
    appearances: 30,
    wins: 20,
    winRate: 66.7,
    pickRate: 50,
    shrunkWinRate: 60,
    kda: 3,
    finalHitsAverage: null,
  };
  const answer = (shown: typeof NEW | typeof OLD, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
    status: 'ready',
    minimumMatches: 10,
    minimumPlayers: 2,
    halfSeasons: [OLD, NEW],
    halfSeason: shown,
    inPlaceOf: null,
    matchesCounted: 40,
    tiers: [{ name: 'S', heroes: [placed] }],
    belowMinimum: [
      { hero: 'loki', appearances: 4, players: 1, soleRecorderAppearances: 4 },
      { hero: 'hulk', appearances: 2 },
    ],
    ...extra,
  });
  const exact = [
    { halfSeason: 10, response: answer(OLD) },
    { halfSeason: 10.5, response: answer(NEW) },
  ];
  const publish = (dataset: 'hero-stats' | 'tier-list', data: unknown, path: string) =>
    JSON.parse(
      buildPulseAtlas(withData(dataset, data), GENERATED_AT, fakeSha256).find((file) => file.path.endsWith(path))?.content ?? '{}',
    ).data;

  it('leaves the website-only sole-recorder marker out of both version-one Atlas datasets', () => {
    const tier = assembleCommunityTierList(answer(NEW), exact, GAME_IDS);
    const stats = assembleCommunityHeroStats(answer(NEW), exact, GAME_IDS);
    expect(JSON.stringify(publish('tier-list', tier, 'tier-list.json'))).not.toContain('soleRecorderAppearances');
    expect(JSON.stringify(publish('hero-stats', stats, 'hero-stats.json'))).not.toContain('soleRecorderAppearances');
  });

  describe('in hero-stats.json', () => {
    const assembled = assembleCommunityHeroStats(answer(NEW), exact, GAME_IDS) as {
      minimumPlayers?: number;
      seasons: { heroes: Record<string, unknown>[] }[];
    };
    const cell = (heroId: number) => assembled.seasons[1].heroes.find((hero) => hero['heroId'] === heroId);

    it('states the minimum players and gives a hero below the minimum the players counted so far', () => {
      expect(assembled.minimumPlayers).toBe(2);
      expect(cell(LOKI_GAME_ID)).toEqual(jasmine.objectContaining({ enoughData: false, appearances: 4, players: 1 }));
    });

    it('flags a hero with enough matches but too few players as not enough data, with both counts, and passes the gate', () => {
      const heldBack = (shown: typeof NEW | typeof OLD) =>
        answer(shown, { belowMinimum: [{ hero: 'loki', appearances: 12, players: 1 }] });
      const held = assembleCommunityHeroStats(
        heldBack(NEW),
        [
          { halfSeason: 10, response: heldBack(OLD) },
          { halfSeason: 10.5, response: heldBack(NEW) },
        ],
        GAME_IDS,
      ) as { seasons: { heroes: Record<string, unknown>[] }[] };
      const loki = held.seasons[1].heroes.find((hero) => hero['heroId'] === LOKI_GAME_ID);

      expect(loki).toEqual(jasmine.objectContaining({ enoughData: false, appearances: 12, players: 1, winRate: null }));
      expect(() => publish('hero-stats', held, 'hero-stats.json')).not.toThrow();
    });

    it('leaves the count off a hero the database could not count, a hero with enough data, and an older answer', () => {
      expect(cell(1011)?.['enoughData']).toBe(false);
      expect('players' in (cell(1011) ?? {})).toBeFalse();
      expect('players' in (cell(THOR_GAME_ID) ?? {})).toBeFalse();

      const withoutCounts = (shown: typeof NEW | typeof OLD) =>
        answer(shown, { minimumPlayers: undefined, belowMinimum: [{ hero: 'loki', appearances: 4 }] });
      const older = assembleCommunityHeroStats(
        withoutCounts(NEW),
        [
          { halfSeason: 10, response: withoutCounts(OLD) },
          { halfSeason: 10.5, response: withoutCounts(NEW) },
        ],
        GAME_IDS,
      );

      expect(JSON.stringify(older)).not.toMatch(/players/i);
    });

    it('publishes both, counts only, through the gate', () => {
      const data = publish('hero-stats', assembled, 'hero-stats.json');

      expect(Object.keys(data)).toEqual(['provenance', 'minimumMatches', 'minimumPlayers', 'currentSeasonId', 'seasons']);
      expect(data.minimumPlayers).toBe(2);
      expect(data.seasons[1].heroes.find((hero: Record<string, unknown>) => hero['heroId'] === LOKI_GAME_ID).players).toBe(1);
    });

    it('allows counts on placed and held-back heroes while rejecting invalid counts', () => {
      const table = (cellChange: Record<string, unknown>, tableChange: Record<string, unknown> = {}, below = true) => {
        const base = heroStatsTable();
        const [season] = base['seasons'] as { heroes: Record<string, unknown>[] }[];
        season.heroes = [below ? { ...BELOW_MINIMUM_CELL, ...cellChange } : { ...season.heroes[0], ...cellChange }];

        return { ...base, ...tableChange };
      };
      const build = (data: unknown) => () => buildPulseAtlas(withData('hero-stats', data), GENERATED_AT, fakeSha256);

      expect(build(table({ players: 1 }, { minimumPlayers: 2 }))).not.toThrow();
      expect(build(table({ players: -1 }))).toThrowError(/players/);
      expect(build(table({ players: 1.5 }))).toThrowError(/players/);
      expect(build(table({ players: 'Anthony' }))).toThrowError(/players/);
      expect(build(table({ players: { name: 'Anthony' } }))).toThrowError(/players/);
      expect(build(table({ players: 1 }, { minimumPlayers: 1 }, false))).not.toThrow();
      expect(build(table({ players: 0 }, {}, false))).toThrowError(/players to be a whole number of 1 or more/);
      expect(build(table({}, { minimumPlayers: 0 }))).toThrowError(/minimumPlayers must be a whole number above 0/);
    });
  });

  describe('in the tier list', () => {
    const assembled = assembleCommunityTierList(answer(NEW), exact, GAME_IDS) as {
      seasons: { ranks: Record<string, Record<string, unknown>> }[];
    };

    it('puts the minimum players on the snapshot and the players counted so far on each below-minimum row', () => {
      const snapshot = assembled.seasons[1].ranks['99'];

      expect(snapshot['minimumPlayers']).toBe(2);
      expect(snapshot['belowMinimum']).toEqual([
        { heroId: LOKI_GAME_ID, matches: 4, players: 1 },
        { heroId: 1011, matches: 2 },
      ]);
    });

    it('publishes both in the index and the season files, and still places a hero by matches alone', () => {
      const files = buildPulseAtlas(withData('tier-list', assembled), GENERATED_AT, fakeSha256);
      const season = JSON.parse(files.find((file) => file.path.endsWith('tier-list/seasons/21.json'))?.content ?? '{}').data;
      const index = JSON.parse(files.find((file) => file.path.endsWith('/tier-list.json'))?.content ?? '{}').data;

      expect(season.ranks['99'].minimumPlayers).toBe(2);
      expect(season.ranks['99'].belowMinimum).toEqual([
        { heroId: LOKI_GAME_ID, matches: 4, players: 1 },
        { heroId: 1011, matches: 2 },
      ]);
      expect(index.seasons[1].ranks['99'].minimumPlayers).toBe(2);
      expect(season.ranks['99'].tiers[0].heroes).toEqual([
        { heroId: THOR_GAME_ID, winRate: 66.7, shrunkWinRate: 60, pickRate: 50, matches: 30, wins: 20 },
      ]);
    });

    it('refuses a minimum that is not a whole number above 0 and a count that is not a whole number', () => {
      const withSnapshot = (snapshot: Record<string, unknown>) =>
        withData('tier-list', {
          ...tierList(),
          seasons: [1, 2].map((id) => ({ id, label: `Season ${id}`, ranks: { '99': { tiers: [], matchesCounted: 3, ...snapshot } } })),
        });
      const build = (snapshot: Record<string, unknown>) => () => buildPulseAtlas(withSnapshot(snapshot), GENERATED_AT, fakeSha256);

      expect(build({ minimumPlayers: 2, belowMinimum: [{ heroId: LOKI_GAME_ID, matches: 4, players: 0 }] })).not.toThrow();
      expect(build({ minimumPlayers: 0 })).toThrowError(/minimumPlayers/);
      expect(build({ belowMinimum: [{ heroId: LOKI_GAME_ID, matches: 4, players: -1 }] })).toThrowError(/players/);
      expect(build({ belowMinimum: [{ heroId: LOKI_GAME_ID, matches: 4, players: 'Anthony' }] })).toThrowError(/players/);
    });
  });

  it('is refused in every other file: only hero stats and the tier list may carry a players key', () => {
    expect(() => buildPulseAtlas(withData('community-stats', communityStatsData({ players: 2 })), GENERATED_AT, fakeSha256)).toThrowError(/players/);
    expect(() => buildPulseAtlas(withData('hero-scores', { ...heroScoresData(), players: 2 }), GENERATED_AT, fakeSha256)).toThrowError(/players/);
  });
});

describe('optional Team-Up membership publication', () => {
  const path = 'pulse-atlas/v1/team-up-membership.json';
  const manifestPath = 'pulse-atlas/v1/manifest.json';

  function inputs(): PulseAtlasInput[] {
    const members = curatedHeroGameIds.filter(({ id }) => ['jubilee', 'cloak-and-dagger', 'the-hood'].includes(id));
    return [
      ...validInputs().map((input) => {
        if (input.dataset === 'heroes') {
          return { ...input, data: [{ id: 'thor', name: 'Thor' }, ...members.map(({ id }) => ({ id, name: id }))] };
        }
        return input.dataset === 'hero-game-ids' ? { ...input, data: [thorEntry, ...members] } : input;
      }),
      { dataset: 'team-up-membership', source: 'review', data: curatedTeamUpMembership },
    ];
  }

  it('adds the optional file and authenticates its exact hash and bytes', () => {
    const files = buildPulseAtlas(inputs(), GENERATED_AT, fakeSha256);
    const file = files.find((entry) => entry.path === path)!;
    const manifest = parseManifest(files.find((entry) => entry.path === manifestPath)!.content);
    expect(manifest.files.find((entry) => entry.path === path)).toEqual({
      dataset: 'team-up-membership', path, sha256: fakeSha256(file.content), bytes: new TextEncoder().encode(file.content).length,
    });
    expect(JSON.parse(file.content).data).toEqual(curatedTeamUpMembership);
    expect(() => verifyPulseAtlas(files, fakeSha256)).not.toThrow();
    const without = buildPulseAtlas(validInputs(), GENERATED_AT, fakeSha256);
    expect(without.some((entry) => entry.path === path)).toBeFalse();
    expect(() => verifyPulseAtlas(without, fakeSha256)).not.toThrow();
  });

  it('retains published relationship IDs and evidence when a registry is revised', () => {
    const previous = buildPulseAtlas(inputs(), GENERATED_AT, fakeSha256);
    const next = inputs().map((input) => input.dataset === 'team-up-membership'
      ? { ...input, data: { schemaVersion: 1, relationships: [] } }
      : input);
    expect(() => buildPulseAtlas(next, GENERATED_AT, fakeSha256, previous))
      .toThrowError(/retain published evidence.*revision 1/);
  });

  it('refuses an ID that is mapped but absent from the published roster', () => {
    const next = inputs().map((input) => input.dataset === 'heroes'
      ? { ...input, data: (input.data as { id: string }[]).filter(({ id }) => id !== 'the-hood') }
      : input);
    expect(() => buildPulseAtlas(next, GENERATED_AT, fakeSha256)).toThrowError(/team-up-membership: .*unknown/);
  });
});
