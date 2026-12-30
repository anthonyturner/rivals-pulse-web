import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';

import { ASSEMBLY_PARTS, AssemblyCamera, AssemblyPartId, pickAssemblyPart, renderAssembly } from './assembly-model';

const INITIAL_CAMERA: AssemblyCamera = { yaw: -1.02, pitch: 0.42, zoom: 1 };
const ROTATION_STEP = 0.23;
const ZOOM_STEP = 1.18;

interface PointerPosition {
  x: number;
  y: number;
}

@Component({
  selector: 'app-board-assembly-viewer',
  templateUrl: './board-assembly-viewer.component.html',
  styleUrl: './board-assembly-viewer.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardAssemblyViewerComponent {
  protected readonly parts = ASSEMBLY_PARTS;
  protected readonly selected = signal<AssemblyPartId | null>(null);
  protected readonly selectedPart = computed(() => this.parts.find((part) => part.id === this.selected()));
  protected readonly unavailable = signal(false);

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly destroyRef = inject(DestroyRef);
  private readonly pointers = new Map<number, PointerPosition>();
  private camera = { ...INITIAL_CAMERA };
  private context: CanvasRenderingContext2D | null = null;
  private faces: ReturnType<typeof renderAssembly> = [];
  private gestureStart: PointerPosition | null = null;
  private moved = false;

  constructor() {
    afterNextRender(() => {
      const canvas = this.canvas().nativeElement;
      this.context = canvas.getContext('2d');
      if (!this.context) {
        canvas.parentElement?.querySelector<HTMLButtonElement>('.assembly-parts button')?.focus({ preventScroll: true });
        this.unavailable.set(true);
        return;
      }
      const observer = new ResizeObserver(() => this.draw());
      observer.observe(canvas);
      this.destroyRef.onDestroy(() => observer.disconnect());
      this.draw();
      canvas.focus({ preventScroll: true });
    });
  }

  protected select(part: AssemblyPartId): void {
    this.selected.set(part);
    this.draw();
  }

  protected rotate(horizontal: number, vertical: number): void {
    this.camera.yaw = (this.camera.yaw + horizontal * ROTATION_STEP) % (Math.PI * 2);
    this.camera.pitch = Math.max(-1.48, Math.min(1.48, this.camera.pitch + vertical * ROTATION_STEP));
    this.draw();
  }

  protected zoom(increase: boolean): void {
    this.scale(increase ? ZOOM_STEP : 1 / ZOOM_STEP);
  }

  protected reset(): void {
    this.camera = { ...INITIAL_CAMERA };
    this.draw();
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    switch (event.key) {
      case 'ArrowLeft': this.rotate(-1, 0); break;
      case 'ArrowRight': this.rotate(1, 0); break;
      case 'ArrowUp': this.rotate(0, -1); break;
      case 'ArrowDown': this.rotate(0, 1); break;
      case '+':
      case '=': this.zoom(true); break;
      case '-': this.zoom(false); break;
      case 'Home': this.reset(); break;
      default: return;
    }
    event.preventDefault();
  }

  protected onWheel(event: WheelEvent): void {
    const canvas = this.canvas().nativeElement;
    if (canvas.ownerDocument.activeElement !== canvas || event.ctrlKey || event.deltaY === 0) return;
    event.preventDefault();
    this.zoom(event.deltaY < 0);
  }

  protected onPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || this.pointers.size === 2) return;
    const canvas = this.canvas().nativeElement;
    const position = { x: event.clientX, y: event.clientY };
    if (this.pointers.size === 0) {
      this.gestureStart = position;
      this.moved = false;
    } else {
      this.moved = true;
    }
    this.pointers.set(event.pointerId, position);
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
  }

  protected onPointerMove(event: PointerEvent): void {
    const previous = this.pointers.get(event.pointerId);
    if (!previous) return;
    const position = { x: event.clientX, y: event.clientY };
    this.pointers.set(event.pointerId, position);

    if (this.pointers.size === 2) {
      const other = [...this.pointers.entries()].find(([id]) => id !== event.pointerId)?.[1];
      if (!other) return;
      const oldDistance = Math.hypot(previous.x - other.x, previous.y - other.y);
      const newDistance = Math.hypot(position.x - other.x, position.y - other.y);
      if (oldDistance > 0 && newDistance > 0) this.scale(newDistance / oldDistance);
      return;
    }

    const start = this.moved ? previous : this.gestureStart ?? previous;
    const dx = position.x - start.x;
    const dy = position.y - start.y;
    if (!this.moved && Math.hypot(dx, dy) < 5) return;
    this.moved = true;
    this.rotate(dx * 0.035, dy * 0.035);
  }

  protected onPointerUp(event: PointerEvent): void {
    if (!this.pointers.delete(event.pointerId) || this.moved || !this.context) return;
    const bounds = this.canvas().nativeElement.getBoundingClientRect();
    const part = pickAssemblyPart(this.context, this.faces, [
      event.clientX - bounds.left,
      event.clientY - bounds.top,
    ]);
    if (part) this.select(part);
  }

  protected onPointerCancel(event: PointerEvent): void {
    this.pointers.delete(event.pointerId);
  }

  private scale(multiplier: number): void {
    this.camera.zoom = Math.max(0.65, Math.min(2.6, this.camera.zoom * multiplier));
    this.draw();
  }

  private draw(): void {
    if (!this.context) return;
    const canvas = this.canvas().nativeElement;
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    this.context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
    this.faces = renderAssembly(this.context, width, height, this.camera, this.selected());
  }
}
