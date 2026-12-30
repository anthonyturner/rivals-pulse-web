import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { EyebrowComponent } from '../../../shared/components/eyebrow/eyebrow.component';

export type HomeBandTone = 'light' | 'white';
export type HomeBandAlign = 'start' | 'center';

/**
 * One full-width band of the home page: the background for its tone, then a centred column with
 * an optional eyebrow, the band's h2 and an optional lede above whatever the band projects. Every band is a
 * labelled section, so the page's heading order and landmarks are decided here and nowhere else.
 */
@Component({
  selector: 'app-home-band',
  imports: [EyebrowComponent],
  templateUrl: './home-band.component.html',
  styleUrl: './home-band.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeBandComponent {
  readonly tone = input<HomeBandTone>('light');
  readonly compact = input(false);
  /**
   * Where the heading and lede sit; the projected content lays itself out. Not named
   * `align`: browsers read an `align="center"` attribute on any element as centred text.
   */
  readonly headAlign = input<HomeBandAlign>('start');
  /** A fact the heading does not state. Empty leaves it out. */
  readonly eyebrow = input('');
  readonly heading = input.required<string>();
  readonly headingId = input.required<string>();
  readonly lede = input('');
}
