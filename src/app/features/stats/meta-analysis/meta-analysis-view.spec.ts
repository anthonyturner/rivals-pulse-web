import { heroIdentities } from '../../insights/hero-identity';
import { season, statsHero, statsOf } from '../../insights/hero-stats.fixtures';
import { buildTierListView } from '../stats-heroes/hero-tiers/tier-list-view';
import { buildMetaRows, buildMetaScatter, previousSeasonOf, selectMetaRows } from './meta-analysis-view';

const identities = heroIdentities([
  { id: 'storm', name: 'Storm', role: 'Duelist', imageUrl: null },
  { id: 'thor', name: 'Thor', role: 'Vanguard', imageUrl: null },
]);
const episodes = [season(10), season(10.5), season(11)];
const current = statsOf([{ name: 'B', heroes: [statsHero('storm', 1000, 560, 14), statsHero('thor', 1000, 450, 10)] }], {
  halfSeason: season(10.5), halfSeasons: episodes, inPlaceOf: season(11), mode: 'competitive',
});
const previous = statsOf([{ name: 'B', heroes: [statsHero('storm', 1000, 500, 10)] }], {
  halfSeason: season(10), halfSeasons: episodes, mode: 'competitive',
});

describe('meta analysis view', () => {
  it('compares the actual shown half-season with its immediate predecessor in the same mode', () => {
    expect(previousSeasonOf(current)?.id).toBe(10);
    const rows = buildMetaRows(current, identities, previous, 'competitive');
    const storm = rows.find((row) => row.hero === 'storm');
    expect(storm?.priorWinLabel).toBe('+6.0 pp');
    expect(storm?.priorPickLabel).toBe('+4.0 pp');
    expect(rows.find((row) => row.hero === 'thor')?.priorWinLabel).toBe('Unavailable');
  });

  it('withholds a comparison from another season or mode, a fallback, or a missing predecessor', () => {
    expect(buildMetaRows(current, identities, { ...previous, mode: 'all' }, 'competitive')[0].priorWinDelta).toBeNull();
    expect(buildMetaRows(current, identities, { ...previous, halfSeason: season(9.5) }, 'competitive')[0].priorWinDelta).toBeNull();
    expect(buildMetaRows(current, identities, { ...previous, inPlaceOf: season(10.5) }, 'competitive')[0].priorWinDelta).toBeNull();
    expect(buildMetaRows(current, identities, { ...previous, status: 'not-enough-data' }, 'competitive')[0].priorWinDelta).toBeNull();
    expect(previousSeasonOf({ ...current, halfSeasons: [season(9.5), season(10.5)] })).toBeNull();
  });

  it('keeps the tier card, filtered chart and table assessment aligned and preserves tier placement', () => {
    const rows = buildMetaRows(current, identities, previous, 'competitive');
    const filtered = selectMetaRows(rows, '', 'Vanguard', '', 'win');
    expect(filtered.map((row) => row.hero)).toEqual(['thor']);
    const chart = buildMetaScatter(filtered);
    expect(chart?.points[0].figures).toContain(filtered[0].classification);
    const tier = buildTierListView(current, identities).tiers[0];
    expect(tier.name).toBe('B');
    expect(tier.heroes.find((hero) => hero.hero === 'thor')?.classification).toBe(filtered[0].classification);
    expect(selectMetaRows(rows, 'storm', '', '', 'pick').map((row) => row.hero)).toEqual(['storm']);
  });

  it('keeps missing comparisons below real changes and draws no chart from an empty selection', () => {
    const rows = buildMetaRows(current, identities, previous, 'competitive');
    expect(selectMetaRows(rows, '', '', '', 'season-win-delta').map((row) => row.hero)).toEqual(['storm', 'thor']);
    expect(buildMetaScatter([])).toBeNull();
    expect(selectMetaRows(rows, '', '', '', 'win', 'Low win / high pick').map((row) => row.hero)).toEqual(['thor']);
  });
});
