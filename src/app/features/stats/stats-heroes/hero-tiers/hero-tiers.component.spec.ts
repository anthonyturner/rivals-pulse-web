import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import type { HeroStats, HeroStatsHalfSeason, HeroStatsHero } from '../../../../../contracts/hero-stats.model';
import { heroIdentities } from '../../../insights/hero-identity';
import { HeroTiersComponent } from './hero-tiers.component';
import { buildTierListView } from './tier-list-view';

const current: HeroStatsHalfSeason = {
  id: 10.5,
  label: 'Season 10.5',
  startsAt: '2026-10-09T09:00:00Z',
  endsAt: null,
};

function hero(slug: string, appearances: number, wins: number, tier: HeroStatsHero['tier']): HeroStatsHero {
  return {
    hero: slug,
    appearances,
    wins,
    winRate: (wins / appearances) * 100,
    pickRate: 10,
    shrunkWinRate: 50,
    tier,
    kda: null,
    finalHitsAverage: null,
  };
}

const empty: HeroStats = {
  status: 'not-enough-data',
  minimumMatches: 10,
  halfSeasons: [],
  halfSeason: null,
  inPlaceOf: null,
  matchesCounted: 0,
  tiers: [],
  belowMinimum: [],
};
const building: HeroStats = {
  ...empty,
  halfSeasons: [current],
  halfSeason: current,
  matchesCounted: 3,
  belowMinimum: [
    { hero: 'storm', appearances: 4 },
    { hero: 'thor', appearances: 2 },
  ],
};
const placed: HeroStats = {
  ...building,
  status: 'ready',
  matchesCounted: 146,
  tiers: [{ name: 'A', heroes: [hero('storm', 12, 8, 'A'), hero('hela', 20, 14, 'A')] }],
  belowMinimum: [{ hero: 'thor', appearances: 2 }],
};

describe('HeroTiersComponent', () => {
  let element: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideRouter([])] });
  });

  function show(stats: HeroStats): void {
    const fixture = TestBed.createComponent(HeroTiersComponent);

    fixture.componentRef.setInput('view', buildTierListView(stats, heroIdentities([])));
    fixture.detectChanges();
    element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).not.toContain('NaN');
    expect(element.textContent).not.toContain('undefined');
  }

  const text = (selector: string): string[] =>
    Array.from(element.querySelectorAll(selector)).map((node) => node.textContent?.trim().replace(/\s+/g, ' ') ?? '');

  it('draws art-led hero tiles that link to their hero', () => {
    show(placed);
    const tile = element.querySelector('app-tier-rows app-hero-tile');

    expect(tile?.classList).toContain('art-led');
    expect(tile?.querySelector('a')?.getAttribute('href')).toMatch(/^\/heroes\//);
  });

  it('shows the placed hero and actual uploader count on a single qualifying appearance', () => {
    show({
      ...placed, minimumMatches: 1, minimumPlayers: 1, matchesCounted: 1,
      tiers: [{ name: 'C', heroes: [{ ...hero('storm', 1, 1, 'C'), players: 1 }] }],
      belowMinimum: [],
    });

    expect(text('.hero-caption')).toEqual([', pick rate 10.0% pick · , 1 game · , 1 uploader']);
    expect(element.querySelector('.building')).toBeNull();
  });

  it('shows both placement requirements, exact anonymous recorder totals and a larger portrait', () => {
    show({
      ...placed, minimumPlayers: 2,
      belowMinimum: [
        { hero: 'gambit', appearances: 151, players: 1, soleRecorderAppearances: 151 },
        { hero: 'storm', appearances: 4, players: 2 },
      ],
    });
    expect(text('.building-count')).toEqual([
      '151 of 10 appearances', '1 of 2 uploaders', '4 of 10 appearances', '2 of 2 uploaders',
    ]);
    expect(text('.requirement-status')).toEqual(['Complete', 'Waiting', 'Waiting', 'Complete']);
    expect(text('.recorder-details span')).toEqual([
      'Uploader 1 recorded 151 appearances', 'Uploader 2 waiting · 0 appearances', 'Individual uploader totals unavailable.',
    ]);
    expect(element.querySelector('.building-list img')?.getAttribute('width')).toBe('72');
    const tile = element.querySelector('app-tier-rows app-hero-tile') as HTMLElement;
    expect(['84px', '72px']).toContain(getComputedStyle(tile).getPropertyValue('--hero-thumb').trim());
  });

  it('draws a row for each tier that has a hero, with the placed heroes and their sample', () => {
    show(placed);

    expect(text('.tier-letter')).toEqual(['A']);
    expect(text('.hero-name')).toEqual(['Storm', 'Hela']);
    expect(text('.hero-rate')).toEqual([', win rate 66.7%', ', win rate 70.0%']);
    expect(text('.hero-caption')).toEqual([
      ', pick rate 10.0% pick · , 12 games',
      ', pick rate 10.0% pick · , 20 games',
    ]);
  });

  it('shows the raw observed pattern when a tiered hero has an inconclusive classification', () => {
    show(placed);
    expect(text('.hero-meta')).toEqual(['Inconclusive', 'Inconclusive']);
    expect(text('.hero-observed')).toEqual(['High win / high pick', 'High win / high pick']);
  });

  it('lists the tiers and heroes as lists, and announces each tier with its letter and count', () => {
    show(placed);

    expect(element.querySelectorAll('ol.tiers > li').length).toBe(1);
    expect(element.querySelectorAll('ul.hero-grid > li').length).toBe(2);
    expect(text('.tier-label')).toEqual(['Tier A, 2 heroes']);
    expect(element.querySelector('app-tier-rows :is(dl, abbr, table)')).toBeNull();
  });

  it('heads each tier one level under the section heading, so the heading order does not skip', () => {
    show(placed);

    expect(element.querySelector('.tier-label')?.tagName).toBe('H3');
    expect(element.querySelector('.building h3')?.textContent).toContain('Progress toward a tier');
  });

  it('says "1 hero" for a tier of one', () => {
    show({ ...placed, tiers: [{ name: 'S', heroes: [hero('storm', 12, 8, 'S')] }] });

    expect(text('.tier-label')[0]).toBe('Tier S, 1 hero');
  });

  it('shows a partial dataset as placed heroes plus the rest as not enough data yet, in the same structure', () => {
    show(placed);

    expect(text('.building h3')).toEqual(['Progress toward a tier']);
    expect(text('.tier-sample dt')).toEqual(['Matches with a result', 'Heroes placed']);
    expect(text('.tier-sample dd')).toEqual(['146', '2']);
    expect(element.querySelector('.tier-sample app-heartbeat-line[aria-hidden="true"]')).not.toBeNull();
    expect(text('.building-name')).toEqual(['Thor']);
    expect(text('.building-count')).toEqual(['2 of 10 appearances']);
    expect(text('.building .section-heading p')).toEqual(['Heroes need 10 appearances before they are placed in a tier.']);
    expect(element.querySelectorAll('.tier-row').length).toBe(1);
  });

  it('draws no tier rows while no hero has enough data, and says how many matches are counted', () => {
    show(building);

    expect(text('app-state-panel h3')).toEqual(['Not enough data yet in Quick Match and Competitive for Season 10.5']);
    expect(text('.tier-sample dd')).toEqual(['3', '0']);
    expect(text('app-state-panel p')[0]).toContain('built from matches that RivalsPulse players record');
    expect(element.querySelector('.tier-row')).toBeNull();
    expect(text('.building-count')).toEqual(['4 of 10 appearances', '2 of 10 appearances']);
  });

  it('draws a designed empty state when nothing is counted', () => {
    show(empty);

    expect(text('app-state-panel h3')).toEqual(['Not enough data yet in Quick Match and Competitive']);
    expect(text('.state-count')[0]).toBe('No matches with a result in Quick Match and Competitive so far.');
    expect(element.querySelector('app-stat-pulse')).toBeNull();
    expect(element.querySelector('.tier-row')).toBeNull();
    expect(element.querySelector('.building')).toBeNull();
  });
});
