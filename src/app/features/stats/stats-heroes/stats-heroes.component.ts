import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { contentState, reportContentState } from '../../../core/seo/thin-content';
import { ScatterChartComponent } from '../../../shared/components/chart/scatter-chart/scatter-chart.component';
import { FilterSelectComponent } from '../../../shared/components/filter-select/filter-select.component';
import { NoticeComponent } from '../../../shared/components/notice/notice.component';
import { StatePanelComponent } from '../../../shared/components/state-panel/state-panel.component';
import { HeroesTabComponent } from '../../community/heroes-tab/heroes-tab.component';
import { STATS_TAB_DATA_KEY } from '../stats-tabs';
import { HeroStatsPageState } from './hero-stats-page-state';
import { buildHeroScatterView, HERO_SCATTER_COLUMNS, HERO_SCATTER_ROLES } from './hero-scatter/hero-scatter-view';
import { HeroTableComponent } from './hero-table/hero-table.component';
import { buildWinRatesView } from './hero-table/win-rates-view';
import { HeroTiersComponent } from './hero-tiers/hero-tiers.component';
import { buildTierListView } from './hero-tiers/tier-list-view';

/** Dedicated Hero Stats and Tier Lists routes, sharing the same scoped request and filters. */
@Component({
  selector: 'app-stats-heroes',
  imports: [
    FilterSelectComponent,
    HeroesTabComponent,
    HeroTableComponent,
    HeroTiersComponent,
    NoticeComponent,
    RouterLink,
    ScatterChartComponent,
    StatePanelComponent,
  ],
  providers: [HeroStatsPageState],
  templateUrl: './stats-heroes.component.html',
  styleUrl: './stats-heroes.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatsHeroesComponent {
  protected readonly state = inject(HeroStatsPageState);
  protected readonly tiers = inject(ActivatedRoute).snapshot.data[STATS_TAB_DATA_KEY] === 'tier-list';

  protected readonly tableView = computed(() => {
    const stats = this.state.stats();
    return stats === null || this.tiers ? null : buildWinRatesView(stats, this.state.identities());
  });

  protected readonly tierView = computed(() => {
    const stats = this.state.stats();
    return stats !== null && this.tiers ? buildTierListView(stats, this.state.identities()) : null;
  });

  protected readonly scatter = computed(() => {
    const rates = this.tableView();
    return rates === null ? null : buildHeroScatterView(rates.ranked);
  });
  protected readonly scatterColumns = HERO_SCATTER_COLUMNS;
  protected readonly scatterRoles = HERO_SCATTER_ROLES;
  protected readonly shown = computed(() => this.tableView() ?? this.tierView());

  protected readonly meta = computed(() => {
    const shown = this.shown();
    if (shown === null || shown.metaParts.length === 0) {
      return '';
    }
    return (this.state.showModePicker() ? shown.metaParts : [shown.modeLabel, ...shown.metaParts]).join(' · ');
  });

  protected readonly announcement = computed(() => {
    const shown = this.shown();
    if (this.state.failed()) {
      return 'Hero stats could not be loaded';
    }
    return this.state.choiceMade() && shown !== null ? `Hero stats updated ${shown.scopeLabel}: ${shown.decidedMatchesLabel}` : '';
  });

  constructor() {
    reportContentState(() =>
      contentState(this.state.loading(), this.tableView()?.state === 'full' || this.tierView()?.state === 'ready'),
    );
  }
}
