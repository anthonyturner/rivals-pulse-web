import type {
  HeroStats,
  HeroStatsHalfSeason,
  HeroStatsHero,
  HeroStatsMode,
  HeroStatsModeId,
} from '../../../../../contracts/hero-stats.model';
import type { HeroIdentities } from '../../../insights/hero-identity';
import { buildTierListView } from './tier-list-view';

const season = (id: number, startsAt: string | null, endsAt: string | null): HeroStatsHalfSeason => ({
  id,
  label: `Season ${id}`,
  startsAt,
  endsAt,
});
const current = season(10.5, '2026-10-09T09:00:00Z', null);
const previous = season(10, '2026-09-11T09:00:00Z', '2026-10-09T09:00:00Z');

function hero(slug: string, appearances: number, wins: number, tier: HeroStatsHero['tier'] = 'B'): HeroStatsHero {
  return {
    hero: slug,
    appearances,
    wins,
    winRate: (wins / appearances) * 100,
    pickRate: 12.5,
    shrunkWinRate: 50,
    tier,
    kda: null,
    finalHitsAverage: null,
  };
}

function statsOf(overrides: Partial<HeroStats> = {}): HeroStats {
  return {
    status: 'ready',
    minimumMatches: 10,
    halfSeasons: [previous, current],
    halfSeason: current,
    inPlaceOf: null,
    matchesCounted: 146,
    tiers: [
      { name: 'A', heroes: [hero('storm', 12, 8, 'A')] },
      { name: 'C', heroes: [hero('thor', 10, 5, 'C')] },
    ],
    belowMinimum: [{ hero: 'luna-snow', appearances: 4 }],
    ...overrides,
  };
}

const MODES: HeroStatsMode[] = [
  { id: 'all', label: 'Quick Match and Competitive', decidedMatches: 173 },
  { id: 'quick-match', label: 'Quick Match', decidedMatches: 145 },
  { id: 'competitive', label: 'Competitive', decidedMatches: 28 },
  { id: 'arcade', label: 'Arcade', decidedMatches: 0 },
  { id: 'practice', label: 'Practice', decidedMatches: 1 },
];

const nothingPlaced: Partial<HeroStats> = { status: 'not-enough-data', tiers: [], belowMinimum: [] };

const identities: HeroIdentities = new Map([
  ['storm', { name: 'Storm', role: 'Duelist', imageUrl: '/images/heroes/storm.png' }],
]);

describe('buildTierListView', () => {
  it('draws only the tiers that have a hero, best first, once a hero is placed', () => {
    const view = buildTierListView(statsOf(), identities);

    expect(view.state).toBe('ready');
    expect(view.tiers.map((tier) => tier.name)).toEqual(['A', 'C']);
    expect(view.tiers.map((tier) => tier.heroes.length)).toEqual([1, 1]);
  });

  it('writes every figure as a finished label, with names and portraits from the roster', () => {
    const [storm] = buildTierListView(statsOf(), identities).tiers[0].heroes;

    expect(storm).toEqual(
      jasmine.objectContaining({
        name: 'Storm',
        role: 'Duelist',
        imageUrl: '/images/heroes/storm.png',
        winRateLabel: '66.7%',
        pickRateLabel: '12.5%',
        appearancesLabel: '12',
      }),
    );
  });

  it('falls back to a name made from the id for a hero the roster lacks', () => {
    const thor = buildTierListView(statsOf(), identities).tiers[1].heroes[0];

    expect(thor.name).toBe('Thor');
    expect(thor.role).toBeNull();
    expect(thor.imageUrl).toBe('/images/heroes/thor.png');
  });

  it('keeps heroes short of the minimum in the same list whether or not others are placed', () => {
    const view = buildTierListView(statsOf(), identities);

    expect(view.building.map((row) => [row.name, row.requirements[0].label])).toEqual([['Luna Snow', '4 of 10 appearances']]);
  });

  it('says what a hero needs to be placed, with the players only where they are counted', () => {
    expect(buildTierListView(statsOf(), identities).placementLabel).toBe('10 appearances');
    const counted = { minimumPlayers: 2, belowMinimum: [{ hero: 'luna-snow', appearances: 4, players: 1 }] };

    expect(buildTierListView(statsOf(counted), identities).placementLabel).toBe('10 appearances and 2 players');
    expect(buildTierListView(statsOf({ minimumPlayers: 2 }), identities).placementLabel).toBe('10 appearances');
  });

  it('shows a hero with enough appearances waiting on its players as progress toward the players', () => {
    const stats = { ...statsOf(), minimumPlayers: 2, belowMinimum: [{ hero: 'luna-snow', appearances: 12, players: 1 }] };

    expect(buildTierListView(stats, identities).building[0].requirements.map((requirement) => requirement.label)).toEqual(['12 of 10 appearances', '1 of 2 uploaders']);
  });

  it('lists the facts the toolbar shows, in order, once a tier is drawn, and none before', () => {
    expect(buildTierListView(statsOf(), identities).metaParts).toEqual([
      'Started Oct 9, 2026',
      '146 matches with a result',
      'Heroes need 10 appearances to be placed',
      'Each tile: win rate, then pick rate and games.',
    ]);
    expect(buildTierListView(statsOf(nothingPlaced), identities).metaParts).toEqual([]);
  });

  it('draws no tier rows when matches are counted but no hero has enough data', () => {
    const view = buildTierListView(statsOf(nothingPlaced), identities);

    expect(view.state).toBe('building');
    expect(view.tiers).toEqual([]);
    expect(view.decidedMatchesLabel).toBe('146 matches with a result');
  });

  it('is empty, with no tier rows and no building list, when nothing is counted', () => {
    const view = buildTierListView(
      statsOf({ ...nothingPlaced, matchesCounted: 0, halfSeason: null, halfSeasons: [] }),
      identities,
    );

    expect(view.state).toBe('empty');
    expect(view.season).toBeNull();
    expect(view.tiers).toEqual([]);
    expect(view.building).toEqual([]);
    expect(view.decidedMatchesLabel).toBe('0 matches with a result');
  });

  it('leaves out a line whose figures are not finite instead of printing NaN', () => {
    const broken = { ...hero('storm', 12, 8, 'A'), winRate: Number.NaN };
    const view = buildTierListView(statsOf({ tiers: [{ name: 'A', heroes: [broken] }] }), identities);

    expect(view.state).toBe('building');
    expect(JSON.stringify(view)).not.toContain('NaN');
  });

  it('names the previous half-season when it stands in for the current one', () => {
    const view = buildTierListView(statsOf({ halfSeason: previous, inPlaceOf: current }), identities);

    expect(view.season?.label).toBe('Season 10');
    expect(view.fallbackNotice).toContain('Season 10.5 does not have enough data yet');
    expect(view.fallbackNotice).toContain("Season 10's numbers");
  });

  describe('the mode counted', () => {
    const inMode = (mode: HeroStatsModeId, overrides: Partial<HeroStats> = {}): HeroStats =>
      statsOf({ mode, modes: MODES, ...overrides });

    it('names the default blend, with no caveat', () => {
      const view = buildTierListView(inMode('all'), identities);

      expect(view.modeLabel).toBe('Quick Match and Competitive');
      expect(view.modeCaveat).toBeNull();
      expect(view.scopeLabel).toBe('in Quick Match and Competitive for Season 10.5');
    });

    it('names an empty mode and its half-season', () => {
      const view = buildTierListView(
        inMode('competitive', { ...nothingPlaced, matchesCounted: 0 }),
        identities,
      );

      expect(view.state).toBe('empty');
      expect(view.scopeLabel).toBe('in Competitive for Season 10.5');
    });

    it('names the mode in the fall-back notice for a mode on its own, and not for the blend', () => {
      const standIn = { halfSeason: previous, inPlaceOf: current };

      expect(buildTierListView(inMode('competitive', standIn), identities).fallbackNotice).toBe(
        "Season 10.5 does not have enough Competitive data yet, so these are Season 10's Competitive numbers until it does.",
      );
      expect(buildTierListView(inMode('all', standIn), identities).fallbackNotice).toBe(
        "Season 10.5 does not have enough data yet, so these are Season 10's numbers until it does.",
      );
    });

    it('warns that Arcade and Practice are not comparable, and says nothing for the others', () => {
      expect(buildTierListView(inMode('arcade'), identities).modeCaveat).toContain('Arcade');
      expect(buildTierListView(inMode('practice'), identities).modeCaveat).toContain('bots');
      expect(buildTierListView(inMode('quick-match'), identities).modeCaveat).toBeNull();
    });

    it('falls back to the blend for an answer cached before modes existed', () => {
      const view = buildTierListView(statsOf(), identities);

      expect(view.modeLabel).toBe('Quick Match and Competitive');
      expect(view.fallbackNotice).toBeNull();
    });
  });

  it('gives a finished half-season both dates and the latest one a start only', () => {
    expect(buildTierListView(statsOf({ halfSeason: previous }), identities).season?.dateRange).toBe(
      'Sep 11, 2026 to Oct 9, 2026',
    );
    expect(buildTierListView(statsOf(), identities).season?.dateRange).toBe('Started Oct 9, 2026');
  });
});
