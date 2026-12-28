// shapes are measured at one size, since a glyph a few pixels wide has almost no shape left
const SHAPE_WIDTH = 30;

// font size at which a monospace glyph is charW wide
export function fitFontSize(ctx: CanvasRenderingContext2D, charW: number): number {
    const probe = charW * 2;
    ctx.font = `${probe}px monospace`;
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
        ctx.setTransform(1, 0, 0, 1, x, y);
        ctx.globalCompositeOperation = 'saturation';
        ctx.fillStyle = 'gray';
        ctx.fillRect(0, 0, charW, charH);
    } else {
        ctx.fillText(glyph, 0, 0);
    }
    ctx.restore();
}

const CIRCLES = [
    [0.25, 0.25], [0.75, 0.25],
    [0.25, 0.50], [0.75, 0.50],
    [0.25, 0.75], [0.75, 0.75],
];

// computeShapeVectors takes in glyphs and outputs a 6D vector per glyph representing its 'shape'
function computeShapeVectors(glyphs: string[]): { char: string, vector: number[] }[] {
    const shapeData = [];
    const charCanvas = document.createElement("canvas");
    const charCtx = charCanvas.getContext("2d", { willReadFrequently: true });
    if (!charCtx) return [];
    const charW = SHAPE_WIDTH;
    const charH = fitFontSize(charCtx, charW);
    charCanvas.width = charW;
    charCanvas.height = charH;
    charCtx.font = `${charH}px monospace`;

    const rad = charW / 5;

    for (const char of glyphs) {
        drawGlyph(charCtx, char, 0, 0, charW, charH);

        const imageData = charCtx.getImageData(0, 0, charW, charH);
        const vector = [];

        for (const [cxFrac, cyFrac] of CIRCLES) {
            const cx = cxFrac * charW; // convert fraction to pixel coords
            const cy = cyFrac * charH;

            let totalBrightness = 0;
            let numPixels = 0;
            for (let x = Math.floor(cx - rad); x <= Math.ceil(cx + rad); x += 1) {
                for (let y = Math.floor(cy - rad); y <= Math.ceil(cy + rad); y += 1) {
                    const dx = cx - x;
                    const dy = cy - y;
                    if (dx * dx + dy * dy <= rad * rad) {
                        const i = (y * charW + x) * 4;
                        const brightness = imageData.data[i]; // only need red channel
                        totalBrightness += brightness / 255; // normalize for individual circle
                        numPixels++;
                    }
                }
            }

            const coverage = numPixels > 0 ? totalBrightness / numPixels : 0;
            vector.push(coverage);
        }
        shapeData.push({char, vector});
    }

    // normalize all data relative to each other
    const maxPerDim = Array(6).fill(0);
    for (const { vector } of shapeData) {
        for (let i = 0; i < 6; ++i) {
            if (vector[i] > maxPerDim[i]) {
                maxPerDim[i] = vector[i];
            }
        }
    }
    for (const { vector } of shapeData) {
        for (let i = 0; i < 6; ++i) {
            vector[i] /= maxPerDim[i] || 1;
        }
    }

    return shapeData;
}

export { computeShapeVectors };
