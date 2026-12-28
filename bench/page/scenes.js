import clip from './clip.mp4?inline';
import { nextFrame, sleep, step } from './clock.js';
import { container, drawing, mouse } from './stage.js';

const image = { src: drawing(1600, 1000, 7), mediaType: 'image', numColsRaw: 110 };
const otherImage = drawing(900, 1200, 99);

const sweepMouse = () => {
    for (let i = 0; i < 20; i++) {
        mouse('mousemove', 0.2 + 0.5 * i / 20, 0.3 + 0.3 * i / 20);
        step(16);
    }
};

const still = props => ({
    props: { ...image, ...props },
    async play({ shot }) {
        step(16, 3);
        shot('still');
    },
});

const reveal = (type, props) => ({
    props: { ...image, ...props, revealEffect: { type, duration: 1 } },
    async play({ shot }) {
        step(16, 25);
        shot('halfway');
        step(16, 60);
        shot('done');
    },
});

export const scenes = {
    default: still({}),
    columns250: still({ numColsRaw: 250 }),
    columns20: still({ numColsRaw: 20 }),
    luminance: still({ charMode: 'luminance' }),
    maxDpr: still({ maxDpr: 1 }),
    colors: {
        props: { ...image, brightnessRaw: 0.7, saturationRaw: 1.6, bgOpacityRaw: 0.5 },
        async play({ shot, set }) {
            step(16, 3);
            shot('vivid');
            await set({ brightnessRaw: 1.4, saturationRaw: 0.3, bgOpacityRaw: 0.1 });
            step(16, 2);
            shot('pale');
        },
    },
    videoMode: {
        props: { ...image, videoMode: true, brightnessRaw: 1.3, saturationRaw: 0.5 },
        async play({ shot, set }) {
            step(16, 3);
            shot('still');
            sweepMouse();
            shot('trail');
            mouse('click', 0.4, 0.5);
            step(16, 10);
            shot('ripple');
            await set({ videoMode: false });
            step(16, 2);
            shot('backToAscii');
        },
    },
    trail: {
        props: image,
        async play({ shot }) {
            step(16, 3);
            sweepMouse();
            shot('moving');
            step(16, 6);
            shot('fading');
            step(16, 80);
            shot('gone');
        },
    },
    bigTrail: {
        props: { ...image, mouseEffect: { trailLen: 30, trailDecay: 2, duration: 3, radius: 0.2, brightness: 4 } },
        async play({ shot }) {
            sweepMouse();
            shot('moving');
            step(16, 30);
            shot('fading');
        },
    },
    ripple: {
        props: image,
        async play({ shot }) {
            mouse('click', 0.3, 0.4);
            step(16, 6);
            mouse('click', 0.7, 0.6);
            step(16, 6);
            shot('two');
            step(16, 12);
            shot('growing');
            step(16, 200);
            shot('gone');
        },
    },
    brightRipples: {
        props: { ...image, clickEffect: { brightness: 2, speed: 1 } },
        async play({ shot }) {
            for (let i = 0; i < 6; i++) {
                mouse('click', 0.2 + i * 0.1, 0.5);
                step(16, 3);
            }
            shot('six');
        },
    },
    scatter: {
        props: { ...image, mouseEffect: { style: 'scatter', radius: 0.12 } },
        async play({ shot }) {
            step(16, 2);
            sweepMouse();
            shot('moving');
            step(16, 10);
            shot('eroding');
            step(16, 200);
            shot('gone');
        },
    },
    scatterVideoMode: {
        props: { ...image, videoMode: true, mouseEffect: { style: 'scatter', radius: 0.12, scatterChars: '#@*' } },
        async play({ shot }) {
            step(16, 2);
            sweepMouse();
            shot('moving');
        },
    },
    spread: {
        props: { ...image, clickEffect: { style: 'spread' } },
        async play({ shot }) {
            step(16, 2);
            mouse('click', 0.5, 0.5);
            step(16, 60);
            shot('grown');
            step(16, 60);
            shot('eroding');
            step(16, 400);
            shot('gone');
        },
    },
    revealRandom: reveal('random'),
    revealDiagonal: reveal('diagonal'),
    revealRadial: reveal('radial', { videoMode: true }),
    crop: {
        width: 500,
        props: { ...image, cropFocus: 'left' },
        async play({ shot, set }) {
            step(16, 2);
            shot('left');
            await set({ cropFocus: 'right' });
            step(16, 2);
            shot('right');
        },
    },
    changingProps: {
        props: image,
        async play({ shot, set }) {
            step(16, 2);
            await set({ numColsRaw: 60 });
            step(16, 2);
            shot('columns');
            await set({ chars: ' .:-=+*#%@' });
            step(16, 2);
            shot('chars');
            await set({ charMode: 'luminance' });
            step(16, 2);
            shot('charMode');
        },
    },
    resizing: {
        props: image,
        async play({ shot, size }) {
            step(16, 2);
            await size(700, 520);
            shot('rightAfter');
            step(16, 2);
            shot('small');
            await size(701, 700);
            step(16, 2);
            shot('tall');
        },
    },
    changingSrc: {
        props: image,
        async play({ shot, set }) {
            step(16, 2);
            await set({ src: otherImage });
            await sleep(150);
            step(16, 2);
            shot('second');
        },
    },
    paused: {
        props: { ...image, paused: true },
        async play({ shot, set }) {
            shot('first');
            await set({ brightnessRaw: 0.5 });
            step(16);
            shot('dimmed');
            await set({ paused: false });
            step(16, 3);
            shot('resumed');
        },
    },
    video: {
        props: { src: clip, numColsRaw: 110, paused: true },
        async play({ shot, set }) {
            const video = container.querySelector('video');
            for (const time of [1, 2.5]) {
                await sleep(60);
                await new Promise(resolve => {
                    video.addEventListener('seeked', resolve, { once: true });
                    video.currentTime = time;
                });
                await sleep(60);
                await nextFrame();
                await set({ brightnessRaw: 1 + time / 100 });
                step(16, 2);
                shot(`${time}s`);
            }
        },
    },
};
