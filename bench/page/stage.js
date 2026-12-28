import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { VideoAscii as Before } from 'component-before';
import { VideoAscii as Now } from 'component-now';

const VERSIONS = { before: Before, now: Now };
export const container = document.getElementById('root');
export const canvas = () => container.querySelector('canvas');

export function resize(width, height) {
    container.style.width = `${width}px`;
    container.style.height = `${height}px`;
}

export function mount(version) {
    const root = createRoot(container);
    return {
        render: props => root.render(createElement(VERSIONS[version], props)),
        unmount: () => root.unmount(),
    };
}

// x and y go from 0 to 1 across the canvas
export function mouse(type, x, y) {
    const rect = canvas().getBoundingClientRect();
    canvas().dispatchEvent(new MouseEvent(type, {
        clientX: rect.left + x * rect.width,
        clientY: rect.top + y * rect.height,
        bubbles: true,
    }));
}

// a busy picture that is the same every time for the same seed
export function drawing(width, height, seed) {
    let state = seed;
    const random = () => {
        state = (state * 1103515245 + 12345) & 0x7fffffff;
        return state / 0x7fffffff;
    };
    const target = document.createElement('canvas');
    target.width = width;
    target.height = height;
    const ctx = target.getContext('2d');
    const background = ctx.createLinearGradient(0, 0, width, height);
    background.addColorStop(0, '#103');
    background.addColorStop(0.5, '#e84');
    background.addColorStop(1, '#fff');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 260; i++) {
        ctx.fillStyle = `hsl(${random() * 360} ${random() * 100}% ${random() * 100}%)`;
        ctx.beginPath();
        if (i % 3) ctx.arc(random() * width, random() * height, random() * width / 14, 0, 7);
        else ctx.rect(random() * width, random() * height, random() * width / 7, random() * height / 9);
        ctx.fill();
    }
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = width / 300;
    for (let i = 0; i < 30; i++) {
        ctx.beginPath();
        ctx.moveTo(random() * width, random() * height);
        ctx.lineTo(random() * width, random() * height);
        ctx.stroke();
    }
    return target.toDataURL();
}
