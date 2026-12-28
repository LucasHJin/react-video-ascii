# Bench

Compares the component on disk, including uncommitted changes, with an older version. None of this is part of the npm package.

```bash
npm run bench                    # speed, against the last release
npm run bench v1.4.0             # speed, against any tag, branch or commit
npm run bench:visual             # pictures, against the last commit
npm run bench:visual v1.5.1      # pictures, against any tag, branch or commit
npm run bench:visual HEAD trail  # only the scenes you name
```

- `bench` times full frames, then plays a video and counts how often it is drawn. Close heavy apps first, and compare numbers only from the same computer.
- `bench:visual` draws every scene in `page/scenes.js` with both versions and compares the pixels. Scenes that changed are saved side by side in `out/pictures`.
- Run one at a time, because both write to `out`.
- Both need Google Chrome. If it isn't in the usual macOS place, set `CHROME` to its path.
