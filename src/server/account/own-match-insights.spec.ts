import { PLAY_MODE_IDS } from '../../contracts/play-modes';
import { deriveOwnDashboard, type OwnDashboardLine } from './own-dashboard';
import { deriveOwnMatchInsights } from './own-match-insights';

const start = Date.parse('2026-12-01T10:00:00Z');

function line(minutes: number, isWin: boolean | null, overrides: Partial<OwnDashboardLine> = {}): OwnDashboardLine {
  return {
    playedAt: new Date(start + minutes * 60_000).toISOString(),
    heroId: 1011,
    kills: null,
    deaths: null,
    assists: null,
    finalHits: null,
    isWin,
    playModeId: PLAY_MODE_IDS.quickMatch,
    mapName: null,
    figures: [],
    ...overrides,
  };
}

describe('deriveOwnMatchInsights', () => {
  it('counts verified lengths in eligible modes and excludes unknown results only from the win rate', () => {
    const rows = [
      line(0, true, { durationBand: 0 }), line(10, false, { durationBand: 1 }),
      line(20, true, { durationBand: 1, playModeId: PLAY_MODE_IDS.competitive }),
      line(30, null, { durationBand: 1 }), line(40, null, { durationBand: 3 }),
      line(50, true), line(60, true, { durationBand: 2, playModeId: PLAY_MODE_IDS.arcade }),
    ];
    const result = deriveOwnMatchInsights(rows);
    expect(result.matches).toBe(6);
    expect(result.durationBuckets).toEqual([
      { matches: 1, wins: 1, losses: 0, winRate: 1 },
      { matches: 3, wins: 1, losses: 1, winRate: 0.5 },
      { matches: 0, wins: 0, losses: 0, winRate: null },
      { matches: 1, wins: 0, losses: 0, winRate: null },
    ]);
    expect(JSON.stringify(deriveOwnDashboard(rows))).not.toContain('durationBand');
  });

  it('uses the previous 20 decided matches, skips unknown results and other modes, and rolls one game at a time', () => {
    const games = Array.from({ length: 20 }, (_, index) => line(index * 10, index % 2 === 0));
    const unknown = line(55, null);
    const arcade = line(65, true, { playModeId: PLAY_MODE_IDS.arcade });

    expect(deriveOwnMatchInsights([...games.slice(0, 19), unknown, arcade]).rolling.points).toEqual([]);

    const last = line(200, false);
    const result = deriveOwnMatchInsights([...games, unknown, arcade, last].reverse());

    expect(result.matches).toBe(22);
    expect(result.rolling.decidedMatches).toBe(21);
    expect(result.rolling.points).toEqual([
      { gameNumber: 20, playedAt: games[19].playedAt, winRate: 0.5 },
      { gameNumber: 21, playedAt: last.playedAt, winRate: 0.45 },
    ]);
    expect(result.firstPlayedAt).toBe(games[0].playedAt);
    expect(result.lastPlayedAt).toBe(last.playedAt);
  });

  it('keeps the recent 60 complete readings without shortening their windows', () => {
    const games = Array.from({ length: 90 }, (_, index) => line(index * 10, index % 2 === 0));
    const { rolling } = deriveOwnMatchInsights(games);

    expect(rolling.points.length).toBe(60);
    expect(rolling.points[0]).toEqual({ gameNumber: 31, playedAt: games[30].playedAt, winRate: 0.5 });
    expect(rolling.points.at(-1)?.gameNumber).toBe(90);
  });

  it('keeps the real preceding game, includes exactly 60-minute gaps, and breaks after an unknown previous result', () => {
    const rows = [
      line(0, true),
      line(20, false, { playModeId: PLAY_MODE_IDS.arcade }),
      line(40, false),
      line(60, true, { playModeId: PLAY_MODE_IDS.competitive }),
      line(80, null),
      line(100, true),
      line(160, false),
      line(221, true),
    ];
    const result = deriveOwnMatchInsights(rows);

    expect(result.afterResult).toEqual({
      afterWin: { matches: 2, wins: 0, losses: 1, winRate: 0 },
      afterLoss: { matches: 2, wins: 1, losses: 1, winRate: 0.5 },
      afterTwoLosses: { matches: 1, wins: 1, losses: 0, winRate: 1 },
    });
    expect(result.sessionCount).toBe(2);
    expect(result.recentSessions[0]).toEqual({
      matches: 1, wins: 1, losses: 0, winRate: 1,
      startedAt: rows[7].playedAt, lastStartedAt: rows[7].playedAt, featuredHero: null, kda: null,
    });
    expect(result.recentSessions[1]).toEqual({
      matches: 6, wins: 3, losses: 2, winRate: 0.6,
      startedAt: rows[0].playedAt, lastStartedAt: rows[6].playedAt, featuredHero: null, kda: null,
    });
  });

  it('groups the filtered recap matches as desktop does but keeps other modes as real context for prior results', () => {
    const result = deriveOwnMatchInsights([
      line(0, false),
      line(35, false, { playModeId: PLAY_MODE_IDS.arcade }),
      line(70, true),
    ]);

    expect(result.sessionCount).toBe(2);
    expect(result.afterResult.afterTwoLosses).toEqual({ matches: 1, wins: 1, losses: 0, winRate: 1 });
  });

  it('averages only complete K/D/A from each session, independently of match result', () => {
    const { recentSessions } = deriveOwnMatchInsights([
      line(0, null, { kills: 8, deaths: 0, assists: 4 }),
      line(20, true, { kills: 12, deaths: 4, assists: 2, playModeId: PLAY_MODE_IDS.competitive }),
      line(40, false, { kills: 100, deaths: null, assists: 100 }),
      line(50, false, { kills: 90, deaths: 9, assists: 90, playModeId: PLAY_MODE_IDS.arcade }),
      line(120, false),
    ]);

    expect(recentSessions[0].kda).toBeNull();
    expect(recentSessions[1].kda).toEqual({
      matches: 2, kills: 20, deaths: 4, assists: 6,
      killsPerMatch: 10, deathsPerMatch: 2, assistsPerMatch: 3, ratio: 6.5,
    });
    expect(recentSessions[1].winRate).toBe(0.5);
  });

  it('limits the recent session list, and only uses supplied positive hero figure seconds for recorded hero time', () => {
    const rows = Array.from({ length: 12 }, (_, index) => line(index * 70, null));
    rows[11] = line(770, null, {
      figures: [
        { heroId: 1011, seconds: 120, damage: 900, healing: null, blocked: null },
        { heroId: 1011, seconds: 45, damage: null, healing: null, blocked: null },
        { heroId: 1037, seconds: 100, damage: null, healing: null, blocked: null },
        { heroId: 999999, seconds: 999, damage: null, healing: null, blocked: null },
        { heroId: 1037, seconds: -100, damage: null, healing: null, blocked: null },
      ],
    });
    const result = deriveOwnMatchInsights(rows);

    expect(result.sessionCount).toBe(12);
    expect(result.recentSessions.length).toBe(10);
    expect(result.recentSessions[0].featuredHero).toEqual({ hero: 'hulk', seconds: 165 });
    expect(result.recentSessions[0].winRate).toBeNull();
    expect(result.recentSessions.at(-1)?.startedAt).toBe(rows[2].playedAt);
    expect(result.recentSessions[1].featuredHero).toBeNull();
  });

  it('keeps no-match and out-of-scope histories empty, and never introduces raw match lines', () => {
    const empty = deriveOwnMatchInsights([line(0, true, { playModeId: PLAY_MODE_IDS.practice })]);

    expect(empty.matches).toBe(0);
    expect(empty.firstPlayedAt).toBeNull();
    expect(empty.lastPlayedAt).toBeNull();
    expect(empty.rolling.points).toEqual([]);
    expect(empty.afterResult.afterWin).toEqual({ matches: 0, wins: 0, losses: 0, winRate: null });
    expect(empty.recentSessions).toEqual([]);
    expect(deriveOwnDashboard([]).matchInsights).toEqual(empty);
    expect(JSON.stringify(empty)).not.toMatch(/recorder|uid|raw_payload|figures/);
  });
});
