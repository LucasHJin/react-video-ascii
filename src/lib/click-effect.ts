import type { ParsedProps } from './ascii-props';
import { MAX_RIPPLES } from './params';

export function createClickEffect(getOptions: () => ParsedProps, getPixelScale: () => number) {
    const ripples: { x: number, y: number, t: number }[] = [];

    return {
        handleClick(x: number, y: number) {
            if (!getOptions().clickEnabled) {
                return;
            }
            ripples.push({ x, y, t: performance.now() });
            if (ripples.length > MAX_RIPPLES) {
                ripples.shift();
            }
        },

        isActive() {
            return getOptions().clickEnabled && ripples.length > 0;
        },

        reset() {
            ripples.length = 0;
        },

        // writes [x, y, radius, brightness] per ripple and returns the count
        write(out: Float32Array, maxDist: number): number {
            const { clickEnabled, clickSpeed, clickBrightness } = getOptions();
            if (!clickEnabled) return 0;
            const now = performance.now();
            const speedPx = clickSpeed * getPixelScale();
            while (ripples.length > 0 && (now - ripples[0].t) * speedPx >= maxDist) {
                ripples.shift();
            }
            ripples.forEach(({ x, y, t }, i) => {
                const radius = (now - t) * speedPx;
                out[i * 4] = x;
                out[i * 4 + 1] = y;
                out[i * 4 + 2] = radius;
                out[i * 4 + 3] = 1.0 + (clickBrightness - 1.0) * (1 - (radius / maxDist) ** 2);
            });
            return ripples.length;
        },
    };
}
