import season11 from '../../../../data/balance-changes/season-11.json';
import { heroChanges, heroOptions, reviewedHeroCount, reviewedSourceStatus } from './balance-changes.view';

describe('reviewed balance changes', () => {
  const sourceUrl = 'https://www.marvelrivals.com/balancepost/20261110/41667_1319209.html';
  const snapshot = {
    sourceMode: 'database' as const,
    lastChecked: '2026-12-06',
    latestTuning: {
      category: 'Balance Update',
      title: 'Marvel Rivals Version 20261113 Balance Post',
      date: 'November 10, 2026',
      description: '',
      sourceUrl,
    },
  };

  it('compares the version date and distinguishes a stale or unavailable feed', () => {
    expect(reviewedSourceStatus(snapshot, '2026-11-13', '2026-12-07').kind).toBe('current');
    expect(reviewedSourceStatus(snapshot, '2026-11-13', '2026-12-10').kind).toBe('stale');
    expect(reviewedSourceStatus({ ...snapshot, latestTuning: null }, '2026-11-13', '2026-12-07').kind)
      .toBe('unavailable');
  });

  it('links to newer notes without presenting them as reviewed changes', () => {
    const latestTuning = { ...snapshot.latestTuning, title: 'Version 20261211 Balance Post' };
    expect(reviewedSourceStatus({ ...snapshot, latestTuning }, '2026-11-13', '2026-12-07')).toEqual({
      kind: 'newer', date: '2026-12-11', sourceUrl, lastChecked: '2026-12-06',
    });
    expect(reviewedSourceStatus({
      ...snapshot, latestTuning: { ...latestTuning, sourceUrl: 'https://example.com/balance' },
    }, '2026-11-13', '2026-12-07').kind).toBe('unavailable');
  });

  it('finds Team-Up changes from a partner profile while preserving the ability owner', () => {
    const selected = { id: 'the-punisher', name: 'The Punisher' };
    const entries = heroChanges(season11, selected);
    expect(entries.some((entry) => entry.id === 'devil-dinosaur' &&
      entry.changes.some((change) => change.ability === 'Primal Punishment'))).toBeTrue();
    expect(heroOptions([season11], []).some((hero) => hero.id === 'the-punisher')).toBeTrue();
    expect(heroChanges(season11, { id: 'nightcrawler', name: 'Nightcrawler' })).toEqual([]);
  });

  it('counts distinct reviewed heroes across the patch, independently of filtered entries', () => {
    const first = season11.heroes[0];
    const repeated = { ...season11, heroes: [...season11.heroes, first] };
    expect(reviewedHeroCount(repeated)).toBe(29);
    expect(heroChanges(repeated, { id: 'nightcrawler', name: 'Nightcrawler' })).toEqual([]);
  });

  it('ships nonempty summaries and paired numbers for the reviewed patch', () => {
    const entries = season11.heroes;
    expect(new Set(entries.map(({ id }) => id)).size).toBe(entries.length);
    expect(entries.length).toBe(29);
    expect(entries.every(({ changes }) => changes.length > 0 && changes.every((change) =>
      change.summary.length > 0 && Boolean(change.before) === Boolean(change.after),
    ))).toBeTrue();
  });
});
