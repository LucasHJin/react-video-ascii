import { isIOS, isWebkit } from './webkit';

// long enough to not redraw at every step of a pinch
const SETTLE_MS = 50;

export interface ZoomView {
    ctx: CanvasRenderingContext2D;
    // the visible part of the canvas starts here, in canvas pixels
    x: number;
    y: number;
    scale: number;
    // size of that part after scaling
    width: number;
    height: number;
}

const snap = (value: number, density: number) => Math.round(value * density) / density;

// browsers draw at whole pixels, but report the position before rounding
function drawnBox(element: Element) {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    const density = window.devicePixelRatio;
    return { left: snap(left, density), top: snap(top, density), right: snap(right, density), bottom: snap(bottom, density) };
}

// Where the visible part starts, in the coordinates of getBoundingClientRect. Webkit measures those
// from the visible part itself (measured is 0), other browsers from the page before the pinch.
function visibleStart(offset: number, scroll: number, measured: number, scale: number) {
    const density = window.devicePixelRatio * scale;
    if (Math.abs(measured) <= Math.abs(measured - offset)) return snap(offset, density) - offset;
    return snap(offset, density) + snap(scroll, density) - scroll;
}

// A pinch only enlarges the finished canvas, so this puts a second one over the visible part
// that is drawn at the resolution of the screen. The first one still covers the edges while moving.
export function createZoomLayer(canvas: HTMLCanvasElement, onChange: () => void) {
    const viewport = window.visualViewport;
    // takes up no space, but moves with the page
    const anchor = document.createElement('div');
    anchor.style.cssText = 'width:0;height:0;flex:none;pointer-events:none';
    const layer = document.createElement('canvas');
    layer.style.cssText = 'display:block;max-width:none;max-height:none;transform-origin:0 0';
    layer.setAttribute('aria-hidden', 'true');
    anchor.append(layer);
    const ctx = layer.getContext('2d', { alpha: false });

    // iOS rounds the size to whole css pixels, and drawing more than fits on the screen is slow there
    const rounding = isIOS() ? 0.5 : 0;

    let scale = viewport?.scale ?? 1;
    let timer = 0;
    let view: ZoomView | null = null;

    const hide = () => {
        if (!view) return;
        view = null;
        anchor.remove();
        layer.width = layer.height = 0;
    };

    const onResize = () => {
        clearTimeout(timer);
        timer = window.setTimeout(() => {
            if (!viewport || viewport.scale === scale) return;
            scale = viewport.scale;
            onChange();
        }, SETTLE_MS);
    };

    const onScroll = () => {
        if (scale > 1) onChange();
    };

    viewport?.addEventListener('resize', onResize);
    viewport?.addEventListener('scroll', onScroll);
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });

    return {
        hide,

        // moves the layer to the visible part and returns what to draw there
        locate(canvasW: number): ZoomView | null {
            if (!viewport || !ctx || scale <= 1) {
                hide();
                return null;
            }
            if (viewport.scale !== scale) return view; // still pinching

            const box = drawnBox(canvas);
            const density = canvasW / (box.right - box.left) * scale;
            const page = document.documentElement.getBoundingClientRect();
            const screenLeft = visibleStart(viewport.offsetLeft, scrollX, page.left + viewport.pageLeft, scale);
            const screenTop = visibleStart(viewport.offsetTop, scrollY, page.top + viewport.pageTop, scale);
            // from the edge of the screen to the edges of the canvas, in output pixels
            const left = (box.left - screenLeft) * density;
            const top = (box.top - screenTop) * density;
            const right = (box.right - screenLeft) * density;
            const bottom = (box.bottom - screenTop) * density;
            const x = Math.max(0, Math.ceil(left));
            const y = Math.max(0, Math.ceil(top));
            const width = Math.min(Math.round((viewport.width - rounding) * density), Math.floor(right)) - x;
            const height = Math.min(Math.round((viewport.height - rounding) * density), Math.floor(bottom)) - y;
            if (!(width > 0 && height > 0)) {
                hide();
                return null;
            }

            if (!view) canvas.after(anchor);
            if (layer.width !== width || layer.height !== height) {
                layer.width = width;
                layer.height = height;
            }
            const origin = drawnBox(anchor);
            // not 1 inside a scaled element
            const toCss = parseFloat(getComputedStyle(canvas).width) / canvas.getBoundingClientRect().width;
            const moveX = (box.left - origin.left + (x - left) / density) * toCss;
            const moveY = (box.top - origin.top + (y - top) / density) * toCss;
            // browsers round sizes (webkit to whole css pixels), so the transform makes up the difference
            const sizeDensity = isWebkit() ? 1 : window.devicePixelRatio;
            const cssW = width / density * toCss;
            const cssH = height / density * toCss;
            const boxW = Math.max(1, snap(cssW, sizeDensity));
            const boxH = Math.max(1, snap(cssH, sizeDensity));
            layer.style.width = `${boxW}px`;
            layer.style.height = `${boxH}px`;
            layer.style.transform = `translate(${moveX}px, ${moveY}px) scale(${cssW / boxW}, ${cssH / boxH})`;

            view = { ctx, x: (x - left) / scale, y: (y - top) / scale, scale, width, height };
            return view;
        },

        destroy() {
            clearTimeout(timer);
            viewport?.removeEventListener('resize', onResize);
            viewport?.removeEventListener('scroll', onScroll);
            window.removeEventListener('scroll', onScroll, { capture: true });
            hide();
        },
    };
}
