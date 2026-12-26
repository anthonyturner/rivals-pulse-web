import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import season11 from '../../../../data/balance-changes/season-11.json';
import { HeartbeatLineComponent } from '../../shared/components/heartbeat-line/heartbeat-line.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { HeroDataService } from '../heroes/hero-data.service';
import { HomeContentService } from '../home/home-content.service';
import {
  heroChanges,
  heroOptions,
  reviewedHeroCount,
  reviewedSourceStatus,
  type ReviewedBalancePatch,
} from './balance-changes.view';

const newest: ReviewedBalancePatch = season11;
const patches: readonly ReviewedBalancePatch[] = [newest];

@Component({
  selector: 'app-balance-changes-page',
  imports: [DatePipe, FormsModule, HeartbeatLineComponent, PageHeaderComponent, RouterLink],
  templateUrl: './balance-changes-page.component.html',
  styleUrl: './balance-changes-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BalanceChangesPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  private readonly home = toSignal(inject(HomeContentService).getHomeContent());
  private readonly roster = toSignal(inject(HeroDataService).getHeroes(), { initialValue: [] });
  private readonly today = new Date().toISOString().slice(0, 10);

  protected readonly officialArchive = 'https://www.marvelrivals.com/balancepost/';
  protected readonly options = computed(() => heroOptions(patches, this.roster()));
  protected readonly selectedId = computed(() => this.params().get('hero') ?? '');
  protected readonly selected = computed(() => this.options().find((hero) => hero.id === this.selectedId()));
  protected readonly source = computed(() => {
    const home = this.home();
    return home ? reviewedSourceStatus(home, newest.date, this.today) : undefined;
  });
  protected readonly review = computed(() => {
    const selected = this.selected();
    if (!this.selectedId()) return { patch: newest, entries: newest.heroes };
    if (selected) {
      for (const patch of patches) {
        const entries = heroChanges(patch, selected);
        if (entries.length) return { patch, entries };
      }
    }
    return { patch: newest, entries: [] };
  });

  protected readonly patchHeroCount = computed(() => reviewedHeroCount(this.review().patch));
  protected readonly showPatchPulse = computed(() =>
    this.source()?.kind === 'current' && this.review().patch === newest,
  );

  protected selectHero(id: string): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { hero: id || null },
    });
  }
}
