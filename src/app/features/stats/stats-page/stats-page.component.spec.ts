import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection, RESPONSE_INIT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router, TitleStrategy } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { routes } from '../../../app.routes';
import { PageMetaTitleStrategy } from '../../../core/seo/page-meta-title.strategy';
import { SITE_ORIGIN } from '../../../core/seo/site-meta';
import { ThinContent } from '../../../core/seo/thin-content';
import { NotFoundComponent } from '../../../shared/components/not-found/not-found.component';
import { emptyFigures, figuresOf, heroFigures } from '../../insights/community-extended.fixtures';
import { heroOf } from '../../insights/hero-matchup.fixtures';
import { statsHero, statsOf } from '../../insights/hero-stats.fixtures';
import { recordRows, recordsOf } from '../../records/pulse-records.fixtures';
import { STATS_TABS, statsTabLink, statsTabTitle } from '../stats-tabs';

describe('The Stats hub', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;

  const page = (): HTMLElement => harness.routeNativeElement as HTMLElement;
  const heading = (): string => page().querySelector('h1')?.textContent?.trim() ?? '';
  const meta = (name: string): string | null =>
    document.head.querySelector(`meta[name="${name}"]`)?.getAttribute('content') ?? null;
  const canonical = (): string | null =>
    document.head.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null;

  /** Opens an address and leaves every request the tab makes unanswered: these specs look at the hub, not the numbers. */
  async function open(url: string): Promise<unknown> {
    const component = await harness.navigateByUrl(url);

    await harness.fixture.whenStable();
    harness.detectChanges();

    return component;
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(routes),
        { provide: TitleStrategy, useExisting: PageMetaTitleStrategy },
        { provide: RESPONSE_INIT, useValue: { status: 200 } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    http.match(() => true);
    document.head
      .querySelectorAll('meta[name="robots"], meta[name="description"], link[rel="canonical"]')
      .forEach((tag) => tag.remove());
  });

  describe('the page layout', () => {
    for (const tab of STATS_TABS) {
      it(`starts ${tab.label} with its heading and content without repeated section navigation`, async () => {
        await open(statsTabLink(tab));

        expect(heading()).toBe(tab.heading);
        expect(page().querySelector('.stats-page__bar, nav[aria-label="Stats sections"]')).toBeNull();
        expect(page().querySelector('app-page-header')?.nextElementSibling).toBe(page().querySelector('.stats-page__panel'));
      });
    }

    it('updates the shared heading when moving between Stats pages', async () => {
      await open('/stats');
      const pageHeader = page().querySelector('app-page-header');
      await open('/stats/roles');
      expect(heading()).toBe('Marvel Rivals role stats');
      await open('/stats');
      expect(heading()).toBe('Marvel Rivals community stats');
      expect(page().querySelector('app-page-header')).toBe(pageHeader);
    });
  });

  describe('moving between pages that report thin content', () => {
    it('raises no error going from the Overview into Records, out to Roles, and on to the old Records page', async () => {
      const errors = spyOn(console, 'error');

      await open('/stats');
      await open('/stats/records');
      await open('/stats/roles');
      await open('/records');

      expect(errors).not.toHaveBeenCalled();
      expect(heading()).toBe('Pulse Records');
    });
  });

  describe('each tab', () => {
    for (const tab of STATS_TABS) {
      it(`${tab.label} has its own heading, title, description and address`, async () => {
        await open(statsTabLink(tab));

        expect(heading()).toBe(tab.heading);
        expect(TestBed.inject(Title).getTitle()).toBe(statsTabTitle(tab));
        expect(meta('description')).toBe(tab.description);
      });
    }

    it('names its own address as its canonical one once it has content, and none before', async () => {
      await open('/stats/records');

      expect(canonical()).toBeNull();

      http.expectOne('/api/heroes').flush([]);
      http.expectOne('/api/records').flush(recordsOf({ kills: recordRows(6) }));
      await harness.fixture.whenStable();
      harness.detectChanges();

      expect(canonical()).toBe(`${SITE_ORIGIN}/stats/records`);
      expect(meta('robots')).toBeNull();
    });
  });

  describe('Heroes', () => {
    const READY_STATS = statsOf([
      { name: 'S', heroes: [statsHero('storm', 20, 14, 13.4, 'S')] },
      { name: 'B', heroes: [statsHero('hela', 30, 15, 20.1)] },
    ]);

    async function answerHeroes(stats: unknown, figures: unknown = figuresOf({}, [heroFigures('hela', { damage: 1050 })])): Promise<void> {
      http.expectOne('/api/community/figures').flush(figures as object);
      http.expectOne('/api/heroes').flush([heroOf('storm', 'Storm', 'Duelist'), heroOf('hela', 'Hela', 'Duelist')]);
      http.expectOne('/api/hero-stats').flush(stats as object);
      await harness.fixture.whenStable();
      harness.detectChanges();
    }

    it('shows community hero figures and a table on Hero Stats', async () => {
      await open('/stats/heroes');
      await answerHeroes(READY_STATS);

      expect(page().querySelector('app-stats-heroes app-community-heroes-tab')).not.toBeNull();
      expect(page().textContent).toContain('Most picked');
      expect(page().querySelector('app-stats-heroes app-hero-table table')).not.toBeNull();
      expect(page().querySelector('app-hero-tiers')).toBeNull();
    });

    it('redirects the old tier layout to the dedicated Tier Lists page and canonical', async () => {
      await open('/stats/heroes?view=tiers');
      http.expectNone('/api/community/figures');
      http.expectOne('/api/heroes').flush([heroOf('storm', 'Storm', 'Duelist'), heroOf('hela', 'Hela', 'Duelist')]);
      http.expectOne('/api/hero-stats').flush(READY_STATS);
      await harness.fixture.whenStable();
      harness.detectChanges();

      expect(heading()).toBe('Marvel Rivals tier lists');
      expect(TestBed.inject(Router).url).toBe('/stats/tier-list');
      expect(page().querySelector('app-hero-tiers .tier-row')).not.toBeNull();
      expect(page().querySelector('app-hero-table, app-scatter-chart, app-community-heroes-tab')).toBeNull();
      expect(canonical()).toBe(`${SITE_ORIGIN}/stats/tier-list`);
    });

    it('redirects legacy tier filter links and preserves scope on the contextual Meta Analysis link', async () => {
      await open('/stats/heroes?view=tiers&season=10.5&mode=competitive');
      expect(TestBed.inject(Router).url).toBe('/stats/tier-list?season=10.5&mode=competitive');
      http.expectNone('/api/community/figures');
      http.expectOne('/api/heroes').flush([heroOf('storm', 'Storm', 'Duelist'), heroOf('hela', 'Hela', 'Duelist')]);
      http.expectOne('/api/hero-stats').flush(READY_STATS);
      http.expectOne('/api/hero-stats?halfSeason=10.5&mode=competitive').flush(READY_STATS);
      await harness.fixture.whenStable();
      harness.detectChanges();

      const link = page().querySelector('app-hero-tiers a[href^="/stats/meta"]');
      expect(link?.getAttribute('href')).toBe('/stats/meta?season=10.5&mode=competitive');
    });

    it('is a page with content once a number section has data: an ad, indexable, with its own canonical', async () => {
      await open('/stats/heroes');
      await answerHeroes(READY_STATS);

      expect(TestBed.inject(ThinContent).thin()).toBeFalse();
      expect(meta('robots')).toBeNull();
      expect(canonical()).toBe(`${SITE_ORIGIN}/stats/heroes`);
    });

    it('is thin, with no ad and noindex, when neither number section has data', async () => {
      await open('/stats/heroes');
      await answerHeroes(statsOf([], { matchesCounted: 12 }), emptyFigures());

      expect(TestBed.inject(ThinContent).thin()).toBeTrue();
      expect(meta('robots')).toBe('noindex');
      expect(canonical()).toBeNull();
    });

    it('is not thin while only one of the two sections has data', async () => {
      await open('/stats/heroes');
      await answerHeroes(statsOf([], { matchesCounted: 12 }));

      expect(TestBed.inject(ThinContent).thin()).toBeFalse();
    });
  });

  describe('Maps', () => {
    const READY_MAPS = {
      status: 'ready',
      minimums: { overviewMatches: 10, mapMatches: 10, lengthMatches: 10 },
      halfSeasons: [],
      halfSeason: { id: 10.5, label: 'Season 10.5', startsAt: '2026-10-09T09:00:00Z', endsAt: null },
      inPlaceOf: null,
      matchesCounted: 12,
      maps: [{ map: 'Midtown', winRate: 52 }],
      mapsBelowMinimum: [],
      modeMix: null,
      averageLengthMinutes: null,
      perDay: null,
    };

    async function answerMaps(body: unknown): Promise<void> {
      await open('/stats/maps');
      http.expectOne('/api/community/matches').flush(body as object);
      await harness.fixture.whenStable();
      harness.detectChanges();
    }

    it('asks not to be indexed, with no ad, while no map has a win rate', async () => {
      await answerMaps({ ...READY_MAPS, maps: [] });

      expect(page().querySelector('app-stats-maps')).not.toBeNull();
      expect(TestBed.inject(ThinContent).thin()).toBeTrue();
      expect(meta('robots')).toBe('noindex');
      expect(canonical()).toBeNull();
    });

    it('is a page with content, indexable with its own canonical, once one map has a win rate', async () => {
      await answerMaps(READY_MAPS);

      expect(page().textContent).toContain('Midtown');
      expect(TestBed.inject(ThinContent).thin()).toBeFalse();
      expect(meta('robots')).toBeNull();
      expect(canonical()).toBe(`${SITE_ORIGIN}/stats/maps`);
    });
  });

  it('sends an address that names no tab to the not-found page', async () => {
    const component = await open('/stats/nowhere');

    expect(component).toBeInstanceOf(NotFoundComponent);
  });
});
