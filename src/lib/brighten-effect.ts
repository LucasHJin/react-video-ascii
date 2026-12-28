import type { ParsedProps } from './ascii-props';

export function createMouseTrail(getOptions: () => ParsedProps) {
    const trail: { x: number, y: number, t: number }[] = [];

    const trim = () => {
        const excess = trail.length - getOptions().trailLen;
        if (excess > 0) trail.splice(0, excess);
    };

    return {
        handleMouseMove(x: number, y: number, t: number) {
            if (getOptions().brightenEnabled) {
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

        // writes [x, y, radius, _] per point
        write(out: Float32Array, maxRadius: number) {
            out.fill(0);
            const { brightenEnabled, duration, trailDecay } = getOptions();
            if (!brightenEnabled) return;
            trim();
            const now = performance.now();
            trail.forEach(({ x, y, t }, i) => {
                const life = Math.max(0, 1 - (now - t) / (duration * 1000));
                out[i * 4] = x;
                out[i * 4 + 1] = y;
                out[i * 4 + 2] = maxRadius * life ** trailDecay;
            });
        },
    };
}
