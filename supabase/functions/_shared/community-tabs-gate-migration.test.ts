import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const migration = readFileSync(
  new URL('../../migrations/20261105120000_community_tabs_ten_matches.sql', import.meta.url),
  'utf8',
);

const publicBreakdowns = readFileSync(
  new URL('../../migrations/20261224125418_first_sample_public_breakdowns.sql', import.meta.url),
  'utf8',
);

test('the Matches read applies the tab gate to every bucket, not the hero pair gate', () => {
  const reader = migration.slice(migration.indexOf('function public.read_community_matches()'));

  assert.equal(reader.match(/public\.community_tab_bucket_shown\(a\.matches/g)?.length, 3);
  assert.doesNotMatch(reader.slice(0, reader.indexOf('do $$')), /public\.community_bucket_shown\(/);
});

test('the tab gate needs 10 matches and the Insights read shares its numbers', () => {
  assert.match(migration, /function public\.insights_min_matches\(\)[\s\S]*?select 10 \$\$/);
  assert.match(migration, /p_matches >= public\.insights_min_matches\(\)/);
});

test('the website and latest database rules agree on the dated and non-dated match minimums', () => {
  const website = readFileSync(
    new URL('../../../src/server/community/matches/community-matches.ts', import.meta.url),
    'utf8',
  );

  assert.match(website, /overviewMatches: 10,/);
  assert.match(website, /modeMatches: 1,/);
  assert.match(website, /mapMatches: 1,/);
  assert.match(website, /lengthMatches: 1,/);
  assert.match(publicBreakdowns, /select p_matches >= 1/);
  assert.equal(publicBreakdowns.match(/public\.community_non_dated_bucket_shown\(a\.matches/g)?.length, 2);
  assert.equal(publicBreakdowns.match(/public\.community_tab_bucket_shown\(a\.matches/g)?.length, 1);
});

test('the hero pair gate is not redefined', () => {
  assert.doesNotMatch(migration, /create or replace function public\.community_bucket_shown/);
});

test('the tab gate stays closed to the publishable key', () => {
  assert.match(
    migration,
    /revoke execute on function public\.community_tab_bucket_shown\([^)]*\) from public, anon, authenticated/,
  );
});
