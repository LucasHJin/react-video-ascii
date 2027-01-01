import { useRef, useEffect } from "react";
import { DEFAULT_CHARS, parseProps, resolveMediaType } from "../lib/ascii-props";
import type { Props } from "../lib/ascii-props";
import { usePrecompiled } from "../lib/precompile";
import { createRenderer } from "../lib/renderer";
import type { Renderer, RendererOptions } from "../lib/renderer";

function VideoAscii({
        src,
        mediaType = 'auto',
        media: mediaProp,
        videoMode = false,
        numColsRaw = 250,
        brightnessRaw = 1.0,
        saturationRaw = 1.0,
        bgOpacityRaw = 0.3,
        revealEffect = false,
        chars = DEFAULT_CHARS,
        fontFamily = 'monospace',
        mouseEffect = true,
        clickEffect = true,
        charMode = 'shape',
        shapeContrast = 2,
        className,
        cropFocus = 'center',
        maxDpr,
        paused = false,
        areas,
    }: Props) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const imageRef = useRef<HTMLImageElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const rendererRef = useRef<Renderer | null>(null);

    const compiled = usePrecompiled();
    const external = src === undefined;
    const isImage = src !== undefined && resolveMediaType(src, mediaType) === 'image';

    const options: RendererOptions = {
        ...parseProps(numColsRaw, brightnessRaw, saturationRaw, bgOpacityRaw, mouseEffect, clickEffect, revealEffect, maxDpr, shapeContrast),
        chars, charMode, videoMode, cropFocus, paused, areas,
        fontFamily: `${fontFamily}, monospace`,
    };
    const optionsRef = useRef(options);

    useEffect(() => {
        optionsRef.current = options;
        rendererRef.current?.update(options);
    });

    useEffect(() => {
        if (!compiled || !canvasRef.current || !containerRef.current) return;
        const renderer = createRenderer(canvasRef.current, containerRef.current, optionsRef.current);
        rendererRef.current = renderer;
        return () => {
            rendererRef.current = null;
            renderer?.destroy();
        };
    }, [compiled]);

    useEffect(() => {
        const media = external ? mediaProp : isImage ? imageRef.current : videoRef.current;
        if (!compiled || !media) return;
        const video = media instanceof HTMLVideoElement ? media : null;
        const image = media instanceof HTMLImageElement ? media : null;

        const sources = Array.isArray(src) ? src : src === undefined ? [] : [src];
        const isMultiSource = sources.length > 1;
        let currentVidIndex = 0;

        const onLoaded = () => {
            rendererRef.current?.attach(media, !external);
        };

        const onCanPlay = () => {
            if (optionsRef.current.paused) video?.pause();
            else video?.play().catch(() => {});
        };

        const onEnded = () => {
            if (!video) return;
            currentVidIndex = (currentVidIndex + 1) % sources.length;
            video.src = sources[currentVidIndex];
            video.load();
            video.addEventListener('canplay', onCanPlay, { once: true });
        };

        if (video) {
            video.addEventListener("loadeddata", onLoaded, { once: !external });
            if (isMultiSource) {
                video.addEventListener("ended", onEnded);
            }
            if (external) {
                if (video.readyState >= 2) onLoaded();
            } else if (video.readyState >= 2 && video.currentSrc.endsWith(sources[0])) {
                onLoaded();
            } else if (!video.currentSrc.endsWith(sources[0])) {
                video.load(); // updates src in source -> need to trigger reload
            }
        } else if (image) {
            if (image.complete && image.naturalWidth > 0) {
                onLoaded();
            } else {
                image.addEventListener("load", onLoaded, { once: true });
            }
        }

        return () => {
            if (video) {
                video.removeEventListener("loadeddata", onLoaded);
                video.removeEventListener("canplay", onCanPlay);
                // set while playing a playlist, and it would win over the next <source>
                if (!external) video.removeAttribute("src");
                if (isMultiSource) {
                    video.removeEventListener("ended", onEnded);
                }
            } else {
                image?.removeEventListener("load", onLoaded);
            }
            rendererRef.current?.detach();
        };
    }, [compiled, src, mediaProp, external, isImage]);

    const firstSrc = Array.isArray(src) ? src[0] : src;

    return (
        <div ref={containerRef} className={className} style={{ height: '100%', width: '100%' }}>
            {external ? null : isImage ? (
                <img ref={imageRef} crossOrigin="anonymous" src={firstSrc} alt="" style={{ display: "none" }} />
            ) : (
                <video ref={videoRef} crossOrigin="anonymous" muted playsInline autoPlay loop={!Array.isArray(src) || src.length === 1} style={{ display: "none" }}>
                    <source src={firstSrc} type="video/mp4" />
                </video>
            )}
            <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
        </div>
    );
}

export default VideoAscii;
