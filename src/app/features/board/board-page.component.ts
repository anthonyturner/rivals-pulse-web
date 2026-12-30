import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ScreenshotLightboxComponent } from '../home/screenshot-lightbox/screenshot-lightbox.component';
import { BOARD_GALLERY, BOARD_SCREENSHOT, BOARD_VIDEO_URL } from './board-media';

@Component({
  selector: 'app-board-page',
  imports: [RouterLink, ScreenshotLightboxComponent],
  templateUrl: './board-page.component.html',
  styleUrl: './board-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardPageComponent {
  protected readonly screenshot = BOARD_SCREENSHOT;
  protected readonly screenshots = BOARD_GALLERY;
  protected readonly demoUrl = BOARD_VIDEO_URL;
}
