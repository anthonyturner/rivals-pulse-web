import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';

import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { DEFAULT_STATS_TAB, STATS_TAB_DATA_KEY, STATS_TABS } from '../stats-tabs';

/** The shared heading and content of the open Stats route. */
@Component({
  selector: 'app-stats-page',
  imports: [PageHeaderComponent, RouterOutlet],
  templateUrl: './stats-page.component.html',
  styleUrl: './stats-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatsPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly openId = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      startWith(null),
      map(() => this.route.snapshot.firstChild?.data[STATS_TAB_DATA_KEY] as string | undefined),
    ),
    { initialValue: undefined },
  );

  protected readonly open = computed(() => STATS_TABS.find((tab) => tab.id === this.openId()) ?? DEFAULT_STATS_TAB);
}
