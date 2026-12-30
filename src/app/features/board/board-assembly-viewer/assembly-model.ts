type Point3 = readonly [x: number, y: number, z: number];
type Point2 = readonly [x: number, y: number];
type Rgb = readonly [red: number, green: number, blue: number];

export type AssemblyPartId = 'bezel' | 'display' | 'pi' | 'cooler' | 'cover';

export const ASSEMBLY_PARTS: readonly { id: AssemblyPartId; name: string; description: string }[] = [
  { id: 'bezel', name: 'Printed front bezel', description: 'Frames the display glass. The PETG bezel is planned as keyed sections that fit the Bambu Lab P1S.' },
  { id: 'display', name: 'Waveshare LCD', description: 'The 12.3-inch touchscreen is the center of the assembly. Its rear provides the Pi mounting points and the display and power sockets.' },
  { id: 'pi', name: 'Raspberry Pi 5', description: 'Mounts to the rear of the LCD and runs the Qt Quick interface. The DSI ribbon and separate GPIO power lead connect it to the panel.' },
  { id: 'cooler', name: 'Active cooler', description: 'Mounts on the Pi 5 to cool the processor. The rear cover is vented above it. Airflow and clearances still need bench testing.' },
  { id: 'cover', name: 'Vented rear cover', description: 'Closes the enclosure behind the Pi and can be removed for service. The cover is planned in printed PETG sections.' },
];

interface Box {
  part: AssemblyPartId;
  center: Point3;
  size: Point3;
  color: Rgb;
}

export interface AssemblyCamera {
  yaw: number;
  pitch: number;
  zoom: number;
}

interface VisibleFace {
  part: AssemblyPartId;
  path: Path2D;
  depth: number;
  color: string;
}

const frame: Rgb = [66, 94, 124];
const glass: Rgb = [29, 49, 70];
const metal: Rgb = [121, 150, 175];
const circuit: Rgb = [47, 133, 107];
const connector: Rgb = [163, 181, 195];
const cover: Rgb = [69, 105, 138];

const BOXES: readonly Box[] = [
  { part: 'bezel', center: [0, 58, 175], size: [336, 11, 12], color: frame },
  { part: 'bezel', center: [0, -58, 175], size: [336, 11, 12], color: frame },
  { part: 'bezel', center: [-162, 0, 175], size: [12, 105, 12], color: frame },
  { part: 'bezel', center: [162, 0, 175], size: [12, 105, 12], color: frame },
  { part: 'display', center: [0, 0, 58], size: [325, 118, 10], color: metal },
  { part: 'display', center: [0, 0, 64], size: [315, 108, 2], color: glass },
  { part: 'display', center: [-72, 1, 51], size: [29, 23, 4], color: glass },
  { part: 'pi', center: [28, 0, -67], size: [87, 58, 4], color: circuit },
  { part: 'pi', center: [33, 22, -71], size: [68, 5, 4], color: connector },
  { part: 'pi', center: [63, 6, -73], size: [18, 17, 8], color: connector },
  { part: 'pi', center: [63, -14, -73], size: [18, 15, 8], color: connector },
  { part: 'cooler', center: [19, 0, -78], size: [42, 35, 13], color: metal },
  ...Array.from({ length: 7 }, (_, index): Box => ({
    part: 'cooler', center: [4 + index * 5, 0, -86], size: [2, 30, 3], color: glass,
  })),
  { part: 'cover', center: [0, 41, -195], size: [336, 46, 12], color: cover },
  { part: 'cover', center: [0, -41, -195], size: [336, 46, 12], color: cover },
  { part: 'cover', center: [-115, 0, -195], size: [106, 36, 12], color: cover },
  { part: 'cover', center: [115, 0, -195], size: [106, 36, 12], color: cover },
  ...Array.from({ length: 15 }, (_, index): Box => ({
    part: 'cover', center: [-59.5 + index * 8.5, 0, -195], size: [3, 36, 12], color: cover,
  })),
];

const FACES = [
  { corners: [4, 5, 6, 7], shade: 1 },
  { corners: [1, 0, 3, 2], shade: 0.83 },
  { corners: [0, 4, 7, 3], shade: 0.76 },
  { corners: [5, 1, 2, 6], shade: 0.65 },
  { corners: [7, 6, 2, 3], shade: 1.16 },
  { corners: [0, 1, 5, 4], shade: 0.54 },
] as const;

function vertices(box: Box): Point3[] {
  const [x, y, z] = box.center;
  const [halfWidth, halfHeight, halfDepth] = box.size.map((value) => value / 2);
  return [
    [x - halfWidth, y - halfHeight, z - halfDepth], [x + halfWidth, y - halfHeight, z - halfDepth],
    [x + halfWidth, y + halfHeight, z - halfDepth], [x - halfWidth, y + halfHeight, z - halfDepth],
    [x - halfWidth, y - halfHeight, z + halfDepth], [x + halfWidth, y - halfHeight, z + halfDepth],
    [x + halfWidth, y + halfHeight, z + halfDepth], [x - halfWidth, y + halfHeight, z + halfDepth],
  ];
}

export function renderAssembly(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: AssemblyCamera,
  selected: AssemblyPartId | null,
): readonly VisibleFace[] {
  const sinYaw = Math.sin(camera.yaw);
  const cosYaw = Math.cos(camera.yaw);
  const sinPitch = Math.sin(camera.pitch);
  const cosPitch = Math.cos(camera.pitch);
  const scale = Math.min(width / 525, height / 330) * camera.zoom;
  const project = ([x, y, z]: Point3): Point3 => {
    const depth = z * cosYaw - x * sinYaw;
    return [
      width / 2 + (x * cosYaw + z * sinYaw) * scale,
      height / 2 - (y * cosPitch - depth * sinPitch) * scale,
      y * sinPitch + depth * cosPitch,
    ];
  };

  context.clearRect(0, 0, width, height);
  context.strokeStyle = '#62778b';
  context.lineWidth = 1;
  context.setLineDash([5, 7]);
  for (const [x, y] of [[-155, -52], [-155, 52], [155, -52], [155, 52]]) {
    const [startX, startY] = project([x, y, -201]);
    const [endX, endY] = project([x, y, 181]);
    context.beginPath();
    context.moveTo(startX, startY);
    context.lineTo(endX, endY);
    context.stroke();
  }
  context.setLineDash([]);

  const visible: VisibleFace[] = [];
  for (const box of BOXES) {
    const screen = vertices(box).map(project);
    for (const face of FACES) {
      const [a, b, c, d] = face.corners.map((corner) => screen[corner]);
      const winding = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (winding >= 0) continue;
      const path = new Path2D();
      path.moveTo(a[0], a[1]);
      path.lineTo(b[0], b[1]);
      path.lineTo(c[0], c[1]);
      path.lineTo(d[0], d[1]);
      path.closePath();
      const channels = box.color.map((channel) => Math.min(255, Math.round(channel * face.shade)));
      visible.push({ part: box.part, path, depth: (a[2] + b[2] + c[2] + d[2]) / 4, color: `rgb(${channels.join(',')})` });
    }
  }

  visible.sort((first, second) => first.depth - second.depth);
  for (const face of visible) {
    const highlighted = face.part === selected;
    context.fillStyle = face.color;
    context.fill(face.path);
    context.lineWidth = highlighted ? 2 : 1;
    context.strokeStyle = highlighted ? '#ffe36a' : '#a1b4c9';
    context.stroke(face.path);
  }
  return visible;
}

export function pickAssemblyPart(
  context: CanvasRenderingContext2D,
  faces: readonly VisibleFace[],
  [x, y]: Point2,
): AssemblyPartId | null {
  context.save();
  context.resetTransform();
  let hit: AssemblyPartId | null = null;
  for (let index = faces.length - 1; index >= 0; index--) {
    if (context.isPointInPath(faces[index].path, x, y)) {
      hit = faces[index].part;
      break;
    }
  }
  context.restore();
  return hit;
}
