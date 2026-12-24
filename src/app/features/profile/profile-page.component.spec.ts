import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { AuthService, type DashboardResult } from '../../core/auth/auth.service';
import { activityOf, emptyDashboard, linkedDashboard, matchInsightsOf } from '../../core/auth/own-dashboard.fixtures';
import { heroOf } from '../insights/hero-matchup.fixtures';
import { ProfilePageComponent } from './profile-page.component';
import { DEPTH_NOTE } from './profile-view';

describe('ProfilePageComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<ProfilePageComponent>;
  let loadDashboard: jasmine.Spy<() => Promise<DashboardResult>>;

  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const text = (): string => host().textContent ?? '';
  const lead = (): HTMLElement => host().querySelector<HTMLElement>('app-hub-tile.lead') as HTMLElement;
  const leadImage = (): string | null | undefined => lead().querySelector('img')?.getAttribute('src');

  async function open(...answers: DashboardResult[]): Promise<void> {
    loadDashboard = jasmine.createSpy('loadDashboard').and.returnValues(...answers.map((a) => Promise.resolve(a)));
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { loadDashboard } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ProfilePageComponent);
    fixture.detectChanges();
    http.expectOne('/api/heroes').flush([heroOf('storm', 'Storm', 'Duelist'), heroOf('hela', 'Hela', 'Duelist')]);
    await fixture.whenStable();
    fixture.detectChanges();
  }

  afterEach(() => http.verify());

  it('says it is loading until the stats arrive', async () => {
    loadDashboard = jasmine.createSpy('loadDashboard').and.returnValue(new Promise(() => undefined));
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { loadDashboard } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ProfilePageComponent);
    fixture.detectChanges();

    expect(host().querySelector('[aria-busy="true"]')?.textContent).toContain('Loading your stats');
    http.expectOne('/api/heroes').flush([]);
  });

  it('shows the generic art, with no hero name or figures, to a signed-out visitor on the way to sign in', async () => {
    loadDashboard = jasmine.createSpy('loadDashboard').and.returnValue(Promise.resolve({ status: 'signedOut' }));
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { loadDashboard } },
      ],
    });
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ProfilePageComponent);
    fixture.detectChanges();
    http.expectOne('/api/heroes').flush([heroOf('storm', 'Storm', 'Duelist')]);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(leadImage()).toBe('/images/site/banners/my-stats-banner.webp');
    expect(lead().classList).toContain('cover');
    expect(lead().querySelector('app-kind-chip')).toBeNull();
    expect(lead().textContent).not.toMatch(/Storm|\d/);
  });

  describe('for an account with no link', () => {
    beforeEach(() => open({ status: 'ready', dashboard: { linked: false } }));

    it('shows the generic art, with no hero name or figures', () => {
      expect(leadImage()).toBe('/images/site/banners/my-stats-banner.webp');
      expect(lead().querySelector('app-kind-chip')).toBeNull();
      expect(lead().textContent).not.toMatch(/Storm|Hela|\d/);
    });

    it('explains linking and links to the account page', () => {
      expect(host().querySelector('app-state-panel h2')?.textContent).toContain('Link the desktop app');
      expect(text()).toContain('ask it for a link code');
      expect(host().querySelector('a[href="/account"]')).toBeTruthy();
    });

    it('shows no stats', () => {
      expect(host().querySelector('app-profile-figure-list')).toBeNull();
      expect(host().querySelector('app-player-avatar')).toBeNull();
    });

    it('shows no My matches or My insights tables', () => {
      expect(host().querySelector('app-own-activity-tables')).toBeNull();
      expect(host().querySelector('app-profile-match-insights')).toBeNull();
      expect(text()).not.toMatch(/My matches|My insights/);
    });
  });

  describe('for a linked player with no matches', () => {
    beforeEach(() => open({ status: 'ready', dashboard: emptyDashboard() }));

    it('shows the generic art, with no hero name or figures', () => {
      expect(leadImage()).toBe('/images/site/banners/my-stats-banner.webp');
      expect(lead().querySelector('img')?.getAttribute('alt')).toBe('');
      expect(lead().querySelector('app-kind-chip')).toBeNull();
      expect(lead().textContent).not.toMatch(/Storm|Hela|\d/);
    });

    it('shows who is linked and says matches appear after the app uploads one', () => {
      expect(host().querySelector('.player-name')?.textContent).toBe('Aurora');
      expect(host().querySelector('.player img')?.getAttribute('src')).toBe('https://content.overwolf.com/a.png');
      expect(text()).toContain('No matches yet');
      expect(text()).toContain('Matches appear here after the desktop app uploads one.');
    });

    it('states the depth and what may be missing', () => {
      expect(text()).toContain(DEPTH_NOTE);
    });

    it('shows no zero figures', () => {
      expect(host().querySelector('app-profile-figure-list')).toBeNull();
    });

    it('shows no My matches or My insights tables', () => {
      expect(host().querySelector('app-own-activity-tables')).toBeNull();
      expect(host().querySelector('table')).toBeNull();
    });
  });

  describe('when the stats cannot be read', () => {
    beforeEach(() => open({ status: 'unavailable' }, { status: 'ready', dashboard: linkedDashboard() }));

    it('shows the generic art, with no hero name or figures', () => {
      expect(leadImage()).toBe('/images/site/banners/my-stats-banner.webp');
      expect(lead().querySelector('app-kind-chip')).toBeNull();
      expect(lead().textContent).not.toMatch(/Storm|Hela|\d/);
    });

    it('says so and offers to try again', () => {
      expect(host().querySelector('[role="status"] h2')?.textContent).toContain('unavailable');
      expect(host().querySelector('button')?.textContent).toContain('Try again');
    });

    it('shows no tables while it cannot read them', () => {
      expect(host().querySelector('table')).toBeNull();
    });

    it('asks again, and shows the stats when the second answer is good', async () => {
      (host().querySelector('button') as HTMLButtonElement).click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(loadDashboard).toHaveBeenCalledTimes(2);
      expect(host().querySelector('.player-name')?.textContent).toBe('Aurora');
    });

    it('moves focus to the result heading after a retry, since the button is gone', async () => {
      document.body.appendChild(host());
      (host().querySelector('button') as HTMLButtonElement).click();
      await fixture.whenStable();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.activeElement).toBe(host().querySelector('.player-name'));
      host().remove();
    });
  });

  it('shows private rolling data, after-result samples, and selectable sessions from the one dashboard read', async () => {
    await open({ status: 'ready', dashboard: linkedDashboard({ matchInsights: matchInsightsOf() }) });
    const insights = host().querySelector('app-profile-match-insights') as HTMLElement;

    expect(insights.textContent).toContain('Rolling win rate');
    expect(insights.querySelector('.rolling-latest strong')?.textContent).toContain('60%');
    expect(insights.querySelectorAll('.readings tbody tr').length).toBe(2);
    expect(insights.textContent).toContain('After two losses');
    expect(insights.textContent).toContain('No results');
    expect(insights.textContent).toContain('1 match without a result');
    expect(insights.textContent).toContain('Most recorded hero time');
    expect(insights.textContent).toContain('Storm');
    expect(insights.textContent).toContain('2m 45s');
    expect(insights.querySelector('app-stat-pulse')?.textContent).toContain('15.0 / 6.0 / 9.0');
    expect(insights.querySelector('app-stat-pulse app-heartbeat-line[aria-hidden="true"]')).not.toBeNull();
    expect(insights.textContent).toContain('Average per match over 2 matches that recorded all three figures.');
    expect(insights.textContent).toContain('full match duration yet');

    const select = insights.querySelector('select') as HTMLSelectElement;
    select.selectedIndex = 1;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(insights.querySelector('.session-figures')?.textContent).toContain('0 wins, 1 loss');
    const figures = Array.from(insights.querySelectorAll('app-stat-pulse dd')).map((value) => value.textContent?.trim());
    expect(figures).toEqual(['2', '0%', 'Unavailable']);
    expect(insights.querySelector('.session-figures')?.textContent).not.toContain('Storm');
    expect(loadDashboard).toHaveBeenCalledTimes(1);
  });

  it('shows the verified coverage and samples for each duration range', async () => {
    const empty = { matches: 0, wins: 0, losses: 0, winRate: null };
    await open({ status: 'ready', dashboard: linkedDashboard({ matchInsights: matchInsightsOf({
      durationBuckets: [empty, { matches: 3, wins: 1, losses: 1, winRate: 0.5 }, empty, empty],
    }) }) });
    const section = host().querySelector('[aria-labelledby="profile-duration-title"]') as HTMLElement;
    expect(section.textContent).toContain('3 of 22 eligible matches');
    expect(section.querySelectorAll('tbody tr').length).toBe(4);
    const range = section.querySelectorAll('tbody tr')[1];
    expect(range.textContent).toContain('8–12 min');
    expect(range.textContent).toContain('1 match without a result');
    expect(range.textContent).toContain('50%');
  });

  it('shows waiting and missing-data states without inventing readings or durations', async () => {
    await open({ status: 'ready', dashboard: linkedDashboard({ matchInsights: matchInsightsOf({
      rolling: { windowSize: 20, decidedMatches: 19, points: [] },
      sessionCount: 0,
      recentSessions: [],
    }) }) });
    const insights = host().querySelector('app-profile-match-insights') as HTMLElement;

    expect(insights.textContent).toContain('19 of 20 decided matches');
    expect(insights.querySelector('svg')).toBeNull();
    expect(insights.textContent).toContain('No Competitive or Quick Match sessions recorded yet');
    expect(insights.textContent).toContain('full match duration yet');
  });

  describe('for a linked player with matches', () => {
    beforeEach(() => open({ status: 'ready', dashboard: linkedDashboard({ activity: activityOf('Tokyo 2099') }) }));

    it('leads with the most played hero: its portrait, its name and its record', () => {
      expect(leadImage()).toBe('/images/heroes/storm.png');
      expect(lead().classList).toContain('portrait');
      expect(lead().querySelector('h2')?.textContent?.trim()).toBe('Storm');
      expect(lead().querySelector('app-kind-chip')?.textContent).toContain('Most played');
      expect(lead().querySelector('.description')?.textContent).toBe('9 matches, 66.7% win rate');
    });

    it('shows the avatar and the in-game name', () => {
      expect(host().querySelector('.player-name')?.textContent).toBe('Aurora');
      expect(host().querySelector('.player img')?.getAttribute('src')).toBe('https://content.overwolf.com/a.png');
    });

    it('falls back to the first letter of the name when the avatar does not load', async () => {
      host().querySelector('.player img')?.dispatchEvent(new Event('error'));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(host().querySelector('.player img')).toBeNull();
      expect(host().querySelector('.player .player-avatar--initial')?.textContent?.trim()).toBe('A');
    });

    it('shows no level, rank or Discord handle', () => {
      expect(text()).not.toMatch(/\blevel\b|\brank\b|discord/i);
    });

    it('shows the overview figures', () => {
      expect(text()).toContain('20 matches, played between');
      expect(text()).toContain('55.6%');
      expect(text()).toContain('15.0 / 6.0 / 9.0');
      expect(text()).toContain('8.0');
    });

    it('lists the most played heroes, each linking to the Heroes page', () => {
      const names = Array.from(host().querySelectorAll('app-community-hero-list .name-link')).map((a) =>
        a.textContent?.trim(),
      );

      expect(names).toEqual(['Storm', 'Hela']);
      expect(text()).toContain('66.7%');
    });

    it('shows per-minute figures with their sample sizes, and says not counted for a blank', () => {
      expect(text()).toContain('1,235');
      expect(text()).toContain('From 14 hero-matches.');
      expect(text()).toContain('rough guide');
      expect(text()).toContain('Not counted');
    });

    it('shows records and the streak', () => {
      expect(text()).toContain('Most kills');
      expect(text()).toContain('Hela, Oct 12, 2026');
      expect(text()).toContain('Longest win streak');
    });

    it('lists the latest matches', () => {
      const matches = host().querySelectorAll('.recent .match');

      expect(matches.length).toBe(3);
      expect(matches[0].textContent).toContain('Win');
      expect(matches[0].textContent).toContain('Storm');
      expect(matches[0].textContent).toContain('12 / 4 / 9');
      expect(matches[2].textContent).toContain('No result recorded');
    });

    it('states the depth and what may be missing', () => {
      expect(text()).toContain('about six months');
      expect(text()).toContain('9 October 2026');
    });

    it('lists My matches by map, mode and day, with the win rate of each', () => {
      const section = host().querySelector('[aria-labelledby="profile-matches"]');
      const titles = Array.from(section?.querySelectorAll('h3') ?? []).map((h) => h.textContent?.trim());

      expect(section?.querySelector('h2')?.textContent).toBe('My matches');
      expect(titles).toEqual(['Win rate by map', 'Game modes played', 'Your last 30 days played']);
      expect(section?.textContent).toContain('Tokyo 2099');
      expect(section?.textContent).toContain('Quick Match');
      expect(section?.textContent).toContain('Thu 29 Oct');
      expect(section?.textContent).toContain('75%');
      expect(section?.textContent).toContain('Days are UTC.');
    });

    it('lists My insights by weekday, time of day and place in a play session', () => {
      const section = host().querySelector('[aria-labelledby="profile-insights"]');
      const titles = Array.from(section?.querySelectorAll('h3') ?? []).map((h) => h.textContent?.trim());

      expect(section?.querySelector('h2')?.textContent).toBe('My insights');
      expect(titles).toEqual(['Day of the week', 'Time of day', 'Place in a play session']);
      expect(section?.textContent).toContain('Thursday');
      expect(section?.textContent).toContain('08:00 to 11:59');
      expect(section?.textContent).toContain('Match 1');
    });

    it('draws no NaN, undefined or null in the activity tables', () => {
      const tables = Array.from(host().querySelectorAll('app-own-activity-tables')).map((el) => el.textContent);

      expect(tables.length).toBe(2);
      expect(tables.join(' ')).not.toMatch(/NaN|undefined|null/);
    });

    it('has no truncation notice when everything was read', () => {
      expect(host().querySelector('app-notice')).toBeNull();
    });

    it('draws no figure as a bare 0 where the app recorded nothing', () => {
      const blanks = Array.from(host().querySelectorAll('.value--missing')).map((el) => el.textContent);

      expect(blanks.length).toBeGreaterThan(0);
      expect(blanks.every((blank) => blank === 'Not counted')).toBeTrue();
    });
  });

  it('tells the reader when more matches existed than were read', async () => {
    await open({ status: 'ready', dashboard: linkedDashboard({}, true) });

    expect(host().querySelector('app-notice')?.textContent).toContain('more matches than we read');
  });

  it('does not navigate to sign-in when the page was left before a late 401 arrived', async () => {
    let answerLate: (result: DashboardResult) => void = () => undefined;
    loadDashboard = jasmine.createSpy('loadDashboard').and.returnValue(new Promise((resolve) => (answerLate = resolve)));
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { loadDashboard } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(ProfilePageComponent);
    fixture.detectChanges();
    http.expectOne('/api/heroes').flush([]);
    fixture.destroy();

    answerLate({ status: 'signedOut' });
    await Promise.resolve();
    await Promise.resolve();

    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows a second account only its own activity, never that of the first', async () => {
    loadDashboard = jasmine.createSpy('loadDashboard').and.returnValues(
      Promise.resolve({ status: 'ready', dashboard: linkedDashboard({ activity: activityOf('Hydra Base') }) }),
      Promise.resolve({ status: 'ready', dashboard: linkedDashboard({ activity: activityOf('Klyntar') }) }),
    );
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { loadDashboard } },
      ],
    });
    http = TestBed.inject(HttpTestingController);

    // The hero names are read once and shared, so only the first page asks for them.
    const render = async (askForHeroes: boolean): Promise<string> => {
      fixture = TestBed.createComponent(ProfilePageComponent);
      fixture.detectChanges();
      if (askForHeroes) {
        http.expectOne('/api/heroes').flush([heroOf('storm', 'Storm', 'Duelist'), heroOf('hela', 'Hela', 'Duelist')]);
      }
      await fixture.whenStable();
      fixture.detectChanges();

      return text();
    };

    const first = await render(true);
    fixture.destroy();
    const second = await render(false);

    expect(first).toContain('Hydra Base');
    expect(second).toContain('Klyntar');
    expect(second).not.toContain('Hydra Base');
  });

  it('sends a visitor whose session has ended to sign in, and back here after', async () => {
    loadDashboard = jasmine.createSpy('loadDashboard').and.resolveTo({ status: 'signedOut' });
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { loadDashboard } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(ProfilePageComponent);
    fixture.detectChanges();
    http.expectOne('/api/heroes').flush([]);
    await fixture.whenStable();

    expect(navigate).toHaveBeenCalledOnceWith(['/sign-in'], { queryParams: { next: '/profile' } });
    expect(host().querySelector('table')).toBeNull();
    expect(text()).not.toMatch(/My matches|My insights/);
  });
});
