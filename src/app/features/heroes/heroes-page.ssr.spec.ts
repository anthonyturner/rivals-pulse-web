import { Component } from '@angular/core';
import { provideRouter, RouterOutlet, withEnabledBlockingInitialNavigation } from '@angular/router';
import { of } from 'rxjs';

import { renderOnServer, serverRenderSandbox } from '../../testing/server-render';
import { CurrentHeroStatsService } from '../insights/current-hero-stats.service';
import { CurrentHeroMatchupsService } from '../insights/current-hero-matchups.service';
import { HeroSwitchInsService } from '../insights/hero-switch-ins.service';
import { CommunityKillsService } from '../insights/community-kills.service';
import { HeroDataService } from './hero-data.service';
import { HeroScoresService } from './hero-scores.service';
import { HeroesPageComponent } from './heroes-page.component';
import { heroesMatcher } from './heroes.routes';
import type { Hero } from './hero.model';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: '<router-outlet />',
})
class SsrHostComponent {}

const storm: Hero = {
  id: 'storm',
  name: 'Storm',
  role: 'Duelist',
  difficulty: 3,
  summary: 'Storm summary.',
  playstyle: '',
  strengths: [],
  weaknesses: [],
  counters: [],
  synergies: [],
  abilities: [],
  imageUrl: '/images/heroes/storm.png',
};

describe('HeroesPageComponent server rendering', () => {
  const sandbox = serverRenderSandbox();

  beforeEach(() => sandbox.enter());
  afterEach(() => sandbox.leave());

  async function renderHeroPage(destination: string): Promise<{ html: string; calls: string[] }> {
    const calls: string[] = [];
    const answer = <T>(dataset: string, value: T) => {
      calls.push(dataset);
      return of(value);
    };

    const html = await renderOnServer(SsrHostComponent, [
      provideRouter(
        [
          { path: '', pathMatch: 'full', redirectTo: destination },
          { matcher: heroesMatcher, component: HeroesPageComponent },
        ],
        withEnabledBlockingInitialNavigation(),
      ),
      {
        provide: HeroDataService,
        useValue: {
          getHeroRoster: () => answer('roster', [storm]),
          getHeroVideos: () => answer('videos', []),
        },
      },
      { provide: CurrentHeroStatsService, useValue: { getHeroStats: () => answer('stats', null) } },
      { provide: HeroScoresService, useValue: { getHeroScores: () => answer('scores', null) } },
      { provide: CurrentHeroMatchupsService, useValue: { getHeroMatchups: () => answer('matchups', null) } },
      { provide: HeroSwitchInsService, useValue: { getHeroSwitchIns: () => answer('switch-ins', null) } },
      { provide: CommunityKillsService, useValue: { getKills: () => answer('kills', null) } },
    ]);

    return { html, calls };
  }

  it('renders the roster without detail-only requests on the server', async () => {
    const { html, calls } = await renderHeroPage('heroes');

    expect(html).toContain('data-hero-id="storm"');
    expect(html).not.toContain('class="hero-detail"');
    expect(calls).toEqual(['roster']);
  });

  it('renders a hero opened directly and requests all detail datasets on the server', async () => {
    const { html, calls } = await renderHeroPage('heroes/storm');

    expect(html).toContain('aria-current="page"');
    expect(html).toContain('class="hero-detail"');
    expect(calls.sort()).toEqual(['kills', 'matchups', 'roster', 'scores', 'stats', 'switch-ins', 'videos']);
  });
});
