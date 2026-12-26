import { inject } from '@angular/core';
import { convertToParamMap, Router, type RedirectFunction, type Route, type Routes } from '@angular/router';

import { heroStatsQuery, heroStatsScope } from '../../features/stats/stats-heroes/hero-stats-request';

import { LEGACY_REDIRECTS, LEGACY_REDIRECT_PREFIXES, type LegacyRedirect } from './legacy-redirects';

const pathOf = (address: string): string => address.slice(1);

const redirectTierList: RedirectFunction = ({ queryParams }) =>
  inject(Router).createUrlTree(['/stats/tier-list'], { queryParams: heroStatsQuery(heroStatsScope(convertToParamMap(queryParams))) });

/**
 * The old stat addresses, answered with a redirect to the Stats hub. The server answers these with
 * a temporary redirect only; the permanent one crawlers need is in `vercel.json`, which sits in
 * front of the app in production.
 */
export const legacyRedirectRoutes: Routes = [
  ...LEGACY_REDIRECTS.map(({ from, to }): Route => ({
    path: pathOf(from),
    redirectTo: to === '/stats/tier-list' ? redirectTierList : to,
    pathMatch: 'full',
  })),
  ...LEGACY_REDIRECT_PREFIXES.map(({ from, to }: LegacyRedirect): Route => ({
    path: pathOf(from),
    children: [{ path: '**', redirectTo: to }],
  })),
];
