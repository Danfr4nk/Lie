import { cues, edges } from './analysis.js';

export function surface(canvas) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  if (!w || !h) return null;
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  const g = canvas.getContext('2d');
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.clearRect(0, 0, w, h);
  return { g, w, h };
}

export function bounds(mesh) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < mesh.length; i += 2) {
    minX = Math.min(minX, mesh[i] / 1000);
    minY = Math.min(minY, mesh[i + 1] / 1000);
    maxX = Math.max(maxX, mesh[i] / 1000);
    maxY = Math.max(maxY, mesh[i + 1] / 1000);
  }
  return { minX, minY, maxX, maxY };
}

export function drawSource(canvas, video, mesh, id = 1, others = [], estimated = false) {
  const s = surface(canvas);
  if (!s || !video.videoWidth) return;
  const { g, w, h } = s;
  const scale = Math.min(w / video.videoWidth, h / video.videoHeight);
  const vw = video.videoWidth * scale, vh = video.videoHeight * scale;
  const box = (face) => {
    const b = bounds(face);
    const padding = Math.max(0.006, (b.maxY - b.minY) * 0.08);
    const px = padding * vh / vw;
    return {
      x: (w - vw) / 2 + (b.minX - px) * vw, y: (h - vh) / 2 + (b.minY - padding) * vh,
      bw: (b.maxX - b.minX + 2 * px) * vw, bh: (b.maxY - b.minY + 2 * padding) * vh,
    };
  };
  const label = (faceId, x, y, color) => {
    const left = Math.max(0, Math.min(w - 59, x));
    const top = Math.max(2, y - 19);
    g.font = '9px "JetBrains Mono Variable", monospace';
    g.fillStyle = '#211714e8';
    g.fillRect(left, top, 59, 16);
    g.fillStyle = color;
    g.fillText(`FACE ${String(faceId).padStart(2, '0')}`, left + 7, top + 11);
  };
  g.strokeStyle = '#a6afbf88';
  for (const other of others) {
    const { x, y, bw, bh } = box(other.mesh);
    g.strokeRect(x, y, bw, bh);
    label(other.id, x, y, '#c6cfdf');
  }
  if (!mesh) return;
  const { x, y, bw, bh } = box(mesh);
  g.strokeStyle = estimated ? '#b6addc88' : '#ffbd7b77';
  g.setLineDash([4, 4]);
  g.strokeRect(x, y, bw, bh);
  g.setLineDash([]);
  g.strokeStyle = estimated ? '#b6addc' : '#ffbd7b';
  g.lineWidth = 2;
  for (const [px, py, dx, dy] of [[x,y,1,1],[x+bw,y,-1,1],[x,y+bh,1,-1],[x+bw,y+bh,-1,-1]]) {
    g.beginPath();
    g.moveTo(px + 12 * dx, py);
    g.lineTo(px, py);
    g.lineTo(px, py + 12 * dy);
    g.stroke();
  }
  label(id, x, y, estimated ? '#d3c8f4' : '#ffd19a');
}

export function drawCrop(canvas, video, mesh, showMesh) {
  if (mesh && video.readyState < 2) return;
  const s = surface(canvas);
  if (!s || !mesh) return;
  const { g, w, h } = s;
  const vw = video.videoWidth, vh = video.videoHeight;
  const b = bounds(mesh);
  const viewW = Math.min(w, 2 * h, h * vw / vh * 1.7);
  const inset = (w - viewW) / 2;
  let ch = Math.min(vh, Math.max((b.maxY - b.minY) * vh * 1.35, (b.maxX - b.minX) * vw * 1.23 * h / viewW));
  const cw = Math.min(vw, ch * viewW / h);
  ch = Math.min(vh, cw * h / viewW);
  const left = Math.max(0, Math.min(vw - cw, (b.minX + b.maxX) * vw / 2 - cw / 2));
  const top = Math.max(0, Math.min(vh - ch, (b.minY + b.maxY) * vh / 2 - ch / 2 - ch * 0.035));
  if (inset > 0) {
    g.save();
    g.filter = 'blur(18px) brightness(0.45)';
    g.drawImage(video, left, top, cw, ch, -12, -12, w + 24, h + 24);
    g.restore();
  }
  g.drawImage(video, left, top, cw, ch, inset, 0, viewW, h);
  const shade = g.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, '#0b101538');
  shade.addColorStop(0.35, '#10192012');
  shade.addColorStop(1, '#080e18ac');
  g.fillStyle = shade;
  g.fillRect(0, 0, w, h);
  if (!showMesh) return;

  const x = (idx) => inset + ((mesh[2 * idx] / 1000) * vw - left) * viewW / cw;
  const y = (idx) => ((mesh[2 * idx + 1] / 1000) * vh - top) * h / ch;
  g.strokeStyle = '#86f4d4a1';
  g.lineWidth = 0.48;
  g.beginPath();
  for (const [a, b] of edges) {
    g.moveTo(x(a), y(a));
    g.lineTo(x(b), y(b));
  }
  g.stroke();
  g.fillStyle = '#c2ffede0';
  for (let i = 0; i < mesh.length / 2; i += 3) g.fillRect(x(i) - 0.55, y(i) - 0.55, 1.1, 1.1);
  g.strokeStyle = '#ffbc84';
  g.lineWidth = 1;
  g.beginPath();
  [61, 40, 37, 0, 267, 270, 291, 321, 314, 17, 84, 91, 61].forEach((idx, i) => {
    if (i) g.lineTo(x(idx), y(idx));
    else g.moveTo(x(idx), y(idx));
  });
  g.stroke();
}

export function spark(canvas, values, color, maximum = 1, current = 0) {
  const s = surface(canvas);
  if (!s || !values.length) return;
  const { g, w, h } = s;
  const height = v => h - 3 - Math.max(0, Math.min(1, v / maximum)) * (h - 6);
  const dx = w / Math.max(1, values.length - 1);
  g.strokeStyle = color;
  g.lineWidth = 1.2;
  g.beginPath();
  let connected = false;
  values.forEach((v, i) => {
    if (!Number.isFinite(v)) { connected = false; return; }
    if (connected) g.lineTo(i * dx, height(v));
    else g.moveTo(i * dx, height(v));
    connected = true;
  });
  g.stroke();
  const value = values[Math.round((values.length - 1) * current)];
  if (!Number.isFinite(value)) return;
  g.fillStyle = color;
  g.beginPath();
  g.arc(w * current, height(value), 1.8, 0, Math.PI * 2);
  g.fill();
}

const heat = (v) => {
  const t = v / 100;
  return `rgb(${Math.round(15 + t ** 2.2 * 138)},${Math.round(23 + t ** 1.5 * 175)},${Math.round(39 + t ** 0.8 * 212)})`;
};
const palette = Array.from({ length: 101 }, (_, i) => heat(i));

export function drawTracks(canvases, report) {
  if (!report) return;
  const wave = surface(canvases.wave);
  const spectrum = surface(canvases.spectrum);
  const face = surface(canvases.face);
  if (wave && report.audio) {
    const { g, w, h } = wave;
    const samples = report.audio.samples;
    const norm = Math.max(0.1, ...samples.map(s => s.max));
    g.strokeStyle = '#67aad8';
    g.beginPath();
    for (let x = 0; x < w; x += 2) {
      const sample = samples[Math.min(samples.length - 1, Math.floor(x / w * report.duration / report.audio.step))];
      if (!sample) continue;
      const amp = Math.max(0.5, Math.sqrt(sample.max / norm) * h * 0.46);
      g.moveTo(x + 0.5, h / 2 - amp);
      g.lineTo(x + 0.5, h / 2 + amp);
    }
    g.stroke();
  }
  if (spectrum && report.audio?.samples.length) {
    const { g, w, h } = spectrum;
    const samples = report.audio.samples;
    const n = samples[0].bins.length;
    const dx = w * report.audio.step / report.duration;
    const dy = h / n;
    samples.forEach((sample, i) => sample.bins.forEach((v, j) => {
      g.fillStyle = palette[v];
      g.fillRect(Math.floor(i * dx), Math.floor(h - (j + 1) * dy), Math.ceil(dx + 0.25), Math.ceil(dy + 0.25));
    }));
  }
  if (face) {
    const { g, w, h } = face;
    for (const { key, color } of cues) {
      g.strokeStyle = color;
      g.lineWidth = 1.25;
      g.beginPath();
      let connected = false;
      for (const frame of report.faces) {
        if (!frame.mesh || !Number.isFinite(frame[key])) { connected = false; continue; }
        const x = frame.time / report.duration * w, y = h - 4 - frame[key] * (h - 8);
        if (connected) g.lineTo(x, y); else g.moveTo(x, y);
        connected = true;
      }
      g.stroke();
    }
  }
}
