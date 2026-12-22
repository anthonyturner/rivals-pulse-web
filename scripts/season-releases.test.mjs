import assert from 'node:assert/strict';
import test from 'node:test';

import {
  OFFICIAL_RELEASE_ANNOUNCEMENTS,
  readOfficialSeasonReleases,
  readPublishedSeasonReleases,
  reconcileSeasonReleases,
} from '../src/server/pulse-atlas/season-releases.ts';

const PUBLISHED_AT = '2026-12-11T11:00:41.610000+00:00';
const START_TIME = '2026-12-11T11:00:41.610Z';
const NOW = Date.parse('2026-12-12T12:00:00Z');
const PUBLISHER = { '@type': 'Organization', name: 'Marvel Rivals', identifier: '1193841000108531764' };
const ANNOUNCEMENT = OFFICIAL_RELEASE_ANNOUNCEMENTS + '/1580902138710720563';

function post(headline, overrides = {}) {
  return {
    '@type': 'SocialMediaPosting',
    headline,
    datePublished: PUBLISHED_AT,
    publisher: PUBLISHER,
    url: ANNOUNCEMENT,
    ...overrides,
  };
}

function channel(posts) {
  const data = {
    '@context': 'https://schema.org',
    '@graph': [{
      '@type': 'CollectionPage',
      url: OFFICIAL_RELEASE_ANNOUNCEMENTS,
      publisher: PUBLISHER,
      mainEntity: posts,
    }],
  };
  return '<script type="application/ld+json">' + JSON.stringify(data) + '</script>';
}

test('reads the real publisher headline and normalizes its confirmation time', () => {
  assert.deepEqual(readOfficialSeasonReleases(channel([
    post('🥳 Arise, Rivals! SEASON 11.5 IS LIVE NOW!  @role-name'),
  ]), NOW), [{ id: 23, startTime: START_TIME, announcement: ANNOUNCEMENT }]);
});

test('accepts the official full-season headline format', () => {
  assert.deepEqual(readOfficialSeasonReleases(channel([
    post('🎉 SEASON 12 OF MARVEL RIVALS IS LIVE RIGHT NOW!'),
  ]), NOW), [{ id: 24, startTime: START_TIME, announcement: ANNOUNCEMENT }]);
});

test('rejects upcoming, unrelated, ambiguous, future-dated and untrusted messages', () => {
  assert.deepEqual(readOfficialSeasonReleases(channel([
    post('Doctor Doom Joins Marvel Rivals | Season 12 Trailer @role-name'),
    post('Season 12 begins January 8 UTC!'),
    post('Season 12 is live on January 8!'),
    post('Season 12.25 is live now!'),
    post('Season 12 is live! Season 13 is live now!'),
    post('Season 12 is live now!', { dateModified: '2026-12-12T01:00:00Z' }),
    post('Season 12 is live now!', { datePublished: '2027-01-08T11:00:00Z' }),
    post('Season 12 is live now!', { datePublished: 'yesterday' }),
    post('Season 12 is live now!', { publisher: { ...PUBLISHER, identifier: 'another-server' } }),
    post('Season 12 is live now!', { url: 'https://other.example/123' }),
  ]), NOW), []);
});

test('an unavailable or changed announcement document is distinct from no release posts', () => {
  assert.throws(() => readOfficialSeasonReleases('<html>Challenge</html>', NOW), /announcement/i);
  assert.deepEqual(readOfficialSeasonReleases(channel([post('An unrelated announcement')]), NOW), []);
});

test('retains verified release confirmations from the previous index', () => {
  assert.deepEqual(readPublishedSeasonReleases({
    currentSeasonId: 23,
    seasons: [
      { id: 22, startTime: '2026-11-13T11:00:00Z' },
      { id: 23, startTime: START_TIME, releaseAnnouncement: ANNOUNCEMENT },
    ],
  }, NOW), [{ id: 23, startTime: START_TIME, announcement: ANNOUNCEMENT }]);
});


test('announced current season has its own empty stats while the prior ranks keep their id', async () => {
  const { assembleCommunityTierList } = await import('../src/server/pulse-atlas/pulse-atlas.ts');
  const previous = { id: 10.5, label: 'Season 10.5', startsAt: '2026-10-09T11:00:00Z', endsAt: null };
  const current = { id: 11, label: 'Season 11', startsAt: '2026-11-13T11:00:00Z', endsAt: null };
  const standings = [{
    name: 'S',
    heroes: [{ hero: 'thor', appearances: 100, wins: 60, winRate: 60, pickRate: 5, kda: 3, finalHitsAverage: 1 }],
  }];
  const common = { minimumMatches: 20, halfSeasons: [previous, current], matchesCounted: 150 };
  const old = { ...common, halfSeason: previous, inPlaceOf: null, tiers: standings };
  const exact = { ...common, halfSeason: current, inPlaceOf: null, tiers: [], matchesCounted: 0 };
  const fallback = { ...old, inPlaceOf: current };
  const release = { id: 23, startTime: START_TIME, announcement: ANNOUNCEMENT };
  const atlas = assembleCommunityTierList(
    fallback,
    [{ halfSeason: 10.5, response: old }, { halfSeason: 11, response: exact }],
    [{ id: 'thor', gameId: 1039 }],
    () => undefined,
    [release],
  );
  assert.equal(atlas.currentSeasonId, 23);
  assert.equal(atlas.seasons[0].ranks['99'].tiers[0].heroes[0].heroId, 1039);
  assert.deepEqual(atlas.seasons[1].ranks['99'].tiers, []);
  assert.deepEqual(atlas.seasons[2], {
    id: 23,
    label: 'Season 11.5',
    startTime: START_TIME,
    releaseAnnouncement: ANNOUNCEMENT,
    ranks: { '99': { tiers: [] } },
  });
});


test('keeps rollout history through announcement rotation, outages and stale repeats', () => {
  const seeded = reconcileSeasonReleases([], [], 22, NOW);
  assert.deepEqual(seeded, [{ id: 23, startTime: START_TIME, announcement: ANNOUNCEMENT }]);
  assert.deepEqual(reconcileSeasonReleases(seeded, [], 23, NOW), seeded);
  assert.deepEqual(reconcileSeasonReleases(seeded, [
    { ...seeded[0], startTime: '2026-12-12T11:00:00Z' },
  ], 23, NOW), seeded);
  assert.deepEqual(reconcileSeasonReleases([], [], 22, Date.parse('2026-12-11T10:59:59Z')), []);
});

test('progresses through a later full and half season without another bootstrap', () => {
  const seeded = reconcileSeasonReleases([], [], 22, NOW);
  const futureAt = Date.parse('2027-02-22T12:00:00Z');
  const live = (id, startTime) => {
    const messageId = (BigInt(Date.parse(startTime) - 1_420_070_400_000) << 22n).toString();
    return post('Season ' + id / 2 + ' is live now!', {
      datePublished: startTime,
      url: OFFICIAL_RELEASE_ANNOUNCEMENTS + '/' + messageId,
    });
  };
  const announcements = readOfficialSeasonReleases(channel([
    live(25, '2027-02-09T11:00:00.000Z'),
    live(24, '2027-01-08T11:00:00.000Z'),
  ]), futureAt);
  const releases = reconcileSeasonReleases(seeded, announcements, 23, futureAt);
  assert.deepEqual(releases.map((release) => release.id), [23, 24, 25]);
  assert.deepEqual(reconcileSeasonReleases(releases, [], 25, futureAt), releases);
});


test('keeps the official confirmation after the stats schedule supplies its own boundary', async () => {
  const { assembleCommunityTierList } = await import('../src/server/pulse-atlas/pulse-atlas.ts');
  const previous = { id: 11, label: 'Season 11', startsAt: '2026-11-13T11:00:00Z', endsAt: null };
  const current = { id: 11.5, label: 'Season 11.5', startsAt: '2026-12-11T11:00:00Z', endsAt: null };
  const common = {
    minimumMatches: 20, halfSeasons: [previous, current], matchesCounted: 0, inPlaceOf: null, tiers: [],
  };
  const release = { id: 23, startTime: START_TIME, announcement: ANNOUNCEMENT };
  const atlas = assembleCommunityTierList(
    { ...common, halfSeason: current }, [
      { halfSeason: 11, response: { ...common, halfSeason: previous } },
      { halfSeason: 11.5, response: { ...common, halfSeason: current } },
    ],
    [], () => undefined, [release],
  );
  assert.equal(atlas.currentSeasonId, 23);
  assert.equal(atlas.seasons[1].startTime, current.startsAt);
  assert.equal(atlas.seasons[1].releaseConfirmedAt, START_TIME);
  const verified = readPublishedSeasonReleases(atlas, NOW);
  assert.deepEqual(verified, [release]);

  const lagging = { ...common, halfSeasons: [previous], halfSeason: previous };
  const rolledBack = assembleCommunityTierList(
    lagging, [{ halfSeason: 11, response: lagging }], [], () => undefined, verified,
  );
  assert.equal(rolledBack.currentSeasonId, 23);
  assert.equal(rolledBack.seasons[1].startTime, START_TIME);
});
