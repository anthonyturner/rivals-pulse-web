import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import type { LightboxScreenshot } from '../screenshot-lightbox/screenshot-lightbox.component';

export type HomeFeatureImage = LightboxScreenshot;

@Component({
  selector: 'app-home-feature-image',
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home-feature-image.component.html',
  styleUrl: './home-feature-image.component.css',
})
export class HomeFeatureImageComponent {
  readonly image = input.required<HomeFeatureImage>();
  readonly previewLabel = input('');
  readonly previewRequested = output<HTMLButtonElement>();
}
