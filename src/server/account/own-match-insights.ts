import type {
  OwnMatchInsights,
  OwnMatchTally,
  OwnRollingWinRatePoint,
  OwnSessionRecap,
} from '../../app/core/auth/own-dashboard.types.ts';
import { PLAY_MODE_IDS } from '../../contracts/play-modes.ts';
import { heroSlugByGameId } from '../heroes/catalog/hero-game-ids.ts';
import type { OwnDashboardLine } from './own-dashboard.ts';
import { ownKdaOf } from './own-kda.ts';

const ROLLING_WINDOW = 20;
const RECENT_READINGS = 60;
const SESSION_GAP_MS = 60 * 60 * 1000;
const RECENT_SESSIONS = 10;

/** Same mode scope as the Profile activity figures, and the desktop's complete 20-game windows and 60-minute sessions. */
export function deriveOwnMatchInsights(lines: readonly OwnDashboardLine[]): OwnMatchInsights {
  const oldestFirst = [...lines].sort((a, b) => Date.parse(a.playedAt) - Date.parse(b.playedAt));
  const scoped = oldestFirst.filter(inScope);
  const sessions = groupSessions(scoped);

  return {
    matches: scoped.length,
    firstPlayedAt: scoped[0]?.playedAt ?? null,
    lastPlayedAt: scoped.at(-1)?.playedAt ?? null,
    rolling: rollingOf(scoped),
    durationBuckets: [0, 1, 2, 3].map(band => tally(scoped.filter(line => line.durationBand === band))),
    // Like desktop, the preceding match is taken from the whole history before filtering the counted next match.
    afterResult: afterResultOf(groupSessions(oldestFirst)),
    sessionCount: sessions.length,
    recentSessions: sessions.slice(-RECENT_SESSIONS).reverse().map(sessionRecapOf),
  };
}

function inScope(line: OwnDashboardLine): boolean {
  return line.playModeId === PLAY_MODE_IDS.quickMatch || line.playModeId === PLAY_MODE_IDS.competitive;
}

function rollingOf(lines: readonly OwnDashboardLine[]): OwnMatchInsights['rolling'] {
  const decided = lines.filter((line) => line.isWin !== null);
  const points: OwnRollingWinRatePoint[] = [];
  let wins = 0;

  decided.forEach((line, index) => {
    if (line.isWin === true) wins++;
    if (index >= ROLLING_WINDOW && decided[index - ROLLING_WINDOW].isWin === true) wins--;

    // Keep the latest readings without shortening the windows used to compute them.
    if (index + 1 >= ROLLING_WINDOW && index >= decided.length - RECENT_READINGS) {
      points.push({ gameNumber: index + 1, playedAt: line.playedAt, winRate: wins / ROLLING_WINDOW });
    }
  });

  return { windowSize: ROLLING_WINDOW, decidedMatches: decided.length, points };
}

function groupSessions(oldestFirst: readonly OwnDashboardLine[]): OwnDashboardLine[][] {
  const sessions: OwnDashboardLine[][] = [];
  let session: OwnDashboardLine[] = [];

  for (const line of oldestFirst) {
    const previous = session.at(-1);

    if (previous && Date.parse(line.playedAt) - Date.parse(previous.playedAt) > SESSION_GAP_MS) {
      sessions.push(session);
      session = [];
    }

    session.push(line);
  }

  if (session.length > 0) sessions.push(session);

  return sessions;
}

function afterResultOf(sessions: readonly OwnDashboardLine[][]): OwnMatchInsights['afterResult'] {
  const afterWin: OwnDashboardLine[] = [];
  const afterLoss: OwnDashboardLine[] = [];
  const afterTwoLosses: OwnDashboardLine[] = [];

  for (const session of sessions) {
    for (let index = 1; index < session.length; index++) {
      const line = session[index];

      if (!inScope(line)) continue;

      const previous = session[index - 1].isWin;

      if (previous === true) {
        afterWin.push(line);
      } else if (previous === false) {
        afterLoss.push(line);
        if (index >= 2 && session[index - 2].isWin === false) afterTwoLosses.push(line);
      }
    }
  }

  return { afterWin: tally(afterWin), afterLoss: tally(afterLoss), afterTwoLosses: tally(afterTwoLosses) };
}

function tally(lines: readonly OwnDashboardLine[]): OwnMatchTally {
  const wins = lines.filter((line) => line.isWin === true).length;
  const losses = lines.filter((line) => line.isWin === false).length;

  return { matches: lines.length, wins, losses, winRate: wins + losses > 0 ? wins / (wins + losses) : null };
}

function sessionRecapOf(session: readonly OwnDashboardLine[]): OwnSessionRecap {
  return {
    ...tally(session),
    kda: ownKdaOf(session),
    startedAt: session[0].playedAt,
    lastStartedAt: session[session.length - 1].playedAt,
    featuredHero: featuredHeroOf(session),
  };
}

function featuredHeroOf(session: readonly OwnDashboardLine[]): OwnSessionRecap['featuredHero'] {
  const byHero = new Map<string, number>();

  for (const line of session) {
    for (const figure of line.figures) {
      const hero = heroSlugByGameId.get(figure.heroId);
      const seconds = figure.seconds;

      if (hero && seconds !== null && Number.isFinite(seconds) && seconds > 0) {
        byHero.set(hero, (byHero.get(hero) ?? 0) + seconds);
      }
    }
  }

  const best = [...byHero].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];

  return best ? { hero: best[0], seconds: best[1] } : null;
}
