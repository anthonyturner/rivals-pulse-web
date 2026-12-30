import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { Hero } from '../hero.model';
import type { HeroesPageComponent } from '../heroes-page.component';

@Component({
  selector: 'app-hero-role-switcher',
  imports: [CommonModule],
  templateUrl: './hero-role-switcher.component.html',
  styleUrl: './hero-role-switcher.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeroRoleSwitcherComponent {
  readonly hero = input.required<Hero>();
  readonly controller = input.required<HeroesPageComponent>();
  readonly align = input<'center' | 'start'>('center');

  readonly kits = computed(() => this.controller().roleAbilityKits(this.hero()));
  readonly activeRole = computed(() => this.controller().selectedAbilityKit(this.hero())?.role);
}
