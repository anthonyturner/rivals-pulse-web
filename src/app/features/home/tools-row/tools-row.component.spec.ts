import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { routes } from '../../../app.routes';
import { NAVIGATION_CATEGORIES } from '../../../core/navigation/navigation-category.data';
import { declaresRoute } from '../../../testing/declared-routes';
import { STATS_TABS, statsTabLink } from '../../stats/stats-tabs';
import { HOME_TOOLS, ToolsRowComponent } from './tools-row.component';

describe('ToolsRowComponent', () => {
  let fixture: ComponentFixture<ToolsRowComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ToolsRowComponent],
      providers: [provideZonelessChangeDetection(), provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(ToolsRowComponent);
    fixture.detectChanges();
  });

  const cards = (): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll('.tool'));
  const flat = (node: Element | null): string => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  it('renders six cards, in order, each with one h3', () => {
    expect(cards().map((card) => flat(card.querySelector('h3')))).toEqual([
      'Hero stats',
      'Tier list',
      'Counters',
      'Team builder',
      'Heroes',
      'Guides',
    ]);
  });

  it('shows an icon, a one-line promise and a named action on every card', () => {
    expect(cards().length).toBe(HOME_TOOLS.length);
    cards().forEach((card, index) => {
      expect(card.querySelector('svg')).not.toBeNull();
      expect(flat(card.querySelector('.tool__promise'))).toBe(HOME_TOOLS[index].promise);
      expect(flat(card.querySelector('.tool__action'))).toBe(`${HOME_TOOLS[index].action}→`);
    });
  });

  it('renders one distinct, described screenshot per browser tool', () => {
    const images = cards().map((card) => card.querySelector('img') as HTMLImageElement);

    expect(new Set(images.map((image) => image.getAttribute('src'))).size).toBe(HOME_TOOLS.length);
    images.forEach((image, index) => {
      const shot = HOME_TOOLS[index].screenshot;
      const preview = shot.previewImage ?? shot;
      expect(image.getAttribute('src')).toBe(preview.src);
      expect(image.getAttribute('width')).toBe(String(preview.width));
      expect(image.getAttribute('height')).toBe(String(preview.height));
      expect(image.getAttribute('loading')).toBe('lazy');
      expect(image.alt).toBe(shot.alt);
    });
  });

  it('links each card with routerLink to its page', () => {
    expect(cards().map((card) => card.querySelector('a')?.getAttribute('href'))).toEqual([
      '/stats/heroes',
      '/stats/heroes?view=tiers',
      '/counters',
      '/team-builder',
      '/heroes',
      '/hero-guides',
    ]);
  });

  it('has one independent preview button and one route link per card', () => {
    cards().forEach((card, index) => {
      expect(card.querySelectorAll('a').length).toBe(1);
      expect(card.querySelectorAll('button').length).toBe(1);
      expect(card.querySelector('a button, button a')).toBeNull();
      const button = card.querySelector('button');
      expect(button?.getAttribute('aria-haspopup')).toBe('dialog');
      expect(button?.getAttribute('aria-label')).toBe(`View screenshot: ${HOME_TOOLS[index].title}`);
    });
  });

  it('opens the full desktop capture in the shared viewer, navigates and restores focus', () => {
    const opener = cards()[4].querySelector<HTMLButtonElement>('button');
    const dialog: HTMLDialogElement = fixture.nativeElement.querySelector('dialog');
    expect(opener).not.toBeNull();
    opener?.focus();
    opener?.click();
    fixture.detectChanges();

    expect(dialog.open).toBeTrue();
    expect(dialog.querySelector('img')?.getAttribute('src')).toBe('/images/home/features/desktop-heroes.webp');
    expect(dialog.querySelector('img')?.getAttribute('width')).toBe('1440');
    expect(dialog.querySelector('img')?.getAttribute('height')).toBe('960');
    expect(flat(dialog.querySelector('.lightbox__caption'))).toContain('5 of 6');

    dialog.querySelector<HTMLButtonElement>('.lightbox__controls button:nth-child(2)')?.click();
    fixture.detectChanges();
    expect(dialog.querySelector('img')?.getAttribute('src')).toBe('/images/home/features/desktop-guides.webp');

    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    fixture.detectChanges();
    expect(dialog.open).toBeFalse();
    expect(document.activeElement).toBe(opener);
  });

  it('points only at routes the app declares', () => {
    // The Stats tabs are child routes loaded with the hub, which `declaresRoute` does not open.
    const statsTabs = new Set(STATS_TABS.map(statsTabLink));

    for (const tool of HOME_TOOLS) {
      expect(statsTabs.has(tool.path) || declaresRoute(routes, tool.path))
        .withContext(`${tool.path} is a declared route`)
        .toBeTrue();
    }
  });

  it('points at no page the navigation marks as coming soon', () => {
    const disabled = new Set(
      NAVIGATION_CATEGORIES.flatMap((category) => category.items)
        .filter((item) => !item.enabled)
        .map((item) => item.path),
    );

    for (const tool of HOME_TOOLS) {
      expect(disabled.has(tool.path)).withContext(`${tool.path} is released`).toBeFalse();
    }
  });

  describe('the In the app lines', () => {
    it('say what is available in the app, with no hotkey', () => {
      const lines = Object.fromEntries(
        cards().map((card) => [flat(card.querySelector('h3')), flat(card.querySelector('.tool__overlay'))]),
      );

      expect(lines).toEqual({
        'Hero stats': 'In the app On desktop, find win and pick rates under Heroes → Community.',
        'Tier list': 'In the app On desktop, find community tiers under Heroes → Community.',
        Counters: 'In the app On desktop, open a hero’s Matchups tab.',
        'Team builder': '',
        Heroes: 'In the app On desktop, browse your hero collection and open hero details.',
        Guides: 'In the app On desktop, open a hero’s Strategy tab.',
      });
      expect(fixture.nativeElement.querySelectorAll('kbd').length).toBe(0);
      expect(fixture.nativeElement.textContent).not.toMatch(/alt\+|ctrl|hotkey/i);
    });

    it('leaves out the app line for the website-only Team Builder', () => {
      expect(HOME_TOOLS.filter((tool) => !tool.inOverlay).map((tool) => tool.title)).toEqual(['Team builder']);
      expect(flat(cards()[3].querySelector('figcaption'))).toBe('Website Team Builder with example lineup.');
    });
  });

  it('labels the three historical captures while leaving feature promises season-agnostic', () => {
    const captions = cards().map((card) => flat(card.querySelector('figcaption')));
    expect(captions.filter((caption) => caption.includes('historical Season 10.5')).length).toBe(3);
    expect(HOME_TOOLS.map((tool) => tool.promise + (tool.inOverlay ?? '')).join(' ')).not.toMatch(/season/i);
  });

  it('names the section by its heading', () => {
    const section: HTMLElement = fixture.nativeElement.querySelector('section');
    const heading: HTMLElement = fixture.nativeElement.querySelector('h2');

    expect(section.getAttribute('aria-labelledby')).toBe(heading.id);
  });
});
