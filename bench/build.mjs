import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import react from '@vitejs/plugin-react';
import { build } from 'vite';
import glsl from 'vite-plugin-glsl';

const root = resolve(import.meta.dirname, '..');
export const out = join(import.meta.dirname, 'out');

const git = (...args) => execFileSync('git', args, { cwd: root, maxBuffer: 1 << 28 });

export const lastRelease = () => git('describe', '--tags', '--abbrev=0').toString().trim();

// bundles the component as it was at `ref` and as it is on disk into one page
export async function buildPage(ref) {
    const before = join(out, 'before');
    rmSync(before, { recursive: true, force: true });
    mkdirSync(before, { recursive: true });
    const archive = git('archive', '--format=tar', ref, 'src');
    execFileSync('tar', ['-x', '-C', before], { input: archive });

    await build({
        root,
        configFile: false,
        publicDir: false,
        logLevel: 'warn',
        plugins: [react(), glsl({ minify: true })],
        define: { 'process.env.NODE_ENV': '"production"' },
        resolve: {
            alias: {
                'component-before': join(before, 'src/index.ts'),
                'component-now': join(root, 'src/index.ts'),
            },
        },
        build: {
            outDir: out,
            emptyOutDir: false,
            lib: {
                entry: join(import.meta.dirname, 'page/index.js'),
                name: 'bench',
                formats: ['iife'],
                fileName: () => 'page.js',
            },
        },
    });

    const page = join(out, 'page.html');
    writeFileSync(page, `<!doctype html>
<meta charset="utf-8">
<style>body { margin: 0; background: #fff }</style>
<div id="root"></div>
<script src="page.js"></script>
`);
    return pathToFileURL(page).href;
}
