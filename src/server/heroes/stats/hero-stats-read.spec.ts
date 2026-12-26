import type { HeroStats } from '../../../contracts/hero-stats.model.ts';
import type { RoleStats } from '../../../contracts/role-stats.model';
import {
  fetchHeroStatsSource,
  getHeroStats,
  getRoleStats,
  halfSeasonFromQuery,
  heroStatsQueryFrom,
  parseHeroStatsSource,
} from './hero-stats-read';

const ENV = { SUPABASE_URL: 'https://example.supabase.co/', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test-only' };

/** What `read_hero_stats()` answers, with extra keys that no allow-list should let through. */
function functionAnswer(): Record<string, unknown> {
  const line = (heroId: number, lines: number, wins: number) => ({
    half_season: 10.5,
    play_mode_id: 1,
    hero_id: heroId,
    decided_lines: lines,
    wins,
    kills_sum: 100,
    kills_n: lines,
    deaths_sum: 50,
    deaths_n: lines,
    assists_sum: 50,
    assists_n: lines,
    final_hits_sum: 0,
    final_hits_n: 0,
    uid: 'secret-uid',
    name: 'a player',
    fingerprint: 'abc',
  });

  return {
    half_seasons: [{ half_season: 10.5, starts_at: '2026-10-09T09:00:00Z', secret: 'x' }],
    totals: [{ half_season: 10.5, play_mode_id: 1, decided_matches: 12, matches: 99 }],
    heroes: [line(1011, 12, 9), line(1022, 12, 3), line(0, 5, 2)],
  };
}

function answering(body: unknown, status = 200): typeof fetch {
  return async () => new Response(JSON.stringify(body), { status });
}

function keysOf(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(keysOf);
  }

  return typeof value === 'object' && value !== null
    ? Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)])
    : [];
}

const ALLOWED_KEYS = new Set([
  'status',
  'minimumMatches',
  'minimumPlayers',
  'players',
  'soleRecorderAppearances',
  'halfSeasons',
  'halfSeason',
  'inPlaceOf',
  'mode',
  'modes',
  'decidedMatches',
  'matchesCounted',
  'tiers',
  'belowMinimum',
  'id',
  'label',
  'startsAt',
  'endsAt',
  'name',
  'heroes',
  'hero',
  'appearances',
  'wins',
  'winRate',
  'pickRate',
  'shrunkWinRate',
  'tier',
  'kda',
  'finalHitsAverage',
]);

const NO_ROLES: ReadonlyMap<string, string> = new Map();

describe('getHeroStats', () => {
  const options = { env: ENV, now: () => new Date('2026-10-30T12:00:00Z'), loadHeroRoles: async () => NO_ROLES };

  it('returns only allow-listed keys, whatever else the database function sends', async () => {
    const stats = await getHeroStats({ ...options, fetch: answering(functionAnswer()) });

    expect([...new Set(keysOf(stats))].filter((key) => !ALLOWED_KEYS.has(key))).toEqual([]);
    expect(JSON.stringify(stats)).not.toMatch(/secret|uid|fingerprint|a player/);
  });

  it('publishes a single decided appearance and uploader without revealing recorder identity', async () => {
    const answer = functionAnswer();
    const raw = answer['heroes'] as Record<string, unknown>[];
    const scoped = {
      ...answer,
      totals: [{ half_season: 10.5, play_mode_id: 1, decided_matches: 1 }],
      heroes: [{
        ...raw[0], decided_lines: 1, wins: 1, recorders: 1, blended_recorders: 1, recorded_by: 'private-recorder',
      }],
    };
    const stats = await getHeroStats({
      ...options, halfSeason: 10.5, mode: 'competitive', fetch: answering(scoped),
    });
    expect(stats.status).toBe('ready');
    expect(stats.inPlaceOf).toBeNull();
    expect(stats.belowMinimum).toEqual([]);
    expect(stats.matchesCounted).toBe(1);
    expect(stats.tiers[0].heroes[0]).toEqual(jasmine.objectContaining({
      hero: 'hulk', appearances: 1, players: 1, winRate: 100,
    }));
    expect([...new Set(keysOf(stats))].filter((key) => !ALLOWED_KEYS.has(key))).toEqual([]);
    expect(JSON.stringify(stats)).not.toMatch(/private-recorder|recorded_by|secret-uid|fingerprint/);
    expect(JSON.stringify(stats.tiers)).not.toContain('soleRecorderAppearances');
  });

  it('keeps an uploader from a match without a result out of the decided appearance total', async () => {
    const answer = functionAnswer();
    const [hero] = answer['heroes'] as Record<string, unknown>[];
    const stats = await getHeroStats({
      ...options,
      fetch: answering({
        ...answer,
        totals: [{ half_season: 10.5, play_mode_id: 1, matches: 2, decided_matches: 1 }],
        heroes: [{ ...hero, matches: 2, decided_lines: 1, wins: 1, recorders: 2, blended_recorders: 2 }],
      }),
    });

    expect(stats.matchesCounted).toBe(1);
    expect(stats.tiers[0].heroes[0]).toEqual(jasmine.objectContaining({
      appearances: 1, players: 2, winRate: 100, pickRate: 100,
    }));
  });

  it('derives the numbers and leaves out the unmapped hero id 0 with a warning, never an error', async () => {
    const warn = spyOn(console, 'warn');

    const stats: HeroStats = await getHeroStats({ ...options, fetch: answering(functionAnswer()) });

    expect(stats.status).toBe('ready');
    expect(stats.tiers.flatMap((tier) => tier.heroes).map((hero) => hero.hero)).toEqual(['hulk', 'captain-america']);
    expect(warn).toHaveBeenCalledWith(jasmine.stringMatching(/ids with no hero mapping: 0$/));
  });
});

describe('getHeroStats roles', () => {
  const now = () => new Date('2026-10-30T12:00:00Z');

  it('reads the roles of the heroes, to estimate the average of each role', async () => {
    const loadHeroRoles = jasmine.createSpy('loadHeroRoles').and.resolveTo(NO_ROLES);

    await getHeroStats({ env: ENV, now, loadHeroRoles, fetch: answering(functionAnswer()) });

    expect(loadHeroRoles).toHaveBeenCalledTimes(1);
  });

  it('reads no roles while there is nothing to place', async () => {
    const loadHeroRoles = jasmine.createSpy('loadHeroRoles').and.resolveTo(NO_ROLES);
    spyOn(console, 'warn');

    await getHeroStats({ env: ENV, now, loadHeroRoles, fetch: answering({ code: 'PGRST202' }, 404) });

    expect(loadHeroRoles).not.toHaveBeenCalled();
  });
});

describe('getHeroStats while the read function is not in the database', () => {
  const options = { env: ENV, now: () => new Date('2026-10-30T12:00:00Z'), loadHeroRoles: async () => NO_ROLES };

  beforeEach(() => spyOn(console, 'warn'));

  for (const [status, code] of [
    [404, 'PGRST202'],
    [400, '42883'],
    [400, '42P01'],
  ] as const) {
    it(`is the empty state, not an error (${status} ${code})`, async () => {
      const stats = await getHeroStats({ ...options, fetch: answering({ code }, status) });

      expect(stats.status).toBe('not-enough-data');
      expect(stats.tiers).toEqual([]);
      expect(stats.halfSeason).toBeNull();
      expect(console.warn).toHaveBeenCalledWith(jasmine.stringMatching(/read_hero_stats is not in the database/));
    });
  }

  it('still fails on a refused call', async () => {
    await expectAsync(getHeroStats({ ...options, fetch: answering({ code: '42501' }, 401) })).toBeRejectedWithError(
      'read_hero_stats answered 401',
    );
  });
});

describe('getHeroStats for one half-season', () => {
  const options = { env: ENV, now: () => new Date('2026-10-30T12:00:00Z'), loadHeroRoles: async () => NO_ROLES };

  it('answers for exactly the half-season asked for', async () => {
    const stats = await getHeroStats({ ...options, halfSeason: 10.5, fetch: answering(functionAnswer()) });

    expect(stats.halfSeason?.id).toBe(10.5);
    expect(stats.matchesCounted).toBe(12);
  });
});

describe('getHeroStats for one mode', () => {
  const options = { env: ENV, now: () => new Date('2026-10-30T12:00:00Z'), loadHeroRoles: async () => NO_ROLES };

  it('answers for the mode asked for, and for the blend when none is', async () => {
    const answer = functionAnswer();
    answer['totals'] = [
      { half_season: 10.5, play_mode_id: 1, decided_matches: 12 },
      { half_season: 10.5, play_mode_id: 2, decided_matches: 7 },
    ];

    const blend = await getHeroStats({ ...options, fetch: answering(answer) });
    const arcade = await getHeroStats({ ...options, mode: 'arcade', fetch: answering(answer) });

    expect(blend.mode).toBe('all');
    expect(blend.matchesCounted).toBe(12);
    expect(arcade.mode).toBe('arcade');
    expect(arcade.matchesCounted).toBe(7);
    expect(arcade.modes?.map((mode) => [mode.id, mode.decidedMatches])).toEqual([
      ['all', 12],
      ['quick-match', 0],
      ['competitive', 12],
      ['arcade', 7],
      ['practice', 0],
    ]);
  });
});

describe('heroStatsQueryFrom', () => {
  it('reads both parameters from whatever query source the route has', () => {
    const query = new Map([
      ['halfSeason', '10'],
      ['mode', 'practice'],
    ]);

    expect(heroStatsQueryFrom((name) => query.get(name))).toEqual({ halfSeason: 10, mode: 'practice' });
  });

  it('leaves both unset when the query has neither', () => {
    expect(heroStatsQueryFrom(() => undefined)).toEqual({ halfSeason: undefined, mode: undefined });
  });
});

describe('halfSeasonFromQuery', () => {
  it('reads a half-season number, and nothing when the query has none', () => {
    expect(halfSeasonFromQuery('10.5')).toBe(10.5);
    expect(halfSeasonFromQuery(undefined)).toBeUndefined();
    expect(halfSeasonFromQuery('')).toBeUndefined();
  });

  it('turns text into a half-season no one has, so a typo never reads as the current one', () => {
    expect(halfSeasonFromQuery('latest')).toBeNaN();
  });
});

describe('fetchHeroStatsSource', () => {
  it('posts to the read function with the publishable key', async () => {
    let seen: { url: string; init?: RequestInit } | undefined;
    const fetcher: typeof fetch = async (input, init) => {
      seen = { url: String(input), init };

      return new Response(JSON.stringify({ half_seasons: [], totals: [], heroes: [] }));
    };

    await fetchHeroStatsSource(ENV, fetcher);

    expect(seen?.url).toBe('https://example.supabase.co/rest/v1/rpc/read_hero_stats');
    expect(seen?.init?.method).toBe('POST');
    expect((seen?.init?.headers as Record<string, string>)['apikey']).toBe(ENV.SUPABASE_PUBLISHABLE_KEY);
  });

  it('names every missing variable and never a key value', async () => {
    await expectAsync(fetchHeroStatsSource({}, answering({}))).toBeRejectedWithError(
      'Hero stats are not configured. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.',
    );
    await expectAsync(fetchHeroStatsSource({ SUPABASE_URL: ENV.SUPABASE_URL }, answering({}))).toBeRejectedWithError(
      'Hero stats are not configured. Set SUPABASE_PUBLISHABLE_KEY.',
    );
  });

  it('fails on a refused call without echoing the key', async () => {
    await expectAsync(fetchHeroStatsSource(ENV, answering({ message: 'denied' }, 401))).toBeRejectedWithError(
      'read_hero_stats answered 401',
    );
  });

  it('names the function when the answer is not an object', () => {
    expect(() => parseHeroStatsSource([])).toThrowError('read_hero_stats did not return an object');
  });

  it('rejects an answer that is not the expected shape', async () => {
    await expectAsync(fetchHeroStatsSource(ENV, answering([]))).toBeRejected();
    await expectAsync(
      fetchHeroStatsSource(ENV, answering({ half_seasons: [], totals: [], heroes: [{ hero_id: 'x' }] })),
    ).toBeRejected();
  });
});

describe('parseHeroStatsSource', () => {
  it('keeps the known fields and nothing else', () => {
    const source = parseHeroStatsSource(functionAnswer());

    expect(Object.keys(source.heroes[0]).sort()).toEqual([
      'assistsN',
      'assistsSum',
      'blendedRecorders',
      'deathsN',
      'deathsSum',
      'decidedLines',
      'finalHitsN',
      'finalHitsSum',
      'gameHeroId',
      'halfSeason',
      'killsN',
      'killsSum',
      'playModeId',
      'recorders',
      'wins',
    ]);
    expect(Object.keys(source.totals[0]).sort()).toEqual(['decidedMatches', 'halfSeason', 'playModeId']);
    expect(Object.keys(source.halfSeasons[0]).sort()).toEqual(['halfSeason', 'startsAt']);
  });

  it('reads the recorder count, and a null or missing count as not counted', () => {
    const answer = functionAnswer();
    const [counted, uncounted, missing] = (answer['heroes'] as Record<string, unknown>[]).map((row) => ({ ...row }));
    counted['recorders'] = 3;
    uncounted['recorders'] = null;
    delete missing['recorders'];
    answer['heroes'] = [counted, uncounted, missing];

    expect(parseHeroStatsSource(answer).heroes.map((row) => row.recorders)).toEqual([3, null, null]);
  });

  it('reads the blended recorder count, and a null or missing count as not counted', () => {
    const answer = functionAnswer();
    const [counted, uncounted, missing] = (answer['heroes'] as Record<string, unknown>[]).map((row) => ({ ...row }));
    counted['blended_recorders'] = 2;
    uncounted['blended_recorders'] = null;
    delete missing['blended_recorders'];
    answer['heroes'] = [counted, uncounted, missing];

    expect(parseHeroStatsSource(answer).heroes.map((row) => row.blendedRecorders)).toEqual([2, null, null]);
  });

  it('rejects a blended recorder count that is not a number', () => {
    const answer = functionAnswer();
    answer['heroes'] = [{ ...(answer['heroes'] as Record<string, unknown>[])[0], blended_recorders: 'two' }];

    expect(() => parseHeroStatsSource(answer)).toThrowError(/blended_recorders is not a number or null/);
  });

  it('rejects a recorder count that is not a number', () => {
    const answer = functionAnswer();
    answer['heroes'] = [{ ...(answer['heroes'] as Record<string, unknown>[])[0], recorders: 'two' }];

    expect(() => parseHeroStatsSource(answer)).toThrowError(/recorders is not a number or null/);
  });
});

describe('getRoleStats', () => {
  const ROLE_BY_SLUG = new Map([
    ['hulk', 'Vanguard'],
    ['captain-america', 'Vanguard'],
  ]);
  const options = {
    env: ENV,
    now: () => new Date('2026-10-30T12:00:00Z'),
    loadHeroRoles: async () => ROLE_BY_SLUG,
  };
  const ALLOWED_ROLE_KEYS = new Set([
    'status',
    'minimumLines',
    'halfSeasons',
    'halfSeason',
    'inPlaceOf',
    'modes',
    'id',
    'label',
    'startsAt',
    'endsAt',
    'roles',
    'role',
    'appearances',
    'winRate',
    'killsAverage',
    'deathsAverage',
    'assistsAverage',
    'kda',
    'finalHitsAverage',
  ]);

  beforeEach(() => spyOn(console, 'warn'));

  it('returns only allow-listed keys, whatever else the database function sends', async () => {
    const stats = await getRoleStats({ ...options, fetch: answering(functionAnswer()) });

    expect([...new Set(keysOf(stats))].filter((key) => !ALLOWED_ROLE_KEYS.has(key))).toEqual([]);
    expect(JSON.stringify(stats)).not.toMatch(/secret|uid|fingerprint|a player|hulk|captain/);
  });

  it('pools the heroes of a role from the aggregates and leaves out the unmapped hero id 0 with a warning', async () => {
    const warn = console.warn as jasmine.Spy;

    const stats: RoleStats = await getRoleStats({ ...options, fetch: answering(functionAnswer()) });
    const vanguard = stats.modes[0].roles[0];

    expect(vanguard.role).toBe('Vanguard');
    expect(vanguard.appearances).toBe(24);
    expect(vanguard.status).toBe('ready');
    expect(vanguard.winRate).toBe(50);
    expect(warn).toHaveBeenCalledWith(jasmine.stringMatching(/ids with no role: 0$/));
  });

  it('answers for exactly the half-season asked for', async () => {
    const stats = await getRoleStats({ ...options, halfSeason: 10.5, fetch: answering(functionAnswer()) });

    expect(stats.halfSeason?.id).toBe(10.5);
  });

  it('does not read the hero roles when there are no counts to split', async () => {
    const loadHeroRoles = jasmine.createSpy('loadHeroRoles').and.resolveTo(ROLE_BY_SLUG);

    const stats = await getRoleStats({
      ...options,
      loadHeroRoles,
      fetch: answering({ half_seasons: [], totals: [], heroes: [] }),
    });

    expect(stats.status).toBe('not-enough-data');
    expect(loadHeroRoles).not.toHaveBeenCalled();
  });

  for (const [status, code] of [
    [404, 'PGRST202'],
    [404, undefined],
    [400, '42883'],
    [400, '42P01'],
  ] as const) {
    it(`is the empty state with HTTP 200, not an error, while the function is not deployed (${status} ${code ?? 'no code'})`, async () => {
      const warn = console.warn as jasmine.Spy;

      const stats = await getRoleStats({ ...options, fetch: answering(code ? { code } : {}, status) });

      expect(stats.status).toBe('not-enough-data');
      expect(stats.halfSeason).toBeNull();
      expect(stats.modes.length).toBe(5);
      expect(warn).toHaveBeenCalledWith(jasmine.stringMatching(/read_hero_stats is not in the database/));
    });
  }

  it('treats an error body that is not JSON as a status only', async () => {
    const fetcher: typeof fetch = async () => new Response('Not Found', { status: 404 });

    expect((await getRoleStats({ ...options, fetch: fetcher })).status).toBe('not-enough-data');
    await expectAsync(
      getRoleStats({ ...options, fetch: async () => new Response('oops', { status: 503 }) }),
    ).toBeRejectedWithError('read_hero_stats answered 503');
  });

  it('still fails on a refused call or a missing configuration', async () => {
    await expectAsync(getRoleStats({ ...options, fetch: answering({ code: '42501' }, 401) })).toBeRejectedWithError(
      'read_hero_stats answered 401',
    );
    await expectAsync(getRoleStats({ ...options, env: {}, fetch: answering({}) })).toBeRejected();
  });
});
