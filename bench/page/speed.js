import clip from './clip.mp4?inline';
import { realNow, sleep, step, stopClock } from './clock.js';
import { canvas, drawing, mount, mouse, resize } from './stage.js';

const WIDTH = 1512;
const HEIGHT = 949;

export { stopClock };

// draws full frames as fast as it can and returns the median time of one in ms, and their size
export async function frameTime(version, props) {
    resize(WIDTH, HEIGHT);
    const { render, unmount } = mount(version);
    render({ src: drawing(1600, 1000, 7), mediaType: 'image', ...props });
    await sleep(500);
    const gl = canvas().getContext('webgl2');
    const frames = 60;
    const times = [];
    for (let run = 0; run < 5; run++) {
        const start = realNow();
        for (let i = 0; i < frames; i++) {
            mouse('mousemove', 0.5 + 0.0001 * (i % 7), 0.5);
            step(16);
            gl.flush();
        }
        // reading a pixel waits until the GPU is done
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        times.push((realNow() - start) / frames);
    }
    const size = `${gl.drawingBufferWidth}×${gl.drawingBufferHeight}`;
    unmount();
    await sleep(0);
    return { size, time: times.sort((a, b) => a - b)[times.length >> 1] };
}

let inFrame = false;
let drew = false;
let timer = null;
let frames = 0;
let finished = [];

// counts animation and video frames that draw something, and times them on the GPU
function watchFrames() {
    const watch = callback => (...args) => {
        inFrame = true;
        try {
            callback(...args);
        } finally {
            inFrame = false;
            if (drew) frames++;
            drew = false;
            if (timer) {
                timer.gl.endQuery(timer.target);
                finished.push(timer);
                timer = null;
            }
        }
    };
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => raf(watch(callback));
    const videoFrame = HTMLVideoElement.prototype.requestVideoFrameCallback;
    HTMLVideoElement.prototype.requestVideoFrameCallback = function (callback) {
        return videoFrame.call(this, watch(callback));
    };

    const getContext = HTMLCanvasElement.prototype.getContext;
    const watched = new WeakSet();
    HTMLCanvasElement.prototype.getContext = function (type, options) {
        const gl = getContext.call(this, type, options);
        if (type !== 'webgl2' || !gl || watched.has(gl)) return gl;
        watched.add(gl);
        const target = gl.getExtension('EXT_disjoint_timer_query_webgl2')?.TIME_ELAPSED_EXT;
        for (const name of ['drawArrays', 'texImage2D', 'texSubImage2D']) {
            const original = gl[name].bind(gl);
            gl[name] = (...args) => {
                if (inFrame && !timer && target) {
                    timer = { gl, target, query: gl.createQuery() };
                    gl.beginQuery(target, timer.query);
                }
                if (name === 'drawArrays') drew = true;
                original(...args);
            };
        }
        return gl;
    };
}

async function measure(ms) {
    frames = 0;
    finished = [];
    const start = performance.now();
    await sleep(ms);
    const seconds = (performance.now() - start) / 1000;
    const result = { frames: frames / seconds, gpu: null };
    const timers = finished;
    await sleep(150);
    const times = timers
        .filter(({ gl, query }) => gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE))
        .map(({ gl, query }) => gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
    if (times.length) result.gpu = times.reduce((sum, time) => sum + time, 0) / seconds;
    return result;
}

export async function playback(version) {
    if (!window.watchingFrames) watchFrames();
    window.watchingFrames = true;
    resize(WIDTH, HEIGHT);
    const { render, unmount } = mount(version);
    render({ src: clip });
    await sleep(700);
    const video = await measure(2000);

    const spacer = document.createElement('div');
    spacer.style.height = '5000px';
    document.body.prepend(spacer);
    scrollTo(0, 0);
    await sleep(300);
    const offScreen = await measure(600);
    spacer.remove();

    render({ src: drawing(1600, 1000, 7), mediaType: 'image' });
    await sleep(500);
    const still = await measure(600);
    unmount();
    await sleep(0);
    return { video, offScreen, still };
}
