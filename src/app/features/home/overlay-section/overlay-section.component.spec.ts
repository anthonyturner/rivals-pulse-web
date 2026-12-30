import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { OVERLAY_FEATURES, OVERLAY_SCREENSHOTS, OverlaySectionComponent } from './overlay-section.component';

describe('OverlaySectionComponent', () => {
  let fixture: ComponentFixture<OverlaySectionComponent>;
  let element: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideRouter([])] });
    fixture = TestBed.createComponent(OverlaySectionComponent);
    element = fixture.nativeElement;
    fixture.detectChanges();
  });

  const text = (node: Element | null): string => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  it('is a themed light band labelled by its h2', () => {
    const section = element.querySelector('section.band');
    const heading = element.querySelector('h2');

    expect(heading?.id).toBeTruthy();
    expect(section?.getAttribute('aria-labelledby')).toBe(heading?.id);
    expect(text(heading)).toBe('The overlay does the work while you play');
    expect(section?.classList).not.toContain('band--white');
    expect(element.querySelectorAll('h2').length).toBe(1);
  });

  it('shows both Match Scoreboard views as a replacement for the built-in scoreboard', () => {
    const scoreboard = element.querySelector('.scoreboard');
    expect(text(scoreboard?.querySelector('h3') ?? null)).toBe('Match Scoreboard');
    expect(text(scoreboard)).toContain('in place of the built-in Marvel Rivals scoreboard');
    const buttons = element.querySelectorAll<HTMLButtonElement>('.scoreboard button');
    expect(buttons.length).toBe(2);

    buttons.forEach((button, index) => {
      expect(button.querySelector('img')?.loading).toBe('lazy');
      button.click();
      fixture.detectChanges();
      const dialog = element.querySelector<HTMLDialogElement>('dialog');
      expect(dialog?.open).toBeTrue();
      expect(dialog?.querySelector('img')?.getAttribute('src')).toBe(
        '/images/home/overlay-features/overlay-match-scoreboard-' + (index + 1) + '.webp',
      );
      dialog?.dispatchEvent(new Event('cancel', { cancelable: true }));
      fixture.detectChanges();
      expect(document.activeElement).toBe(button);
    });
  });

  describe('the feature cards', () => {
    it('shows seven cards, each with an h3 and a description, and no hotkeys or voice assistant demo', () => {
      const cards = Array.from(element.querySelectorAll('.features .feature'));

      expect(cards.length).toBe(7);
      expect(cards.map((card) => text(card.querySelector('h3')))).toEqual(OVERLAY_FEATURES.map((feature) => feature.title));
      expect(cards.every((card) => text(card.querySelector('p')).length > 0)).toBeTrue();
      expect(element.querySelectorAll('kbd, app-pulsa-console').length).toBe(0);
      expect(text(element)).not.toMatch(/alt\+|ctrl|hotkey|pulsa|ai voice assist/i);
    });

    it('links only the card that carries on in the site, to Profile', () => {
      const links = Array.from(element.querySelectorAll<HTMLAnchorElement>('.feature-link'));

      expect(links.map((link) => link.getAttribute('href'))).toEqual(['/profile']);
    });

    it('does not promise the retired in-game tier list', () => {
      expect(text(element.querySelector('.features'))).not.toMatch(/tier list/i);
    });

    it('shows all seven feature captures and makes each open the viewer', () => {
      const cards = Array.from(element.querySelectorAll('.features .feature'));
      expect(element.querySelectorAll('.feature-shot img').length).toBe(7);

      cards.forEach((card, index) => {
        const shot = OVERLAY_FEATURES[index].screenshot;
        const preview = shot.previewImage ?? shot;
        const image = card.querySelector('img');
        const button = card.querySelector('button');

        expect(image?.getAttribute('src')).toBe(preview.src);
        expect(image?.getAttribute('width')).toBe(String(preview.width));
        expect(image?.getAttribute('height')).toBe(String(preview.height));
        expect(image?.getAttribute('loading')).toBe('lazy');
        expect(image?.alt).toBe(shot.alt);
        expect(button?.getAttribute('aria-haspopup')).toBe('dialog');
        expect(text(card.querySelector('figcaption'))).toBe(shot.caption ?? '');
      });
    });

    it('makes no rank claim, since the roster HUD shows players, not ranks', () => {
      const copy = OVERLAY_FEATURES.map((feature) => `${feature.title} ${feature.description}`).join(' ');

      expect(copy).not.toMatch(/\branks?\b|twelve|autostart/i);
    });
  });

  it('opens the selected overlay shot and returns focus to the wide capture that opened it', () => {
    const dialog = element.querySelector<HTMLDialogElement>('dialog');
    const [opener] = Array.from(element.querySelectorAll<HTMLButtonElement>('.overlay-section > .shots button'));
    opener.click();
    fixture.detectChanges();

    expect(dialog?.open).toBeTrue();
    expect(dialog?.querySelector('img')?.getAttribute('src')).toBe(OVERLAY_SCREENSHOTS[0].src);
    dialog?.querySelector<HTMLElement>('.lightbox__controls button:nth-child(2)')?.click();
    fixture.detectChanges();
    expect(dialog?.querySelector('img')?.getAttribute('src')).toBe(OVERLAY_SCREENSHOTS[1].src);
    dialog?.querySelector<HTMLElement>('.lightbox__controls button:nth-child(2)')?.click();
    fixture.detectChanges();
    expect(dialog?.querySelector('img')?.getAttribute('src')).toBe(OVERLAY_SCREENSHOTS[2].src);
    expect(dialog?.querySelector('img')?.getAttribute('width')).toBe('2560');
    expect(dialog?.querySelector('img')?.getAttribute('height')).toBe('1440');
    dialog?.dispatchEvent(new Event('cancel', { cancelable: true }));
    fixture.detectChanges();
    expect(dialog?.open).toBeFalse();
    expect(document.activeElement).toBe(opener);
  });

  describe('the screenshots', () => {
    const images = (): HTMLImageElement[] => Array.from(element.querySelectorAll<HTMLImageElement>('.shot__image'));

    it('has width, height, descriptive alt text and lazy loading on every one', () => {
      expect(images().length).toBe(OVERLAY_SCREENSHOTS.length);

      for (const image of images()) {
        expect(Number(image.getAttribute('width'))).toBeGreaterThan(0);
        expect(Number(image.getAttribute('height'))).toBeGreaterThan(0);
        expect(image.alt.length).toBeGreaterThan(40);
        expect(image.getAttribute('loading')).toBe('lazy');
      }
    });

    it('points at images that are copies kept in this site, and puts no player name in the alt text', () => {
      expect(images().map((image) => image.getAttribute('src'))).toEqual([
        '/images/home/in-game-overlay-victory.jpg',
        '/images/home/in-game-overlay-domination.jpg',
        '/images/home/in-game-overlay-rogue-thumb.webp',
      ]);
      expect(images()[2].getAttribute('width')).toBe('1280');
      expect(images()[2].getAttribute('height')).toBe('720');
      expect(images().map((image) => image.alt).join(' ')).not.toMatch(/majila|karma|silentcoder|busiwater/i);
    });

    it('come after the cards', () => {
      const shots = element.querySelector('.overlay-section > .shots') as HTMLElement;
      const features = element.querySelector('.features') as HTMLElement;

      expect(features.compareDocumentPosition(shots) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
  });
});
