import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { HomeBandComponent } from '../home-band/home-band.component';
import { HomeFeatureImageComponent, type HomeFeatureImage } from '../home-feature-image/home-feature-image.component';
import { HOME_TOOL_IMAGES } from '../home-feature-images';
import { ScreenshotLightboxComponent } from '../screenshot-lightbox/screenshot-lightbox.component';

export interface HomeTool {
  title: string;
  /** One line on what the tool answers for the visitor. */
  promise: string;
  path: string;
  screenshot: HomeFeatureImage;
  /** Query parameters of the address, for a card that opens a page in a particular state. */
  queryParams?: Readonly<Record<string, string>>;
  /** The link's words, naming where it goes. */
  action: string;
  /** What the app does with the same answer where available; left out when there is no app counterpart. */
  inOverlay?: string;
  /** Path data for a 24x24 stroked icon. */
  iconPath: string;
  /** Circles drawn before the path, for icons a single path cannot describe. */
  iconCircles?: readonly { cx: number; cy: number; r: number }[];
}

/**
 * Feature descriptions stay season-agnostic. The screenshot captions identify historical sample data.
 * Hotkeys are left out because players rebind them.
 */
export const HOME_TOOLS: readonly HomeTool[] = [
  {
    title: 'Hero stats',
    screenshot: HOME_TOOL_IMAGES.heroStats,
    promise: 'Win rate, pick rate and tier when there’s enough match data to show them.',
    path: '/stats/heroes',
    action: 'See hero stats',
    inOverlay: 'On desktop, find win and pick rates under Heroes → Community.',
    iconPath: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  },
  {
    title: 'Tier list',
    screenshot: HOME_TOOL_IMAGES.tierList,
    promise: 'See community tiers for heroes with enough recorded matches.',
    path: '/stats/heroes',
    queryParams: { view: 'tiers' },
    action: 'See the tier list',
    inOverlay: 'On desktop, find community tiers under Heroes → Community.',
    iconPath: 'M4 6h16M4 12h11M4 18h6',
  },
  {
    title: 'Counters',
    screenshot: HOME_TOOL_IMAGES.counters,
    promise: 'Look up who counters a hero, and who that hero counters.',
    path: '/counters',
    action: 'Find a counter',
    inOverlay: 'On desktop, open a hero’s Matchups tab.',
    iconPath: 'M12 2v4M12 18v4M2 12h4M18 12h4',
    iconCircles: [{ cx: 12, cy: 12, r: 5 }],
  },
  {
    title: 'Team builder',
    screenshot: HOME_TOOL_IMAGES.teamBuilder,
    promise: 'Build a six-stack and check its role balance and team-ups.',
    path: '/team-builder',
    action: 'Build a team',
    iconPath: 'M3 20c0-3 2.5-5 5-5s5 2 5 5M11 20c0-3 2.5-5 5-5s5 2 5 5',
    iconCircles: [
      { cx: 8, cy: 8, r: 3 },
      { cx: 16, cy: 8, r: 3 },
    ],
  },
  {
    title: 'Heroes',
    screenshot: HOME_TOOL_IMAGES.heroes,
    promise: 'Every hero in the game, with their role and abilities.',
    path: '/heroes',
    action: 'Browse heroes',
    inOverlay: 'On desktop, browse your hero collection and open hero details.',
    iconPath: 'M4 21c0-4 3.5-6 8-6s8 2 8 6',
    iconCircles: [{ cx: 12, cy: 8, r: 4 }],
  },
  {
    title: 'Guides',
    screenshot: HOME_TOOL_IMAGES.guides,
    promise: 'Learn how to play each hero, from your first match onward.',
    path: '/hero-guides',
    action: 'Read the guides',
    inOverlay: 'On desktop, open a hero’s Strategy tab.',
    iconPath: 'M4 5a2 2 0 0 1 2-2h13v14H6a2 2 0 0 0-2 2V5zM4 19a2 2 0 0 0 2 2h13v-4',
  },
];

@Component({
  selector: 'app-tools-row',
  imports: [HomeBandComponent, HomeFeatureImageComponent, RouterLink, ScreenshotLightboxComponent],
  templateUrl: './tools-row.component.html',
  styleUrl: './tools-row.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolsRowComponent {
  readonly tools = HOME_TOOLS;
  protected readonly screenshots = this.tools.map((tool) => tool.screenshot);
}
