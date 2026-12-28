import type { ParsedProps } from './ascii-props';

// about one mouse event per frame at 60 Hz, so a trail lasts equally long on every display
const MIN_SPACING_MS = 14;

export function createMouseTrail(getOptions: () => ParsedProps) {
    const trail: { x: number, y: number, t: number }[] = [];

    const trim = () => {
        const excess = trail.length - getOptions().trailLen;
        if (excess > 0) trail.splice(0, excess);
    };

    return {
        handleMouseMove(x: number, y: number, t: number) {
            if (getOptions().brightenEnabled) {
                // on fast displays the newest point moves along instead of adding another
                const last = trail.at(-1);
                const beforeLast = trail.at(-2);
                if (last && beforeLast && last.t - beforeLast.t < MIN_SPACING_MS) trail.pop();
                trail.push({ x, y, t });
                trim();
            }
        },

        isActive() {
            const newest = trail.at(-1);
            return getOptions().brightenEnabled && !!newest && performance.now() - newest.t < getOptions().duration * 1000;
        },

        reset() {
            trail.length = 0;
        },

        // writes [x, y, radius, _] per point and returns the count
        write(out: Float32Array, maxRadius: number): number {
            const { brightenEnabled, duration, trailDecay } = getOptions();
            if (!brightenEnabled) return 0;
            trim();
            const now = performance.now();
            trail.forEach(({ x, y, t }, i) => {
                const life = Math.max(0, 1 - (now - t) / (duration * 1000));
                out[i * 4] = x;
                out[i * 4 + 1] = y;
                out[i * 4 + 2] = maxRadius * life ** trailDecay;
            });
            return trail.length;
        },
    };
}
