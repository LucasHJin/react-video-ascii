import { Buffer } from 'node:buffer';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { buildPage, out } from './build.mjs';
import { openChrome } from './chrome.mjs';

const [ref = 'HEAD', ...wanted] = process.argv.slice(2);
const PAGES = 4;
const pictures = join(out, 'pictures');
rmSync(pictures, { recursive: true, force: true });
mkdirSync(pictures, { recursive: true });

console.log(`Comparing the files on disk with ${ref}`);
const url = await buildPage(ref);
const chrome = await openChrome({ width: 1000, height: 800 });
try {
    const pages = await Promise.all(Array.from({ length: PAGES }, () => chrome.openPage(url)));
    const [names] = await Promise.all(pages.map(call => call('prepare')));
    const unknown = wanted.filter(name => !names.includes(name));
    if (unknown.length) throw new Error(`No scene called ${unknown.join(', ')}. Scenes: ${names.join(', ')}`);

    const waiting = wanted.length ? wanted : [...names];
    let total = 0;
    const changed = [];
    const errors = [];
    await Promise.all(pages.map(async call => {
        while (waiting.length) {
            const name = waiting.shift();
            const result = await call('compareScene', name);
            total += result.shots.length;
            errors.push(...result.errors.map(error => `${name}: ${error}`));
            for (const shot of result.shots) {
                if (!shot.picture) continue;
                changed.push(shot);
                writeFileSync(join(pictures, `${shot.name}.jpg`), Buffer.from(shot.picture.split(',')[1], 'base64'));
            }
        }
    }));

    changed.sort((a, b) => b.changed - a.changed);
    for (const { name, changed: percent } of changed) console.log(`${percent.toFixed(2).padStart(7)}%  ${name}`);
    console.log(`${total} pictures, ${changed.length} changed`);
    if (changed.length) console.log(`Before and after, side by side: ${pictures}`);
    errors.push(...chrome.exceptions);
    if (errors.length) {
        console.error(`Errors:\n${errors.join('\n')}`);
        process.exitCode = 1;
    }
} finally {
    await chrome.close();
}
