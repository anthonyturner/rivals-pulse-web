import { ChangeDetectionStrategy, Component } from '@angular/core';

import { HomeBandComponent } from '../home-band/home-band.component';
import { ScreenshotLightboxComponent } from '../screenshot-lightbox/screenshot-lightbox.component';

const desktopImageFolder = '/images/home/desktop';

const screenshots = [
  {
    name: 'player-overview',
    caption: 'See your recent form and most-played heroes',
    alt: 'RivalsPulse Player Overview showing overall win and loss totals, recent results, and hero stats',
  },
  {
    name: 'match-history',
    caption: 'Review individual matches',
    alt: 'RivalsPulse Match History with an expanded Doctor Strange match, the Central Park map, and performance stats',
  },
  {
    name: 'hero-details',
    caption: 'Explore heroes and track your progress',
    alt: 'RivalsPulse Hero Details showing Jeff the Land Shark’s portrait, hero overview, and personal stats',
  },
  {
    name: 'match-insights-sessions',
    caption: 'See how your sessions go',
    alt: 'RivalsPulse Match Insights with the Sessions tab selected, showing a session recap and personal stats',
  },
].map((shot) => ({
  ...shot,
  src: `${desktopImageFolder}/${shot.name}.webp`,
  width: 1440,
  height: 960,
  thumbnail: `${desktopImageFolder}/${shot.name}-thumb.webp`,
}));

@Component({
  selector: 'app-desktop-gallery',
  imports: [HomeBandComponent, ScreenshotLightboxComponent],
  templateUrl: './desktop-gallery.component.html',
  styleUrl: './desktop-gallery.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopGalleryComponent {
  protected readonly screenshots = screenshots;
}
