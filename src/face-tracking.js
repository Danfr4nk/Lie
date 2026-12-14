const clamp = (value, lower, upper) => Math.max(lower, Math.min(upper, value));
const round = value => Math.round(value * 1000) / 1000;
const faceOval = [10, 338, 297, 332, 454, 323, 361, 152, 132, 93, 234, 103, 67, 109];
const coordinates = (mesh, landmark) => [mesh[landmark * 2] / 1000, mesh[landmark * 2 + 1] / 1000];

export function readFaces(result, width, height) {
  return result.faceLandmarks.flatMap((points, index) => {
    if (points.length < 468) return [];
    const outline = faceOval.map(i => points[i]);
    const xs = outline.map(point => point.x), ys = outline.map(point => point.y);
    const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
    const w = right - left, h = bottom - top;
    const eyeSpan = Math.hypot((points[263].x - points[33].x) * width, (points[263].y - points[33].y) * height);
    const visible = (Math.min(right, 1) - Math.max(left, 0)) * (Math.min(bottom, 1) - Math.max(top, 0)) / (w * h);
    if (!Number.isFinite(visible) || visible < 0.68 || w * width < 24 || h * height < 24 || eyeSpan < 9) return [];
    const categories = result.faceBlendshapes[index]?.categories ?? [];
    const blend = Object.fromEntries(categories.map(({ categoryName, score }) => [categoryName, score]));
    const pair = (leftKey, rightKey) => ((blend[leftKey] ?? 0) + (blend[rightKey] ?? 0)) / 2;
    return [{
      box: { x: (left + right) / 2, y: (top + bottom) / 2, w, h },
      mesh: points.flatMap(point => [Math.round(point.x * 1000), Math.round(point.y * 1000)]),
      signals: {
        blink: pair('eyeBlinkLeft', 'eyeBlinkRight'),
        brow: blend.browInnerUp ?? 0,
        mouth: blend.jawOpen ?? 0,
        smile: pair('mouthSmileLeft', 'mouthSmileRight'),
        press: pair('mouthPressLeft', 'mouthPressRight'),
      },
    }];
  });
}

function matchCost(track, face, time) {
  const last = track.samples.at(-1);
  const before = track.samples.at(-2);
  const { x, y, w, h } = last.box;
  const elapsed = time - last.time;
  const ratio = Math.max(w / face.box.w, face.box.w / w, h / face.box.h, face.box.h / h);
  if (ratio > 2.2) return Infinity;

  const lookahead = before ? Math.min(1.5, elapsed / (last.time - before.time)) : 0;
  const predictedX = before ? x + clamp((x - before.box.x) * lookahead, -w * 0.44, w * 0.44) : x;
  const predictedY = before ? y + clamp((y - before.box.y) * lookahead, -h * 0.44, h * 0.44) : y;
  const distance = Math.hypot((face.box.x - predictedX) / Math.max(w, face.box.w),
    (face.box.y - predictedY) / Math.max(h, face.box.h));
  return distance <= 0.7 ? distance + Math.log(ratio) * 0.58 : Infinity;
}

export function isHardCut(previous, current) {
  if (!previous) return false;
  let sum = 0, changed = 0;
  const length = current.length / 4;
  for (let i = 0; i < current.length; i += 4) {
    const change = (Math.abs(previous[i] - current[i]) + Math.abs(previous[i + 1] - current[i + 1]) +
      Math.abs(previous[i + 2] - current[i + 2])) / (3 * 255);
    sum += change;
    if (change > 0.17) changed++;
  }
  return sum / length > 0.24 && changed / length > 0.66;
}

function stabilize(track, count, step, aspect) {
  const frames = [];
  let last;
  for (const [index, sample] of track.samples.entries()) {
    const before = track.samples[index - 1], after = track.samples[index + 1];
    const prior = before?.index === sample.index - 1 ? before : null;
    const next = after?.index === sample.index + 1 ? after : null;
    // Keep fast movement responsive while averaging small frame-to-frame landmark errors.
    const neighbors = [prior, next].filter(face => face?.mesh.length === sample.mesh.length);
    const movement = neighbors.reduce((maximum, face) => Math.max(maximum,
      Math.hypot((face.box.x - sample.box.x) / sample.box.w, (face.box.y - sample.box.y) / sample.box.h)), 0);
    const weight = 0.22 * clamp(1 - movement * 3.5, 0.15, 1);
    const mesh = sample.mesh.map((value, i) =>
      Math.round(value + neighbors.reduce((sum, face) => sum + weight * (face.mesh[i] - value), 0)));
    const [lx, ly] = coordinates(mesh, 33), [rx, ry] = coordinates(mesh, 263), [nx, ny] = coordinates(mesh, 1);
    const span = Math.max(0.01, Math.hypot((rx - lx) * aspect, ry - ly));
    const orientation = [((nx - (lx + rx) / 2) * aspect) / span, (ny - (ly + ry) / 2) / span,
      Math.atan2(ry - ly, (rx - lx) * aspect)];
    let head = null;
    if (prior && last) {
      const change = orientation.map((value, i) => value - last[i]);
      change[2] = Math.atan2(Math.sin(change[2]), Math.cos(change[2]));
      head = round(clamp((Math.hypot(...change) - 0.016) * 0.52 / (sample.time - prior.time), 0, 1));
    }
    last = orientation;

    const frame = { index: sample.index, time: sample.time, mesh, head };
    for (const [key, value] of Object.entries(sample.signals)) {
      // Eye closure can be shorter than a sampling interval.
      const smoothing = key === 'blink' ? 0.05 : 0.18;
      frame[key] = round(value + neighbors.reduce((sum, face) => sum + smoothing * (face.signals[key] - value), 0));
    }
    frames.push(frame);
  }
  const areas = track.samples.map(({ box }) => box.w * box.h).sort((a, b) => a - b);
  const midArea = areas[Math.floor(areas.length / 2)];
  return { start: frames[0].time, end: round(frames.at(-1).time + step),
    coverage: frames.length / count, score: frames.length * midArea ** 0.35, frames };
}

export class FaceTracks {
  #tracks = [];
  #active = [];
  #step;
  #aspect;

  constructor(step, aspect) {
    this.#step = step;
    this.#aspect = aspect;
  }

  add(detections, index, time, cut = false) {
    if (cut) this.#active = [];
    const maxGap = Math.max(0.65, this.#step * 1.5);
    this.#active = this.#active.filter(track => time - track.samples.at(-1).time <= maxGap);
    const matches = [];
    const uncertain = new Set();
    for (const [candidate, face] of detections.entries()) {
      const options = this.#active.map(track => ({ track, candidate, cost: matchCost(track, face, time) }))
        .filter(option => Number.isFinite(option.cost)).sort((a, b) => a.cost - b.cost);
      if (options.length > 1 && options[1].cost - options[0].cost < 0.09) {
        uncertain.add(candidate);
        continue;
      }
      matches.push(...options);
    }
    matches.sort((a, b) => a.cost - b.cost);
    const usedTracks = new Set(), usedFaces = new Set();
    for (const { track, candidate } of matches) {
      if (usedTracks.has(track) || usedFaces.has(candidate)) continue;
      track.samples.push({ ...detections[candidate], index, time });
      usedTracks.add(track);
      usedFaces.add(candidate);
    }
    for (const [candidate, face] of detections.entries()) {
      if (usedFaces.has(candidate) || uncertain.has(candidate)) continue;
      const track = { samples: [{ ...face, index, time }] };
      this.#tracks.push(track);
      this.#active.push(track);
    }
  }

  finish(count) {
    const minimumLength = Math.min(3, count);
    return this.#tracks.filter(track => track.samples.length >= minimumLength)
      .map(track => stabilize(track, count, this.#step, this.#aspect))
      .sort((a, b) => b.score - a.score)
      .map(({ score, ...track }, i) => ({ ...track, id: i + 1 }));
  }
}

export function subjectFrames(track, count, step) {
  const frames = Array.from({ length: count }, (_, index) => ({ time: round(index * step) }));
  for (const frame of track?.frames ?? []) frames[frame.index] = frame;
  return frames;
}

export function visibleFace(frames, time, step) {
  if (!frames.length) return null;
  const nearest = frames[Math.min(frames.length - 1, Math.round(time / step))];
  const left = frames[Math.floor(time / step)], right = frames[Math.ceil(time / step)];
  if (left?.mesh && right?.mesh && left.mesh.length === right.mesh.length && left !== right) {
    const amount = clamp((time - left.time) / (right.time - left.time), 0, 1);
    return { frame: nearest, mesh: left.mesh.map((value, i) => value + (right.mesh[i] - value) * amount) };
  }
  if (nearest?.mesh) return { frame: nearest, mesh: nearest.mesh };
  // A single dropped sample can be bridged for display. It is left empty for measurements.
  const index = Math.round(time / step);
  const before = frames[index - 1], after = frames[index + 1];
  if (nearest && step <= 0.18 && before?.mesh && after?.mesh && before.mesh.length === after.mesh.length) {
    const amount = clamp((time - before.time) / (after.time - before.time), 0, 1);
    return { frame: nearest, mesh: before.mesh.map((value, i) => value + (after.mesh[i] - value) * amount), estimated: true };
  }
  return { frame: nearest, mesh: null };
}
