import type { AsciiArea } from './ascii-props';
import { MAX_AREAS, type createParams } from './params';

const MEDIA = 0;
const OWN_COLORS = 1;
const INVERTED = 2;

const colors = new Map<string, number[]>();

function parseColor(color: string): number[] {
    const known = colors.get(color);
    if (known) return known;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const rgb = [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)].map(value => value / 255);
    colors.set(color, rgb);
    return rgb;
}

const luma = ([r, g, b]: number[]) => 0.299 * r + 0.587 * g + 0.114 * b;

export function writeAreas(params: ReturnType<typeof createParams>, areas: AsciiArea[], width: number, height: number) {
    const shown = areas.slice(0, MAX_AREAS);
    shown.forEach((area, i) => {
        const { x, y, colors = 'media' } = area;
        params.areas.set([x * width, y * height, (x + area.width) * width, (y + area.height) * height], i * 4);
        if (typeof colors === 'string') {
            params.areaInks.set([0, 0, 0, colors === 'inverted' ? INVERTED : MEDIA], i * 4);
            params.areaBackgrounds.set([0, 0, 0, 0], i * 4);
            return;
        }
        const ink = parseColor(colors.ink);
        const background = parseColor(colors.background);
        params.areaInks.set([...ink, OWN_COLORS], i * 4);
        params.areaBackgrounds.set([...background, Number(luma(ink) < luma(background))], i * 4);
    });
    params.setInt('areaCount', shown.length);
}

// one outline that runs out from the corner to every area and back, since the canvas itself is opaque
export function clipToAreas(areas: AsciiArea[] | undefined): string {
    if (!areas) return '';
    if (areas.length === 0) return 'inset(50%)';
    const at = (x: number, y: number) => `${x * 100}% ${y * 100}%`;
    const points = areas.slice(0, MAX_AREAS).flatMap(({ x, y, width, height }) => [
        '0% 0%', at(x, y), at(x + width, y), at(x + width, y + height), at(x, y + height), at(x, y),
    ]);
    return `polygon(${points.join(', ')})`;
}
