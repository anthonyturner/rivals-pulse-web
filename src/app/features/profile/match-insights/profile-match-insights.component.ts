import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { FilterSelectComponent } from '../../../shared/components/filter-select/filter-select.component';
import { StatPulseComponent } from '../../../shared/components/stat-pulse/stat-pulse.component';
import type { ProfileMatchInsightsView } from './profile-match-insights-view';

@Component({
  selector: 'app-profile-match-insights',
  imports: [FilterSelectComponent, StatPulseComponent],
  templateUrl: './profile-match-insights.component.html',
  styleUrl: './profile-match-insights.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileMatchInsightsComponent {
  readonly view = input.required<ProfileMatchInsightsView | null>();
  protected readonly selected = signal('');
  protected readonly session = computed(() => {
    const sessions = this.view()?.sessions ?? [];
    return sessions.find((session) => session.key === this.selected()) ?? sessions[0] ?? null;
  });
}
