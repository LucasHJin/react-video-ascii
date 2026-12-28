import type { ParsedProps } from './ascii-props';

export function createMouseTrail(getOptions: () => ParsedProps) {
    const trail: { x: number, y: number, t: number }[] = [];

    return {
        handleMouseMove(x: number, y: number, t: number) {
            if (getOptions().brightenEnabled) {
                trail.push({ x, y, t });
                if (trail.length > getOptions().trailLen) {
                    trail.shift();
                }
            }
        },

        isActive() {
            const newest = trail.at(-1);
            return getOptions().brightenEnabled && !!newest && performance.now() - newest.t < getOptions().duration * 1000;
        },

        reset() {
            trail.length = 0;
        },

        tick(gl: WebGL2RenderingContext, mousePositionsLoc: WebGLUniformLocation | null, mouseLifeFracsLoc: WebGLUniformLocation | null) {
            if (!getOptions().brightenEnabled) return;
            const now = performance.now();
            const positions = new Float32Array(getOptions().trailLen * 2);
            const lifeFracs = new Float32Array(getOptions().trailLen);
            for (let i = 0; i < trail.length; i++) {
                const age = now - trail[i].t;
                const linearLife = Math.max(0, 1 - age / (getOptions().duration * 1000));
                const lifeFrac = linearLife ** getOptions().trailDecay;
                positions[i * 2] = trail[i].x;
                positions[i * 2 + 1] = trail[i].y;
                lifeFracs[i] = lifeFrac;
            }
            gl.uniform2fv(mousePositionsLoc, positions);
            gl.uniform1fv(mouseLifeFracsLoc, lifeFracs);
        },
    };
}
