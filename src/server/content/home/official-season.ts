import { StringUtility } from '../../../app/shared/utilities/string-utility.ts';

interface OfficialSeason {
  currentSeason: string;
  seasonStory?: string;
}

/**
 * Reads the live season from the official news headlines.
 *
 * The season is announced in more than one shape: "Season 10: Butcher's
 * Blasphemy // Dev Vision Vol. 21" carries the story name, while
 * "Version 20260911 Patch Notes - Season 10 Arrives" carries only the number.
 * Every headline is scanned and the highest season number wins, so a headline
 * left over from the previous season cannot hold the site back a season.
 */
export function parseCurrentSeason(titles: readonly string[]): OfficialSeason | undefined {
  const seasonPattern = /Season\s+(\d+(?:\.\d+)?)\s*(?::\s*([^/|]+))?/gi;
  const stories = new Map<number, string>();
  let latest: number | undefined;

  for (const title of titles) {
    for (const match of title.matchAll(seasonPattern)) {
      const seasonNumber = Number(match[1]);
      if (!Number.isFinite(seasonNumber)) continue;

      latest = latest === undefined ? seasonNumber : Math.max(latest, seasonNumber);
      const story = normalizeSeasonStory(match[2]);
      if (story && !stories.has(seasonNumber)) stories.set(seasonNumber, story);
    }
  }

  return latest === undefined ? undefined : {
    currentSeason: `Season ${latest}`,
    seasonStory: stories.get(latest) ?? stories.get(Math.floor(latest)),
  };
}

function normalizeSeasonStory(value: string | undefined): string | undefined {
  const story = StringUtility.cleanText(value ?? '')
    .replace(/\s*\|.*$/u, '')
    .replace(/[\s.\-–—]+$/u, '')
    .trim();

  return story || undefined;
}
