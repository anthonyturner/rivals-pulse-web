import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { HeartbeatLineComponent } from '../heartbeat-line/heartbeat-line.component';

export interface StatPulseFigure {
  label: string;
  value: string;
  details?: readonly string[];
}

@Component({
  selector: 'app-stat-pulse',
  imports: [HeartbeatLineComponent],
  template: `
    <app-heartbeat-line />
    <dl>
      @for (figure of figures(); track figure.label) {
        <div>
          <dt>{{ figure.label }}</dt>
          <dd>
            {{ figure.value }}
            @for (detail of figure.details; track detail) {
              <span>{{ detail }}</span>
            }
          </dd>
        </div>
      }
    </dl>
  `,
  styleUrl: './stat-pulse.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatPulseComponent {
  readonly figures = input.required<readonly StatPulseFigure[]>();
}
