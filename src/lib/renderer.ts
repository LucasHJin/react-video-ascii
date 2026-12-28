import { computeShapeVectors } from './ascii-utils';
import type { ParsedProps } from './ascii-props';
import { createGLResources } from './create-gl-resources';
import { createScatterEffect } from './scatter-effect';
import { createMouseTrail } from './brighten-effect';
import { createClickEffect } from './click-effect';
import { createSpreadEffect } from './spread-effect';
import { observeDevicePixelSize } from './device-pixel-size';
import type { DevicePixelSize } from './device-pixel-size';

export type Media = HTMLVideoElement | HTMLImageElement;

export interface RendererOptions extends ParsedProps {
    chars: string;
    charMode: 'shape' | 'luminance';
    videoMode: boolean;
    cropFocus: 'left' | 'center' | 'right';
    paused: boolean;
}

export interface Renderer {
    update(next: RendererOptions): void;
    attach(media: Media, owned: boolean): void;
    detach(): void;
    destroy(): void;
}

export function createRenderer(canvas: HTMLCanvasElement, container: HTMLElement, initial: RendererOptions): Renderer | null {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
    if (!gl) return null;

    // an opaque canvas is black until the first draw
    canvas.style.visibility = 'hidden';
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

    const resources = createGLResources(gl);
    if (!resources) return null;

    const { program, pass1Program } = resources;
    const { chars, charMode, revealEffectFlag, revealEnabled, revealDuration } = initial;

    let options = initial;
    let media: Media | null = null;
    let video: HTMLVideoElement | null = null;
    let owned = false;
    let loaded = false;
    let gridCols = 0;
    let gridRows = 0;
    let charW = 1;
    let charH = 1;
    let gridOffsetX = 0;
    let gridOffsetY = 0;
    let canvasW = 0;
    let canvasH = 0;
    let pixelScale = 1;
    let rawSize: DevicePixelSize | null = null;
    let frameId = 0;
    let running = false;
    let onScreen = true;
    let stale = false;
    let frameReady = false;
    let frameCallbackId = 0;
    let lastTime = -1;
    let startTime = -1;

    gl.uniform1i(resources.shapeMatchingLoc, charMode === 'shape' ? 1 : 0);
    gl.uniform1i(resources.revealEffectFlagLoc, revealEffectFlag);
    gl.uniform1f(resources.revealProgressLoc, 0.0);

    const getOptions = () => options;
    const scatterEffects = createScatterEffect(getOptions);
    const trailEffects = createMouseTrail(getOptions);
    const clickEffects = createClickEffect(getOptions, () => pixelScale);
    const spreadEffects = createSpreadEffect(getOptions);

    const hiddenCanvas = document.createElement('canvas');
    const hiddenCtx = hiddenCanvas.getContext('2d')!;

    const getMediaSize = () =>
        media instanceof HTMLVideoElement
            ? { width: media.videoWidth, height: media.videoHeight }
            : { width: media?.naturalWidth ?? 0, height: media?.naturalHeight ?? 0 };

    const drawAtlas = (glyphs: string) => {
        hiddenCanvas.width = glyphs.length * charW;
        hiddenCanvas.height = charH;
        hiddenCtx.font = `${charH}px monospace`;
        hiddenCtx.fillStyle = 'black';
        hiddenCtx.fillRect(0, 0, hiddenCanvas.width, charH);
        hiddenCtx.fillStyle = 'white';
        hiddenCtx.textBaseline = 'top';
        for (let c = 0; c < glyphs.length; c++) {
            hiddenCtx.fillText(glyphs[c], c * charW, 0);
        }
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, hiddenCanvas);
    };

    const buildScatterAtlas = () => {
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D, resources.scatterAtlasTexture);
        drawAtlas(options.scatterChars);
        gl.uniform1f(resources.scatterNumCharsLoc, options.scatterChars.length);
        scatterEffects.reset(gl);
    };

    const setupGrid = () => {
        charW = Math.max(1, Math.floor(canvasW / options.numCols));
        // measure at double width, then scale the font so one glyph is exactly charW wide
        const probe = charW * 2;
        hiddenCtx.font = `${probe}px monospace`;
        charH = Math.max(1, Math.round(probe * charW / hiddenCtx.measureText('M').width));

        gridCols = Math.ceil(canvasW / charW);
        gridRows = Math.ceil(canvasH / charH);
        gridOffsetX = Math.floor((canvasW - gridCols * charW) / 2);
        gridOffsetY = Math.floor((canvasH - gridRows * charH) / 2);

        gl.viewport(0, 0, canvasW, canvasH);
        gl.useProgram(pass1Program);
        gl.uniform2f(resources.p1ResLoc, canvasW, canvasH);
        gl.uniform2f(resources.p1GridOffsetLoc, gridOffsetX, gridOffsetY);
        gl.useProgram(program);
        gl.uniform2f(resources.resLoc, canvasW, canvasH);
        gl.uniform2f(resources.gridOffsetLoc, gridOffsetX, gridOffsetY);

        scatterEffects.setup(gl, gridCols, gridRows, charW, charH, gridOffsetX, gridOffsetY, resources.scatterStateTexture);
        spreadEffects.setup(gl, gridCols, gridRows, charW, charH, gridOffsetX, gridOffsetY, resources.spreadStateTexture);

        if (charMode === 'shape') {
            const shapeData = computeShapeVectors(chars, charW, charH);
            // row 0: components [v0,v1,v2,v3], row 1: components [v4,v5,_,_]
            const numChars = shapeData.length;
            const charVectorData = new Float32Array(numChars * 8);
            shapeData.forEach(({ vector }, i) => {
                charVectorData.set(vector.slice(0, 4), i * 4);
                charVectorData.set(vector.slice(4), (numChars + i) * 4);
            });
            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D, resources.charVectorsTexture);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, numChars, 2, 0, gl.RGBA, gl.FLOAT, charVectorData);

            gl.activeTexture(gl.TEXTURE3);
            gl.bindTexture(gl.TEXTURE_2D, resources.fboTexture);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, gridCols, gridRows, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, null);
            gl.bindFramebuffer(gl.FRAMEBUFFER, resources.fbo);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, resources.fboTexture, 0);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);

            gl.useProgram(pass1Program);
            gl.uniform2f(resources.p1CellsizeLoc, charW, charH);
            gl.uniform1i(resources.p1CircleNLoc, Math.max(1, Math.round(charW / 5)));
            gl.uniform1i(resources.p1NumCharsLoc, numChars);
            gl.uniform1f(resources.p1ExponentLoc, 2.0);
            gl.useProgram(program);
        }

        gl.uniform2f(resources.gridSizeLoc, gridCols, gridRows);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, resources.atlasTexture);
        drawAtlas(chars);
        gl.uniform1f(resources.numLoc, chars.length);
        gl.uniform2f(resources.sizeLoc, charW, charH);

        buildScatterAtlas();
    };

    const setupCrop = () => {
        const mediaSize = getMediaSize();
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
        gl.uniform2f(resources.cropOffsetLoc, offsetX, offsetY);
        gl.uniform2f(resources.cropScaleLoc, scaleX, scaleY);
        gl.useProgram(pass1Program);
        gl.uniform2f(resources.p1CropOffsetLoc, offsetX, offsetY);
        gl.uniform2f(resources.p1CropScaleLoc, scaleX, scaleY);
        gl.useProgram(program);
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

    const watchFrames = () => {
        if (!video || !canWatchFrames) return;
        frameCallbackId = video.requestVideoFrameCallback(() => {
            frameReady = true;
            if (running) schedule();
            watchFrames();
        });
    };

    const hasNewFrame = () => {
        if (!video || video.readyState < 2) return false;
        return canWatchFrames ? frameReady : video.currentTime !== lastTime;
    };

    const uploadMedia = (source: Media) => {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, resources.texture);
        // chrome only takes its fast video path for texImage2D
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        frameReady = false;
        if (video) lastTime = video.currentTime;
    };

    const drawFrame = () => {
        gl.uniform1i(resources.videoModeLoc, options.videoMode ? 1 : 0);
        gl.uniform1f(resources.brightnessLoc, options.brightness);
        gl.uniform1f(resources.saturationLoc, options.saturation);
        gl.uniform1f(resources.bgOpacityLoc, options.bgOpacity);
        gl.uniform1i(resources.mouseEffectFlagLoc, options.brightenEnabled ? 1 : 0);
        gl.uniform1i(resources.scatterEffectFlagLoc, options.scatterEnabled ? 1 : 0);
        gl.uniform1i(resources.clickEffectFlagLoc, options.clickEnabled ? 1 : 0);
        gl.uniform1i(resources.spreadEffectFlagLoc, options.spreadEnabled ? 1 : 0);
        gl.uniform1f(resources.mouseBrightnessLoc, options.mouseBrightness);
        gl.uniform1f(resources.mouseRadiusLoc, Math.min(canvasW, canvasH) * options.mouseRadius);

        if (revealEnabled) {
            const progress = startTime < 0 ? 0.0 : Math.min(1.0, (performance.now() - startTime) / (revealDuration * 1000));
            gl.uniform1f(resources.revealProgressLoc, progress);
        }

        if (video && hasNewFrame()) uploadMedia(video);

        trailEffects.tick(gl, resources.mousePositionsLoc, resources.mouseLifeFracsLoc);
        scatterEffects.tick(gl, canvas);
        clickEffects.tick(gl, canvas, resources.ripplePositionsLoc, resources.rippleRadiiLoc, resources.rippleBrightnessesLoc);
        spreadEffects.tick(gl);

        if (charMode === 'shape') {
            gl.bindFramebuffer(gl.FRAMEBUFFER, resources.fbo);
            gl.viewport(0, 0, gridCols, gridRows);
            gl.useProgram(pass1Program);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(0, 0, canvasW, canvasH);
            gl.useProgram(program);
        }
        gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    const releaseMedia = () => {
        if (frameCallbackId) video?.cancelVideoFrameCallback(frameCallbackId);
        frameCallbackId = 0;
        cancelAnimationFrame(frameId);
        frameId = 0;
        running = false;
        loaded = false;
        media = null;
        video = null;
    };

    const isRevealing = () => revealEnabled && performance.now() - startTime < revealDuration * 1000;

    const isAnimating = () => running && (
        isRevealing() || trailEffects.isActive() || scatterEffects.isActive() ||
        clickEffects.isActive() || spreadEffects.isActive() || (video !== null && !canWatchFrames)
    );

    const schedule = () => {
        if (!onScreen) stale = true;
        else if (!frameId) frameId = requestAnimationFrame(tick);
    };

    const tick = () => {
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
        if (startTime < 0) startTime = performance.now();
        tick();
    };

    const applyPaused = () => {
        if (options.paused) {
            running = false;
            if (owned) video?.pause();
        } else if (loaded) {
            video?.play();
            start();
        }
    };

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
    }, { rootMargin: '25%' });
    visibility.observe(container);

    return {
        update(next) {
            const prev = options;
            if ((Object.keys(next) as (keyof RendererOptions)[]).every(key => prev[key] === next[key])) return;
            options = next;
            if (loaded) {
                if (next.numCols !== prev.numCols) setupGrid();
                else if (next.scatterChars !== prev.scatterChars) buildScatterAtlas();
                if (next.cropFocus !== prev.cropFocus) setupCrop();
                if (next.maxDpr !== prev.maxDpr && rawSize) applyDeviceSize(rawSize);
                else schedule();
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
            watchFrames();

            loaded = true;
            if (options.paused) drawFrame();
            applyPaused();
            canvas.style.visibility = '';
        },

        detach: releaseMedia,

        destroy() {
            releaseMedia();
            unobserve();
            visibility.disconnect();
            canvas.removeEventListener('mousemove', onMouseMove);
            canvas.removeEventListener('mouseleave', onMouseLeave);
            canvas.removeEventListener('click', onClick);

            gl.deleteTexture(resources.texture);
            gl.deleteTexture(resources.atlasTexture);
            gl.deleteTexture(resources.scatterAtlasTexture);
            gl.deleteTexture(resources.scatterStateTexture);
            gl.deleteTexture(resources.spreadStateTexture);
            gl.deleteTexture(resources.charVectorsTexture);
            gl.deleteTexture(resources.fboTexture);
            gl.deleteFramebuffer(resources.fbo);
            gl.deleteBuffer(resources.buffer);
            gl.deleteShader(resources.vertShader);
            gl.deleteShader(resources.fragShader);
            gl.deleteShader(resources.pass1FragShader);
            gl.deleteProgram(program);
            gl.deleteProgram(pass1Program);
        },
    };
}
