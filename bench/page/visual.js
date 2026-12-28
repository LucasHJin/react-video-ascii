import { nextFrame, resetClock, sleep, stopClock } from './clock.js';
import { scenes } from './scenes.js';
import { canvas, container, mount, resize } from './stage.js';

const getContext = HTMLCanvasElement.prototype.getContext;
const glErrors = new Set();

// keeps drawn pixels readable and records every WebGL error
function watchWebGL() {
    const watched = new WeakSet();
    HTMLCanvasElement.prototype.getContext = function (type, options) {
        if (type !== 'webgl2') return getContext.call(this, type, options);
        const gl = getContext.call(this, type, { ...options, preserveDrawingBuffer: true });
        if (!gl || watched.has(gl)) return gl;
        watched.add(gl);
        for (const name of ['drawArrays', 'texImage2D', 'texSubImage2D', 'bufferSubData', 'framebufferTexture2D']) {
            const original = gl[name].bind(gl);
            gl[name] = (...args) => {
                original(...args);
                const error = gl.getError();
                if (error) glErrors.add(`${name} 0x${error.toString(16)}`);
            };
        }
        return gl;
    };
}

export function prepare() {
    stopClock();
    watchWebGL();
    return Object.keys(scenes);
}

function readPixels(source) {
    const copy = document.createElement('canvas');
    copy.width = source.width;
    copy.height = source.height;
    const ctx = getContext.call(copy, '2d', { willReadFrequently: true });
    ctx.drawImage(source, 0, 0);
    return ctx.getImageData(0, 0, copy.width, copy.height);
}

async function mediaLoaded() {
    for (let i = 0; i < 100; i++) {
        const media = container.querySelector('img, video');
        if (!media || media.naturalWidth || media.readyState >= 2) return;
        await sleep(20);
    }
    throw new Error('The picture or video did not load.');
}

async function record(version, scene) {
    resize(scene.width ?? 900, 600);
    resetClock();
    glErrors.clear();
    const { render, unmount } = mount(version);
    const shots = new Map();
    let props = scene.props;
    const set = async changes => {
        props = { ...props, ...changes };
        render(props);
        await sleep(40);
        await nextFrame();
    };
    await set({});
    await mediaLoaded();
    await sleep(60);
    await nextFrame();
    await scene.play({
        set,
        shot: name => shots.set(name, readPixels(canvas())),
        size: async (width, height) => {
            resize(width, height);
            await nextFrame();
            await nextFrame();
        },
    });
    unmount();
    await sleep(0);
    return { shots, errors: [...glErrors] };
}

// share of pixels that changed by more than 6 of 255, in percent
function changedPixels(before, now) {
    if (before.width !== now.width || before.height !== now.height) return 100;
    let changed = 0;
    for (let i = 0; i < before.data.length; i += 4) {
        const change = Math.max(
            Math.abs(before.data[i] - now.data[i]),
            Math.abs(before.data[i + 1] - now.data[i + 1]),
            Math.abs(before.data[i + 2] - now.data[i + 2]),
        );
        if (change > 6) changed++;
    }
    return 400 * changed / before.data.length;
}

function sideBySide(before, now) {
    const gap = 20;
    const picture = document.createElement('canvas');
    picture.width = before.width + gap + now.width;
    picture.height = Math.max(before.height, now.height);
    const ctx = getContext.call(picture, '2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, picture.width, picture.height);
    ctx.putImageData(before, 0, 0);
    ctx.putImageData(now, before.width + gap, 0);
    return picture.toDataURL('image/jpeg', 0.9);
}

export async function compareScene(name) {
    const before = await record('before', scenes[name]);
    const now = await record('now', scenes[name]);
    const shots = [...now.shots].map(([shot, pixels]) => {
        const old = before.shots.get(shot);
        const changed = changedPixels(old, pixels);
        return { name: `${name}-${shot}`, changed, picture: changed > 0.05 ? sideBySide(old, pixels) : null };
    });
    return { shots, errors: now.errors };
}
