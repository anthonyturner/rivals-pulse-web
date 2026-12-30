import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ScreenshotLightboxComponent } from '../home/screenshot-lightbox/screenshot-lightbox.component';

import { BoardAssemblyViewerComponent } from './board-assembly-viewer/board-assembly-viewer.component';

const ENGINEERING_VIEWS = [
  {
    src: '/images/board/engineering/exploded-assembly.webp',
    width: 1440,
    height: 900,
    alt: 'Exploded assembly concept showing the printed front bezel, Waveshare LCD, Raspberry Pi 5 with active cooler, and removable vented rear cover in front-to-back order.',
    caption: 'Exploded assembly',
    description: 'The printed bezel frames the LCD. The Raspberry Pi 5 and active cooler mount behind the panel, under the removable vented rear cover.',
  },
  {
    src: '/images/board/engineering/enclosure-interior.webp',
    width: 1440,
    height: 900,
    alt: 'Concept view of the enclosure with its rear cover removed, showing the Pi 5, active cooler, cover screw rail and cable route.',
    caption: 'Inside the enclosure',
    description: 'With the rear cover removed, you can see the Pi 5 mounted behind the display, the active cooler, and the planned cable route.',
  },
  {
    src: '/images/board/engineering/display-rear.webp',
    width: 1440,
    height: 900,
    alt: 'Schematic of the back of the Waveshare LCD with Pi mounting points, a DSI socket and a separate power input.',
    caption: 'Back of the LCD',
    description: 'The bare Waveshare panel shows where the Pi mounts and where the display ribbon and power lead plug in.',
  },
  {
    src: '/images/board/engineering/pi-display-connection.webp',
    width: 1440,
    height: 900,
    alt: 'Connection diagram showing a flat DSI ribbon from the Pi CAM/DISP port and a separate 5 V and ground lead from the Pi GPIO header to the LCD.',
    caption: 'How the Pi connects to the LCD',
    description: 'The 22-pin DSI ribbon carries the display and touch connection. A separate 5 V and ground lead supplies the panel from the Pi’s GPIO header.',
  },
] as const;

@Component({
  selector: 'app-board-engineering-page',
  imports: [RouterLink, ScreenshotLightboxComponent, BoardAssemblyViewerComponent],
  templateUrl: './board-engineering-page.component.html',
  styleUrl: './board-engineering-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardEngineeringPageComponent {
  protected readonly views = ENGINEERING_VIEWS;
  protected readonly viewerRequested = signal(false);
}
