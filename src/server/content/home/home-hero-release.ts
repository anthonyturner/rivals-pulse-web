import type { SupabaseClient } from '@supabase/supabase-js';

import { StringUtility } from '../../../app/shared/utilities/string-utility.ts';
import { listHeroes } from '../../heroes/catalog/index.ts';

const { absoluteUrl, cleanText, parseAttributes, heroSlug } = StringUtility;

const archiveUrl = 'https://www.marvelrivals.com/gameupdate/index.html';
const dayMs = 24 * 60 * 60 * 1000;
const releaseSection = /^(?:New Hero(?:es)?|New Villain[s]?|New Heroic Villain)(?:\s*[:：–—-]\s*(.+))?$/i;

interface PatchLink {
  title: string;
  sourceUrl: string;
}

interface ReleasePatch extends PatchLink {
  date: string;
  debutSeason?: string;
}

export interface VerifiedHeroRelease {
  name: string;
  imageUrl: string;
  sourceUrl: string;
  releasedOn: string;
  debutSeason?: string;
}

interface ReleaseResolution {
  hero?: VerifiedHeroRelease;
  notice?: string;
}

type ReadArticle = (url: string) => Promise<string>;

export async function resolveHeroRelease(
  client: SupabaseClient,
  newsPatches: readonly PatchLink[],
  previous: unknown,
  now: Date,
  read: ReadArticle,
): Promise<ReleaseResolution> {
  const verified = verifiedRelease(previous);
  const news = releasePatches(newsPatches);
  const archive = releasePatches(archiveLinks(await read(archiveUrl)));
  const patches = new Map(archive.map((patch) => [patch.date, patch]));
  for (const patch of news) {
    if (patch.debutSeason || !patches.has(patch.date)) patches.set(patch.date, patch);
  }

  const today = now.toISOString().slice(0, 10);
  const eligible = [...patches.values()]
    .filter((patch) => patch.date <= today && (!verified || patch.date > verified.releasedOn))
    .sort((first, second) => second.date.localeCompare(first.date));

  for (const patch of eligible) {
    const html = await read(patch.sourceUrl);
    const section = heroSection(html);
    if (!section || now.getTime() < availableAt(patch.date, html)) continue;

    const roster = await listHeroes(client);
    const announcement = heroSlug(section.name ?? section.description);
    const matches = roster.filter(({ name }) => {
      const slug = heroSlug(name);
      return section.name ? slug === announcement : `-${announcement}-`.includes(`-${slug}-`);
    });
    const [hero] = matches;
    if (matches.length !== 1 || !hero.imageUrl || hero.imageUrl.endsWith('/default-hero.png')) {
      return {
        hero: verified,
        notice: 'Could not verify the new hero in the roster: ' + (section.name ?? patch.title) + '.',
      };
    }

    return {
      hero: {
        name: hero.name,
        imageUrl: hero.imageUrl,
        sourceUrl: patch.sourceUrl,
        releasedOn: patch.date,
        debutSeason: patch.debutSeason,
      },
    };
  }
  return {
    hero: verified,
    notice: archive.length === 0
      ? 'Could not read release links in the official patch notes archive.'
      : verified ? undefined : 'Could not verify a newest hero from the official patch notes.',
  };
}

function verifiedRelease(value: unknown): VerifiedHeroRelease | undefined {
  if (!value || typeof value !== 'object' || !('name' in value) || typeof value.name !== 'string'
    || !('imageUrl' in value) || typeof value.imageUrl !== 'string'
    || !('sourceUrl' in value) || typeof value.sourceUrl !== 'string' || !isOfficialArticle(value.sourceUrl)
    || !('releasedOn' in value) || typeof value.releasedOn !== 'string' || !validDate(value.releasedOn)) {
    return undefined;
  }
  return {
    name: value.name,
    imageUrl: value.imageUrl,
    sourceUrl: value.sourceUrl,
    releasedOn: value.releasedOn,
    debutSeason: 'debutSeason' in value && typeof value.debutSeason === 'string' ? value.debutSeason : undefined,
  };
}

function archiveLinks(html: string): PatchLink[] {
  return Array.from(html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi), ([, attrs, body]) => ({
    title: cleanText(body.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i)?.[1] ?? ''),
    sourceUrl: absoluteUrl(parseAttributes(attrs)['href'] ?? '', archiveUrl),
  }));
}

function isOfficialArticle(url: string): boolean {
  return /^https:\/\/www\.marvelrivals\.com\/[^/]/i.test(url);
}

function releasePatches(links: readonly PatchLink[]): ReleasePatch[] {
  return links.flatMap((link) => {
    const version = link.title.match(/\bVersion\s+(\d{4})(\d{2})(\d{2})\s+Patch Notes\b/i);
    if (!version || !isOfficialArticle(link.sourceUrl)) return [];

    const [, year, month, day] = version;
    const date = [year, month, day].join('-');
    if (!validDate(date)) return [];

    const season = link.title.match(/\bSeason\s+(\d+(?:\.5)?)(?![\d.])/i)?.[1];
    return [{ ...link, date, debutSeason: season && 'Season ' + season }];
  });
}

function validDate(date: string): boolean {
  const time = Date.parse(date + 'T00:00:00Z');
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(time)
    && new Date(time).toISOString().slice(0, 10) === date;
}

function heroSection(html: string): { name?: string; description: string } | undefined {
  const content = html.split(/<h2\b[^>]*>\s*Fixes and Optimizations\s*<\/h2>/i)[0];
  const blocks = Array.from(content.matchAll(/<(h[2-6]|p)\b[^>]*>([\s\S]*?)<\/\1>/gi));
  for (const [index, [, tag, body]] of blocks.entries()) {
    const [firstLine] = body.split(/<br\s*\/?>/i);
    const release = cleanText(firstLine).match(releaseSection);
    if (!release) continue;

    const following = blocks[index + 1];
    return {
      name: release[1],
      description: tag.toLowerCase() !== 'p' && following?.[1].toLowerCase() === 'p'
        ? cleanText(following[2])
        : '',
    };
  }
  return undefined;
}

function availableAt(date: string, html: string): number {
  const maintenance = cleanText(html).match(
    /\b(?:(?:this|the) update (?:begins|starts)|servers? offline|maintenance (?:begins|starts))\b[^.]{0,150}?\b(\d{2}):(\d{2})(?::\d{2})?\s*\(UTC\).{0,120}?\b(?:lasting|maintenance (?:should|will) last(?: for)?)\s+(?:(?:approximately|about)\s+)?(\d+)\s+hours?\b/i,
  );
  const midnight = Date.parse(date + 'T00:00:00Z');
  if (!maintenance) return midnight + dayMs;

  const [, hour, minute, duration] = maintenance.map(Number);
  return hour < 24 && minute < 60 && duration > 0
    ? midnight + ((hour + duration) * 60 + minute) * 60_000
    : midnight + dayMs;
}
