import { AVERAGE_WEIGHT, REGION_COLS, REGION_ROWS } from './params';

// font size at which an M is charW wide
export function fitFontSize(ctx: CanvasRenderingContext2D, charW: number, fontFamily: string): number {
    const probe = charW * 2;
    ctx.font = `${probe}px ${fontFamily}`;
    return Math.max(1, Math.round(probe * charW / ctx.measureText('M').width));
}

// splits by what a reader sees as one character, so emoji and accents stay whole
export function splitGlyphs(text: string): string[] {
    if (!('Segmenter' in Intl)) return Array.from(text);
    return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), ({ segment }) => segment);
}

// draws white on black, clipped to the cell
export function drawGlyph(ctx: CanvasRenderingContext2D, glyph: string, x: number, y: number, charW: number, charH: number) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, charW, charH);
    ctx.clip();
    ctx.translate(x, y);
    const cellTransform = ctx.getTransform();
    ctx.fillStyle = 'black';
    ctx.fillRect(0, 0, charW, charH);
    ctx.fillStyle = 'white';
    ctx.textBaseline = 'top';
    const { width } = ctx.measureText(glyph);
    if (width > charW * 1.1) {
        // emoji and wide scripts: shrink to fit, then drop the color
        const scale = charW / width;
        ctx.translate(0, charH * (1 - scale) / 2);
        ctx.scale(scale, scale);
        ctx.fillText(glyph, 0, 0);
        ctx.setTransform(cellTransform);
        ctx.globalCompositeOperation = 'saturation';
        ctx.fillStyle = 'gray';
        ctx.fillRect(0, 0, charW, charH);
    } else {
        // only proportional fonts have glyphs this narrow
        ctx.fillText(glyph, width < charW * 0.9 ? (charW - width) / 2 : 0, 0);
    }
    ctx.restore();
}

// outputs the 'shape' of each glyph: how bright each region is, then the weighted average
export function computeShapeVectors(glyphs: string[], cellW: number, fontFamily: string): number[][] {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return [];
    // at the size they are drawn, but no larger than useful
    const charW = Math.min(60, cellW);
    const charH = fitFontSize(ctx, charW, fontFamily);
    canvas.width = charW;
    canvas.height = charH;
    ctx.font = `${charH}px ${fontFamily}`;

    const width = charW / REGION_COLS;
    const height = charH / REGION_ROWS;
    const shapes = glyphs.map(glyph => {
        drawGlyph(ctx, glyph, 0, 0, charW, charH);
        const { data } = ctx.getImageData(0, 0, charW, charH);
        return Array.from({ length: REGION_COLS * REGION_ROWS }, (_, i) => {
            const left = i % REGION_COLS * width;
            const top = Math.floor(i / REGION_COLS) * height;
            let total = 0;
            for (let y = Math.floor(top); y < Math.min(charH, top + height); y++) {
                for (let x = Math.floor(left); x < Math.min(charW, left + width); x++) {
                    // pixels on a border count towards both sides
                    const shareX = Math.min(x + 1, left + width) - Math.max(x, left);
                    const shareY = Math.min(y + 1, top + height) - Math.max(y, top);
                    total += shareX * shareY * data[(y * charW + x) * 4]; // only need red channel
                }
            }
            return total;
        });
    });

    // the brightest region and the brightest glyph stand for white
    const sums = shapes.map(shape => shape.reduce((sum, region) => sum + region, 0));
    const maxRegion = Math.max(...shapes.map(shape => Math.max(...shape))) || 1;
    const maxSum = Math.max(...sums) || 1;
    return shapes.map((shape, i) => [
        ...shape.map(region => region / maxRegion),
        sums[i] / maxSum * AVERAGE_WEIGHT,
    ]);
}
