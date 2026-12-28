const ANIMATED_TYPES = /^data:image\/(gif|webp|avif|apng)|\.(gif|webp|avif|apng)(?:[?#].*)?$/i;

export interface AnimatedImage {
    setPlaying(playing: boolean): void;
    destroy(): void;
}

// webgl only ever gets the first frame of an animated <img>, so the frames are decoded here
export function playAnimatedImage(url: string, onFrame: (frame: VideoFrame) => void): AnimatedImage | null {
    if (!('ImageDecoder' in window) || !ANIMATED_TYPES.test(url)) return null;

    const abort = new AbortController();
    let decoder: ImageDecoder | null = null;
    let playing = false;
    let decoding = false;
    let timer = 0;
    let index = 0;
    let loopsLeft = 0;
    let nextAt = 0;

    const showFrame = async () => {
        timer = 0;
        if (!decoder || decoding) return;
        decoding = true;
        const { image } = await decoder.decode({ frameIndex: index });
        decoding = false;
        if (!abort.signal.aborted) onFrame(image);
        // browsers slow down frames of 10ms or less the same way
        const ms = (image.duration ?? 0) / 1000;
        const delay = ms <= 10 ? 100 : ms;
        image.close();

        const { frameCount } = decoder.tracks.selectedTrack!;
        index = (index + 1) % frameCount;
        if (index === 0 && loopsLeft-- <= 0) {
            decoder.close();
            decoder = null;
            return;
        }
        // keep the rhythm if this frame was slightly late, start a new one after a pause
        const now = performance.now();
        nextAt = (now - nextAt > delay ? now : nextAt) + delay;
        schedule();
    };

    const schedule = () => {
        if (!playing || !decoder || decoding || timer || abort.signal.aborted) return;
        timer = window.setTimeout(() => showFrame().catch(() => {}), nextAt - performance.now());
    };

    const load = async () => {
        const response = await fetch(url, { signal: abort.signal });
        const type = response.headers.get('content-type')?.split(';')[0] ?? '';
        if (!response.ok || !await ImageDecoder.isTypeSupported(type)) return;
        const loaded = new ImageDecoder({ data: await response.arrayBuffer(), type });
        await Promise.all([loaded.tracks.ready, loaded.completed]);
        const track = loaded.tracks.selectedTrack;
        if (abort.signal.aborted || !track || track.frameCount < 2) {
            loaded.close();
            return;
        }
        decoder = loaded;
        // webkit reports endless repetition as -1
        loopsLeft = track.repetitionCount < 0 ? Infinity : track.repetitionCount;
        schedule();
    };
    // the still first frame stays up if this fails
    load().catch(() => {});

    return {
        setPlaying(next) {
            playing = next;
            if (playing) {
                schedule();
            } else {
                clearTimeout(timer);
                timer = 0;
            }
        },

        destroy() {
            abort.abort();
            clearTimeout(timer);
            decoder?.close();
            decoder = null;
        },
    };
}
