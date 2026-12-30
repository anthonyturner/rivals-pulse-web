import type { GameCounts } from '../../../../contracts/game-counts.model';
import { buildGameStatsView } from './game-stats-view';

const COUNTS: GameCounts = {
  matches: 1234,
  players: 56789,
  since: '2026-09-20T02:12:49.000Z',
  halfSeasons: [
    { halfSeason: 10.5, matches: 900, players: 40000 },
    { halfSeason: 10, matches: 334, players: 20000 },
  ],
};

describe('buildGameStatsView', () => {
  it('is loading while the request runs and an error once it has failed', () => {
    expect(buildGameStatsView(undefined)).toEqual({ status: 'loading' });
    expect(buildGameStatsView(null)).toEqual({ status: 'error' });
  });

  it('is empty before any match is recorded, whatever else the answer carries', () => {
    expect(buildGameStatsView({ matches: 0, players: 0, since: null, halfSeasons: [] })).toEqual({ status: 'empty' });
  });

  it('formats the totals as tiles and the earliest match as a UTC date', () => {
    const view = buildGameStatsView(COUNTS);

    expect(view).toEqual(
      jasmine.objectContaining({
        status: 'ready',
        meta: 'Counted from RivalsPulse overlay uploads: what the app has recorded, not everyone who plays Marvel Rivals.',
        tiles: [
          { label: 'Matches · all seasons', value: '1,234' },
          { label: 'Matches · Season 10.5', value: '900' },
          { label: 'Players', value: '56,789' },
          { label: 'Earliest match', value: 'Sep 20, 2026' },
        ],
      }),
    );
  });

  it('formats the matches and players for each half-season, oldest first', () => {
    const view = buildGameStatsView(COUNTS);

    expect(view.status === 'ready' && view.seasons).toEqual([
      { label: 'Season 10', tiles: [{ label: 'Matches counted', value: '334' }, { label: 'Players', value: '20,000' }] },
      { label: 'Season 10.5', tiles: [{ label: 'Matches counted', value: '900' }, { label: 'Players', value: '40,000' }] },
    ]);
  });

  it('keeps both counts visible for every half-season, including zeros', () => {
    const many = Array.from({ length: 9 }, (_, index) => ({ halfSeason: 14 - index / 2, matches: index, players: index }));
    const view = buildGameStatsView({ ...COUNTS, halfSeasons: many });

    expect(view.status === 'ready' && view.seasons.map(({ tiles }) => tiles.map(({ value }) => value))).toEqual(
      Array.from({ length: 9 }, (_, index) => [String(8 - index), String(8 - index)]),
    );
  });

  it('says "Match" for a figure of exactly one', () => {
    const view = buildGameStatsView({ ...COUNTS, matches: 1, halfSeasons: [{ halfSeason: 10.5, matches: 1, players: 1 }] });

    expect(view.status === 'ready' && view.tiles[0].label).toBe('Match · all seasons');
  });

  it('leaves out the earliest match when the answer has no start time', () => {
    const view = buildGameStatsView({ ...COUNTS, since: null });

    expect(view.status === 'ready' && view.tiles.map((tile) => tile.label)).toEqual([
      'Matches · all seasons',
      'Matches · Season 10.5',
      'Players',
    ]);
  });

  it('states no separate half-season figure while one half-season is all there is', () => {
    const view = buildGameStatsView({ ...COUNTS, matches: 900, halfSeasons: [COUNTS.halfSeasons[0]] });

    expect(view.status === 'ready' && view.tiles.map((tile) => tile.label)).toEqual([
      'Matches · all seasons',
      'Players',
      'Earliest match',
    ]);
  });
});
