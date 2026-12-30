import { STATS_TABS, statsTabLink } from '../../../features/stats/stats-tabs';
import { NAVIGATION_CATEGORIES } from '../../navigation/navigation-category.data';

export interface PrimaryNavItem {
  readonly label: string;
  readonly path: string;
}

/** Home is the brand link on wide screens, so the bar lists it only in the menu. */
export const HOME_NAV_ITEM: PrimaryNavItem = { label: 'Home', path: '/' };
export const STORE_NAV_ITEM: PrimaryNavItem = { label: 'Store', path: '/board' };

export interface PrimaryNavGroup extends PrimaryNavItem {
  readonly id: string;
  readonly children: readonly PrimaryNavItem[];
}

function categoryLinks(path: string): PrimaryNavItem[] {
  return NAVIGATION_CATEGORIES.find((category) => category.path === path)?.items
    .filter((item) => item.enabled)
    .map(({ label, path }) => ({ label, path })) ?? [];
}

export const PRIMARY_NAV_ITEMS: readonly PrimaryNavGroup[] = [
  {
    id: 'heroes',
    label: 'Heroes',
    path: '/heroes',
    children: [{ label: 'Balance changes', path: '/balance-changes' }],
  },
  {
    id: 'stats',
    label: 'Stats',
    path: '/stats',
    children: STATS_TABS.filter((tab) => tab.path !== '' && tab.hasContent).map((tab) => ({
      label: tab.label,
      path: statsTabLink(tab),
    })),
  },
  {
    id: 'guides',
    label: 'Guides',
    path: '/hero-guides',
    children: [
      { label: 'First-time guide', path: '/hero-guides/first-time' },
      ...categoryLinks('/resources'),
    ],
  },
  {
    id: 'tools',
    label: 'Tools',
    path: '/tools',
    children: categoryLinks('/tools'),
  },
];

/**
 * The bar has no item for Resources, so its hub and the learning pages in it sit under Guides. A
 * category with no entry here is its own item, as Tools is.
 */
const ITEM_OF_CATEGORY: Readonly<Record<string, string>> = {
  '/resources': '/hero-guides',
};

/** The signed-in visitor's own stats page, linked beside the account item. */
export const PROFILE_PATH = '/profile';

/** The admin area, linked only for an administrator. */
export const ADMIN_PATH = '/admin';

const ACCOUNT_PATHS = ['/account', '/sign-in', PROFILE_PATH, ADMIN_PATH];

const isAtOrBelow = (path: string, base: string): boolean => path === base || path.startsWith(`${base}/`);

export interface ActiveNav {
  /** The path of the nav item the URL belongs to. */
  readonly path: string;
  /** True when the URL is that item's own page, false when it is a page under it. */
  readonly exact: boolean;
}

/**
 * The nav item a URL belongs to, or null. A page under Tools or Resources belongs to an item, taken
 * from the category's own page list so the two cannot drift apart.
 */
export function activeNav(url: string): ActiveNav | null {
  const path = url.split(/[?#]/)[0] || '/';

  if (path === HOME_NAV_ITEM.path || path === STORE_NAV_ITEM.path) {
    return { path, exact: true };
  }

  const direct = [...PRIMARY_NAV_ITEMS.map((item) => item.path), ...ACCOUNT_PATHS].find((base) =>
    isAtOrBelow(path, base),
  );

  if (direct) {
    return { path: direct, exact: path === direct };
  }

  const group = PRIMARY_NAV_ITEMS.find((item) => item.children.some((child) => isAtOrBelow(path, child.path)));
  if (group) {
    return { path: group.path, exact: false };
  }

  const category = NAVIGATION_CATEGORIES.find(
    (candidate) => isAtOrBelow(path, candidate.path) || candidate.items.some((item) => isAtOrBelow(path, item.path)),
  );

  return category ? { path: ITEM_OF_CATEGORY[category.path] ?? category.path, exact: false } : null;
}

/** Only the most specific visible child identifies the current page. */
export function activeChildNav(url: string, groupId: string | null): ActiveNav | null {
  const path = url.split(/[?#]/)[0];
  const group = PRIMARY_NAV_ITEMS.find((item) => item.id === groupId);
  const child = group?.children
    .filter((item) => isAtOrBelow(path, item.path))
    .sort((left, right) => right.path.length - left.path.length)[0];
  return child ? { path: child.path, exact: child.path === path } : null;
}
