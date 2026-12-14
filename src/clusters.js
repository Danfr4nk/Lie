export const cues = [
  { key: 'head', name: 'Head movement', color: '#f3a760', floor: 0.1, margin: 0.035 },
  { key: 'blink', name: 'Eye closure', color: '#75d9bb', floor: 0.28, margin: 0.10 },
  { key: 'brow', name: 'Brow lift', color: '#b5a1f5', floor: 0.09, margin: 0.04 },
  { key: 'mouth', name: 'Jaw opening', color: '#f1c67d', floor: 0.12, margin: 0.06 },
  { key: 'smile', name: 'Smile movement', color: '#f4a0c0', floor: 0.16, margin: 0.06 },
  { key: 'press', name: 'Lip press', color: '#9abcfa', floor: 0.14, margin: 0.06 },
];
export const audioCue = { key: 'audio', name: 'Audio peak', color: '#75bff2', floor: -45, margin: 3 };
export const sensitivities = {
  broad: { quantile: 0.7, scale: 0.7, minimum: 2 },
  balanced: { quantile: 0.85, scale: 1.0, minimum: 2 },
  focused: { quantile: 0.93, scale: 1.35, minimum: 3 },
};
export const quietThreshold = -42;
const round = (n) => Math.round(n * 1000) / 1000;
const quantile = (values, q) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = (sorted.length - 1) * q;
  const left = Math.floor(index), right = Math.ceil(index);
  return sorted[left] + (sorted[right] - sorted[left]) * (index - left);
};

function peaksFor(series, cue, reference, profile) {
  const values = series.filter(point => !reference || point.time >= reference.start && point.time <= reference.end)
    .map(point => point.value).filter(Number.isFinite);
  const median = quantile(values, 0.5);
  if (median == null) return { median, threshold: null, peaks: [] };
  const mad = quantile(values.map(value => Math.abs(value - median)), 0.5);
  const scale = Math.max(cue.margin, mad * 1.4826);
  const threshold = Math.max(cue.floor, quantile(values, profile.quantile), median + profile.scale * scale);
  const peaks = [];
  for (let i = 1; i < series.length - 1; i++) {
    const { time, value } = series[i];
    const before = series[i - 1].value, after = series[i + 1].value;
    if (!Number.isFinite(before) || !Number.isFinite(after) || !Number.isFinite(value)) continue;
    if (value < threshold || value <= before || value < after) continue;
    peaks.push({
      time, key: cue.key, value, baseline: round(median), threshold: round(threshold),
      strength: cue.key === 'audio' ? Math.max(0, Math.min(1, (value + 60) / 60)) : value,
      contrast: (value - median) / scale,
    });
  }
  return { median: round(median), threshold: round(threshold), peaks };
}

export function analyzeReview(report, reference = null, sensitivity = 'balanced', includeAudio = true) {
  const profile = sensitivities[sensitivity] ?? sensitivities.balanced;
  const stats = {};
  const peaks = [];
  for (const cue of [...cues, audioCue]) {
    const series = cue.key === 'audio'
      ? (report.audio?.samples ?? []).map((s, i) => ({ time: round(i * report.audio.step), value: s.db }))
      : report.faces.map(frame => ({ time: frame.time, value: frame.mesh ? frame[cue.key] : null }));
    const result = peaksFor(series, cue, reference, profile);
    stats[cue.key] = { median: result.median, threshold: result.threshold };
    if (cue.key !== 'audio' || includeAudio) peaks.push(...result.peaks);
  }
  const pitch = (report.audio?.samples ?? []).filter((sample, i) => sample.pitch > 0 &&
    (!reference || i * report.audio.step >= reference.start && i * report.audio.step <= reference.end));
  stats.pitch = { median: pitch.length >= 5 ? Math.round(quantile(pitch.map(s => s.pitch), 0.5)) : null, samples: pitch.length };

  peaks.sort((a, b) => a.time - b.time);
  const gapsAt = [0];
  for (const frame of report.faces) gapsAt.push(gapsAt.at(-1) + (frame.mesh ? 0 : 1));
  const window = Math.min(1.1, Math.max(0.7, report.step * 1.2));
  const candidates = [];
  for (let i = 0; i < peaks.length; i++) {
    const first = peaks[i];
    const strongest = new Map();
    for (let j = i; j < peaks.length && peaks[j].time - first.time <= window; j++) {
      const peak = peaks[j];
      if ((strongest.get(peak.key)?.contrast ?? -1) < peak.contrast) strongest.set(peak.key, peak);
    }
    if (strongest.size < profile.minimum || ![...strongest.keys()].some(key => key !== 'audio')) continue;
    const members = [...strongest.values()].sort((a, b) => a.time - b.time);
    const start = members[0].time, peakEnd = members.at(-1).time;
    const firstSample = Math.min(report.faces.length - 1, Math.round(start / report.step));
    const lastSample = Math.min(report.faces.length - 1, Math.round(peakEnd / report.step));
    if (gapsAt[lastSample + 1] !== gapsAt[firstSample]) continue;
    const end = round(Math.min(report.duration, Math.max(start + 0.24, peakEnd)));
    const strength = members.reduce((sum, member) => sum + Math.min(7, member.contrast), 0);
    candidates.push({ start, end, strength, members });
  }
  candidates.sort((a, b) => b.members.length - a.members.length || b.strength - a.strength || a.start - b.start);
  const clusters = [];
  // Pick the strongest window when nearby candidates describe the same moment.
  for (const candidate of candidates) {
    if (clusters.some(cluster => candidate.start < cluster.end + 0.24 && candidate.end > cluster.start - 0.24)) continue;
    const { strength, members, ...range } = candidate;
    clusters.push({ ...range, members: members.map(({ contrast, ...member }) => member) });
  }
  return { stats, clusters: clusters.sort((a, b) => a.start - b.start) };
}

export function quietIntervals(audio, duration) {
  if (!audio) return [];
  const intervals = [];
  let start = null;
  for (let i = 0; i <= audio.samples.length; i++) {
    const time = Math.min(duration, i * audio.step);
    if (audio.samples[i]?.db < quietThreshold) {
      if (start == null) start = time;
    } else if (start != null) {
      if (time - start >= 0.24) intervals.push({ start: round(start), end: round(time) });
      start = null;
    }
  }
  return intervals;
}
