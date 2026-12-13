import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { DesktopGalleryComponent } from './desktop-gallery.component';

describe('DesktopGalleryComponent', () => {
  let fixture: ComponentFixture<DesktopGalleryComponent>;
  let gallery: HTMLElement;
  let dialog: HTMLDialogElement;

  function buttons(): HTMLButtonElement[] {
    return Array.from(gallery.querySelectorAll('.gallery__thumbnail'));
  }

  function key(target: HTMLElement, name: string, shiftKey = false): void {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey, bubbles: true, cancelable: true }));
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    fixture = TestBed.createComponent(DesktopGalleryComponent);
    fixture.detectChanges();
    gallery = fixture.nativeElement;
    dialog = gallery.querySelector('dialog') as HTMLDialogElement;
  });

  it('leads with Player Overview and initially renders only the lazy thumbnails', () => {
    const thumbnails = Array.from(gallery.querySelectorAll<HTMLImageElement>('.gallery img'));

    expect(gallery.textContent).toContain('Screenshots show demo data.');
    expect(thumbnails.length).toBe(4);
    expect(thumbnails[0].getAttribute('src')).toContain('/player-overview-thumb.webp');
    expect(thumbnails.every((image) => image.alt && image.loading === 'lazy' &&
      image.width > 0 && image.getAttribute('width') === '480' && image.getAttribute('height') === '320')).toBeTrue();
    expect(dialog.open).toBeFalse();
    expect(dialog.querySelector('img')).toBeNull();
  });

  it('opens a full-size image on demand and keeps the caption, position and source in sync', () => {
    buttons()[1].click();
    fixture.detectChanges();

    expect(dialog.open).toBeTrue();
    expect(dialog.querySelector('img')?.getAttribute('src')).toContain('/match-history.webp');
    expect(dialog.querySelector('.lightbox__zoom')?.textContent?.trim()).toBe('View full size');
    expect(dialog.textContent).toContain('Review individual matches');
    expect(dialog.textContent).toContain('2 of 4');

    key(dialog, 'ArrowRight');
    expect(dialog.querySelector('img')?.alt).toContain('Jeff the Land Shark');
    expect(dialog.textContent).toContain('3 of 4');

    const previous = dialog.querySelectorAll('button')[1];
    previous.click();
    fixture.detectChanges();
    expect(dialog.textContent).toContain('2 of 4');
  });

  it('zooms inside the lightbox and resets to fit when navigating to another screenshot', () => {
    buttons()[1].click();
    fixture.detectChanges();

    const zoom = dialog.querySelector<HTMLButtonElement>('.lightbox__zoom');
    const viewport = dialog.querySelector<HTMLElement>('.lightbox__viewport');
    expect(viewport?.hasAttribute('tabindex')).toBeFalse();

    zoom?.click();
    fixture.detectChanges();
    expect(dialog.open).toBeTrue();
    expect(zoom?.textContent?.trim()).toBe('Fit to screen');
    expect(viewport?.getAttribute('tabindex')).toBe('0');
    expect(viewport?.classList.contains('lightbox__viewport--zoomed')).toBeTrue();

    if (viewport) key(viewport, 'ArrowRight');
    expect(dialog.textContent).toContain('2 of 4');

    key(dialog, 'ArrowRight');
    expect(dialog.textContent).toContain('3 of 4');
    expect(zoom?.textContent?.trim()).toBe('View full size');
    expect(viewport?.hasAttribute('tabindex')).toBeFalse();
  });

  it('cycles focus inside the lightbox and restores the thumbnail that opened it', () => {
    const opener = buttons()[2];
    opener.click();
    fixture.detectChanges();

    const close = dialog.querySelector('button') as HTMLButtonElement;
    const fullSize = dialog.querySelector('.lightbox__zoom') as HTMLButtonElement;
    expect(document.activeElement).toBe(close);
    key(close, 'Tab', true);
    expect(document.activeElement).toBe(fullSize);
    key(fullSize, 'Tab');
    expect(document.activeElement).toBe(close);

    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    fixture.detectChanges();
    expect(dialog.open).toBeFalse();
    expect(document.activeElement).toBe(opener);
    expect(dialog.querySelector('img')).toBeNull();
  });
});
