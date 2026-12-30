import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  PLATFORM_ID,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { EyebrowComponent } from '../../../shared/components/eyebrow/eyebrow.component';
import { HomeBandComponent } from '../home-band/home-band.component';
import type { HeroStatsHalfSeason } from '../../../../contracts/hero-stats.model';
import type { HomeContent } from '../home-content.model';
import { CurrentHeroStatsService } from '../../insights/current-hero-stats.service';
import { buildGameNewsView } from './game-news-view';

/**
 * Every news block of the home page in one band of up to three columns: the season at a glance and
 * the newest hero, official updates, then the season update spotlight and events. The page owns the
 * video, so the spotlight's button only reports that a visitor asked to watch it.
 */
@Component({
  selector: 'app-game-news-band',
  imports: [EyebrowComponent, HomeBandComponent, RouterLink],
  templateUrl: './game-news-band.component.html',
  styleUrl: './game-news-band.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameNewsBandComponent {
  readonly content = input.required<HomeContent>();
  readonly watchVideo = output<void>();

  private readonly currentSeason = signal<HeroStatsHalfSeason | undefined>(undefined);

  protected readonly view = computed(() => buildGameNewsView(this.content(), this.currentSeason()));

  constructor() {
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      inject(CurrentHeroStatsService)
        .getHeroStats()
        .pipe(takeUntilDestroyed(inject(DestroyRef)))
        .subscribe((stats) => {
          // The last half-season is the current one, even while an earlier one stands in for it in the numbers.
          this.currentSeason.set(stats?.halfSeasons.at(-1));
        });
    }
  }

  protected hideFailedPoster(event: Event): void {
    (event.currentTarget as HTMLImageElement).hidden = true;
  }

  protected showPoster(event: Event): void {
    (event.currentTarget as HTMLImageElement).hidden = false;
  }

  protected onImageError(event: Event): void {
    (event.target as HTMLImageElement).src = '/images/heroes/default-hero.png';
  }
}
