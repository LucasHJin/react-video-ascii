import type { ParsedProps } from './ascii-props';
import type { UploadState } from './renderer';

export function createScatterEffect(getOptions: () => ParsedProps, pickCharIdx: () => number) {
    // scatter effect setup (size in setupGrid)
    let cellChar = new Uint8Array(0); // for each cell -> 0 for inactive, else 1-indexed character from scatterChars
    let cellLife = new Float32Array(0);
    let cellSpeed = new Float32Array(0); // per-cell decay speed multiplier
    let cellTouched = new Uint8Array(0);
    let cursor: { x: number, y: number, t: number } | null = null; // where cursor is currently
    let cursorPrev: { x: number, y: number, t: number } | null = null;
    let smoothVx = 0;
    let smoothVy = 0;
    let lastFrameMs = -1;
    let activeCells = 0;
    const CURSOR_ACTIVE_MS = 80;

    let gridCols = 0;
    let gridRows = 0;
    let charW = 1;
    let charH = 1;
    let gridOffX = 0;
    let gridOffY = 0;
    let upload: UploadState = () => {};

    return {
        setup(cols: number, rows: number, cw: number, ch: number, offX: number, offY: number, uploadState: UploadState) {
            charW = cw;
            charH = ch;
            gridOffX = offX;
            gridOffY = offY;
            upload = uploadState;
            if (cols === gridCols && rows === gridRows) return;
            gridCols = cols;
            gridRows = rows;

            const cellCount = cols * rows;
            cellChar = new Uint8Array(cellCount);
            cellLife = new Float32Array(cellCount);
            cellSpeed = new Float32Array(cellCount);
            cellTouched = new Uint8Array(cellCount);
            activeCells = 0;
            cursor = null;
            cursorPrev = null;
            smoothVx = 0;
            smoothVy = 0;
            upload(cellChar);
        },

        handleMouseMove(x: number, y: number, t: number) {
            if (getOptions().scatterEnabled) {
                cursorPrev = cursor;
                cursor = { x, y, t };
            }
        },

        handleMouseLeave() {
            // stop activating new cells (rest erodes)
            cursor = null;
            cursorPrev = null;
            smoothVx = 0;
            smoothVy = 0;
        },

        isActive() {
            return getOptions().scatterEnabled &&
                (activeCells > 0 || (cursor !== null && performance.now() - cursor.t < CURSOR_ACTIVE_MS));
        },

        reset() {
            // rebuild the state texture (index values) and reset cellChar indices
            cellChar.fill(0);
            activeCells = 0;
            upload(cellChar);
        },

        tick(maxRadius: number) {
            if (!getOptions().scatterEnabled || gridCols === 0 || gridRows === 0) return;
            const now = performance.now();
            if (now - lastFrameMs > 100) smoothVx = smoothVy = 0; // drawing had stopped
            const dtSec = lastFrameMs < 0 ? 0 : Math.min(0.1, (now - lastFrameMs) / 1000); // time since last frame
            lastFrameMs = now;

            // movement gate -> if no movement then erode cursor circle
            let cursorActive = false;
            if (cursor && now - cursor.t < CURSOR_ACTIVE_MS) {
                if (cursorPrev) {
                    const eventDt = (cursor.t - cursorPrev.t) / 1000;
                    // compute smooth velocity
                    if (eventDt > 0 && eventDt < 0.2) {
                        const vx = (cursor.x - cursorPrev.x) / eventDt;
                        const vy = (cursor.y - cursorPrev.y) / eventDt;
                        const keep = 0.7 ** (dtSec * 60);
                        smoothVx = smoothVx * keep + vx * (1 - keep);
                        smoothVy = smoothVy * keep + vy * (1 - keep);
                    }
                } else {
                    smoothVx = 0;
                    smoothVy = 0;
                }
                // needs to move fast enough
                if (Math.hypot(smoothVx, smoothVy) > charW * 2) {
                    cursorActive = true;
                }
            } else {
                smoothVx *= 0.6 ** (dtSec * 60);
                smoothVy *= 0.6 ** (dtSec * 60);
            }

            if (activeCells === 0 && !cursorActive) return;

            // activate cells (no erosion for these cells)
            cellTouched.fill(0);
            if (cursorActive && cursor && maxRadius > 0) {
                const cx = cursor.x;
                const cy = cursor.y;
                // bound checking area for performance
                const minCol = Math.max(0, Math.floor((cx - gridOffX - maxRadius) / charW));
                const maxCol = Math.min(gridCols - 1, Math.floor((cx - gridOffX + maxRadius) / charW));
                const minRow = Math.max(0, Math.floor((cy - gridOffY - maxRadius) / charH));
                const maxRow = Math.min(gridRows - 1, Math.floor((cy - gridOffY + maxRadius) / charH));
                for (let row = minRow; row <= maxRow; row++) {
                    for (let col = minCol; col <= maxCol; col++) {
                        const cellCx = gridOffX + (col + 0.5) * charW;
                        const cellCy = gridOffY + (row + 0.5) * charH;
                        const dd = Math.hypot(cellCx - cx, cellCy - cy);
                        if (dd > maxRadius) {
                            continue;
                        }

                        const k = row * gridCols + col;
                        cellTouched[k] = 1;
                        // spawn if new
                        if (cellChar[k] === 0) {
                            cellChar[k] = 1 + pickCharIdx();
                            activeCells++;
                            cellSpeed[k] = 0.5 + Math.random() * 2.0;
                        }
                        cellLife[k] = 1.0; // keep at full life
                    }
                }
            }

            // edge-first erosion
            const lifetimeSec = getOptions().duration;
            if (dtSec > 0) {
                for (let row = 0; row < gridRows; row++) {
                    for (let col = 0; col < gridCols; col++) {
                        const k = row * gridCols + col;
                        // skip inactive/just touched cells
                        if (cellChar[k] === 0 || cellTouched[k]) {
                            continue;
                        }
                        const left  = col > 0 ? cellChar[k - 1] !== 0 : false;
                        const right = col < gridCols-1 ? cellChar[k + 1] !== 0 : false;
                        const up    = row > 0 ? cellChar[k - gridCols] !== 0 : false;
                        const down  = row < gridRows-1 ? cellChar[k + gridCols] !== 0 : false;
                        const isEdge = !left || !right || !up || !down; // if it isn't surrounded on all 4 sides
                        const rate = (isEdge ? 5.0 : 1.0) * cellSpeed[k] / lifetimeSec; // 5 times faster decay rate
                        cellLife[k] -= rate * dtSec;
                        if (cellLife[k] <= 0) {
                            cellChar[k] = 0;
                            activeCells--;
                        }
                    }
                }
            }

            upload(cellChar);
        },
    };
}
