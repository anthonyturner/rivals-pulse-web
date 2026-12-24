import type { OwnKda } from '../../app/core/auth/own-dashboard.types.ts';
import type { OwnDashboardLine } from './own-dashboard.ts';

type ScoredLine = OwnDashboardLine & { kills: number; deaths: number; assists: number };

function isScored(line: OwnDashboardLine): line is ScoredLine {
  return line.kills !== null && line.deaths !== null && line.assists !== null;
}

export function ownKdaOf(lines: readonly OwnDashboardLine[]): OwnKda | null {
  const scored = lines.filter(isScored);

  if (scored.length === 0) {
    return null;
  }

  const kills = scored.reduce((total, line) => total + line.kills, 0);
  const deaths = scored.reduce((total, line) => total + line.deaths, 0);
  const assists = scored.reduce((total, line) => total + line.assists, 0);

  return {
    matches: scored.length,
    kills,
    deaths,
    assists,
    killsPerMatch: kills / scored.length,
    deathsPerMatch: deaths / scored.length,
    assistsPerMatch: assists / scored.length,
    ratio: deaths === 0 ? kills + assists : (kills + assists) / deaths,
  };
}
