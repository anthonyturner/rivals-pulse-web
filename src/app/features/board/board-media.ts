import type { LightboxScreenshot } from '../home/screenshot-lightbox/screenshot-lightbox.component';

export const BOARD_VIDEO_URL = '/videos/home/pulse-board-pulse-grid-demo.mp4';

export const BOARD_SCREENSHOT = {
  src: '/images/home/pulse-board-pulse-grid-my-stats.jpg',
  width: 1440,
  height: 810,
  alt: 'The Rivals Pulse Board desk display shows My Stats and a cyan pulse behind Spider-Man’s portrait.',
  caption: 'My Stats prototype render · Sample match data',
} as const;

interface BoardGalleryImage extends LightboxScreenshot {
  label: string;
  thumbnail: string;
}

function demoFrame(file: string, label: string, alt: string): BoardGalleryImage {
  return {
    src: `/images/board/gallery/${file}.webp`,
    width: 1920,
    height: 1080,
    alt,
    caption: `${label} · Pulse Grid prototype demo`,
    label,
    thumbnail: `/images/board/gallery/${file}-thumb.webp`,
  };
}

export const BOARD_GALLERY: readonly BoardGalleryImage[] = [
  {
    ...BOARD_SCREENSHOT,
    label: 'My Stats',
    thumbnail: '/images/board/gallery/my-stats-thumb.webp',
  },
  demoFrame('startup', 'Startup', 'The Board screen shows the Rivals Pulse wordmark on startup.'),
  demoFrame('connecting', 'Connecting', 'The Board displays its connection status while connecting to RivalsPulse.'),
  demoFrame('waiting', 'Waiting for a match', 'The Board shows that it is connected and waiting for a match.'),
  demoFrame('scoreboard', 'Live scoreboard', 'The Board shows a 2–1 sample score and both teams’ hero portraits and combat stats.'),
  demoFrame('victory', 'Match results', 'The Board shows a 3–1 sample victory and the final scoreboard.'),
  demoFrame('desk', 'Board on a desk', 'The Board sits beneath a monitor with the sample scoreboard visible beside the keyboard.'),
];

function conceptImage(file: string, label: string, alt: string): BoardGalleryImage {
  return {
    src: `/images/board/concepts/${file}.jpg`,
    width: 1440,
    height: 810,
    alt,
    caption: `${label} · Board concept render`,
    label,
    thumbnail: `/images/board/concepts/${file}-thumb.webp`,
  };
}

const tabletHome = conceptImage('tablet-home', 'Tablet Home',
  'Concept Board home screen with shortcuts to the scoreboard and tablet tools.');
const browser = conceptImage('chromium', 'Chromium on the Board',
  'Chromium showing a public RivalsPulse page inside the Board display concept.');

export const BOARD_CONCEPT_IMAGES = [
  tabletHome,
  conceptImage('focus-and-notes', 'Focus and Notes', 'Board concept screen with a focus timer and space for local notes.'),
  conceptImage('quick-settings', 'Quick Settings', 'Board concept screen with quick settings and navigation shortcuts.'),
  browser,
  conceptImage('pi-desktop', 'Raspberry Pi Desktop', 'Official Raspberry Pi desktop shown inside the Board concept display.'),
  conceptImage('pi-control-centre', 'Raspberry Pi Control Centre', 'Official Raspberry Pi Control Centre shown inside the Board concept display.'),
] as const;

export const BOARD_CONCEPT_DEMOS = [
  {
    title: 'Tablet interface',
    src: '/videos/board/tablet-concept.mp4',
    poster: tabletHome.src,
    description: 'Tablet Home, Quick Settings, a focus timer and local notes are proposed features.',
  },
  {
    title: 'Browser and Pi desktop',
    src: '/videos/board/browser-and-pi-desktop.mp4',
    poster: browser.src,
    description: 'The concept opens RivalsPulse pages in Chromium, shows the Pi desktop and Control Centre, then returns to the Board.',
  },
] as const;
