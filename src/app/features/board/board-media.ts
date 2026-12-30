import type { LightboxScreenshot } from '../home/screenshot-lightbox/screenshot-lightbox.component';

export const BOARD_VIDEO_URL = '/videos/board/slim-white-pulse-grid-v1.mp4';
export const BOARD_VIDEO_POSTER = '/images/board/slim-white-pulse-grid-v1.jpg';
export const BOARD_VIDEO_CAPTION = '30-second silent demo · Slim white enclosure concept · Sample match data';

interface BoardGalleryImage extends LightboxScreenshot {
  label: string;
  thumbnail: string;
}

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
