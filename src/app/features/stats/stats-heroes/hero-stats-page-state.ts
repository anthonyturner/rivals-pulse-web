import { computed, inject, Injectable, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { distinctUntilChanged, map, Observable, skip, switchMap, tap } from 'rxjs';

import type { HeroStats, HeroStatsModeId } from '../../../../contracts/hero-stats.model';
import { DEFAULT_MODE_ID, heroStatsModeOptions, type ModeOption } from '../../../shared/utilities/play-modes';
import { HeroDataService } from '../../heroes/hero-data.service';
import { CurrentHeroStatsService } from '../../insights/current-hero-stats.service';
import { seasonOptions, type SeasonOption } from '../../insights/half-season-view';
import { heroIdentities } from '../../insights/hero-identity';
import { HeroStatsService } from '../../insights/hero-stats.service';
import { heroStatsQuery, heroStatsScope, sameHeroStatsScope, type HeroStatsScope } from './hero-stats-request';

interface Answer {
  scope: HeroStatsScope;
  stats: HeroStats | null;
}

/** Route-scoped hero statistics, with shared current data and URL-backed season and mode choices. */
@Injectable()
export class HeroStatsPageState {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly currentHeroStats = inject(CurrentHeroStatsService);
  private readonly heroStats = inject(HeroStatsService);
  private readonly scope$ = this.route.queryParamMap.pipe(map(heroStatsScope), distinctUntilChanged(sameHeroStatsScope));
  readonly scope = toSignal(this.scope$, { initialValue: heroStatsScope(this.route.snapshot.queryParamMap) });
  /** Kept from the last answer, so the pickers stay when the next request fails. */
  private readonly seasons = signal<SeasonOption[]>([]);
  private readonly modes = signal<ModeOption[]>([]);
  readonly choiceMade = toSignal(this.scope$.pipe(skip(1), map(() => true)), { initialValue: false });
  private readonly answer = toSignal(
    this.scope$.pipe(
      switchMap((scope) =>
        this.statsFor(scope).pipe(
          tap((stats) => this.rememberPickers(stats, scope)),
          map((stats): Answer => ({ scope, stats })),
        ),
      ),
    ),
  );
  /** The current half-season is only the plain address while it is not showing the previous one. */
  private readonly plainSeasonId = toSignal(
    this.currentHeroStats.getHeroStats().pipe(map((stats) => (stats?.inPlaceOf === null ? stats.halfSeason?.id : undefined))),
  );
  readonly roster = toSignal(inject(HeroDataService).getHeroes());
  readonly identities = computed(() => heroIdentities(this.roster() ?? []));

  private readonly current = computed(() => {
    const answer = this.answer();
    return answer !== undefined && sameHeroStatsScope(answer.scope, this.scope()) ? answer : undefined;
  });

  /** The old answer is never shown beneath a newly chosen scope. Wait for names and portraits too. */
  readonly loading = computed(() => this.current() === undefined || this.roster() === undefined);
  readonly failed = computed(() => this.current()?.stats === null);
  readonly stats = computed(() => (this.loading() ? null : (this.current()?.stats ?? null)));
  readonly seasonChoices = computed(() => this.seasons().map(({ id, label }) => ({ value: String(id), label })));
  readonly modeChoices = computed(() => this.modes().map(({ id, label }) => ({ value: id, label })));
  readonly selectedMode = computed(() => this.scope().mode);
  readonly selectedSeason = computed(() => {
    const id = this.scope().season ?? this.stats()?.halfSeason?.id;
    return id === undefined ? undefined : String(id);
  });
  readonly showSeasonPicker = computed(() => this.seasons().length > 1 && this.answer() !== undefined);
  readonly showModePicker = computed(() => this.modes().length > 1 && this.answer() !== undefined);

  /** Keep the explicit season when the latest data falls back or a non-default mode is selected. */
  chooseSeason(value: string): void {
    const season = Number(value);
    const plain = season === this.plainSeasonId() && this.selectedMode() === DEFAULT_MODE_ID;
    this.choose(heroStatsQuery({ season: plain ? undefined : season }));
  }

  chooseMode(value: string): void {
    this.choose(heroStatsQuery({ mode: value as HeroStatsModeId }));
  }

  private choose(query: Record<string, string | null>): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: query, queryParamsHandling: 'merge' });
  }

  private statsFor({ season, mode }: HeroStatsScope): Observable<HeroStats | null> {
    return season === undefined && mode === DEFAULT_MODE_ID
      ? this.currentHeroStats.getHeroStats()
      : this.heroStats.getHeroStats(season, mode);
  }

  private rememberPickers(stats: HeroStats | null, { mode }: HeroStatsScope): void {
    if (stats === null) {
      return;
    }
    if (stats.halfSeasons.length > 0) {
      this.seasons.set(seasonOptions(stats.halfSeasons));
    }
    this.modes.set(heroStatsModeOptions(stats, mode));
  }
}
