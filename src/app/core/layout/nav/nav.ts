import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';

import { AuthService } from '../../auth/auth.service';
import type { LinkedPlayer } from '../../auth/linked-player.types';
import { OVERWOLF_APP_URL } from '../../../shared/overwolf-app';
import { BrandComponent } from '../../../shared/components/brand/brand.component';
import { PlayerAvatarComponent } from '../../../shared/components/player-avatar/player-avatar.component';
import { NavPulse } from '../nav-pulse/nav-pulse';
import { ThemeToggle } from '../theme-toggle/theme-toggle';
import { ADMIN_PATH, HOME_NAV_ITEM, PRIMARY_NAV_ITEMS, PROFILE_PATH, activeChildNav, activeNav } from './primary-nav';
import { heroStatsLinkQuery } from '../../../features/stats/stats-heroes/hero-stats-request';

interface AccountLink {
  label: string;
  path: string;
  /** Set when the visible label is a player's name, so "Account" is still announced. */
  ariaLabel: string | null;
  player: LinkedPlayer | null;
}

/** Where the links stop fitting on one row and become a menu. `nav.css` uses the same width. */
const WIDE_NAV_QUERY = '(min-width: 1200px)';

@Component({
  selector: 'header[app-nav]',
  imports: [BrandComponent, NavPulse, PlayerAvatarComponent, RouterLink, ThemeToggle],
  templateUrl: './nav.html',
  styleUrl: './nav.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'top-nav',
    '(document:keydown.escape)': 'closeMenuAndRestoreFocus()',
    '(document:click)': 'closeIfOutside($event)',
    '(focusout)': 'closeIfFocusLeft($event)',
  },
})
export class Nav {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly toggle = viewChild.required<ElementRef<HTMLButtonElement>>('toggle');
  private readonly menu = viewChild.required<ElementRef<HTMLElement>>('menu');

  readonly isMenuOpen = signal(false);
  readonly expandedGroup = signal<string | null>(null);
  readonly appUrl = OVERWOLF_APP_URL;
  readonly homeItem = HOME_NAV_ITEM;

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  readonly primaryNavItems = computed(() => {
    const url = this.url();
    const from = url.split(/[?#]/)[0];
    const params = this.router.parseUrl(url).queryParamMap;
    return PRIMARY_NAV_ITEMS.map((item) => ({
      ...item,
      children: item.children.map((child) => ({ ...child, query: heroStatsLinkQuery(from, child.path, params) })),
    }));
  });

  /** The `aria-current` value of each link that belongs to the current URL, by link path. */
  readonly current = computed<Partial<Record<string, 'page' | 'true'>>>(() => {
    const active = activeNav(this.url());

    return active ? { [active.path]: active.exact ? 'page' : 'true' } : {};
  });

  readonly currentChild = computed(() => activeChildNav(this.url(), this.expandedGroup()));

  /** Only for a signed-in visitor: the page is theirs, and a signed-out visitor has nothing to open. */
  readonly statsLink = computed(() => (this.auth.state().status === 'signedIn' ? PROFILE_PATH : null));

  /**
   * Only for an administrator. Hiding the link is a courtesy: the admin pages and API refuse
   * everyone else on their own.
   */
  readonly adminLink = computed(() => {
    const state = this.auth.state();

    return state.status === 'signedIn' && state.isAdmin ? ADMIN_PATH : null;
  });

  /** Null until the server has answered, so a signed-in visitor never sees "Sign in" flash by. */
  readonly accountLink = computed<AccountLink | null>(() => {
    const state = this.auth.state();

    switch (state.status) {
      case 'signedIn':
        return state.player
          ? {
              label: state.player.name,
              path: '/account',
              ariaLabel: `Account, ${state.player.name}`,
              player: state.player,
            }
          : { label: 'Account', path: '/account', ariaLabel: null, player: null };
      case 'signedOut':
      case 'unavailable':
        return { label: 'Sign in', path: '/sign-in', ariaLabel: null, player: null };
      default:
        return null;
    }
  });

  constructor() {
    void this.auth.load();

    effect(() => {
      this.url();
      untracked(() => this.closeMenu());
    });

    if (typeof matchMedia === 'function') {
      const wide = matchMedia(WIDE_NAV_QUERY);
      const onChange = (event: MediaQueryListEvent): void => {
        this.expandedGroup.set(null);
        if (event.matches) {
          this.closeMenu();
        }
      };

      wide.addEventListener('change', onChange);
      inject(DestroyRef).onDestroy(() => wide.removeEventListener('change', onChange));
    }
  }

  toggleMenu(): void {
    if (this.isMenuOpen()) {
      this.closeMenu();
    } else {
      this.isMenuOpen.set(true);
    }
  }

  toggleGroup(id: string): void {
    this.expandedGroup.update((open) => open === id ? null : id);
  }

  closeMenu(): void {
    this.isMenuOpen.set(false);
    this.expandedGroup.set(null);
  }

  protected closeMenuAndRestoreFocus(): void {
    const openGroup = this.expandedGroup();
    if (openGroup) {
      this.expandedGroup.set(null);
      this.host.querySelector<HTMLButtonElement>(`#nav-disclosure-${openGroup}`)?.focus();
    } else if (this.isMenuOpen()) {
      this.closeMenu();
      this.toggle().nativeElement.focus();
    }
  }

  protected closeIfOutside(event: Event): void {
    if (event.target instanceof Node && !this.containsMenuControl(event.target)) {
      this.closeMenu();
    } else if (event.target instanceof Element && !event.target.closest('.nav-group')) {
      this.expandedGroup.set(null);
    }
  }

  private containsMenuControl(node: Node): boolean {
    return this.toggle().nativeElement.contains(node) || this.menu().nativeElement.contains(node);
  }

  /** A null `relatedTarget` is a click on bare page or the browser's own chrome, which the other handlers cover. */
  protected closeIfFocusLeft(event: FocusEvent): void {
    if (event.relatedTarget instanceof Node && !this.containsMenuControl(event.relatedTarget)) {
      this.closeMenu();
    } else if (
      event.relatedTarget instanceof Element &&
      event.relatedTarget.closest('.nav-group')?.id !== `nav-group-${this.expandedGroup()}`
    ) {
      this.expandedGroup.set(null);
    }
  }
}
