import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { concat, distinctUntilChanged, map, of, switchMap } from 'rxjs';

import type { HeroStats, HeroStatsModeId } from '../../../../contracts/hero-stats.model';
import { contentState, reportContentState } from '../../../core/seo/thin-content';
import { ScatterChartComponent } from '../../../shared/components/chart/scatter-chart/scatter-chart.component';
import { FilterSelectComponent } from '../../../shared/components/filter-select/filter-select.component';
import { NoticeComponent } from '../../../shared/components/notice/notice.component';
import { StatPulseComponent, type StatPulseFigure } from '../../../shared/components/stat-pulse/stat-pulse.component';
import { StatePanelComponent } from '../../../shared/components/state-panel/state-panel.component';
import { HeroImageFallbackDirective } from '../../../shared/directives/hero-image-fallback.directive';
import { modeCaveat, modeLabelOf, nonDefaultModeLabel } from '../../../shared/utilities/play-modes';
import { decidedMatchesLabel, halfSeasonFallbackNotice } from '../../../shared/utilities/stat-labels';
import { HeroStatsService } from '../../insights/hero-stats.service';
import { seasonView } from '../../insights/half-season-view';
import { HERO_SCATTER_COLUMNS } from '../stats-heroes/hero-scatter/hero-scatter-view';
import { HeroStatsPageState } from '../stats-heroes/hero-stats-page-state';
import { heroStatsQuery } from '../stats-heroes/hero-stats-request';
import type { MetaClassification, MetaObservedPattern } from '../../../../contracts/hero-meta-assessment';
import {
  buildMetaRows, buildMetaScatter, matchesPreviousScope, META_SORT_OPTIONS, previousSeasonOf, selectMetaRows,
  type MetaSort,
} from './meta-analysis-view';

interface PreviousRequest {
  season: number;
  mode: HeroStatsModeId;
}

interface PreviousAnswer {
  request: PreviousRequest;
  stats: HeroStats | null | undefined;
}

function sameRequest(a: PreviousRequest | null, b: PreviousRequest | null): boolean {
  return a?.season === b?.season && a?.mode === b?.mode;
}

/** Keep a chosen filter visible even when the next data cut has no matching heroes. */
function filterOptions(values: readonly string[], selected: string, allLabel: string) {
  const available = new Set(values);
  const options = [...available].sort().map((value) => ({ value, label: value }));
  if (selected && !available.has(selected)) {
    options.push({ value: selected, label: `${selected} (no matching heroes)` });
  }
  return [{ value: '', label: allLabel }, ...options];
}

@Component({
  selector: 'app-meta-analysis',
  providers: [HeroStatsPageState],
  imports: [
    FilterSelectComponent, HeroImageFallbackDirective, NoticeComponent, RouterLink,
    ScatterChartComponent, StatPulseComponent, StatePanelComponent,
  ],
  templateUrl: './meta-analysis.component.html',
  styleUrl: './meta-analysis.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MetaAnalysisComponent {
  protected readonly state = inject(HeroStatsPageState);
  private readonly heroStats = inject(HeroStatsService);

  protected readonly search = signal('');
  protected readonly role = signal('');
  protected readonly classification = signal<MetaClassification | ''>('');
  protected readonly pattern = signal<MetaObservedPattern | ''>('');
  protected readonly sort = signal<MetaSort>('win');
  protected readonly sortChoices = META_SORT_OPTIONS;
  protected readonly chartColumns = [...HERO_SCATTER_COLUMNS, 'Classification', 'Observed pattern', 'Sample evidence'];

  protected readonly shownSeason = computed(() => {
    const season = this.state.stats()?.halfSeason;
    return season ? seasonView(season) : null;
  });
  protected readonly previousSeason = computed(() => {
    const stats = this.state.stats();
    const season = stats ? previousSeasonOf(stats) : null;
    return season ? seasonView(season) : null;
  });
  private readonly previousRequest = computed<PreviousRequest | null>(() => {
    const stats = this.state.stats();
    const previous = this.previousSeason();
    return stats?.status === 'ready' && previous
      ? { season: previous.id, mode: this.state.selectedMode() } : null;
  });
  private readonly previousAnswer = toSignal(toObservable(this.previousRequest).pipe(
    distinctUntilChanged(sameRequest),
    switchMap((request) => request === null ? of(null) : concat(
      of({ request, stats: undefined } satisfies PreviousAnswer),
      this.heroStats.getHeroStats(request.season, request.mode).pipe(map((stats): PreviousAnswer => ({ request, stats }))),
    )),
  ));
  protected readonly previousResult = computed(() => {
    const request = this.previousRequest();
    const answer = this.previousAnswer();
    if (request === null) return null;
    if (!answer || !sameRequest(request, answer.request) || answer.stats === undefined) return undefined;
    const stats = this.state.stats();
    return stats && matchesPreviousScope(stats, answer.stats, request.mode) ? answer.stats : null;
  });

  protected readonly shownScope = computed(() => {
    const stats = this.state.stats();
    return stats ? [this.shownSeason()?.label, modeLabelOf(stats)].filter(Boolean).join(' · ') : '';
  });
  protected readonly scopeText = computed(() => {
    const stats = this.state.stats();
    return stats ? [this.shownScope(), decidedMatchesLabel(stats.matchesCounted)].filter(Boolean).join(' · ') : '';
  });
  protected readonly fallback = computed(() => {
    const stats = this.state.stats();
    return stats?.inPlaceOf ? halfSeasonFallbackNotice(
      stats.inPlaceOf.label, this.shownSeason()?.label ?? null, nonDefaultModeLabel(stats),
    ) : null;
  });
  protected readonly caveat = computed(() => modeCaveat(this.state.stats()?.mode));
  protected readonly linkedScope = computed(() => {
    const scope = this.state.scope();
    return heroStatsQuery({ season: scope.season, mode: scope.mode });
  });

  private readonly allRows = computed(() => {
    const stats = this.state.stats();
    return stats === null ? [] : buildMetaRows(stats, this.state.identities(), this.previousResult() ?? null, this.state.selectedMode());
  });
  protected readonly summaryFigures = computed<StatPulseFigure[]>(() => {
    const stats = this.state.stats();
    const heroes = this.allRows();
    if (stats === null || heroes.length === 0) return [];

    const nichePicks = heroes.filter((hero) => hero.classification === 'Potential niche pick').length;
    return [
      { label: 'Matches with a result', value: stats.matchesCounted.toLocaleString('en-US') },
      { label: 'Heroes evaluated', value: heroes.length.toLocaleString('en-US') },
      { label: 'Potential niche picks', value: nichePicks.toLocaleString('en-US') },
    ];
  });
  protected readonly hasHeroFilters = computed(() => Boolean(
    this.search().trim() || this.role() || this.classification() || this.pattern(),
  ));
  protected readonly roleChoices = computed(() => filterOptions(
    this.allRows().map((row) => row.role).filter((role): role is string => role !== null),
    this.role(), 'All roles',
  ));
  protected readonly classificationChoices = computed(() => filterOptions(
    this.allRows().map((row) => row.classification), this.classification(), 'All classifications',
  ));
  protected readonly patternChoices = computed(() => filterOptions(
    this.allRows().map((row) => row.observedPattern), this.pattern(), 'All observed patterns',
  ));
  protected readonly rows = computed(() =>
    selectMetaRows(this.allRows(), this.search(), this.role(), this.classification(), this.sort(), this.pattern()),
  );
  protected readonly inconclusiveCount = computed(() => this.rows().filter((row) => row.classification === 'Inconclusive').length);
  protected readonly expectedAvailable = computed(() => this.rows().some((row) => row.expectedDelta !== null));
  protected readonly comparisonAvailable = computed(() =>
    this.rows().some((row) => row.priorWinDelta !== null || row.priorPickDelta !== null),
  );
  protected readonly chart = computed(() => buildMetaScatter(this.rows()));
  protected readonly hasData = computed(() => this.allRows().length > 0);
  protected readonly announcement = computed(() => this.state.failed()
    ? 'Hero stats could not be loaded'
    : this.state.loading() ? '' : `${this.rows().length} heroes shown. ${this.scopeText()}`);

  constructor() {
    reportContentState(() => contentState(this.state.loading(), this.hasData()));
  }

  protected searchHeroes(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
  }

  protected chooseRole(value: string): void {
    this.role.set(value);
  }

  protected chooseClassification(value: string): void {
    this.classification.set(value as MetaClassification | '');
  }

  protected choosePattern(value: string): void {
    this.pattern.set(value as MetaObservedPattern | '');
  }

  protected chooseSort(value: string): void {
    this.sort.set(value as MetaSort);
  }

  protected resetFilters(): void {
    this.search.set('');
    this.role.set('');
    this.classification.set('');
    this.pattern.set('');
  }
}
