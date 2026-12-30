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
