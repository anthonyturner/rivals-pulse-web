import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export interface HomeFeatureImage {
  src: string;
  width: number;
  height: number;
  alt: string;
  caption?: string;
}

@Component({
  selector: 'app-home-feature-image',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home-feature-image.component.html',
  styleUrl: './home-feature-image.component.css',
})
export class HomeFeatureImageComponent {
  readonly image = input.required<HomeFeatureImage>();
}
