import type { ParsedProps } from './ascii-props';
import type { UploadState } from './renderer';

// a fixed step keeps the speed the same on every display
const STEP_SEC = 1 / 60;
// matches how fast the effect grew before it used a fixed step
const SPEED_SCALE = 1.2;

export function createSpreadEffect(getOptions: () => ParsedProps) {
    let cellChar = new Uint8Array(0);
    let cellPhase = new Uint8Array(0); // 0 = inactive, 1 = expanding, 2 = eroding
    let prevPhase = new Uint8Array(0);

    let gridCols = 0;
    let gridRows = 0;
    let charW = 1;
    let charH = 1;
    let gridOffX = 0;
    let gridOffY = 0;
    let upload: UploadState = () => {};
    let lastFrameMs = -1;
    let pendingSec = 0;
    let expandUntil = -1;
    let activeCells = 0;

    const pickCharIdx = () => Math.floor(Math.random() * getOptions().scatterChars.length);
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;

    const step = (expanding: boolean) => {
        const chance = getOptions().spreadSpeed * SPEED_SCALE * STEP_SEC;
        // read from a copy, so cells changed in this step don't affect their neighbors yet
        prevPhase.set(cellPhase);
        for (let row = 0; row < gridRows; row++) {
            for (let col = 0; col < gridCols; col++) {
                const k = row * gridCols + col;
                const phase = prevPhase[k];
                if (phase === 0 || (phase === 1 && !expanding)) continue;

                for (const [dr, dc] of dirs) {
                    const nr = row + dr, nc = col + dc;
                    const isOutside = nr < 0 || nr >= gridRows || nc < 0 || nc >= gridCols;
                    const nk = nr * gridCols + nc;
                    if (phase === 1) {
                        if (isOutside || cellPhase[nk] !== 0 || Math.random() >= chance) continue;
                        cellChar[nk] = 1 + pickCharIdx();
                        cellPhase[nk] = 1;
                        activeCells++;
                    } else if (isOutside || prevPhase[nk] === 0) {
                        // only cells on the edge erode
                        if (Math.random() < chance) {
                            cellChar[k] = 0;
                            cellPhase[k] = 0;
                            activeCells--;
                        }
                        break;
                    }
                }
            }
        }
    };

    return {
        // called when grid resizes -> allocate arrays for cellChar and cellPhase (which to show, what state)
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
            cellPhase = new Uint8Array(cellCount);
            prevPhase = new Uint8Array(cellCount);
            expandUntil = -1;
            lastFrameMs = -1;
            activeCells = 0;

            upload(cellChar);
        },

        handleClick(x: number, y: number) {
            if (!getOptions().spreadEnabled || gridCols === 0) {
                return;
            }
            const col = Math.floor((x - gridOffX) / charW);
            const row = Math.floor((y - gridOffY) / charH);
            if (col < 0 || col >= gridCols || row < 0 || row >= gridRows) {
                return;
            }
            const k = row * gridCols + col;
            if (activeCells === 0) lastFrameMs = performance.now(); // drawing had stopped
            if (cellPhase[k] === 0) activeCells++;
            cellChar[k] = 1 + pickCharIdx(); // set char
            cellPhase[k] = 1; // set phase to expanding
            expandUntil = performance.now() + getOptions().spreadExpandDuration * 1000; // expand for duration
        },

        reset() {
            cellChar.fill(0);
            cellPhase.fill(0);
            expandUntil = -1;
            activeCells = 0;
            upload(cellChar);
        },

        isActive() {
            return getOptions().spreadEnabled && activeCells > 0;
        },

        tick() {
            if (!getOptions().spreadEnabled || gridCols === 0 || gridRows === 0) {
                return;
            }
            const now = performance.now();
            const elapsed = lastFrameMs < 0 ? 0 : (now - lastFrameMs) / 1000;
            pendingSec = Math.min(0.1, pendingSec + elapsed);
            lastFrameMs = now;
            if (activeCells === 0) return;

            const expanding = expandUntil > 0 && now < expandUntil;

            // change to eroding
            if (!expanding && expandUntil > 0) {
                for (let i = 0; i < cellChar.length; i++) {
                    if (cellPhase[i] === 1) {
                        cellPhase[i] = 2;
                    }
                }
                expandUntil = -1;
            }

            while (pendingSec >= STEP_SEC - 0.0001) {
                pendingSec -= STEP_SEC;
                step(expanding);
            }

            upload(cellChar);
        },
    };
}
