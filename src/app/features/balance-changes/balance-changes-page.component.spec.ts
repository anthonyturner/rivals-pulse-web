import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';

import season11 from '../../../../data/balance-changes/season-11.json';
import { HeroDataService } from '../heroes/hero-data.service';
import type { HomeContent } from '../home/home-content.model';
import { HomeContentService } from '../home/home-content.service';
import { BalanceChangesPageComponent } from './balance-changes-page.component';

describe('BalanceChangesPageComponent', () => {
  const current: Pick<HomeContent, 'sourceMode' | 'lastChecked' | 'latestTuning'> = {
    sourceMode: 'database',
    lastChecked: new Date().toISOString().slice(0, 10),
    latestTuning: {
      category: 'Balance Update',
      title: 'Marvel Rivals Version 20261113 Balance Post',
      date: 'November 10, 2026',
      description: '',
      sourceUrl: season11.sourceUrl,
    },
  };

  async function open(content = current): Promise<RouterTestingHarness> {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([{ path: 'balance-changes', component: BalanceChangesPageComponent }]),
        { provide: HomeContentService, useValue: { getHomeContent: () => of(content) } },
        { provide: HeroDataService, useValue: { getHeroes: () => of([]) } },
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/balance-changes', BalanceChangesPageComponent);
    return harness;
  }

  it('keeps the patch count and pulse stable when filtering through the hero picker', async () => {
    const harness = await open();
    const page = harness.routeNativeElement!;
    const pulse = page.querySelector('app-heartbeat-line');
    const picker = page.querySelector<HTMLSelectElement>('#balance-hero')!;

    expect(pulse?.getAttribute('aria-hidden')).toBe('true');
    expect(page.querySelector('.balance-page__count')?.textContent?.trim()).toBe('29 heroes changed in this patch');

    picker.value = season11.heroes[0].id;
    picker.dispatchEvent(new Event('change'));
    await harness.fixture.whenStable();

    expect(page.querySelector('app-heartbeat-line')).toBe(pulse);
    expect(page.querySelector('.balance-page__count')?.textContent?.trim()).toBe('29 heroes changed in this patch');
    expect(page.querySelectorAll('.balance-page__hero').length).toBeLessThan(29);
    expect(page.querySelector('.balance-page__patch a')?.getAttribute('href')).toBe(season11.sourceUrl);
    expect(page.querySelector('.balance-page__patch time')?.getAttribute('datetime')).toBe(season11.date);
  });

  const otherSources = [
    { content: { ...current, lastChecked: '2020-01-01' }, notice: 'last checked' },
    {
      content: { ...current, latestTuning: { ...current.latestTuning!, title: 'Version 20261211 Balance Post' } },
      notice: 'Newer official notes are available',
    },
    { content: { ...current, latestTuning: null }, notice: 'could not be verified' },
  ];

  for (const { content, notice } of otherSources) {
    it('keeps the dated review without a pulse when the source says ' + notice, async () => {
      const harness = await open(content);
      const page = harness.routeNativeElement!;

      expect(page.querySelector('app-heartbeat-line')).toBeNull();
      expect(page.querySelector('.balance-page__status')?.textContent).toContain(notice);
      expect(page.querySelector('.balance-page__count')?.textContent?.trim()).toBe('29 heroes changed in this patch');
      expect(page.querySelector('.balance-page__patch a')?.getAttribute('href')).toBe(season11.sourceUrl);
    });
  }
});
