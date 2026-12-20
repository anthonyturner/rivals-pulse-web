import type { HomeFeatureImage } from './home-feature-image/home-feature-image.component';
import type { LightboxScreenshot } from './screenshot-lightbox/screenshot-lightbox.component';

export const HOME_TOOL_IMAGES = {
  heroStats: {
    src: '/images/home/features/web-hero-stats.webp',
    width: 912,
    height: 500,
    alt: 'Hero stats view with most-picked heroes and the highest win rates.',
    caption: 'Example stats.',
  },
  tierList: {
    src: '/images/home/features/web-tier-list.webp',
    width: 912,
    height: 495,
    alt: 'Community tiers with hero portraits, tier bands and win rates.',
    caption: 'Example tiers.',
  },
  counters: {
    src: '/images/home/features/web-counters.webp',
    width: 656,
    height: 482,
    alt: 'Counter results showing heroes who do better and worse against Doctor Strange.',
    caption: 'Example matchup.',
  },
  teamBuilder: {
    src: '/images/home/features/web-team-builder.webp',
    width: 912,
    height: 612,
    alt: 'Six selected heroes in the Team Builder, with role balance and composition notes.',
    caption: 'Example lineup.',
  },
  heroes: {
    src: '/images/home/features/web-heroes.webp',
    width: 912,
    height: 419,
    alt: 'Hero browser with portraits and filters for Vanguard, Duelist and Strategist.',
  },
  guides: {
    src: '/images/home/features/web-guides.webp',
    width: 912,
    height: 375,
    alt: 'Guides library with hero guides and fundamentals.',
  },
} satisfies Record<string, HomeFeatureImage>;

export const HOME_BEGINNER_GUIDE: HomeFeatureImage = {
  src: '/images/home/features/web-first-match-guide.webp',
  width: 912,
  height: 500,
  alt: 'Illustration of Spider-Man, Doctor Strange and Luna Snow grouped around an objective symbol.',
};

export const HOME_ROGUE_OVERLAY_SCREENSHOT: LightboxScreenshot = {
  src: '/images/home/in-game-overlay-rogue.webp',
  width: 2560,
  height: 1440,
  previewImage: {
    src: '/images/home/in-game-overlay-rogue-thumb.webp',
    width: 1280,
    height: 720,
  },
  alt: 'Rogue in her Starlit Rebel outfit at Royal Palace hero selection, with Live Match Info at the top-left, team rosters and Match Preview. Private details redacted.',
  caption: 'Rogue at Royal Palace hero selection with Live Match Info at the top-left. Private details redacted.',
};

export const HOME_COMMUNITY_COUNTS: HomeFeatureImage = {
  src: '/images/home/features/web-community-counts.webp',
  width: 746,
  height: 367,
  alt: 'Community stats chart comparing counted matches and players across half-seasons.',
  caption: 'Community stats example.',
};

export const HOME_STATS_EXPLAINER: HomeFeatureImage = {
  src: '/images/home/features/web-stats-explainer.webp',
  width: 800,
  height: 167,
  alt: 'The How we count page explains that the public stats come from matches recorded by RivalsPulse.',
};
