import { Component, provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { AuthService, SessionState } from '../../auth/auth.service';
import { Nav } from './nav';

@Component({ template: '' })
class PageStub {}

describe('Nav', () => {
  let component: Nav;
  let fixture: ComponentFixture<Nav>;
  let wideMatches = false;
  const sessionState = signal<SessionState>({ status: 'signedOut' });

  const accountLink = (): HTMLAnchorElement | undefined =>
    Array.from(
      fixture.nativeElement.querySelectorAll('#primary-navigation a.nav-link') as NodeListOf<HTMLAnchorElement>,
    ).find(
      (anchor) =>
        ['Sign in', 'Account'].includes(anchor.textContent?.trim() ?? '') ||
        anchor.getAttribute('href') === '/account',
    );

  beforeEach(async () => {
    sessionState.set({ status: 'signedOut' });
    wideMatches = false;
    const actualMatchMedia = window.matchMedia.bind(window);
    spyOn(window, 'matchMedia').and.callFake((query) => {
      const media = actualMatchMedia(query);
      if (query === '(min-width: 1200px)') {
        Object.defineProperty(media, 'matches', { get: () => wideMatches });
      }
      return media;
    });

    await TestBed.configureTestingModule({
      imports: [Nav],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([{ path: '**', component: PageStub }]),
        { provide: AuthService, useValue: { state: sessionState, load: () => Promise.resolve(sessionState()) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Nav);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('offers a top-level Stats link to the hub, and no Community or Resources link', () => {
    const links = Array.from(
      fixture.nativeElement.querySelectorAll('#primary-navigation a.nav-link') as NodeListOf<HTMLAnchorElement>,
    );
    const hrefOf = (label: string): string | null | undefined =>
      links.find((anchor) => anchor.textContent?.trim() === label)?.getAttribute('href');

    expect(hrefOf('Stats')).toBe('/stats');
    expect(hrefOf('Store')).toBe('/board');
    expect(hrefOf('Community')).toBeUndefined();
    expect(hrefOf('Resources')).toBeUndefined();
  });

  it('puts the theme toggle inside the navigation, so the narrow menu holds it too', () => {
    const toggle = fixture.nativeElement.querySelector('#primary-navigation app-theme-toggle button') as HTMLButtonElement | null;

    expect(toggle?.getAttribute('aria-label')).toMatch(/^Switch to (light|dark) theme$/);
  });

  describe('the menu', () => {
    const toggle = (): HTMLButtonElement => fixture.nativeElement.querySelector('.menu-toggle');
    const panel = (): HTMLElement => fixture.nativeElement.querySelector('#primary-navigation');
    const open = async (): Promise<void> => {
      toggle().click();
      await fixture.whenStable();
    };

    it('is a button that says Menu, and tells assistive technology what it opens and whether it is open', async () => {
      expect(toggle().textContent?.trim()).toBe('Menu');
      expect(toggle().getAttribute('aria-label')).toBeNull();
      expect(toggle().getAttribute('aria-controls')).toBe('primary-navigation');
      expect(toggle().getAttribute('aria-expanded')).toBe('false');

      await open();

      expect(toggle().getAttribute('aria-expanded')).toBe('true');
      expect(panel().classList).toContain('is-open');
    });

    it('lists Home first, the main groups and the account and app links', () => {
      const labels = Array.from(panel().querySelectorAll('.nav-link, .nav-cta')).map((link) => link.textContent?.trim());

      expect(labels).toEqual(['Home', 'Heroes', 'Stats', 'Guides', 'Tools', 'Store', 'Sign in', 'Explore the app']);
    });

    it('closes on Escape and puts focus back on the button', async () => {
      await open();
      (panel().querySelector('a') as HTMLElement).focus();

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await fixture.whenStable();

      expect(component.isMenuOpen()).toBeFalse();
      expect(document.activeElement).toBe(toggle());
    });

    it('leaves focus alone when Escape is pressed with the menu closed', () => {
      const other = document.createElement('input');
      document.body.appendChild(other);
      other.focus();

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      expect(document.activeElement).toBe(other);
      other.remove();
    });

    it('closes when a link is followed', async () => {
      await open();
      const link = panel().querySelector('a') as HTMLAnchorElement;
      // Cancelable, so the router link can stop the anchor navigating the test runner.
      link.addEventListener('click', (event) => event.preventDefault());
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      await fixture.whenStable();

      expect(component.isMenuOpen()).toBeFalse();
    });

    it('closes on a click outside it, and stays open on a click inside it', async () => {
      await open();
      panel().click();
      expect(component.isMenuOpen()).toBeTrue();

      document.body.click();
      await fixture.whenStable();

      expect(component.isMenuOpen()).toBeFalse();
    });

    it('closes when focus moves to something outside it, but not to something inside it', async () => {
      const outside = document.createElement('button');
      document.body.appendChild(outside);
      await open();

      toggle().dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: panel().querySelector('a') }));
      expect(component.isMenuOpen()).toBeTrue();

      toggle().dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: outside }));
      expect(component.isMenuOpen()).toBeFalse();
      outside.remove();
    });

    it('closes the mobile menu and disclosure when focus or clicks move to the header brand', async () => {
      const brand = fixture.nativeElement.querySelector('app-brand a') as HTMLAnchorElement;
      const link = panel().querySelector('a') as HTMLAnchorElement;

      await open();
      component.toggleGroup('tools');
      link.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: brand }));
      await fixture.whenStable();

      expect(component.isMenuOpen()).toBeFalse();
      expect(component.expandedGroup()).toBeNull();

      await open();
      component.toggleGroup('tools');
      brand.addEventListener('click', (event) => event.preventDefault(), { once: true });
      brand.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      await fixture.whenStable();

      expect(component.isMenuOpen()).toBeFalse();
      expect(component.expandedGroup()).toBeNull();
    });

    it('closes when the page navigates', async () => {
      await open();

      await TestBed.inject(Router).navigateByUrl('/counters');
      await fixture.whenStable();

      expect(component.isMenuOpen()).toBeFalse();
    });

    it('traps no focus: the panel has no tabindex and nothing is inert', () => {
      expect(panel().hasAttribute('tabindex')).toBeFalse();
      expect(panel().hasAttribute('inert')).toBeFalse();
    });
  });

  describe('group disclosures', () => {
    const button = (id: string): HTMLButtonElement => fixture.nativeElement.querySelector(`#nav-disclosure-${id}`);
    const panel = (id: string): HTMLElement => fixture.nativeElement.querySelector(`#nav-panel-${id}`);
    const open = async (id: string): Promise<void> => {
      button(id).click();
      await fixture.whenStable();
    };

    it('uses labeled buttons and exposes only one panel at a time', async () => {
      expect(button('heroes').getAttribute('aria-label')).toBe('Heroes submenu');
      expect(button('heroes').getAttribute('aria-controls')).toBe(panel('heroes').id);
      expect(panel('heroes').hidden).toBeTrue();

      await open('heroes');
      expect(button('heroes').getAttribute('aria-expanded')).toBe('true');
      expect(panel('heroes').hidden).toBeFalse();

      await open('stats');
      expect(panel('heroes').hidden).toBeTrue();
      expect(panel('stats').hidden).toBeFalse();

      await open('stats');
      expect(panel('stats').hidden).toBeTrue();
    });

    describe('desktop caret hover', () => {
      const group = (id: string): HTMLElement => fixture.nativeElement.querySelector(`#nav-group-${id}`);
      const enter = async (id: string, pointerType = 'mouse'): Promise<void> => {
        button(id).dispatchEvent(new PointerEvent('pointerenter', { pointerType }));
        await fixture.whenStable();
      };
      const leave = async (id: string): Promise<void> => {
        group(id).dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
        await fixture.whenStable();
      };

      it('opens immediately from each caret only, switches groups, and closes when the pointer leaves the group', async () => {
        wideMatches = true;
        group('heroes').querySelector('.nav-link')?.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
        await fixture.whenStable();
        expect(panel('heroes').hidden).toBeTrue();

        for (const id of ['heroes', 'stats', 'guides', 'tools']) {
          await enter(id);
          expect(button(id).getAttribute('aria-expanded')).toBe('true');
          expect(panel(id).hidden).toBeFalse();
          expect(fixture.nativeElement.querySelectorAll('.nav-panel:not([hidden])').length).toBe(1);
        }
        button('tools').dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse', relatedTarget: panel('tools') }));
        await fixture.whenStable();
        expect(panel('tools').hidden).toBeFalse();
        await leave('tools');
        expect(panel('tools').hidden).toBeTrue();
        expect(button('tools').getAttribute('aria-expanded')).toBe('false');
      });

      it('ignores touch and pen hover and ignores mouse hover at narrow widths, preserving click activation', async () => {
        wideMatches = true;
        await enter('stats', 'touch');
        await enter('stats', 'pen');
        expect(panel('stats').hidden).toBeTrue();
        wideMatches = false;
        await enter('stats');
        expect(panel('stats').hidden).toBeTrue();
        await open('stats');
        expect(panel('stats').hidden).toBeFalse();
        await open('stats');
        expect(panel('stats').hidden).toBeTrue();
      });

      it('leaves a click-open panel open when the pointer leaves and allows clicking an open hover disclosure to close it', async () => {
        wideMatches = true;
        await open('stats');
        await enter('stats');
        await leave('stats');
        expect(panel('stats').hidden).toBeFalse();
        await open('stats');
        expect(panel('stats').hidden).toBeTrue();
        await enter('stats');
        expect(panel('stats').hidden).toBeFalse();
        await open('stats');
        expect(panel('stats').hidden).toBeTrue();
      });

      it('keeps a focused hover-open submenu available when the pointer leaves or enters another caret', async () => {
        wideMatches = true;
        component.toggleMenu();
        await enter('stats');
        const link = panel('stats').querySelector('a') as HTMLAnchorElement;
        link.focus();
        expect(document.activeElement).toBe(link);
        await leave('stats');
        await enter('tools');
        expect(panel('stats').hidden).toBeFalse();
        expect(panel('tools').hidden).toBeTrue();
        expect(document.activeElement).toBe(link);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await fixture.whenStable();
        expect(panel('stats').hidden).toBeTrue();
        expect(document.activeElement).toBe(button('stats'));
      });

      it('does not move outside focus when hover opens or Escape dismisses; stationary movement does not reopen the panel', async () => {
        wideMatches = true;
        const outside = document.createElement('input');
        document.body.appendChild(outside);
        try {
          outside.focus();
          await enter('stats');
          expect(panel('stats').hidden).toBeFalse();
          expect(document.activeElement).toBe(outside);
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await fixture.whenStable();
          expect(panel('stats').hidden).toBeTrue();
          expect(document.activeElement).toBe(outside);
          button('stats').dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse' }));
          await fixture.whenStable();
          expect(panel('stats').hidden).toBeTrue();
          await leave('stats');
          await enter('stats');
          expect(panel('stats').hidden).toBeFalse();
          outside.click();
          await fixture.whenStable();
          expect(panel('stats').hidden).toBeTrue();
        } finally {
          outside.remove();
        }
      });

      it('dismisses a hover-open panel after a route change', async () => {
        wideMatches = true;
        await enter('stats');
        await TestBed.inject(Router).navigateByUrl('/stats/meta');
        await fixture.whenStable();
        expect(panel('stats').hidden).toBeTrue();
      });
    });

    it('puts Tier Lists first and keeps the chosen hero scope in related submenu links', async () => {
      await TestBed.inject(Router).navigateByUrl('/stats/heroes?season=10.5&mode=competitive');
      await fixture.whenStable();
      await open('stats');

      const links = Array.from(panel('stats').querySelectorAll<HTMLAnchorElement>('a'));
      expect(links[0].textContent?.trim()).toBe('Tier Lists');
      expect(links[0].getAttribute('href')).toBe('/stats/tier-list?season=10.5&mode=competitive');
      expect(links[1].getAttribute('href')).toBe('/stats/heroes?season=10.5&mode=competitive');
      expect(links[2].textContent?.trim()).toBe('Meta Analysis');
      expect(links[2].getAttribute('href')).toBe('/stats/meta?season=10.5&mode=competitive');
      expect(links.find((link) => link.textContent?.trim() === 'Map Stats')?.getAttribute('href')).toBe('/stats/maps');
    });

    it('restores the disclosure focus on Escape and keeps the mobile menu open', async () => {
      component.toggleMenu();
      await open('tools');
      (panel('tools').querySelector('a') as HTMLAnchorElement).focus();

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await fixture.whenStable();

      expect(panel('tools').hidden).toBeTrue();
      expect(document.activeElement).toBe(button('tools'));
      expect(component.isMenuOpen()).toBeTrue();
    });

    it('dismisses the panel when focus moves to a different group', async () => {
      await open('tools');
      button('tools').dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: button('stats') }));
      await fixture.whenStable();

      expect(panel('tools').hidden).toBeTrue();
    });

    it('gives the open active child aria-current and keeps the parent visually active', async () => {
      await TestBed.inject(Router).navigateByUrl('/balance-changes');
      await fixture.whenStable();
      const group = fixture.nativeElement.querySelector('#nav-group-heroes') as HTMLElement;
      expect(group.classList).toContain('is-current');

      await open('heroes');
      expect(group.querySelector('.nav-link')?.getAttribute('aria-current')).toBeNull();
      expect(group.querySelector('.nav-sub-link')?.getAttribute('aria-current')).toBe('page');
    });
  });

  describe('the current page', () => {
    const current = (): string[] =>
      Array.from(fixture.nativeElement.querySelectorAll('#primary-navigation [aria-current]') as NodeListOf<HTMLElement>).map(
        (link) => `${link.getAttribute('aria-current')}:${link.textContent?.trim()}`,
      );
    const go = async (url: string): Promise<void> => {
      await TestBed.inject(Router).navigateByUrl(url);
      await fixture.whenStable();
    };

    it('marks the link for the page with aria-current', async () => {
      await go('/heroes');

      expect(current()).toEqual(['page:Heroes']);
    });

    it('marks a page under Heroes, Stats, Guides or Tools as part of the link it belongs to, not as the page', async () => {
      await go('/heroes/spider-man');
      expect(current()).toEqual(['true:Heroes']);

      await go('/counters?hero=1');
      expect(current()).toEqual(['true:Tools']);

      await go('/stats/records?category=kills');
      expect(current()).toEqual(['true:Stats']);

      await go('/stats/tier-list');
      expect(current()).toEqual(['true:Stats']);

      await go('/glossary#a');
      expect(current()).toEqual(['true:Guides']);

      await go('/tools');
      expect(current()).toEqual(['page:Tools']);
    });

    it('marks Home on the home page only, and nothing on a page with no nav item', async () => {
      await go('/');
      expect(current()).toEqual(['page:Home']);

      await go('/privacy');
      expect(current()).toEqual([]);
    });

    it('marks Profile on the profile page', async () => {
      sessionState.set({
        status: 'signedIn',
        account: { email: null, provider: 'discord', createdAt: '2026-11-01T00:00:00Z' },
        player: null,
        isAdmin: false,
        mediaDefaults: null,
      });
      fixture.detectChanges();
      await go('/profile');

      expect(current()).toEqual(['page:Profile']);
    });

    it('marks the account link on the sign-in and account pages', async () => {
      await go('/sign-in');

      expect(current()).toEqual(['page:Sign in']);
    });
  });

  it('offers Sign in to a signed-out visitor', () => {
    expect(accountLink()?.textContent?.trim()).toBe('Sign in');
    expect(accountLink()?.getAttribute('href')).toBe('/sign-in');
  });

  it('offers Account to a signed-in visitor', () => {
    sessionState.set({
      status: 'signedIn',
      account: { email: null, provider: 'discord', createdAt: '2026-11-01T00:00:00Z' },
      player: null,
      isAdmin: false,
      mediaDefaults: null,
    });
    fixture.detectChanges();

    expect(accountLink()?.textContent?.trim()).toBe('Account');
    expect(accountLink()?.getAttribute('href')).toBe('/account');
  });

  describe('when the account is linked to a player', () => {
    const signInWithPlayer = (name: string, avatarUrl: string | null): void => {
      sessionState.set({
        status: 'signedIn',
        account: { email: null, provider: 'discord', createdAt: '2026-11-01T00:00:00Z' },
        player: { name, avatarUrl },
        isAdmin: false,
        mediaDefaults: null,
      });
      fixture.detectChanges();
    };

    it('shows the in-game name instead of Account, still pointing at the account page', () => {
      signInWithPlayer('Aurora', null);

      expect(accountLink()?.textContent).not.toContain('Account');
      expect(accountLink()?.querySelector('.nav-player-name')?.textContent?.trim()).toBe('Aurora');
      expect(accountLink()?.getAttribute('href')).toBe('/account');
    });

    it('keeps Account in the accessible name', () => {
      signInWithPlayer('Aurora', null);

      expect(accountLink()?.getAttribute('aria-label')).toBe('Account, Aurora');
    });

    it('shows the avatar when there is one, and the first letter when there is not', () => {
      signInWithPlayer('Aurora', 'https://content.overwolf.com/a.png');

      expect(accountLink()?.querySelector('img')?.getAttribute('src')).toBe('https://content.overwolf.com/a.png');

      signInWithPlayer('Aurora', null);

      expect(accountLink()?.querySelector('img')).toBeNull();
      expect(accountLink()?.querySelector('.player-avatar--initial')?.textContent?.trim()).toBe('A');
    });

    it('cuts a long name short with CSS and keeps the whole name in the title', () => {
      const longName = 'AVeryLongInGameNameThatWouldPushTheRowOut';
      signInWithPlayer(longName, null);

      const name = accountLink()?.querySelector('.nav-player-name') as HTMLElement;
      const style = getComputedStyle(name);

      expect(style.textOverflow).toBe('ellipsis');
      expect(style.overflow).toBe('hidden');
      expect(style.whiteSpace).toBe('nowrap');
      expect(accountLink()?.getAttribute('title')).toBe(longName);
      expect(name.textContent?.trim()).toBe(longName);
    });

    it('goes back to Account when the player is unlinked', () => {
      signInWithPlayer('Aurora', null);
      sessionState.set({
        status: 'signedIn',
        account: { email: null, provider: 'discord', createdAt: '2026-11-01T00:00:00Z' },
        player: null,
        isAdmin: false,
        mediaDefaults: null,
      });
      fixture.detectChanges();

      expect(accountLink()?.textContent?.trim()).toBe('Account');
      expect(accountLink()?.getAttribute('aria-label')).toBeNull();
    });
  });

  it('offers Profile to a signed-in visitor only, between Tools and the account link', () => {
    const labels = (): (string | undefined)[] =>
      Array.from(fixture.nativeElement.querySelectorAll('#primary-navigation a.nav-link') as NodeListOf<HTMLAnchorElement>).map(
        (anchor) => anchor.textContent?.trim(),
      );
    const statsLink = (): HTMLAnchorElement | undefined =>
      Array.from(
        fixture.nativeElement.querySelectorAll('#primary-navigation a.nav-link') as NodeListOf<HTMLAnchorElement>,
      ).find((anchor) => anchor.textContent?.trim() === 'Profile');

    expect(statsLink()).toBeUndefined();

    sessionState.set({
      status: 'signedIn',
      account: { email: null, provider: 'discord', createdAt: '2026-11-01T00:00:00Z' },
      player: null,
      isAdmin: false,
      mediaDefaults: null,
    });
    fixture.detectChanges();

    expect(statsLink()?.getAttribute('href')).toBe('/profile');
    expect(labels().slice(-3)).toEqual(['Tools', 'Profile', 'Account']);

    sessionState.set({ status: 'signedOut' });
    fixture.detectChanges();

    expect(statsLink()).toBeUndefined();
  });

  describe('the Admin link', () => {
    const adminLink = (): HTMLAnchorElement | undefined =>
      Array.from(
        fixture.nativeElement.querySelectorAll('#primary-navigation a.nav-link') as NodeListOf<HTMLAnchorElement>,
      ).find((anchor) => anchor.textContent?.trim() === 'Admin');
    const labels = (): (string | undefined)[] =>
      Array.from(
        fixture.nativeElement.querySelectorAll('#primary-navigation a.nav-link') as NodeListOf<HTMLAnchorElement>,
      ).map((anchor) => anchor.textContent?.trim());
    const show = (state: SessionState): void => {
      sessionState.set(state);
      fixture.detectChanges();
    };
    const ACCOUNT = { email: null, provider: 'discord', createdAt: '2026-11-01T00:00:00Z' };

    it('is shown to an administrator, between Profile and the account link', () => {
      show({ status: 'signedIn', account: ACCOUNT, player: null, isAdmin: true, mediaDefaults: null });

      expect(adminLink()?.getAttribute('href')).toBe('/admin');
      expect(labels().slice(-3)).toEqual(['Profile', 'Admin', 'Account']);
    });

    it('is not shown to a signed-in visitor who is not an administrator', () => {
      show({ status: 'signedIn', account: ACCOUNT, player: null, isAdmin: false, mediaDefaults: null });

      expect(adminLink()).toBeUndefined();
    });

    for (const status of ['signedOut', 'unavailable', 'loading'] as const) {
      it(`is not shown to a visitor who is ${status}`, () => {
        show({ status });

        expect(adminLink()).toBeUndefined();
      });
    }

    it('goes away when the administrator signs out', () => {
      show({ status: 'signedIn', account: ACCOUNT, player: null, isAdmin: true, mediaDefaults: null });
      show({ status: 'signedOut' });

      expect(adminLink()).toBeUndefined();
    });
  });

  it('shows neither link while the session is still being read, but keeps its place', () => {
    sessionState.set({ status: 'loading' });
    fixture.detectChanges();

    const placeholder = fixture.nativeElement.querySelector('.nav-pending') as HTMLElement;

    expect(accountLink()).toBeUndefined();
    expect(placeholder.getAttribute('aria-hidden')).toBe('true');
    expect(getComputedStyle(placeholder).visibility).toBe('hidden');
  });
});

describe('Nav when the viewport widens', () => {
  let query: { addEventListener: jasmine.Spy; removeEventListener: jasmine.Spy };
  let fixture: ComponentFixture<Nav>;
  let wideMatches = false;

  beforeEach(async () => {
    query = { addEventListener: jasmine.createSpy('add'), removeEventListener: jasmine.createSpy('remove') };
    const matchMedia = window.matchMedia.bind(window);
    spyOn(window, 'matchMedia').and.callFake((media) =>
      media === '(min-width: 1200px)' ? (query as unknown as MediaQueryList) : matchMedia(media),
    );

    await TestBed.configureTestingModule({
      imports: [Nav],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { state: signal<SessionState>({ status: 'signedOut' }), load: () => Promise.resolve() },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Nav);
    fixture.detectChanges();
  });

  const fire = (matches: boolean): void => {
    const listener = query.addEventListener.calls.mostRecent().args[1] as (event: MediaQueryListEvent) => void;
    listener({ matches } as MediaQueryListEvent);
  };

  it('watches the 1200px width the stylesheet switches at', () => {
    expect(window.matchMedia).toHaveBeenCalledWith('(min-width: 1200px)');
    expect(query.addEventListener).toHaveBeenCalledOnceWith('change', jasmine.any(Function));
  });

  it('closes an open menu when the viewport becomes wide, and ignores it becoming narrow', () => {
    fixture.componentInstance.toggleMenu();

    fire(false);
    expect(fixture.componentInstance.isMenuOpen()).toBeTrue();

    fire(true);
    expect(fixture.componentInstance.isMenuOpen()).toBeFalse();
  });

  it('stops listening when the nav is destroyed', () => {
    fixture.destroy();

    expect(query.removeEventListener).toHaveBeenCalledOnceWith('change', query.addEventListener.calls.mostRecent().args[1]);
  });
});
