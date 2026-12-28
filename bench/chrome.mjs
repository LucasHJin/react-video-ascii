import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export async function openChrome({ width, height }) {
    const profile = mkdtempSync(join(tmpdir(), 'ascii-bench-'));
    const chrome = spawn(CHROME, [
        '--headless=new',
        '--remote-debugging-pipe',
        `--user-data-dir=${profile}`,
        // emulating the pixel ratio later would not reach ResizeObserver
        '--force-device-scale-factor=2',
        `--window-size=${width},${height}`,
        '--autoplay-policy=no-user-gesture-required',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        'about:blank',
    ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
    await once(chrome, 'spawn');
    const [, , , input, output] = chrome.stdio;

    let lastId = 0;
    const waiting = new Map();
    const exceptions = [];
    const receive = message => {
        if (message.method === 'Runtime.exceptionThrown') {
            const { exception, text } = message.params.exceptionDetails;
            exceptions.push(exception?.description ?? text);
        }
        const request = waiting.get(message.id);
        if (!request) return;
        waiting.delete(message.id);
        if (message.error) request.reject(new Error(message.error.message));
        else request.resolve(message.result);
    };
    // messages end with a zero byte and can arrive in many pieces
    let pieces = [];
    output.on('data', data => {
        let end;
        while ((end = data.indexOf(0)) >= 0) {
            pieces.push(data.subarray(0, end));
            receive(JSON.parse(Buffer.concat(pieces).toString()));
            pieces = [];
            data = data.subarray(end + 1);
        }
        pieces.push(data);
    });
    output.on('close', () => {
        for (const { reject } of waiting.values()) reject(new Error('Chrome closed early.'));
    });
    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
        const id = ++lastId;
        waiting.set(id, { resolve, reject });
        input.write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
    });

    // opens the page and returns a function that calls one of its `bench` functions
    async function openPage(url) {
        const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
        const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
        const run = async expression => {
            const { result, exceptionDetails } = await send('Runtime.evaluate', {
                expression, awaitPromise: true, returnByValue: true, userGesture: true,
            }, sessionId);
            if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
            return result.value;
        };

        await send('Runtime.enable', {}, sessionId);
        // background pages would otherwise pause videos and animation frames
        await send('Emulation.setFocusEmulationEnabled', { enabled: true }, sessionId);
        await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false }, sessionId);
        await send('Page.navigate', { url }, sessionId);
        const deadline = Date.now() + 10000;
        while (!await run('document.readyState === "complete" && !!window.bench').catch(() => false)) {
            if (Date.now() > deadline) throw new Error(`The page did not load. ${exceptions.join('\n')}`);
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        return (name, ...args) => run(`bench.${name}(...${JSON.stringify(args)})`);
    }

    async function close() {
        const closed = once(chrome, 'exit');
        chrome.kill();
        await closed;
        rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    }

    return { openPage, close, exceptions };
}
