import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeReview } from './clusters.js';
import { FaceTracks, subjectFrames, visibleFace } from './face-tracking.js';

function detection(x, signal = 0.1) {
  const mesh = Array.from({ length: 956 }, (_, index) => index % 2 ? 500 : x * 1000);
  mesh[33 * 2] -= 70;
  mesh[263 * 2] += 70;
  mesh[1 * 2 + 1] += 35;
  return { box: { x, y: 0.5, w: 0.2, h: 0.35 }, mesh,
    signals: { blink: signal, brow: 0.1, mouth: 0.1, smile: 0.1, press: 0.1 } };
}

test('detector order changes preserve distinct tracks', () => {
  const tracks = new FaceTracks(0.1, 1);
  for (let i = 0; i < 6; i++) {
    const faces = [detection(0.25 + i * 0.008), detection(0.75 - i * 0.008)];
    tracks.add(i % 2 ? faces.reverse() : faces, i, i / 10);
  }
  const result = tracks.finish(6);
  assert.equal(result.length, 2);
  assert.ok(result.every(track => track.coverage === 1));
  assert.ok(result.every(track => track.frames.every(frame => (frame.mesh[0] < 500) === (track.frames[0].mesh[0] < 500))));
});

test('a hard cut starts a new track at a familiar position', () => {
  const tracks = new FaceTracks(0.1, 1);
  for (let i = 0; i < 8; i++) tracks.add([detection(0.42)], i, i / 10, i === 4);
  const result = tracks.finish(8);
  assert.deepEqual(result.map(track => track.frames.map(frame => frame.index)), [[0, 1, 2, 3], [4, 5, 6, 7]]);
});

test('one-frame display interpolation leaves a gap in measurements', () => {
  const tracks = new FaceTracks(0.1, 1);
  for (let i = 0; i < 8; i++) tracks.add(i === 3 ? [] : [detection(0.3)], i, i / 10);
  const [track] = tracks.finish(8);
  const frames = subjectFrames(track, 8, 0.1);
  const display = visibleFace(frames, 0.3, 0.1);
  assert.ok(display.mesh && display.estimated);
  assert.deepEqual(display.frame, { time: 0.3 });
  assert.equal(frames[4].head, null);
});

test('a gap blocks a cluster spanning unrelated face peaks', () => {
  const frames = Array.from({ length: 12 }, (_, index) => ({
    time: index / 10, mesh: index === 5 ? null : [300, 500], blink: index === 3 ? 0.9 : 0.1,
    mouth: index === 7 ? 0.9 : 0.1,
  }));
  assert.equal(analyzeReview({ faces: frames, duration: 1.2, step: 0.1 }).clusters.length, 0);
  frames[5].mesh = [300, 500];
  assert.equal(analyzeReview({ faces: frames, duration: 1.2, step: 0.1 }).clusters.length, 1);
});
