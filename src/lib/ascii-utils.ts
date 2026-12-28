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

// computeShapeVectors takes in glyphs and outputs a 6D vector per glyph representing its 'shape'
function computeShapeVectors(glyphs: string[], cellW: number, fontFamily: string): { char: string, vector: number[] }[] {
    const shapeData = [];
    const charCanvas = document.createElement("canvas");
    const charCtx = charCanvas.getContext("2d", { willReadFrequently: true });
    if (!charCtx) return [];
    // at the size they are drawn, but at least two regions wide and no larger than useful
    const charW = Math.max(2, Math.min(60, cellW));
    const charH = fitFontSize(charCtx, charW, fontFamily);
    charCanvas.width = charW;
    charCanvas.height = charH;
    charCtx.font = `${charH}px ${fontFamily}`;

    for (const char of glyphs) {
        drawGlyph(charCtx, char, 0, 0, charW, charH);

        const imageData = charCtx.getImageData(0, 0, charW, charH);
        // average brightness of 2 x 3 regions, the same split the shader uses
        const vector = Array(6).fill(0);
        const pixels = Array(6).fill(0);
        for (let y = 0; y < charH; y++) {
            for (let x = 0; x < charW; x++) {
                const region = Math.floor(y * 3 / charH) * 2 + Math.floor(x * 2 / charW);
                vector[region] += imageData.data[(y * charW + x) * 4] / 255; // only need red channel
                pixels[region]++;
            }
        }
        for (let i = 0; i < 6; ++i) vector[i] /= pixels[i] || 1;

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
