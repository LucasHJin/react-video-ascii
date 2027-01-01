import { MAX_TRAIL } from './params';

export const DEFAULT_CHARS = " `.',-_:!;|\"~+^lr[](\\/L)>t<v=Tz?icf1{sIxY*jJno}CZyVwmSXRqM$O%#9&NW0Q@";

export interface MouseEffectOptions {
    style?: 'brighten' | 'scatter';
    radius?: number;
    duration?: number;
    // brighten only
    trailLen?: number;
    trailDecay?: number;
    brightness?: number;
    // scatter only
    scatterChars?: string;
}

export interface ClickEffectOptions {
    style?: 'ripple' | 'spread';
    // ripple only
    brightness?: number;
    speed?: number;
    // spread only
    spreadExpandDuration?: number;
    spreadSpeed?: number;
}

export interface RevealEffectOptions {
    type?: 'diagonal' | 'radial' | 'random';
    duration?: number;
}

export interface AsciiArea {
    // fractions of the component, from its top left corner
    x: number;
    y: number;
    width: number;
    height: number;
    colors?: 'media' | 'inverted' | { ink: string; background: string };
}

export type MediaType = 'auto' | 'video' | 'image';

const IMAGE_URL = /^data:image\/|\.(png|jpe?g|gif|webp|avif|bmp|svg)(?:[?#].*)?$/i;

export function resolveMediaType(src: string | string[], mediaType: MediaType): 'video' | 'image' {
    if (mediaType !== 'auto') return mediaType;
    const first = Array.isArray(src) ? src[0] : src;
    return IMAGE_URL.test(first) ? 'image' : 'video';
}

interface BaseProps {
    videoMode?: boolean;
    numColsRaw?: number;
    brightnessRaw?: number;
    saturationRaw?: number;
    bgOpacityRaw?: number;
    revealEffect?: boolean | RevealEffectOptions;
    chars?: string;
    fontFamily?: string;
    mouseEffect?: boolean | MouseEffectOptions;
    clickEffect?: boolean | ClickEffectOptions;
    charMode?: 'shape' | 'luminance';
    shapeContrast?: number;
    className?: string;
    cropFocus?: 'left' | 'center' | 'right';
    maxDpr?: number;
    paused?: boolean;
    areas?: AsciiArea[]; // draws only inside these; everything else is see-through
}

export interface SourceProps extends BaseProps {
    src: string | string[]; // video or image URL; when calling, can't use inline array directly (or else if state rerenders, it will create a new array)
    mediaType?: MediaType;
    media?: undefined;
}

export interface ElementProps extends BaseProps {
    media: HTMLVideoElement | HTMLImageElement | null; // an element the caller owns and has already loaded; null while it isn't ready
    src?: undefined;
    mediaType?: undefined;
}

export type Props = SourceProps | ElementProps;

export interface ParsedProps {
    numCols: number;
    brightness: number;
    saturation: number;
    bgOpacity: number;
    mouseEnabled: boolean;
    mouseStyle: 'brighten' | 'scatter';
    brightenEnabled: boolean;
    scatterEnabled: boolean;
    scatterChars: string;
    trailLen: number;
    trailDecay: number;
    duration: number;
    mouseRadius: number;
    mouseBrightness: number;
    clickEnabled: boolean;
    clickBrightness: number;
    clickSpeed: number;
    spreadEnabled: boolean;
    spreadExpandDuration: number;
    spreadSpeed: number;
    revealEnabled: boolean;
    revealType: string;
    revealDuration: number;
    revealEffectFlag: number;
    maxDpr: number;
    shapeContrast: number;
}

export function parseProps(
    numColsRaw: number,
    brightnessRaw: number,
    saturationRaw: number,
    bgOpacityRaw: number,
    mouseEffect: boolean | MouseEffectOptions,
    clickEffect: boolean | ClickEffectOptions,
    revealEffect: boolean | RevealEffectOptions,
    maxDprRaw: number | undefined,
    shapeContrastRaw: number,
): ParsedProps {
    // destructure effects
    const mouseEnabled = !!mouseEffect;
    const mouseOpts = typeof mouseEffect === 'object' ? mouseEffect : {};
    const mouseStyle: 'brighten' | 'scatter' = mouseOpts.style ?? 'brighten';
    const brightenEnabled = mouseEnabled && mouseStyle !== 'scatter';
    const scatterEnabled = mouseEnabled && mouseStyle === 'scatter';
    const scatterChars = mouseOpts.scatterChars ?? '->o';
    let trailLen = mouseOpts.trailLen ?? 15;
    let trailDecay = mouseOpts.trailDecay ?? 10;
    let duration = mouseOpts.duration ?? 1.0;
    let mouseRadius = mouseOpts.radius ?? (mouseStyle === 'scatter' ? 0.05 : 0.08);
    let mouseBrightness = mouseOpts.brightness ?? 2.0;

    const anyClickEnabled = !!clickEffect;
    const clickOpts = typeof clickEffect === 'object' ? clickEffect : {};
    const clickStyle = clickOpts.style ?? 'ripple';
    const clickEnabled = anyClickEnabled && clickStyle !== 'spread';
    const spreadEnabled = anyClickEnabled && clickStyle === 'spread';
    let clickBrightness = clickOpts.brightness ?? 1.1;
    let clickSpeed = clickOpts.speed ?? 2;
    let spreadExpandDuration = clickOpts.spreadExpandDuration ?? 1.5;
    let spreadSpeed = clickOpts.spreadSpeed ?? 7.5;

    const revealEnabled = !!revealEffect;
    const revealOpts = typeof revealEffect === 'object' ? revealEffect : {};
    const revealType = revealOpts.type ?? 'random';
    let revealDuration = revealOpts.duration ?? 0.4;

    // prop checks
    const numCols = Math.max(20, Math.min(1000, Math.round(numColsRaw)));
    const brightness = Math.max(0.0, Math.min(2.0, brightnessRaw));
    const saturation = Math.max(0.0, Math.min(2.0, saturationRaw));
    const bgOpacity = Math.max(0.0, Math.min(1.0, bgOpacityRaw));
    revealDuration = Math.max(0.1, Math.min(4, revealDuration));
    trailLen = Math.max(0, Math.min(MAX_TRAIL, Math.round(trailLen)));
    trailDecay = Math.max(1, Math.min(15, trailDecay));
    duration = Math.max(0.1, Math.min(4, duration));
    mouseRadius = Math.max(0.03, Math.min(0.2, mouseRadius));
    mouseBrightness = Math.max(0.2, Math.min(5.0, mouseBrightness));
    clickBrightness = Math.max(1.05, Math.min(2.0, clickBrightness));
    clickSpeed = Math.max(0.5, Math.min(4.0, clickSpeed));
    spreadExpandDuration = Math.max(0.5, Math.min(5.0, spreadExpandDuration));
    spreadSpeed = Math.max(0.5, Math.min(10.0, spreadSpeed));
    const shapeContrast = Math.max(1, Math.min(4, shapeContrastRaw));
    const maxDpr = maxDprRaw === undefined ? Infinity : Math.max(1, Math.min(4, maxDprRaw));

    let revealEffectFlag;
    if (!revealEnabled) {
        revealEffectFlag = 0;
    } else if (revealType === 'diagonal') {
        revealEffectFlag = 1;
    } else if (revealType === 'radial') {
        revealEffectFlag = 2;
    } else {
        revealEffectFlag = 3;
    }

    return {
        numCols, brightness, saturation, bgOpacity,
        mouseEnabled, mouseStyle, brightenEnabled, scatterEnabled,
        scatterChars, trailLen, trailDecay, duration, mouseRadius, mouseBrightness,
        clickEnabled, clickBrightness, clickSpeed,
        spreadEnabled, spreadExpandDuration, spreadSpeed,
        revealEnabled, revealType, revealDuration, revealEffectFlag,
        maxDpr, shapeContrast,
    };
}
