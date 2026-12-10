import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';

import { HomeBandComponent } from '../home-band/home-band.component';

const desktopImageFolder = '/images/home/desktop';

const screenshots = [
  {
    name: 'player-overview',
    caption: 'See your recent form and most-played heroes',
    alt: 'RivalsPulse Player Overview showing win and loss totals, recent results, and top heroes',
  },
  {
    name: 'match-history',
    caption: 'Review individual matches',
    alt: 'RivalsPulse Match History with an expanded Doctor Strange match, the Central Park map, and performance stats',
  },
  {
    name: 'hero-details',
    caption: 'Explore heroes and track your progress',
    alt: 'RivalsPulse Hero Details showing Jeff the Land Shark’s portrait and progression',
  },
  {
    name: 'match-insights-sessions',
    caption: 'See how your sessions go',
    alt: 'RivalsPulse Match Insights showing win rates by game number and match length',
  },
].map((shot) => ({
  ...shot,
  src: `${desktopImageFolder}/${shot.name}.webp`,
  thumbnail: `${desktopImageFolder}/${shot.name}-thumb.webp`,
}));

@Component({
  selector: 'app-desktop-gallery',
  imports: [HomeBandComponent],
  templateUrl: './desktop-gallery.component.html',
  styleUrl: './desktop-gallery.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopGalleryComponent {
  protected readonly screenshots = screenshots;
  protected readonly selectedIndex = signal<number | null>(null);
  protected readonly zoomed = signal(false);
  protected readonly selectedScreenshot = computed(() => {
    const index = this.selectedIndex();
    return index === null ? null : this.screenshots[index];
  });
  protected readonly position = computed(() => {
    const index = this.selectedIndex();
    return index === null ? '' : `${index + 1} of ${this.screenshots.length}`;
  });

  private opener: HTMLButtonElement | null = null;

  protected open(dialog: HTMLDialogElement, opener: HTMLButtonElement, index: number): void {
    this.opener = opener;
    this.selectedIndex.set(index);
    dialog.showModal();
  }

  protected close(dialog: HTMLDialogElement): void {
    dialog.close();
    this.selectedIndex.set(null);
    this.zoomed.set(false);
    this.opener?.focus();
    this.opener = null;
  }

  protected navigate(step: -1 | 1): void {
    const index = this.selectedIndex();
    if (index !== null) {
      const count = this.screenshots.length;
      this.zoomed.set(false);
      this.selectedIndex.set((index + step + count) % count);
    }
  }

  protected toggleZoom(): void {
    this.zoomed.update((zoomed) => !zoomed);
  }

  protected onImageArrow(event: Event): void {
    if (this.zoomed()) {
      event.stopPropagation();
    }
  }

  // Wrap the tab order so the browser chrome is skipped at the ends of the dialog.
  protected moveFocus(event: Event, target: HTMLElement): void {
    event.preventDefault();
    target.focus();
  }
}
