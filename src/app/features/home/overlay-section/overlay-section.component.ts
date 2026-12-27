import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { HomeBandComponent } from '../home-band/home-band.component';
import { HomeFeatureImageComponent } from '../home-feature-image/home-feature-image.component';
import { HOME_ROGUE_OVERLAY_SCREENSHOT } from '../home-feature-images';
import { ScreenshotLightboxComponent, type LightboxScreenshot } from '../screenshot-lightbox/screenshot-lightbox.component';

export interface OverlayFeature {
  title: string;
  /** Two lines at most. */
  description: string;
  /** Path data for a 24x24 stroked icon. */
  iconPath: string;
  /** A page on the site that carries the feature on, where there is one. */
  link?: { label: string; path: string };
  screenshot: LightboxScreenshot;
  /** Use a full row for the horizontal Live Match Info widget. */
  wide?: boolean;
}

/**
 * What the overlay shows in game, worded from the windows its manifest declares. Hotkeys are left
 * out because players rebind them. Ranks are not shown: the roster HUD shows the players when a match starts.
 */
export const OVERLAY_FEATURES: readonly OverlayFeature[] = [
  {
    title: 'Match preview',
    screenshot: {
      src: '/images/home/overlay-features/overlay-match-preview.webp',
      width: 804,
      height: 682,
      alt: 'The Match Preview widget shows the map, prior ranked results there, and a win forecast.',
      caption: 'Match Preview with demo data.',
    },
    description: 'A look at the match before round one starts, so you can plan your pick.',
    iconPath: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  },
  {
    title: 'Live team and enemy rosters',
    description: 'Who is on your team and who is on theirs, on screen as soon as the match starts.',
    screenshot: {
      src: '/images/home/overlay-features/overlay-live-rosters.webp',
      width: 624,
      height: 288,
      alt: 'In-game roster widgets showing two rows of allied and opposing hero portraits.',
    },
    iconPath: 'M3 20c0-3 2.5-5 5-5s5 2 5 5M11 20c0-3 2.5-5 5-5s5 2 5 5M8 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  },
  {
    title: 'Hero lookup and counter search',
    screenshot: {
      src: '/images/home/overlay-features/overlay-counter-search.webp',
      width: 1422,
      height: 908,
      alt: 'The app Counters view with Luna Snow selected and four proven matchups from example matches.',
      caption: 'App Counters view with demo data.',
    },
    description: 'Use the Counter Search shortcut to open the app and look up a hero’s matchups.',
    iconPath: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5',
  },
  {
    title: 'Session record and stats bar',
    description: 'Your wins and losses this session, and a bar of your own stats while you play.',
    screenshot: {
      src: '/images/home/overlay-features/overlay-session-stats.webp',
      width: 624,
      height: 352,
      alt: 'The overlay session record beside the personal kills, deaths, assists, combat and survival stats.',
    },
    iconPath: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  },
  {
    title: 'Match summary and recap',
    screenshot: {
      src: '/images/home/overlay-features/overlay-match-summary.webp',
      width: 1230,
      height: 414,
      alt: 'Post-match victory on Krakoa with Luna Snow’s stats, level-up, earned badge, and both teams’ KDA.',
      caption: 'Match Summary with demo data.',
    },
    description: 'A summary when the match ends, who left it, and a recap of your last match’s allies and enemies.',
    iconPath: 'M5 3h10l4 4v14H5zM14 3v5h5M8 13h8M8 17h8',
  },
  {
    title: 'Your matches on the site',
    description: 'Link the app to your account and the matches it records add up on your own stats page.',
    iconPath: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 8v5l3 2',
    link: { label: 'See your Profile', path: '/profile' },
    screenshot: {
      src: '/images/home/overlay-features/overlay-web-profile.webp',
      width: 774,
      height: 432,
      alt: 'The website Profile’s latest matches, with example results, heroes, maps and personal stats.',
      caption: 'Website Profile with demo data.',
    },
  },
  {
    title: 'Live Match Info',
    description: 'Your match mode, map, timer, hero and KDA in a slim bar you can position at the top-left.',
    wide: true,
    screenshot: {
      src: '/images/home/overlay-features/overlay-live-match-info.webp',
      width: 1394,
      height: 68,
      alt: 'Live Match Info widget with a ranked Domination match on Krakoa, Luna Snow and 12 kills, 3 deaths and 8 assists.',
      caption: 'Live Match Info with demo data.',
    },
    iconPath: 'M3 5h18v5H3zM6 15h3m3 0h3m3 0h3',
  },
];

/** Anonymized gameplay captures showing the previous and current overlay layouts. */
export const OVERLAY_SCREENSHOTS: readonly LightboxScreenshot[] = [
  {
    src: '/images/home/in-game-overlay-victory.jpg',
    width: 1280,
    height: 709,
    alt: 'The RivalsPulse in-game overlay on the Marvel Rivals victory screen: both teams’ rosters across the top, a match bar at the top centre, and the session record, disconnects and a stats bar down the sides.',
    caption: 'Victory screen (earlier overlay layout).',
  },
  {
    src: '/images/home/in-game-overlay-domination.jpg',
    width: 1280,
    height: 709,
    alt: 'The RivalsPulse in-game overlay during a Domination match: both teams’ rosters across the top, a match bar at the top centre, and the session record, disconnects and a stats bar down the sides.',
    caption: 'Domination match (earlier overlay layout).',
  },
  HOME_ROGUE_OVERLAY_SCREENSHOT,
];

const scoreboardScreenshots: readonly LightboxScreenshot[] = [
  {
    src: '/images/home/overlay-features/overlay-match-scoreboard-1.webp',
    width: 1878,
    height: 873,
    alt: 'Match Scoreboard with both teams grouped by role, final hits, K/D/A and allied ultimate charge.',
    caption: 'Match Scoreboard during play with sample data.',
  },
  {
    src: '/images/home/overlay-features/overlay-match-scoreboard-2.webp',
    width: 1878,
    height: 873,
    alt: 'Final results on the Match Scoreboard with player stats for both teams and personal match totals.',
    caption: 'Match Scoreboard final results with sample data.',
  },
];

/** What the overlay does in game, with widget close-ups and wider gameplay captures. */
@Component({
  selector: 'app-overlay-section',
  imports: [HomeBandComponent, HomeFeatureImageComponent, RouterLink, ScreenshotLightboxComponent],
  templateUrl: './overlay-section.component.html',
  styleUrl: './overlay-section.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OverlaySectionComponent {
  readonly scoreboard = scoreboardScreenshots;
  readonly features = OVERLAY_FEATURES;
  readonly screenshots = OVERLAY_SCREENSHOTS;
  protected readonly lightboxScreenshots = [
    ...scoreboardScreenshots,
    ...OVERLAY_FEATURES.map(({ screenshot }) => screenshot),
    ...OVERLAY_SCREENSHOTS,
  ];
}
