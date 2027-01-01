import { computeShapeVectors, drawGlyph, fitFontSize, splitGlyphs } from './ascii-utils';
import type { AsciiArea, ParsedProps } from './ascii-props';
import { clipToAreas, writeAreas } from './area-params';
import { createGLResources } from './create-gl-resources';
import { createParams, REGION_COLS, REGION_ROWS } from './params';
import { createScatterEffect } from './scatter-effect';
import { createMouseTrail } from './brighten-effect';
import { createClickEffect } from './click-effect';
import { createSpreadEffect } from './spread-effect';
import { observeDevicePixelSize } from './device-pixel-size';
import type { DevicePixelSize } from './device-pixel-size';
import { createSurface } from './surface';
import { playAnimatedImage } from './animated-image';
import type { AnimatedImage } from './animated-image';
import { createZoomLayer } from './zoom-layer';
import type { ZoomView } from './zoom-layer';

export type Media = HTMLVideoElement | HTMLImageElement;
// below this, plain filtering already reads every media pixel
const MIP_THRESHOLD = 2;
// keeps the characters of very wide cells or long sets from using too much memory when zoomed in
const MAX_ZOOM_ATLAS = 3072 ** 2;

export type UploadState = (cells: Uint8Array) => void;

export interface RendererOptions extends ParsedProps {
    chars: string;
    charMode: 'shape' | 'luminance';
    videoMode: boolean;
    cropFocus: 'left' | 'center' | 'right';
    fontFamily: string;
    paused: boolean;
    areas?: AsciiArea[];
}

export interface Renderer {
    update(next: RendererOptions): void;
    attach(media: Media, owned: boolean): void;
    detach(): void;
    destroy(): void;
}

export function createRenderer(canvas: HTMLCanvasElement, container: HTMLElement, initial: RendererOptions): Renderer | null {
    const surface = createSurface(canvas, () => restore());
    if (!surface) return null;
    const { gl } = surface;

    // an opaque canvas is black until the first draw
    canvas.style.visibility = 'hidden';
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

    const firstResources = createGLResources(gl);
    if (!firstResources) {
        surface.release();
        return null;
    }

    let resources = firstResources;
    let params = createParams(gl);
    let options = initial;
    let media: Media | null = null;
    let video: HTMLVideoElement | null = null;
    let animation: AnimatedImage | null = null;
    let owned = false;
    let loaded = false;
    let gridCols = 0;
    let gridRows = 0;
    let charW = 0;
    let charH = 0;
    let gridOffsetX = 0;
    let gridOffsetY = 0;
    let canvasW = 0;
    let canvasH = 0;
    let pixelScale = 1;
    let scatterCount = 0;
    let croppedFor = { width: 0, height: 0 };
    let rawSize: DevicePixelSize | null = null;
    let frameId = 0;
    let running = false;
    let onScreen = true;
    let stale = false;
    let destroyed = false;
    let frameReady = false;
    let frameCallbackId = 0;
    let lastTime = -1;
    let shrink = 1; // media pixels per canvas pixel
    let mipsReady = false;
    let usingMips = false;
    let startTime = -1;
    let glyphs: string[] = [];
    let zoomGlyphW = 0;
    let zoomGlyphH = 0;
    let shownAreas: AsciiArea[] | undefined;

    const getOptions = () => options;
    const pickScatterChar = () => Math.floor(Math.random() * scatterCount);
    const scatterEffects = createScatterEffect(getOptions, pickScatterChar);
    const trailEffects = createMouseTrail(getOptions);
    const clickEffects = createClickEffect(getOptions, () => pixelScale);
    const spreadEffects = createSpreadEffect(getOptions, pickScatterChar);

    const hiddenCanvas = document.createElement('canvas');
    const hiddenCtx = hiddenCanvas.getContext('2d', { willReadFrequently: true })!;

    const getMediaSize = () =>
        media instanceof HTMLVideoElement
            ? { width: media.videoWidth, height: media.videoHeight }
            : { width: media?.naturalWidth ?? 0, height: media?.naturalHeight ?? 0 };

    const uploadGlyphs = (name: 'atlas' | 'zoomAtlas', glyphW: number, glyphH: number) => {
        // close to square, since one long row can be wider than the largest texture
        const perRow = Math.ceil(Math.sqrt(glyphs.length * glyphH / glyphW));
        hiddenCanvas.width = perRow * glyphW;
        hiddenCanvas.height = Math.ceil(glyphs.length / perRow) * glyphH;
        hiddenCtx.scale(glyphW / charW, glyphH / charH);
        hiddenCtx.font = `${charH}px ${options.fontFamily}`;
        glyphs.forEach((glyph, i) => {
            drawGlyph(hiddenCtx, glyph, i % perRow * charW, Math.floor(i / perRow) * charH, charW, charH);
        });
        resources.select(name);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, hiddenCanvas);
        hiddenCanvas.width = 0; // frees its memory
    };

    const buildAtlas = () => {
        const chars = splitGlyphs(options.chars);
        const scatterChars = splitGlyphs(options.scatterChars);
        glyphs = [...chars, ...scatterChars];
        uploadGlyphs('atlas', charW, charH);
        params.setInt('numChars', chars.length);
        scatterCount = scatterChars.length;
        zoomGlyphW = zoomGlyphH = 0;
    };

    const buildZoomAtlas = (scale: number) => {
        const fitting = Math.sqrt(MAX_ZOOM_ATLAS / (glyphs.length * charW * charH));
        const glyphW = Math.ceil(charW * Math.min(scale, fitting));
        const glyphH = Math.ceil(charH * Math.min(scale, fitting));
        if (glyphW === zoomGlyphW && glyphH === zoomGlyphH) return;
        zoomGlyphW = glyphW;
        zoomGlyphH = glyphH;
        uploadGlyphs('zoomAtlas', glyphW, glyphH);
    };

    const uploadState = (name: 'scatterState' | 'spreadState'): UploadState => cells => {
        resources.select(name);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, gridCols, gridRows, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, cells);
    };

    const buildShapeVectors = () => {
        const shapes = computeShapeVectors(splitGlyphs(options.chars), charW, options.fontFamily);
        // one column of four pixels per character
        const numChars = shapes.length;
        const charVectorData = new Float32Array(numChars * 16);
        shapes.forEach((shape, i) => {
            for (let row = 0; row < 4; row++) charVectorData.set(shape.slice(row * 4, row * 4 + 4), (row * numChars + i) * 4);
        });
        resources.select('charVectors');
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, numChars, 4, 0, gl.RGBA, gl.FLOAT, charVectorData);
    };

    const setupCells = () => {
        const nextCharW = Math.max(1, Math.round(canvasW / options.numCols));
        if (nextCharW === charW) return;
        charW = nextCharW;
        charH = fitFontSize(hiddenCtx, charW, options.fontFamily);
        params.setInt('cellSize', charW, charH);
        buildAtlas();
        if (options.charMode === 'shape') buildShapeVectors();
    };

    const setupGrid = () => {
        setupCells();

        const cols = Math.ceil(canvasW / charW);
        const rows = Math.ceil(canvasH / charH);
        if (cols !== gridCols || rows !== gridRows) {
            gridCols = cols;
            gridRows = rows;
            params.setInt('gridSize', cols, rows);
            resources.resizeCells(cols, rows);
        }
        gridOffsetX = Math.floor((canvasW - cols * charW) / 2);
        gridOffsetY = Math.floor((canvasH - rows * charH) / 2);
        params.setInt('gridOffset', gridOffsetX, gridOffsetY);
        params.setInt('resolution', canvasW, canvasH);

        scatterEffects.setup(cols, rows, charW, charH, gridOffsetX, gridOffsetY, uploadState('scatterState'));
        spreadEffects.setup(cols, rows, charW, charH, gridOffsetX, gridOffsetY, uploadState('spreadState'));
    };

    const setupCrop = () => {
        const mediaSize = getMediaSize();
        croppedFor = mediaSize;
        if (mediaSize.width === 0 || mediaSize.height === 0) return;
        const mediaAR = mediaSize.width / mediaSize.height;
        const displayAR = canvasW / canvasH;
        let scaleX = 1.0;
        let scaleY = 1.0;
        let offsetX = 0.0;
        let offsetY = 0.0;
        if (displayAR > mediaAR) { // media is taller -> crop top/bottom
            scaleY = mediaAR / displayAR;
            offsetY = (1.0 - scaleY) / 2.0;
        } else { // media is wider -> crop left/right based on cropFocus
            scaleX = displayAR / mediaAR;
            const focusCenter = options.cropFocus === 'left' ? 0.25 : options.cropFocus === 'right' ? 0.75 : 0.5;
            offsetX = Math.max(0, Math.min(1 - scaleX, focusCenter - scaleX / 2));
        }
        params.setFloat('cropOffset', offsetX, offsetY);
        params.setFloat('cropScale', scaleX, scaleY);

        // each tap blends 2 x 2 media pixels, so this many cover a whole region
        shrink = mediaSize.width * scaleX / canvasW;
        params.setInt('taps', Math.ceil(charW / REGION_COLS * shrink / 2), Math.ceil(charH / REGION_ROWS * shrink / 2));
    };

    const rebuildGlyphs = () => {
        if (gridCols === 0) return;
        charW = 0;
        setupGrid();
        setupCrop();
    };

    // a web font is only used once something asks for it, so draw with the fallback until it arrives
    const loadFont = async () => {
        const { fontFamily } = options;
        const font = `16px ${fontFamily}`;
        const text = options.chars + options.scatterChars;
        if (document.fonts.check(font, text)) return;
        await document.fonts.load(font, text);
        if (destroyed || options.fontFamily !== fontFamily) return;
        rebuildGlyphs();
        if (loaded) schedule();
    };

    const applyDeviceSize = (size: DevicePixelSize) => {
        rawSize = size;
        const scale = Math.min(1, options.maxDpr / (window.devicePixelRatio || 1));
        const w = Math.max(1, Math.round(size.width * scale));
        const h = Math.max(1, Math.round(size.height * scale));
        pixelScale = size.cssWidth > 0 ? w / size.cssWidth : 1;
        if (w !== canvasW || h !== canvasH) {
            canvasW = canvas.width = w;
            canvasH = canvas.height = h;
            setupGrid();
        }
        setupCrop();
        redraw();
    };

    const toCanvasCoords = (e: MouseEvent) => {
        const rect = canvas.getBoundingClientRect();
        return {
            x: (e.clientX - rect.left) * (canvasW / rect.width),
            y: (e.clientY - rect.top) * (canvasH / rect.height),
        };
    };

    const onMouseMove = (e: MouseEvent) => {
        if (!options.mouseEnabled) return;
        const { x, y } = toCanvasCoords(e);
        const t = performance.now();
        trailEffects.handleMouseMove(x, y, t);
        scatterEffects.handleMouseMove(x, y, t);
        wake();
    };
    const onMouseLeave = () => scatterEffects.handleMouseLeave();
    const onClick = (e: MouseEvent) => {
        const { x, y } = toCanvasCoords(e);
        clickEffects.handleClick(x, y);
        spreadEffects.handleClick(x, y);
        wake();
    };

    const canWatchFrames = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;

    const onNewFrame = () => {
        frameReady = true;
        if (running) schedule();
    };

    const watchFrames = () => {
        if (!video || !canWatchFrames) return;
        frameCallbackId = video.requestVideoFrameCallback(() => {
            onNewFrame();
            watchFrames();
        });
    };

    const hasNewFrame = () => {
        if (!video || video.readyState < 2) return false;
        return canWatchFrames ? frameReady : video.currentTime !== lastTime;
    };

    const uploadMedia = (source: Media | VideoFrame) => {
        resources.select('media');
        // chrome only takes its fast video path for texImage2D
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        frameReady = false;
        mipsReady = false;
        if (video) lastTime = video.currentTime;
        // playlist entries can differ in size
        const { width, height } = getMediaSize();
        if (width !== croppedFor.width || height !== croppedFor.height) setupCrop();
    };

    // smaller copies of the media keep video mode smooth when it is shown at a reduced size
    const updateMips = () => {
        const wanted = options.videoMode && shrink > MIP_THRESHOLD;
        if (wanted === usingMips && (!wanted || mipsReady)) return;
        resources.select('media');
        if (wanted && !mipsReady) gl.generateMipmap(gl.TEXTURE_2D);
        mipsReady = wanted;
        if (wanted !== usingMips) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, wanted ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        usingMips = wanted;
    };

    const drawZoomed = ({ ctx, x, y, scale, width, height }: ZoomView) => {
        buildZoomAtlas(scale);
        // the webgl canvas can be smaller than the screen, so this may take a few pieces
        const { width: maxW, height: maxH } = gl.canvas;
        for (let top = 0; top < height; top += maxH) {
            for (let left = 0; left < width; left += maxW) {
                const w = Math.min(maxW, width - left);
                const h = Math.min(maxH, height - top);
                resources.drawGlyphs('zoomAtlas', zoomGlyphW, zoomGlyphH, x + left / scale, y + top / scale, scale, w, h);
                surface.copyTo(ctx, left, top, w, h);
            }
        }
    };

    const drawFrame = () => {
        if (gl.isContextLost()) return;
        if (options.areas !== shownAreas) {
            shownAreas = options.areas;
            canvas.style.clipPath = clipToAreas(shownAreas);
        }
        if (shownAreas?.length === 0) return;
        writeAreas(params, shownAreas ?? [], canvasW, canvasH);
        params.setInt('videoMode', options.videoMode);
        params.setFloat('brightness', options.brightness);
        params.setFloat('saturation', options.saturation);
        params.setFloat('bgOpacity', options.bgOpacity);
        params.setInt('scatterEffect', options.scatterEnabled);
        params.setInt('spreadEffect', options.spreadEnabled);
        params.setFloat('mouseBrightness', options.mouseBrightness);
        params.setFloat('shapeContrast', options.shapeContrast);

        params.setInt('shapeMatching', options.charMode === 'shape');
        params.setInt('revealType', options.revealEffectFlag);
        params.setFloat('revealProgress', startTime < 0 ? 0 : (performance.now() - startTime) / (options.revealDuration * 1000));

        if (video && hasNewFrame()) uploadMedia(video);
        updateMips();

        const mouseRadius = Math.min(canvasW, canvasH) * options.mouseRadius;
        scatterEffects.tick(mouseRadius);
        spreadEffects.tick();
        params.setInt('trailCount', trailEffects.write(params.trail, mouseRadius));
        params.setInt('rippleCount', clickEffects.write(params.ripples, Math.hypot(canvasW, canvasH)));
        params.upload();

        surface.begin(canvasW, canvasH);
        if (surface.shared) resources.bindAll();

        if (!options.videoMode) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, resources.regionTarget);
            gl.viewport(0, 0, gridCols * REGION_COLS, gridRows * REGION_ROWS);
            gl.useProgram(resources.programs.regions);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        gl.bindFramebuffer(gl.FRAMEBUFFER, resources.cellTarget);
        gl.viewport(0, 0, gridCols, gridRows);
        gl.useProgram(resources.programs.cell);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        if (shownAreas) zoomLayer.hide(); // the sharper copy isn't clipped
        const view = shownAreas ? null : zoomLayer.locate(canvasW);
        if (view) drawZoomed(view);
        resources.drawGlyphs('atlas', charW, charH, 0, 0, 1, canvasW, canvasH);
        surface.present(canvasW, canvasH);
    };

    const releaseMedia = () => {
        if (frameCallbackId) video?.cancelVideoFrameCallback(frameCallbackId);
        video?.removeEventListener('pause', onNewFrame);
        video?.removeEventListener('seeked', onNewFrame);
        frameCallbackId = 0;
        cancelAnimationFrame(frameId);
        frameId = 0;
        running = false;
        loaded = false;
        animation?.destroy();
        animation = null;
        media = null;
        video = null;
    };

    const isRevealing = () => options.revealEnabled && performance.now() - startTime < options.revealDuration * 1000;

    const isAnimating = () => running && (
        isRevealing() || trailEffects.isActive() || scatterEffects.isActive() ||
        clickEffects.isActive() || spreadEffects.isActive() || (video !== null && !canWatchFrames)
    );

    const schedule = () => {
        if (!onScreen) stale = true;
        else if (!frameId) frameId = requestAnimationFrame(tick);
    };

    const tick = () => {
        cancelAnimationFrame(frameId);
        frameId = 0;
        // checked before drawing, so one more frame clears an effect that has just ended
        const animating = isAnimating();
        drawFrame();
        if (animating) schedule();
    };

    const wake = () => {
        if (isAnimating()) schedule();
    };

    const redraw = () => {
        if (loaded) drawFrame();
    };

    const start = () => {
        if (running) return;
        running = true;
        animation?.setPlaying(onScreen);
        if (startTime < 0) startTime = performance.now();
        tick();
    };

    const applyPaused = () => {
        if (options.paused) {
            running = false;
            animation?.setPlaying(false);
            if (owned) video?.pause();
        } else if (loaded) {
            video?.play().catch(() => {}); // rejected when autoplay is blocked or the source changes
            start();
        }
    };

    // a restored context comes back empty
    const restore = () => {
        const nextResources = createGLResources(gl);
        if (!nextResources) return;
        resources = nextResources;
        usingMips = false;
        params = createParams(gl);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        if (gridCols === 0) return;
        charW = gridCols = gridRows = 0;
        setupGrid();
        setupCrop();
        scatterEffects.reset();
        spreadEffects.reset();
        if (!loaded || !media) return;
        uploadMedia(media);
        drawFrame();
        wake();
    };

    const zoomLayer = createZoomLayer(canvas, () => {
        if (loaded) schedule();
    });

    loadFont().catch(() => {});

    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('mouseleave', onMouseLeave);
    canvas.addEventListener('click', onClick);

    const unobserve = observeDevicePixelSize(container, size => {
        rawSize = size;
        if (loaded && size.width > 0 && size.height > 0) applyDeviceSize(size);
    });

    // the margin leaves time to draw before the canvas scrolls into view
    const visibility = new IntersectionObserver(entries => {
        onScreen = entries[entries.length - 1].isIntersecting;
        if (onScreen && stale && loaded) schedule();
        if (onScreen) stale = false;
        animation?.setPlaying(onScreen && running);
    }, { rootMargin: '25%' });
    visibility.observe(container);

    return {
        update(next) {
            const prev = options;
            if ((Object.keys(next) as (keyof RendererOptions)[]).every(key => prev[key] === next[key])) return;
            options = next;
            // also while media is loading, since attaching at the same size reuses the grid
            if (next.fontFamily !== prev.fontFamily) rebuildGlyphs();
            if (next.fontFamily !== prev.fontFamily || next.chars !== prev.chars || next.scatterChars !== prev.scatterChars) {
                loadFont().catch(() => {});
            }
            if (gridCols > 0) {
                if (next.numCols !== prev.numCols) setupGrid();
                if (next.chars !== prev.chars || next.scatterChars !== prev.scatterChars) buildAtlas();
                if (next.charMode === 'shape' && (next.chars !== prev.chars || next.charMode !== prev.charMode)) buildShapeVectors();
                if (next.scatterChars !== prev.scatterChars) {
                    scatterEffects.reset();
                    spreadEffects.reset();
                }
            }
            if (loaded) {
                if (next.revealEffectFlag !== prev.revealEffectFlag || next.revealDuration !== prev.revealDuration) {
                    startTime = running ? performance.now() : -1;
                }
                if (next.numCols !== prev.numCols || next.cropFocus !== prev.cropFocus) setupCrop();
                if (next.maxDpr !== prev.maxDpr && rawSize) applyDeviceSize(rawSize);
                schedule();
            }
            if (next.paused !== prev.paused) applyPaused();
        },

        attach(nextMedia, isOwned) {
            releaseMedia();
            media = nextMedia;
            owned = isOwned;
            video = nextMedia instanceof HTMLVideoElement ? nextMedia : null;
            startTime = -1;
            trailEffects.reset();
            clickEffects.reset();

            if (rawSize && rawSize.width > 0 && rawSize.height > 0) {
                applyDeviceSize(rawSize);
            } else {
                const dpr = window.devicePixelRatio || 1;
                const mediaSize = getMediaSize();
                const cssWidth = container.clientWidth || mediaSize.width;
                const cssHeight = container.clientHeight || mediaSize.height;
                applyDeviceSize({ width: Math.round(cssWidth * dpr), height: Math.round(cssHeight * dpr), cssWidth, cssHeight });
            }

            uploadMedia(nextMedia);
            if (nextMedia instanceof HTMLImageElement) {
                animation = playAnimatedImage(nextMedia.currentSrc || nextMedia.src, frame => {
                    uploadMedia(frame);
                    schedule();
                });
            }
            watchFrames();
            // the frame a video stops on can arrive without a frame callback
            video?.addEventListener('pause', onNewFrame);
            video?.addEventListener('seeked', onNewFrame);

            loaded = true;
            if (options.paused) drawFrame();
            applyPaused();
            canvas.style.visibility = '';
        },

        detach: releaseMedia,

        destroy() {
            destroyed = true;
            releaseMedia();
            unobserve();
            visibility.disconnect();
            zoomLayer.destroy();
            canvas.removeEventListener('mousemove', onMouseMove);
            canvas.removeEventListener('mouseleave', onMouseLeave);
            canvas.removeEventListener('click', onClick);

            params.destroy();
            resources.destroy();
            surface.release();
        },
    };
}
