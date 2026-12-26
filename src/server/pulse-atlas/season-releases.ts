export const OFFICIAL_RELEASE_ANNOUNCEMENTS = 'https://discord.com/announcements/1201833362399170560';

const OFFICIAL_SERVER_ID = '1193841000108531764';
const ANNOUNCEMENT_PATH = /^\/announcements\/1201833362399170560\/(\d{17,20})$/u;
const DISCORD_EPOCH_MS = 1_420_070_400_000n;
// An explicit launch announcement can follow a greeting. Trailers, scheduled dates and patch
// notes have different headlines. Only the public post time is used as evidence of playability.
const LIVE_HEADLINE = /(?:^|[.!?]\s+)[\p{Extended_Pictographic}\uFE0F\s]*(?:Marvel Rivals\s+)?Season\s+([1-9]\d{0,2}(?:\.5)?)(?:\s+of Marvel Rivals|\s*:\s*[^!?\r\n]{1,100}?)?\s+is\s+(?:now live|live(?: right now| now)?)\s*(?=[!.]|$)/giu;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/u;

export interface VerifiedSeasonRelease {
  /** Pulse Atlas half-season id, e.g. Season 11.5 is 23. */
  readonly id: number;
  /** Time the publisher confirmed it was live. Kept out of match classification. */
  readonly startTime: string;
  readonly announcement: string;
}

export function readOfficialSeasonReleases(html: string, now: number): VerifiedSeasonRelease[] {
  const scripts = html.matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/giu);
  for (const script of scripts) {
    const data = parseJson(script[1] ?? '');
    const graph = record(data)?.['@graph'];
    if (!Array.isArray(graph)) continue;

    for (const node of graph) {
      const page = record(node);
      if (page?.['@type'] !== 'CollectionPage' || page['url'] !== OFFICIAL_RELEASE_ANNOUNCEMENTS ||
          !fromOfficialServer(page) || !Array.isArray(page['mainEntity'])) continue;

      return page['mainEntity'].flatMap((item: unknown) => {
        const post = record(item);
        if (post?.['@type'] !== 'SocialMediaPosting' || !fromOfficialServer(post) ||
            typeof post['headline'] !== 'string' ||
            (post['dateModified'] != null && post['dateModified'] !== post['datePublished'])) return [];

        const declarations = [...post['headline'].matchAll(LIVE_HEADLINE)];
        const declaration = declarations[0];
        if (declarations.length !== 1 || declaration?.[1] === undefined) return [];

        const release = releaseOf(Number(declaration[1]) * 2, post['datePublished'], post['url'], now);
        return release ? [release] : [];
      });
    }
  }
  throw new Error('The official Marvel Rivals announcement list was not present.');
}

/** Keep previously published confirmations after the announcement scrolls out of the public list. */
export function readPublishedSeasonReleases(index: unknown, now: number): VerifiedSeasonRelease[] {
  const data = record(index);
  const currentId = data?.['currentSeasonId'];
  const seasons = data?.['seasons'];
  if (typeof currentId !== 'number' || !Number.isSafeInteger(currentId) || !Array.isArray(seasons) ||
      !seasons.some((item: unknown) => record(item)?.['id'] === currentId)) {
    throw new Error('The published tier-list index has no usable current season.');
  }

  return seasons.flatMap((item: unknown) => {
    const season = record(item);
    if (season?.['releaseAnnouncement'] === undefined) return [];

    const confirmation = season['releaseConfirmedAt'] ?? season['startTime'];
    const release = releaseOf(season['id'], confirmation, season['releaseAnnouncement'], now);
    if (!release || release.id > currentId) {
      throw new Error('The published tier-list index has an invalid release confirmation.');
    }

    return [release];
  });
}

function releaseOf(id: unknown, timestamp: unknown, url: unknown, now: number): VerifiedSeasonRelease | undefined {
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 2 || id > 1_999 ||
      typeof timestamp !== 'string' || !TIMESTAMP.test(timestamp) || typeof url !== 'string') return undefined;

  const startsAt = Date.parse(timestamp);
  if (!Number.isFinite(startsAt) || startsAt > now || !url.startsWith('https://discord.com/')) return undefined;

  const messageId = ANNOUNCEMENT_PATH.exec(url.slice('https://discord.com'.length))?.[1];
  if (!messageId) return undefined;

  const postedAt = Number((BigInt(messageId) >> 22n) + DISCORD_EPOCH_MS);
  if (postedAt !== startsAt) return undefined;

  return { id, startTime: new Date(startsAt).toISOString(), announcement: url };
}

function fromOfficialServer(value: Record<string, unknown>): boolean {
  const publisher = record(value['publisher']);
  return publisher?.['@type'] === 'Organization' && publisher['name'] === 'Marvel Rivals' &&
    publisher['identifier'] === OFFICIAL_SERVER_ID;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}


/** Preserve the public release history and accept only later confirmations. */
export function reconcileSeasonReleases(
  published: readonly VerifiedSeasonRelease[],
  announced: readonly VerifiedSeasonRelease[],
  currentSeasonId: number,
  now: number,
): VerifiedSeasonRelease[] {
  // The announcement list rotates. Seed the first rollout with the publisher's already verified
  // Season 11.5 launch post even if it has scrolled out by the time this job first deploys.
  const initial = releaseOf(
    23,
    '2026-12-11T11:00:41.610Z',
    OFFICIAL_RELEASE_ANNOUNCEMENTS + '/1580902138710720563',
    now,
  );
  const candidates = initial ? [...announced, initial] : [...announced];
  const releases = [...published];
  let latestId = currentSeasonId;
  let latestConfirmation = published.find((release) => release.id === currentSeasonId)?.startTime ?? '';

  for (const release of candidates.sort((a, b) => a.startTime.localeCompare(b.startTime))) {
    if (release.id <= latestId || release.startTime <= latestConfirmation) continue;
    releases.push(release);
    latestId = release.id;
    latestConfirmation = release.startTime;
  }
  return releases;
}
