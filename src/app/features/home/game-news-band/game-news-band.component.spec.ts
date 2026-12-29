import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import type { HomeContent } from '../home-content.model';
import { emptyHomeContent, fullHomeContent } from '../home-content.fixtures';
import { GameNewsBandComponent } from './game-news-band.component';

const season = { id: 10.5, label: 'Season 10.5', startsAt: '2026-10-09T09:00:00Z', endsAt: null };
const stats = {
  status: 'ready',
  minimumMatches: 10,
  halfSeasons: [season],
  halfSeason: season,
  inPlaceOf: null,
  matchesCounted: 149,
  tiers: [],
  belowMinimum: [],
};

describe('GameNewsBandComponent', () => {
  let fixture: ComponentFixture<GameNewsBandComponent>;
  let http: HttpTestingController;
  let element: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    spyOn(console, 'error');
  });

  afterEach(() => http.verify());

  async function render(content: HomeContent, answer: object | 'fail' = stats): Promise<void> {
    fixture = TestBed.createComponent(GameNewsBandComponent);
    element = fixture.nativeElement;
    fixture.componentRef.setInput('content', content);
    fixture.detectChanges();

    if (answer === 'fail') {
      http.expectOne('/api/hero-stats').flush('down', { status: 500, statusText: 'Server Error' });
    } else {
      http.expectOne('/api/hero-stats').flush(answer);
    }

    await fixture.whenStable();
    fixture.detectChanges();
  }

  const text = (node: Element | null): string => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  describe('with all the news', () => {
    beforeEach(async () => render(fullHomeContent));

    it('is one band labelled by its h2, holding every block, and no aside', () => {
      const band = element.querySelector('section.band');
      const heading = element.querySelector('h2');

      expect(text(heading)).toBe("What's new in the game");
      expect(band?.getAttribute('aria-labelledby')).toBe(heading?.id);
      expect(band?.querySelectorAll('h3').length).toBe(5);
      expect(element.querySelectorAll('h1, h2').length).toBe(1);
      expect(element.querySelector('aside')).toBeNull();
    });

    it('sets the blocks in three columns: season and hero, updates, then the spotlight and events', () => {
      const columns = Array.from(element.querySelectorAll('.news__col'));

      expect(columns.map((column) => column.querySelectorAll('h3').length)).toEqual([2, 1, 2]);
      expect(columns[2].querySelector('.actions__watch')).toBeTruthy();
    });

    it('lists the blocks in order: season, newest hero, updates, spotlight, events', () => {
      expect(Array.from(element.querySelectorAll('h3')).map(text)).toEqual([
        'Season status',
        'Newest hero',
        'Latest news and patch notes',
        'Step into Season 10 // Dev Vision Vol. 21',
        'Events and rewards',
      ]);
    });

    it('dates the season from the latest half-season once the hero stats arrive', () => {
      expect(text(element.querySelector('.block'))).toContain('October 9, 2026 – ongoing');
    });

    it('puts the type and date of each update above its title', () => {
      const items = Array.from(element.querySelectorAll('.list__link'));

      expect(items.map((item) => text(item.querySelector('app-eyebrow')))).toEqual([
        'Patch Notes · Oct 1',
        'Patch Notes · Oct 2',
        'Patch Notes · Oct 3',
      ]);
      expect(items.every((item) => item.firstElementChild?.tagName === 'APP-EYEBROW')).toBeTrue();
      expect(items.every((item) => item.querySelector('.list__title') !== null)).toBeTrue();
    });

    it('puts the type and date of the season update above the spotlight heading, with the heading unchanged', () => {
      const spotlight = element.querySelector('section[aria-labelledby="game-news-spotlight"]') as HTMLElement;
      const heading = spotlight.querySelector('h3') as HTMLElement;

      expect(text(spotlight.firstElementChild)).toBe('Season Update · October 9, 2026');
      expect(spotlight.firstElementChild?.nextElementSibling).toBe(heading);
      expect(spotlight.firstElementChild?.tagName).toBe('APP-EYEBROW');
      expect(text(heading)).toBe('Step into Season 10 // Dev Vision Vol. 21');
    });

    it('labels no block heading, and not the band, with an eyebrow', () => {
      expect(element.querySelector('.band__head app-eyebrow')).toBeNull();
      expect(element.querySelectorAll('section.block > app-eyebrow').length).toBe(1);
    });

    it('links the updates and the tuning post to the official site in a new tab', () => {
      const links = Array.from(element.querySelectorAll<HTMLAnchorElement>('a[target]'));
      expect(text(element.querySelector('a[href="/balance-changes"]'))).toBe('Balance changes');

      expect(links.length).toBeGreaterThan(0);
      expect(links.every((link) => link.target === '_blank' && link.rel.includes('noopener'))).toBeTrue();
      expect(element.querySelectorAll('.list__link').length).toBe(3);
    });

    it('asks the page to open the video when "Watch update video" is pressed', () => {
      let asked = 0;

      fixture.componentInstance.watchVideo.subscribe(() => asked++);
      (element.querySelector('.actions__watch') as HTMLButtonElement).click();

      expect(asked).toBe(1);
      expect(text(element.querySelector('.actions__watch'))).toBe('Watch update video');
    });

    it('links the full season update beside the button', () => {
      const link = element.querySelector('.actions a');

      expect(text(link)).toContain('Read season update');
      expect(link?.getAttribute('href')).toBe('https://example.com/season');
    });
  });

  it('uses the current publisher poster and hides it if it fails to load', async () => {
    await render(fullHomeContent);
    const poster = element.querySelector<HTMLImageElement>('.spotlight__poster')!;

    expect(poster.getAttribute('src')).toBe('https://example.com/poster.jpg');
    expect(poster.getAttribute('loading')).toBe('lazy');
    poster.dispatchEvent(new Event('error'));
    expect(poster.hidden).toBeTrue();
    expect(element.querySelector('.actions__watch')).not.toBeNull();
  });

  it('omits the spotlight image when the update has no poster or thumbnail', async () => {
    const [update] = fullHomeContent.latestNews;
    await render({
      ...fullHomeContent,
      latestNews: [{ ...update, thumbnailUrl: '', videoPosterUrl: undefined }],
    });

    expect(element.querySelector('.spotlight__poster')).toBeNull();
    expect(element.querySelector('.actions__watch')).not.toBeNull();
  });

  it('shows the spotlight type alone when the season update has no date', async () => {
    const [update] = fullHomeContent.latestNews;

    await render({ ...fullHomeContent, latestNews: [{ ...update, publishedAt: undefined }] });

    expect(text(element.querySelector('section[aria-labelledby="game-news-spotlight"] app-eyebrow'))).toBe('Season Update');
  });

  it('has no watch button, but still the link, when the season update has no video', async () => {
    const [update] = fullHomeContent.latestNews;

    await render({ ...fullHomeContent, latestNews: [{ ...update, videoUrl: undefined }] });

    expect(element.querySelector('.actions__watch')).toBeNull();
    expect(text(element.querySelector('.actions a'))).toContain('Read season update');
  });

  it('says there is no news, under the same heading, when every block is empty', async () => {
    await render(emptyHomeContent);

    expect(element.querySelectorAll('h3').length).toBe(0);
    expect(element.querySelector('.news__col')).toBeNull();
    expect(text(element.querySelector('h2'))).toBe("What's new in the game");
    expect(text(element.querySelector('.empty'))).toBe('No news yet.');
  });

  it('drops a column whose blocks are all missing instead of leaving an empty card', async () => {
    await render({ ...fullHomeContent, seasonUpdates: [] });

    expect(element.querySelectorAll('.news__col').length).toBe(2);
    expect(element.querySelector('#game-news-updates')).toBeNull();
  });

  it('names the current season even when the stats use a historical half-season', async () => {
    const historical = { id: 10, label: 'Season 10', startsAt: '2026-09-11T09:00:00Z', endsAt: season.startsAt };
    await render(fullHomeContent, {
      ...stats, halfSeasons: [historical, season], halfSeason: historical, inPlaceOf: season,
    });

    const block = element.querySelector('section[aria-labelledby="game-news-season"]');
    expect(text(block?.querySelector('.block__strong') ?? null)).toBe('Season 10.5 · Live now');
    expect(text(block)).toContain('October 9, 2026 – ongoing');
  });

  it('keeps the synced season label without a date when the hero stats cannot be read', async () => {
    await render(fullHomeContent, 'fail');

    expect(text(element.querySelector('.block'))).toContain('Season 10 · Live now');
    expect(text(element.querySelector('.block'))).not.toContain('ongoing');
    expect(element.textContent).not.toMatch(/undefined|NaN/);
  });
});
