import type { OwnMatchInsights, OwnMatchTally, OwnSessionRecap } from '../../../core/auth/own-dashboard.types';
import type { StatPulseFigure } from '../../../shared/components/stat-pulse/stat-pulse.component';
import { countLabel } from '../../../shared/utilities/stat-labels';
import { heroCell, type HeroIdentities } from '../../insights/hero-identity';

interface RollingPointView {
  gameNumber: number;
  date: string;
  winRate: string;
}

interface ResultView {
  matches: string;
  record: string;
  unknown: string | null;
  winRate: string;
}

interface SessionView extends ResultView {
  key: string;
  started: string;
  lastStarted: string;
  figures: StatPulseFigure[];
  kdaCoverage: string | null;
  featuredHero: { name: string; time: string } | null;
}

export interface ProfileMatchInsightsView {
  scope: string;
  duration: { covered: number; total: number; ranges: (ResultView & { label: string })[] } | null;
  rolling: {
    windowSize: number;
    decidedMatches: number;
    gamesNeeded: number;
    latest: string | null;
    range: string;
    chartPoints: string;
    firstY: number | null;
    points: RollingPointView[];
  };
  afterResult: (ResultView & { label: string })[];
  sessionCount: number;
  sessions: SessionView[];
  sessionOptions: { value: string; label: string }[];
}

const utcDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const utcDateTime = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });

export function buildProfileMatchInsights(
  insights: OwnMatchInsights | undefined,
  identities: HeroIdentities,
): ProfileMatchInsightsView | null {
  if (insights === undefined) return null;

  const { rolling, afterResult } = insights;
  const points = rolling.points.map((point) => ({
    gameNumber: point.gameNumber,
    date: utcDate.format(new Date(point.playedAt)),
    winRate: rateLabel(point.winRate),
  }));
  const first = points[0];
  const last = points.at(-1);
  const sessions = insights.recentSessions.map((session) => sessionView(session, identities));
  const count = countLabel(insights.matches, 'uploaded match', 'uploaded matches');
  const coverage = insights.firstPlayedAt && insights.lastPlayedAt
    ? utcDate.formatRange(new Date(insights.firstPlayedAt), new Date(insights.lastPlayedAt))
    : null;

  return {
    duration: insights.durationBuckets ? {
      covered: insights.durationBuckets.reduce((total, bucket) => total + bucket.matches, 0),
      total: insights.matches,
      ranges: insights.durationBuckets.map((bucket, index) => ({
        ...resultView(bucket), label: ['Under 8 min', '8–12 min', '12–16 min', '16+ min'][index],
      })),
    } : null,
    scope: coverage ? `${count} · ${coverage}` : count,
    rolling: {
      windowSize: rolling.windowSize,
      decidedMatches: rolling.decidedMatches,
      gamesNeeded: Math.max(0, rolling.windowSize - rolling.decidedMatches),
      latest: last?.winRate ?? null,
      range: first && last
        ? `Decided matches ${first.gameNumber}–${last.gameNumber} of ${rolling.decidedMatches} · ${first.date} – ${last.date} UTC`
        : '',
      chartPoints: rolling.points.map((point, index) => {
        const x = rolling.points.length === 1 ? 160 : 4 + (index / (rolling.points.length - 1)) * 312;
        return `${x},${chartY(point.winRate)}`;
      }).join(' '),
      firstY: rolling.points[0] ? chartY(rolling.points[0].winRate) : null,
      points,
    },
    afterResult: [
      { label: 'After a win', ...resultView(afterResult.afterWin) },
      { label: 'After a loss', ...resultView(afterResult.afterLoss) },
      { label: 'After two losses', ...resultView(afterResult.afterTwoLosses) },
    ],
    sessionCount: insights.sessionCount,
    sessions,
    sessionOptions: sessions.map((session) => ({ value: session.key, label: session.started })),
  };
}

function chartY(winRate: number): number {
  return 96 - winRate * 92;
}

function rateLabel(winRate: number | null): string {
  return winRate === null ? 'No results' : `${Math.round(winRate * 100)}%`;
}

function resultView(tally: OwnMatchTally): ResultView {
  const unknown = tally.matches - tally.wins - tally.losses;
  return {
    matches: countLabel(tally.matches, 'match', 'matches'),
    record: `${countLabel(tally.wins, 'win', 'wins')}, ${countLabel(tally.losses, 'loss', 'losses')}`,
    unknown: unknown > 0 ? `${countLabel(unknown, 'match', 'matches')} without a result` : null,
    winRate: rateLabel(tally.winRate),
  };
}

function sessionView(session: OwnSessionRecap, identities: HeroIdentities): SessionView {
  const featured = session.featuredHero;
  const kda = session.kda;

  return {
    ...resultView(session),
    figures: [
      { label: 'Matches', value: session.matches.toLocaleString('en-US') },
      { label: 'Win rate', value: rateLabel(session.winRate) },
      {
        label: 'Average kills / deaths / assists',
        value: kda ? [kda.killsPerMatch, kda.deathsPerMatch, kda.assistsPerMatch].map((value) => value.toFixed(1)).join(' / ') : 'Unavailable',
      },
    ],
    kdaCoverage: kda ? `Average per match over ${countLabel(kda.matches, 'match', 'matches')} that recorded all three figures.` : null,
    key: session.startedAt,
    started: utcDateTime.format(new Date(session.startedAt)),
    lastStarted: utcDateTime.format(new Date(session.lastStartedAt)),
    featuredHero: featured ? {
      name: heroCell(featured.hero, identities).name,
      time: recordedTime(featured.seconds),
    } : null,
  };
}

function recordedTime(seconds: number): string {
  const rounded = Math.round(seconds);
  const minutes = Math.floor(rounded / 60);
  const remainder = rounded % 60;

  return minutes > 0 ? `${minutes}m ${remainder}s` : `${remainder}s`;
}
