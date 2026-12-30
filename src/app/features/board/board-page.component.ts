import { ViewportScroller } from '@angular/common';
import { ChangeDetectionStrategy, Component, afterNextRender, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { ScreenshotLightboxComponent } from '../home/screenshot-lightbox/screenshot-lightbox.component';
import { BOARD_CONCEPT_DEMOS, BOARD_CONCEPT_IMAGES, BOARD_CURRENT_FRONT, BOARD_ENCLOSURE_VIEWS, BOARD_GALLERY, BOARD_VIDEO_CAPTION, BOARD_VIDEO_POSTER, BOARD_VIDEO_URL } from './board-media';

@Component({
  selector: 'app-board-page',
  imports: [RouterLink, ScreenshotLightboxComponent],
  templateUrl: './board-page.component.html',
  styleUrl: './board-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardPageComponent {
  protected readonly enclosureFront = BOARD_CURRENT_FRONT;
  protected readonly enclosureSources = `${BOARD_CURRENT_FRONT.previewImage.src} 720w, ${BOARD_CURRENT_FRONT.src} 1200w`;
  protected readonly enclosureViews = BOARD_ENCLOSURE_VIEWS;
  protected readonly demoPoster = BOARD_VIDEO_POSTER;
  protected readonly demoCaption = BOARD_VIDEO_CAPTION;
  protected readonly boardScreenStart = BOARD_ENCLOSURE_VIEWS.length;
  protected readonly boardScreens = BOARD_GALLERY;
  protected readonly conceptScreens = BOARD_CONCEPT_IMAGES;
  protected readonly conceptDemos = BOARD_CONCEPT_DEMOS;
  protected readonly conceptStart = BOARD_ENCLOSURE_VIEWS.length + BOARD_GALLERY.length;
  protected readonly screenshots = [...BOARD_ENCLOSURE_VIEWS, ...BOARD_GALLERY, ...BOARD_CONCEPT_IMAGES];
  protected readonly demoUrl = BOARD_VIDEO_URL;

  constructor() {
    const navigation = inject(Router).currentNavigation();
    const viewport = inject(ViewportScroller);
    if (navigation?.trigger === 'imperative' && navigation.previousNavigation && !navigation.finalUrl?.fragment) {
      afterNextRender(() => viewport.scrollToPosition([0, 0]));
    }
  }
}
