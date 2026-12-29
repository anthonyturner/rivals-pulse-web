import type { HomeFeatureImage } from './home-feature-image/home-feature-image.component';
import type { LightboxScreenshot } from './screenshot-lightbox/screenshot-lightbox.component';

export const HOME_TOOL_IMAGES = {
  heroStats: {
    src: '/images/home/features/desktop-hero-stats.webp',
    width: 1440,
    height: 833,
    alt: 'Desktop Heroes Community stats sorted by win rate, with hero roles, meta tiers, pick rates, wins and games played.',
    caption: 'Desktop hero stats (historical Season 10.5 example).',
  },
  tierList: {
    src: '/images/home/features/desktop-tier-list.webp',
    width: 1440,
    height: 833,
    alt: 'Desktop Heroes Community table sorted by meta tier, with hero portraits, win rates and pick rates.',
    caption: 'Desktop meta tiers (historical Season 10.5 example).',
  },
  counters: {
    src: '/images/home/features/desktop-hero-matchups.webp',
    width: 1440,
    height: 960,
    alt: 'Desktop Doctor Strange community matchups with an example strong-against result for Cloak & Dagger.',
    caption: 'Desktop matchup example (historical Season 10.5).',
  },
  teamBuilder: {
    src: '/images/home/features/web-team-builder.webp',
    width: 912,
    height: 612,
    alt: 'Six selected heroes in the website Team Builder, with role balance and composition notes.',
    caption: 'Website Team Builder with example lineup.',
  },
  heroes: {
    src: '/images/home/features/desktop-heroes.webp',
    width: 1440,
    height: 960,
    previewImage: {
      src: '/images/home/features/desktop-heroes-thumb.webp',
      width: 720,
      height: 480,
    },
    alt: 'Desktop Heroes showing hero portraits, personal stats, playtime, and season and role filters.',
    caption: 'Desktop hero collection with demo data.',
  },
  guides: {
    src: '/images/home/features/desktop-guides.webp',
    width: 1440,
    height: 960,
    previewImage: {
      src: '/images/home/features/desktop-guides-thumb.webp',
      width: 720,
      height: 480,
    },
    alt: 'Desktop Doctor Strange Strategy tab showing how to play Doctor Strange.',
    caption: 'Desktop Doctor Strange strategy guide.',
  },
} satisfies Record<string, HomeFeatureImage>;

export const HOME_BROWSER_HERO_PREVIEW: HomeFeatureImage = {
  src: '/images/home/features/web-heroes.webp',
  width: 912,
  height: 419,
  alt: 'Hero browser with portraits and filters for Vanguard, Duelist and Strategist.',
};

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

export const HOME_SCOREBOARD_PLAYING = {
  src: '/images/home/overlay-features/overlay-match-scoreboard-1.webp',
  width: 1432,
  height: 666,
  alt: 'Match Scoreboard with both teams grouped by role, final hits, K/D/A and allied ultimate charge.',
  caption: 'Match Scoreboard during play with sample data.',
} satisfies HomeFeatureImage;

export const HOME_COMMUNITY_COUNTS: HomeFeatureImage = {
  src: '/images/home/features/web-community-counts.webp',
  width: 1092,
  height: 167,
  alt: 'Community stats showing matches counted and players for Season 11 and Season 11.5.',
  caption: 'Community stats by half-season at the time of capture.',
};

export const HOME_STATS_EXPLAINER: HomeFeatureImage = {
  src: '/images/home/features/web-stats-explainer.webp',
  width: 800,
  height: 167,
  alt: 'The How we count page explains that the public stats come from matches recorded by RivalsPulse.',
};
