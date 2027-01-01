# react-video-ascii

React component optimized for rendering videos and images as ASCII using WebGL2. 

<p align="center">
  <img width="1512" height="949" alt="A bird on a branch drawn in ASCII characters" src="https://raw.githubusercontent.com/LucasHJin/react-video-ascii/main/.github/demo.webp" />
</p> 

[Try it out!](https://video-ascii-demo.vercel.app/)

## Installation

```bash
npm install react-video-ascii
```

## Usage

```tsx
import { VideoAscii } from 'react-video-ascii';

// Basic usage
<VideoAscii src="/video.mp4" />

// Images work too (detected by extension, or force it with mediaType)
<VideoAscii src="/photo.jpg" />
<VideoAscii src="/api/photo?id=1" mediaType="image" />

// Animated GIF, WebP and AVIF images play where the browser supports ImageDecoder
// (detected by file extension or data URL; anything else shows its first frame)
<VideoAscii src="/loop.gif" />

// Multiple videos (loop sequentially)
const sources = ['/video1.mp4', '/video2.mp4'];
<VideoAscii src={sources} />

// Sample an element you already loaded instead of a URL
// (swap between preloaded elements without any reload)
const [video, setVideo] = useState<HTMLVideoElement | null>(null);
<video ref={setVideo} src="/video.mp4" muted playsInline preload="auto" hidden />
<VideoAscii media={video} />

// With options
<VideoAscii
  src="/video.mp4"
  videoMode={false}
  numColsRaw={150}
  brightnessRaw={1.2}
  saturationRaw={1.0}
  bgOpacityRaw={0.3}
  chars=" `.',-_:!abcdef"
  charMode="shape"
  mouseEffect={{
    style: 'brighten',
    radius: 0.08,
    duration: 1.0,
    trailLen: 15,
    trailDecay: 10,
    brightness: 2.0,
  }}
  clickEffect={{
    style: 'ripple',
    brightness: 1.1,
    speed: 2,
  }}
  revealEffect={{
    type: 'random',
    duration: 0.4,
  }}
  className="my-ascii"
/>
```

> **Note 1:** When passing an array to `src`, define it outside the component or in a `useMemo`/`useRef` (an inline array literal creates a new reference on every render and will cause the video to reload).

> **Note 2:** The component fills its parent container. Control size via the parent element or the `className` prop.

> **Note 3:** With `media`, VideoAscii calls `play()` on a video when it starts sampling it and never pauses it; pausing, muting and loading are up to you. Changing `media` (or `src`) only uploads the new texture; the WebGL context, shaders and glyph atlas are kept.

> **Note 4:** `paused` only stops the render loop; the WebGL context, shaders and media are still set up, and a still frame is drawn (and redrawn after resizes or prop changes), so a paused instance can be mounted early and shown later with no delay. Hide it with `visibility: hidden` rather than `display: none` so it is laid out at its real size while paused. A `src` video is paused and resumed along with the render loop. A `media` video is left to you, apart from the `play()` call when sampling starts. A reveal effect starts when the first frame is drawn, so it plays on unpause rather than while paused.

> **Note 5:** Characters are redrawn at the screen's resolution after a pinch zoom, so they stay sharp. This does not cover zooming done with CSS transforms or a pinch inside an iframe. While zoomed in, content placed over the component needs a `z-index` if it comes before it in the page.

> **Note 6:** Files from another site only work if that site allows it by sending an `Access-Control-Allow-Origin` header. With `media`, also set `crossOrigin="anonymous"` on your element before its `src`.

## Props

| Prop | Type | Default | Range | Description |
|------|------|---------|-------|-------------|
| `src` | `string \| string[]` | — | — | Video or image source URL(s). Multiple video URLs play sequentially. Required unless `media` is given. |
| `mediaType` | `'auto' \| 'video' \| 'image'` | `'auto'` | — | How to load `src`. `auto` treats common image extensions and image data URLs as images, and everything else as video. Set it to `image` for image blob URLs and links with no extension. |
| `media` | `HTMLVideoElement \| HTMLImageElement \| null` | — | — | A loaded element to sample instead of `src`. Pass `null` while it isn't ready. |
| `videoMode` | `boolean` | `false` | — | Show original video/image colors instead of ASCII. |
| `numColsRaw` | `number` | `250` | `20–1000` | Number of character columns. Characters are a whole number of pixels wide, so the real count can differ slightly. |
| `brightnessRaw` | `number` | `1.0` | `0.0–2.0` | Brightness multiplier. |
| `saturationRaw` | `number` | `1.0` | `0.0–2.0` | Saturation multiplier. |
| `bgOpacityRaw` | `number` | `0.3` | `0.0–1.0` | Background opacity. |
| `chars` | `string` | *(standard)* | — | Character set, ordered dark to bright. Emoji and accented characters count as one character each. |
| `fontFamily` | `string` | `'monospace'` | — | CSS font family for the characters, quoted if the name needs it: `"'Press Start 2P'"`. Web fonts are loaded on demand, so declare them (`@font-face`) before mounting. Monospace fonts look best. The default font differs between browsers, which changes the characters picked, so use a web font for a consistent look. |
| `charMode` | `'shape' \| 'luminance'` | `'shape'` | — | `shape` matches glyph silhouettes; `luminance` uses brightness. |
| `shapeContrast` | `number` | `2` | `1–4` | How strongly `shape` mode favors bright parts of a cell. Higher values give crisper, sparser characters. |
| `mouseEffect` | `boolean \| MouseEffectOptions` | `true` | — | Mouse hover effects. `true` uses defaults. |
| `clickEffect` | `boolean \| ClickEffectOptions` | `true` | — | Click effects. `true` uses defaults. |
| `revealEffect` | `boolean \| RevealEffectOptions` | `false` | — | Reveal animation on load. `true` uses defaults. |
| `cropFocus` | `'left' \| 'center' \| 'right'` | `'center'` | — | Determines where to anchor the cropping around. |
| `maxDpr` | `number` | *(uncapped)* | `1–4` | Caps the device-pixel ratio the canvas renders at (renders normally at sharpest res). |
| `paused` | `boolean` | `false` | — | Freezes the render loop while `true`. The canvas keeps showing a still frame, and setup and loading still happen, so unpausing is instant. |
| `areas` | `AsciiArea[]` | — | up to 16 | Draws the characters only inside these boxes, and leaves the rest see-through. An empty array draws nothing. |
| `className` | `string` | — | — | CSS class on the outer container. |

---

### `MouseEffectOptions`

Passed to `mouseEffect`. All fields optional.

| Field | Type | Default | Range | Description |
|-------|------|---------|-------|-------------|
| `style` | `'brighten' \| 'scatter'` | `'brighten'` | — | `brighten` highlights chars; `scatter` replaces them. |
| `radius` | `number` | `0.08` / `0.05` | `0.03–0.2` | Effect radius as a fraction of the smaller canvas dimension. |
| `duration` | `number` | `1.0` | `0.1–4` | Seconds the effect lingers after the cursor leaves. |
| `trailLen` | `number` | `15` | `0–120` | *(brighten)* Trail positions tracked, about 60 per second. |
| `trailDecay` | `number` | `10` | `1–15` | *(brighten)* How fast older trail positions fade. |
| `brightness` | `number` | `2.0` | `0.2–5.0` | *(brighten)* Brightness boost at the cursor. |
| `scatterChars` | `string` | `'->o'` | — | *(scatter)* Chars substituted near the cursor. |

---

### `ClickEffectOptions`

Passed to `clickEffect`. All fields optional.

| Field | Type | Default | Range | Description |
|-------|------|---------|-------|-------------|
| `style` | `'ripple' \| 'spread'` | `'ripple'` | — | `ripple` brightens a disc that grows outward; `spread` expands a scatter region. |
| `brightness` | `number` | `1.1` | `1.05–2.0` | *(ripple)* Brightness inside the ripple, fading as it grows. |
| `speed` | `number` | `2` | `0.5–4.0` | *(ripple)* Ripple expansion speed. |
| `spreadExpandDuration` | `number` | `1.5` | `0.5–5.0` | *(spread)* Seconds for the region to fully expand. |
| `spreadSpeed` | `number` | `7.5` | `0.5–10.0` | *(spread)* Speed of the spread wave front. |

---

### `RevealEffectOptions`

Passed to `revealEffect`. All fields optional.

| Field | Type | Default | Range | Description |
|-------|------|---------|-------|-------------|
| `type` | `'diagonal' \| 'radial' \| 'random'` | `'random'` | — | Pattern in which characters appear on load. |
| `duration` | `number` | `0.4` | `0.1–4` | Reveal animation duration in seconds. |

---

### `AsciiArea`

One entry of `areas`. Useful for putting ASCII boxes over media you show yourself.

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `x`, `y`, `width`, `height` | `number` | — | The box, as fractions (`0–1`) of the component from its top left corner. |
| `colors` | `'media' \| 'inverted' \| { ink: string, background: string }` | `'media'` | `media` keeps the colors of the picture and `inverted` flips them. `ink` and `background` take any CSS color; ink that is darker than the background is drawn where the picture is dark. |

```tsx
<VideoAscii
  media={video}
  areas={[
    { x: 0.1, y: 0.2, width: 0.3, height: 0.2 },
    { x: 0.6, y: 0.5, width: 0.2, height: 0.3, colors: { ink: '#000', background: '#fff' } },
  ]}
/>
```

---

### `chars`

The default set, ready to copy and change:

```tsx
<VideoAscii src="/video.mp4" chars={" `.',-_:!;|\"~+^lr[](\\/L)>t<v=Tz?icf1{sIxY*jJno}CZyVwmSXRqM$O%#9&NW0Q@"} />
```
