import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { routes } from '../../../app.routes';
import { heroOf } from '../../insights/hero-matchup.fixtures';
import { season, statsHero, statsOf } from '../../insights/hero-stats.fixtures';

const seasons = [season(10), season(10.5), season(11)];
const current = statsOf([
  { name: 'A', heroes: [statsHero('storm', 1000, 560, 10, 'A'), statsHero('hela', 1000, 560, 2, 'A')] },
  { name: 'C', heroes: [statsHero('thor', 1000, 450, 10, 'C')] },
], {
  halfSeason: season(10.5),
  halfSeasons: seasons,
  inPlaceOf: season(11),
  mode: 'all',
  matchesCounted: 5000,
  modes: [
    { id: 'all', label: 'Quick Match and Competitive', decidedMatches: 5000 },
    { id: 'competitive', label: 'Competitive', decidedMatches: 2000 },
  ],
});
const previous = statsOf([{ name: 'B', heroes: [statsHero('storm', 1000, 500, 8)] }], {
  halfSeason: season(10), halfSeasons: seasons, mode: 'all',
});

describe('Meta Analysis page', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;

  const page = (): HTMLElement => harness.routeNativeElement as HTMLElement;
  const results = (): HTMLElement[] => Array.from(page().querySelectorAll('app-meta-analysis tbody tr'));

  async function refresh(): Promise<void> {
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting(), provideRouter(routes)],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify({ ignoreCancelled: true }));

  it('shows the actual fallback season, classification and previous-window deltas and filters chart and table together', async () => {
    await harness.navigateByUrl('/stats/meta');
    http.expectOne('/api/heroes').flush([
      heroOf('storm', 'Storm', 'Duelist'),
      heroOf('thor', 'Thor', 'Vanguard'),
      heroOf('hela', 'Hela', 'Duelist'),
    ]);
    http.expectOne('/api/hero-stats').flush(current);
    await refresh();
    http.expectOne((request) => request.url === '/api/hero-stats' && request.params.get('halfSeason') === '10').flush(previous);
    await refresh();

    expect(page().textContent).toContain('Season 11 does not have enough data');
    expect(page().textContent).toContain('Season 10.5');
    expect(page().textContent).toContain('Strong meta pick');
    expect(page().textContent).toContain('Popular underperformer');
    expect(page().textContent).toContain('+6.0 pp');
    expect(page().querySelector('app-meta-analysis app-scatter-chart')?.textContent).toContain('Strong meta pick');
    expect(page().querySelector('.scope')?.textContent).toContain('Season 10.5 · Quick Match and Competitive');

    const pulse = page().querySelector('app-meta-analysis app-stat-pulse')!;
    const figures = () => Array.from(pulse.querySelectorAll('dd')).map((element) => element.textContent!.trim());
    expect(Array.from(pulse.querySelectorAll('dt')).map((element) => element.textContent)).toEqual([
      'Matches with a result', 'Heroes evaluated', 'Potential niche picks',
    ]);
    expect(figures()).toEqual(['5,000', '3', '1']);
    expect(pulse.querySelector('app-heartbeat-line')?.getAttribute('aria-hidden')).toBe('true');
    expect(page().querySelector('.meta-summary__scope')).toBeNull();

    const input = page().querySelector<HTMLInputElement>('app-meta-analysis input[type="search"]');
    expect(input).not.toBeNull();
    input!.value = 'thor';
    input!.dispatchEvent(new Event('input'));
    await refresh();

    expect(page().querySelector('app-meta-analysis .results-table tbody')?.textContent).not.toContain('Storm');
    expect(page().querySelector('app-meta-analysis .results-table tbody')?.textContent).toContain('Thor');
    expect(page().querySelector('app-scatter-chart tbody')?.textContent).not.toContain('Storm');
    expect(page().querySelector('app-scatter-chart tbody')?.textContent).toContain('Thor');
    expect(page().textContent).toContain('Comparable data is unavailable for the selected heroes');
    expect(results().length).toBe(2);
    expect(figures()).toEqual(['5,000', '3', '1']);
    expect(page().querySelector('.meta-summary__scope')?.textContent).toContain('all evaluated heroes');
  });

  it('keeps selected filters visible when a new mode has none of the selected roles or labels', async () => {
    await harness.navigateByUrl('/stats/meta');
    http.expectOne('/api/heroes').flush([
      heroOf('storm', 'Storm', 'Duelist'), heroOf('thor', 'Thor', 'Vanguard'),
    ]);
    http.expectOne('/api/hero-stats').flush(current);
    await refresh();
    http.expectOne((request) => request.url === '/api/hero-stats' && request.params.get('halfSeason') === '10').flush(previous);
    await refresh();

    function select(label: string): HTMLSelectElement {
      const labels = Array.from(page().querySelectorAll('app-meta-analysis app-filter-select label'));
      return labels.find((element) => element.querySelector('span')?.textContent?.trim() === label)!
        .querySelector('select')!;
    }
    const filters = [
      ['Role', 'Duelist'], ['Classification', 'Strong meta pick'], ['Observed pattern', 'High win / high pick'],
    ];
    for (const [label, value] of filters) {
      const control = select(label);
      control.value = value;
      control.dispatchEvent(new Event('change'));
    }
    await refresh();
    expect(results().length).toBe(2);

    await harness.navigateByUrl('/stats/meta?season=10.5&mode=competitive');
    http.expectOne((request) => request.url === '/api/hero-stats' && request.params.get('halfSeason') === '10.5').flush(statsOf([
      { name: 'C', heroes: [statsHero('thor', 1000, 450, 10, 'C')] },
    ], { halfSeason: season(10.5), halfSeasons: seasons, mode: 'competitive' }));
    await refresh();
    http.expectOne((request) => request.url === '/api/hero-stats' && request.params.get('halfSeason') === '10').flush(statsOf([], {
      halfSeason: season(10), halfSeasons: seasons, mode: 'competitive',
    }));
    await refresh();

    for (const [label, value] of filters) {
      expect(select(label).value).withContext(label).toBe(value);
      expect(select(label).selectedOptions[0].textContent).withContext(label).toContain('no matching heroes');
    }
    expect(page().textContent).toContain('No heroes match these filters');
    const clear = Array.from(page().querySelectorAll<HTMLButtonElement>('app-meta-analysis button'))
      .find((button) => button.textContent?.trim() === 'Clear filters');
    clear?.click();
    await refresh();
    expect(filters.map(([label]) => select(label).value)).toEqual(['', '', '']);
    expect(page().querySelector('app-meta-analysis .results-table tbody')?.textContent).toContain('Thor');
    expect(page().textContent).toContain('Comparable data is unavailable for the selected heroes');
  });

  it('keeps an empty requested mode distinct from a valid fallback', async () => {
    await harness.navigateByUrl('/stats/meta?season=11&mode=competitive');
    http.expectOne('/api/heroes').flush([]);
    http.expectOne('/api/hero-stats').flush(current);
    http.expectOne((request) => request.url === '/api/hero-stats' &&
      request.params.get('halfSeason') === '11' && request.params.get('mode') === 'competitive').flush(statsOf([], {
      halfSeason: season(11), halfSeasons: seasons, mode: 'competitive', matchesCounted: 0,
    }));
    await refresh();

    expect(page().textContent).toContain('Not enough data for meta analysis');
    expect(page().querySelector('app-meta-analysis app-stat-pulse')).toBeNull();
    expect(page().textContent).not.toContain('Season 11 does not have enough data');
    http.expectNone((request) => request.params.get('halfSeason') === '10.5');
  });
});
