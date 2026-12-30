import type { LightboxScreenshot } from '../home/screenshot-lightbox/screenshot-lightbox.component';

export const BOARD_VIDEO_URL = '/videos/board/slim-white-pulse-grid-v1.mp4';
export const BOARD_VIDEO_POSTER = '/images/board/slim-white-pulse-grid-v1.jpg';
export const BOARD_VIDEO_CAPTION = '30-second silent demo · Slim white enclosure concept · Sample match data';

const EARLIER_MY_STATS = {
  src: '/images/home/pulse-board-pulse-grid-my-stats.jpg',
  width: 1440,
  height: 810,
  alt: 'The Rivals Pulse Board desk display shows My Stats and a cyan pulse behind Spider-Man’s portrait.',
  caption: 'My Stats · Earlier enclosure prototype · Sample match data',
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
    caption: `${label} · Earlier enclosure prototype`,
    label,
    thumbnail: `/images/board/gallery/${file}-thumb.webp`,
  };
}

export const BOARD_GALLERY: readonly BoardGalleryImage[] = [
  {
    ...EARLIER_MY_STATS,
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
    caption: `${label} · Board concept shown in an earlier enclosure`,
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

export const BOARD_CURRENT_FRONT = {
  src: '/images/board/enclosure/slim-white-front.webp',
  width: 1200,
  height: 455,
  alt: 'Front enclosure concept of the slim matte-white RivalsPulse Board with a small cyan status light and a Focus screen.',
  caption: 'Slim white front · Enclosure concept render',
  label: 'Front and status light',
  thumbnail: '/images/board/enclosure/slim-white-front-thumb.webp',
  previewImage: { src: '/images/board/enclosure/slim-white-front-720.webp', width: 720, height: 273 },
} as const satisfies BoardGalleryImage;

export const BOARD_ENCLOSURE_VIEWS = [
  BOARD_CURRENT_FRONT,
  {
    src: '/images/board/enclosure/slim-white-rear.webp',
    width: 1120,
    height: 522,
    alt: 'Angled rear enclosure concept showing the fold-flat stand open and a pulse mark engraved beneath the vents.',
    caption: 'Rear pulse mark and fold-flat stand · Enclosure concept render',
    label: 'Rear and stand',
    thumbnail: '/images/board/enclosure/slim-white-rear-thumb.webp',
  },
  {
    src: '/images/board/enclosure/slim-white-side.webp',
    width: 370,
    height: 488,
    alt: 'Side enclosure concept showing the thin white display edge and the open fold-flat stand.',
    caption: 'Slim side profile · Enclosure concept render',
    label: 'Side profile',
    thumbnail: '/images/board/enclosure/slim-white-side-thumb.webp',
  },
  {
    src: '/images/board/enclosure/slim-white-ports.webp',
    width: 325,
    height: 427,
    alt: 'Close-up of the proposed white side port panel with engraved controller, PC and power marks.',
    caption: 'Controller, PC and power marks · Enclosure concept render',
    label: 'Engraved port marks',
    thumbnail: '/images/board/enclosure/slim-white-ports-thumb.webp',
  },
] as const satisfies readonly BoardGalleryImage[];
