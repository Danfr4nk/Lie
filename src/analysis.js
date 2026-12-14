import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import model from '../node_modules/@newbiecheng/no996-models-vision/models/face.task?url';
import simdLoader from '../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url';
import simdBinary from '../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url';
import plainLoader from '../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.js?url';
import plainBinary from '../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.wasm?url';

import { analyzeReview, quietThreshold } from './clusters.js';
export { cues } from './clusters.js';

export const edges = Array.from(new Map(FaceLandmarker.FACE_LANDMARKS_TESSELATION.map(({ start, end }) =>
  [start < end ? start * 478 + end : end * 478 + start, [start, end]])).values());

const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const round = (n) => Math.round(n * 1000) / 1000;

function extractFace(result, time, previous) {
  const points = result.faceLandmarks[0];
  if (!points) return { time };
  const blends = Object.fromEntries(result.faceBlendshapes[0]?.categories.map(({ categoryName, score }) => [categoryName, score]) ?? []);
  const left = points[33], right = points[263], nose = points[1];
  const span = Math.hypot(right.x - left.x, right.y - left.y);
  const orientation = [(nose.x - (left.x + right.x) / 2) / span, (nose.y - (left.y + right.y) / 2) / span, Math.atan2(right.y - left.y, right.x - left.x)];
  const change = previous?.orientation ? orientation.map((x, i) => x - previous.orientation[i]) : [0, 0, 0];
  change[2] = Math.atan2(Math.sin(change[2]), Math.cos(change[2]));
  const head = Math.hypot(...change) * 0.5 / Math.max(0.125, time - (previous?.time ?? time));
  const mesh = points.flatMap(({ x, y }) => [Math.round(x * 1000), Math.round(y * 1000)]);
  return {
    time, mesh, orientation, head: round(clamp(head, 0, 1)),
    blink: round(((blends.eyeBlinkLeft ?? 0) + (blends.eyeBlinkRight ?? 0)) / 2),
    brow: round(blends.browInnerUp ?? 0),
    mouth: round(blends.jawOpen ?? 0),
    smile: round(((blends.mouthSmileLeft ?? 0) + (blends.mouthSmileRight ?? 0)) / 2),
    press: round(((blends.mouthPressLeft ?? 0) + (blends.mouthPressRight ?? 0)) / 2),
  };
}

function awaitMedia(video, type, timeout = 10000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { clean(); reject(new Error('The video could not be decoded. Try an MP4 or WebM file.')); }, timeout);
    const clean = () => {
      clearTimeout(timer);
      video.removeEventListener(type, ready);
      video.removeEventListener('error', fail);
    };
    const ready = () => { clean(); resolve(); };
    const fail = () => { clean(); reject(new Error('The video could not be decoded. Try an MP4 or WebM file.')); };
    video.addEventListener(type, ready, { once: true });
    video.addEventListener('error', fail, { once: true });
  });
}

function spectrum(wave, start, sampleRate) {
  const n = 256;
  const re = new Float32Array(n), im = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    re[j] = (wave[start + i] ?? 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)));
    let bit = n >> 1;
    while (j & bit) { j ^= bit; bit >>= 1; }
    j ^= bit;
  }
  for (let size = 2; size <= n; size *= 2) {
    for (let k = 0; k < size / 2; k++) {
      const a = -2 * Math.PI * k / size;
      const co = Math.cos(a), si = Math.sin(a);
      for (let i = k; i < n; i += size) {
        const j = i + size / 2;
        const r = re[j] * co - im[j] * si, m = re[j] * si + im[j] * co;
        re[j] = re[i] - r; im[j] = im[i] - m; re[i] += r; im[i] += m;
      }
    }
  }
  return Array.from({ length: 23 }, (_, i) => {
    const bin = Math.max(1, Math.round((100 * 50 ** (i / 22)) / (sampleRate / n)));
    const db = 20 * Math.log10(Math.max(1e-6, Math.hypot(re[bin], im[bin]) / 64));
    return Math.round(clamp((db + 80) / 65, 0, 1) * 100);
  });
}

function estimatePitch(wave, at, rate) {
  const min = Math.floor(rate / 420), max = Math.floor(rate / 75);
  const count = Math.floor(rate * 0.019);
  let best = 0, lag = 0, preceding = 0, rising = false;
  for (let offset = min; offset <= max; offset += 2) {
    let ab = 0, aa = 0, bb = 0;
    for (let i = 0; i < count; i += 3) {
      const a = wave[at + i] ?? 0, b = wave[at + i + offset] ?? 0;
      ab += a * b; aa += a * a; bb += b * b;
    }
    const correlation = ab / Math.max(1e-8, Math.sqrt(aa * bb));
    if (rising && correlation < preceding && preceding > Math.max(0.65, best + 0.08)) {
      best = preceding;
      lag = offset - 2;
    }
    rising = correlation > preceding;
    preceding = correlation;
  }
  return lag ? Math.round(rate / lag) : 0;
}

async function analyzeAudio(bytes, duration) {
  try {
    const context = new OfflineAudioContext(1, 1, 12000);
    const decoded = await context.decodeAudioData(bytes);
    const wave = decoded.getChannelData(0);
    const rate = decoded.sampleRate;
    const step = Math.max(0.04, duration / 4500);
    const samples = [];
    let quiet = 0;
    for (let i = 0; i < Math.min(duration, decoded.duration) / step; i++) {
      const at = Math.floor(i * step * rate);
      const until = Math.min(wave.length, at + Math.floor(step * rate));
      let sum = 0, max = 0;
      for (let j = at; j < until; j++) {
        sum += wave[j] ** 2;
        max = Math.max(max, Math.abs(wave[j]));
      }
      const db = Math.round(20 * Math.log10(Math.max(0.0001, Math.sqrt(sum / Math.max(1, until - at)))));
      quiet = db < quietThreshold ? quiet + step : 0;
      samples.push({ db, max: round(max), quiet: round(quiet), pitch: db > -44 ? estimatePitch(wave, at, rate) : 0, bins: spectrum(wave, at, rate) });
    }
    return { step, samples };
  } catch {
    return null;
  }
}

export async function scanVideo(src, bytes, onProgress = () => {}, signal) {
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  const loaded = awaitMedia(video, 'loadeddata');
  video.src = src;
  let tracker;
  try {
    await loaded;
    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('This file has no readable video duration.');
    const audioPromise = bytes.then(buffer => analyzeAudio(buffer, duration)).catch(() => null);
    const simd = await FilesetResolver.isSimdSupported();
    tracker = await FaceLandmarker.createFromOptions({
      wasmLoaderPath: simd ? simdLoader : plainLoader,
      wasmBinaryPath: simd ? simdBinary : plainBinary,
    }, {
      baseOptions: { modelAssetPath: model, delegate: 'CPU' },
      runningMode: 'VIDEO', outputFaceBlendshapes: true, numFaces: 1,
    });
    const step = Math.max(0.125, duration / 1800);
    const faces = [], thumbnails = [];
    const thumb = document.createElement('canvas');
    thumb.width = 144; thumb.height = 81;
    const ctx = thumb.getContext('2d');
    const scanFrame = document.createElement('canvas');
    const size = Math.min(1, 512 / Math.max(video.videoWidth, video.videoHeight));
    scanFrame.width = Math.round(video.videoWidth * size);
    scanFrame.height = Math.round(video.videoHeight * size);
    const scanCtx = scanFrame.getContext('2d');
    const count = Math.ceil(duration / step);
    const thumbStep = Math.max(1, Math.floor(count / 17));
    for (let i = 0; i < count; i++) {
      signal?.throwIfAborted();
      const time = round(i * step);
      if (time) {
        const ready = awaitMedia(video, 'seeked');
        video.currentTime = time;
        await ready;
      }
      scanCtx.drawImage(video, 0, 0, scanFrame.width, scanFrame.height);
      faces.push(extractFace(tracker.detectForVideo(scanFrame, time * 1000), time, faces.at(-1)));
      if (i % thumbStep === 0) {
        const scale = Math.max(thumb.width / video.videoWidth, thumb.height / video.videoHeight);
        const w = video.videoWidth * scale, h = video.videoHeight * scale;
        ctx.drawImage(video, (thumb.width - w) / 2, (thumb.height - h) / 2, w, h);
        thumbnails.push({ time, src: thumb.toDataURL('image/jpeg', 0.66) });
      }
      if (i % 4 === 0) onProgress((i + 1) / count);
    }
    const audio = await audioPromise;
    const coverage = faces.filter(frame => frame.mesh).length / faces.length;
    const measurements = { duration, width: video.videoWidth, height: video.videoHeight, faces, audio, coverage, step, thumbnails };
    return { ...measurements, ...analyzeReview(measurements) };
  } finally {
    tracker?.close();
    video.removeAttribute('src');
    video.load();
  }
}
