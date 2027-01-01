import { useSyncExternalStore } from 'react';
import vertexSrc from '../shaders/vertex.glsl';
import regionsSrc from '../shaders/regions.glsl';
import cellSrc from '../shaders/cell.glsl';
import glyphSrc from '../shaders/glyph.glsl';

// asking for the link status is what waits for the compiling
const WORKER = `onmessage = ({ data: [vertex, ...fragments] }) => {
    const gl = new OffscreenCanvas(1, 1).getContext('webgl2');
    if (gl) {
        const shader = (type, source) => {
            const made = gl.createShader(type);
            gl.shaderSource(made, source);
            gl.compileShader(made);
            return made;
        };
        for (const fragment of fragments) {
            const program = gl.createProgram();
            gl.attachShader(program, shader(gl.VERTEX_SHADER, vertex));
            gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragment));
            gl.linkProgram(program);
            gl.getProgramParameter(program, gl.LINK_STATUS);
        }
        gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    postMessage(null);
}`;

const listeners = new Set<() => void>();
let started = false;
let done = false;

// The first compile on a computer can take a second, and Safari stands still for all of it.
// A worker does it first, after which the browser has the programs cached.
function start() {
    if (started) return;
    started = true;
    let url = '';
    let worker: Worker | null = null;
    const finish = () => {
        worker?.terminate();
        URL.revokeObjectURL(url);
        done = true;
        listeners.forEach(listener => listener());
    };
    try {
        url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));
        worker = new Worker(url);
        worker.onmessage = worker.onerror = finish; // a browser or page that doesn't allow this compiles later instead
        worker.postMessage([vertexSrc, regionsSrc, cellSrc, glyphSrc]);
    } catch {
        finish();
    }
}

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    start();
    return () => {
        listeners.delete(listener);
    };
};

export const usePrecompiled = () => useSyncExternalStore(subscribe, () => done, () => false);
