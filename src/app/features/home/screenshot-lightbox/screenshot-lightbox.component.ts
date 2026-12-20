import { ChangeDetectionStrategy, Component, computed, ElementRef, input, signal, viewChild } from '@angular/core';

export interface LightboxScreenshot {
  src: string;
  width: number;
  height: number;
  alt: string;
  caption?: string;
  previewImage?: {
    src: string;
    width: number;
    height: number;
  };
}

@Component({
  selector: 'app-screenshot-lightbox',
  templateUrl: './screenshot-lightbox.component.html',
  styleUrl: './screenshot-lightbox.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScreenshotLightboxComponent {
  readonly screenshots = input.required<readonly LightboxScreenshot[]>();
  readonly label = input.required<string>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('lightbox');

  protected readonly selectedIndex = signal<number | null>(null);
  protected readonly zoomed = signal(false);
  protected readonly selectedScreenshot = computed(() => {
    const index = this.selectedIndex();
    return index === null ? null : this.screenshots()[index];
  });
  protected readonly position = computed(() => {
    const index = this.selectedIndex();
    return index === null ? '' : `${index + 1} of ${this.screenshots().length}`;
  });

  private opener: HTMLButtonElement | null = null;

  open(opener: HTMLButtonElement, index: number): void {
    this.opener = opener;
    this.selectedIndex.set(index);
    this.dialog().nativeElement.showModal();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
    this.selectedIndex.set(null);
    this.zoomed.set(false);
    this.opener?.focus();
    this.opener = null;
  }

  protected navigate(step: -1 | 1): void {
    const index = this.selectedIndex();
    const count = this.screenshots().length;
    if (index !== null && count > 1) {
      this.zoomed.set(false);
      this.selectedIndex.set((index + step + count) % count);
    }
  }

  protected toggleZoom(): void {
    this.zoomed.update((zoomed) => !zoomed);
  }

  protected onImageArrow(event: Event): void {
    if (this.zoomed()) {
      event.stopPropagation();
    }
  }

  // Wrap the tab order so the browser chrome is skipped at the ends of the dialog.
  protected moveFocus(event: Event, target: HTMLElement): void {
    event.preventDefault();
    target.focus();
  }
}
