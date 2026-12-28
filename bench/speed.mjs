import process from 'node:process';
import { buildPage, lastRelease } from './build.mjs';
import { openChrome } from './chrome.mjs';

const ref = process.argv[2] ?? lastRelease();
const SETTINGS = {
    'default': {},
    'videoMode': { videoMode: true },
    '350 columns': { numColsRaw: 350 },
    '60 columns': { numColsRaw: 60 },
};

const row = (label, before, now, note = '') =>
    console.log(`  ${label.padEnd(24)}${before.padStart(12)}${now.padStart(12)}   ${note}`);

console.log(`Comparing the files on disk with ${ref}`);
const url = await buildPage(ref);
const chrome = await openChrome({ width: 1512, height: 949 });
try {
    const drawing = await chrome.openPage(url);
    await drawing('stopClock');
    let heading = false;
    for (const [label, props] of Object.entries(SETTINGS)) {
        const before = await drawing('frameTime', 'before', props);
        const now = await drawing('frameTime', 'now', props);
        if (!heading) {
            console.log(`\nTime to draw one ${now.size} frame`);
            row('', ref, 'now');
            heading = true;
        }
        const times = [before, now].map(({ time }) => `${time.toFixed(2)} ms`);
        row(label, ...times, `${(before.time / now.time).toFixed(1)}x as fast`);
    }

    const playing = await chrome.openPage(url);
    const before = await playing('playback', 'before');
    const now = await playing('playback', 'now');
    const frames = ({ frames }) => frames.toFixed(0);
    const gpu = ({ gpu }) => gpu === null ? 'unknown' : `${gpu.toFixed(0)} ms`;
    console.log('\nPer second');
    row('', ref, 'now');
    row('30 fps video, draws', frames(before.video), frames(now.video));
    row('30 fps video, GPU time', gpu(before.video), gpu(now.video));
    row('off-screen, draws', frames(before.offScreen), frames(now.offScreen));
    row('still image, draws', frames(before.still), frames(now.still));

    if (chrome.exceptions.length) {
        console.error(`\nErrors:\n${chrome.exceptions.join('\n')}`);
        process.exitCode = 1;
    }
} finally {
    await chrome.close();
}
