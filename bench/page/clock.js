const realRaf = window.requestAnimationFrame.bind(window);
export const realNow = performance.now.bind(performance);
export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export const nextFrame = () => new Promise(resolve => realRaf(() => setTimeout(resolve, 0)));

let now, queue, seed;
let lastId = 0;

export function resetClock() {
    now = 1000;
    queue = [];
    seed = 1;
}

// from here on, time only moves when step() is called and Math.random() repeats
export function stopClock() {
    resetClock();
    performance.now = () => now;
    window.requestAnimationFrame = callback => {
        queue.push([++lastId, callback]);
        return lastId;
    };
    window.cancelAnimationFrame = id => {
        queue = queue.filter(([queued]) => queued !== id);
    };
    Math.random = () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

export function step(ms, frames = 1) {
    for (let i = 0; i < frames; i++) {
        now += ms;
        const callbacks = queue;
        queue = [];
        for (const [, callback] of callbacks) callback(now);
    }
}
