import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-board-engineering-page',
  imports: [RouterLink],
  templateUrl: './board-engineering-page.component.html',
  styleUrl: './board-engineering-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardEngineeringPageComponent {}
