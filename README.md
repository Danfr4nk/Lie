# Cueframe v2

Cueframe is a local video analysis workspace inspired by the supplied Sightline reference. It synchronizes a source video, face close-up, 478-point mesh, cue inspector, and a multitrack timeline.

## Browser and GitHub Pages

The deployment workflow builds this static application under the repository path. Once GitHub Pages uses **GitHub Actions** as its source, a push to `main` publishes the site. The workflow can also be run manually from the Actions tab.

## Run

```sh
npm ci
npm run dev -- --port 3000
```

Open the address printed by Vite. For a production build, use `npm run build` and serve the generated `dist` directory.

Start with the sample or open a video that your browser can decode. Click or drag a timeline track to seek, and select a cluster to replay its context. Add a VTT or SRT file to show captions, filler counts, and estimated answer gaps. Use **Review close-up** to loop a cluster at half speed and see the measured peaks next to their reference medians. Mark a custom range with **Set in** and **Set out** or Shift-drag. Use **Cluster settings** to make that range the reference, adjust cluster sensitivity, or exclude audio peaks. Record timestamped notes with **Add note**. Notes are stored in the current browser and included in the JSON export with thresholds, pitch statistics, and quiet intervals.

MediaPipe processes the video in the browser using bundled model weights. The audio analysis uses Web Audio decoding. Cluster thresholds combine minimum signal levels, a selected reference quantile, and median absolute deviation. The analyzer groups distinct cue types within short windows and keeps the strongest overlapping group. Cueframe tracks up to three visible faces per sampled frame. The face menu selects which track feeds the measurements and clusters. Hard cuts can start a new track. The displayed tracking percentage is the share of sampled frames with usable measurements for the selected face. Brief gaps can be interpolated in the preview; they are excluded from measurements and clusters. Pitch and answer gaps are estimates. An answer gap is derived from caption timing and punctuation. Body language alone cannot establish deception.

Sample video adapted from [LivePortrait](https://github.com/KwaiVGI/LivePortrait/blob/main/assets/examples/driving/d10.mp4). See the [sample license](public/demo/LICENSE).

See the [research and build options](RESEARCH.md) for the decisions behind this version.
