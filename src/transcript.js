const timing = /^(\d{1,4}:\d{2}(?::\d{2})?[.,]\d{1,3})\s*-->\s*(\d{1,4}:\d{2}(?::\d{2})?[.,]\d{1,3})(?:\s|$)/;

function timestamp(value) {
  return value.replace(',', '.').split(':').reduce((seconds, part) => seconds * 60 + Number(part), 0);
}

export function parseTranscript(text) {
  const cues = [];
  for (const block of text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim().split(/\n\s*\n/)) {
    const lines = block.split('\n');
    if (/^(NOTE|STYLE|REGION)(\s|$)/.test(lines[0])) continue;
    const index = lines.findIndex(line => timing.test(line.trim()));
    if (index < 0) continue;
    const [, from, to] = lines[index].trim().match(timing);
    const start = timestamp(from), end = timestamp(to);
    const raw = lines.slice(index + 1).join(' ').trim();
    const speaker = raw.match(/<v(?:\.[^ >]+)*\s+([^>]+)>/)?.[1] ?? '';
    const words = raw.replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|nbsp|quot);/g, (_, entity) =>
      ({ amp: '&', lt: '<', gt: '>', nbsp: ' ', quot: '"' })[entity]).trim();
    if (!words || end <= start) continue;
    const fillers = words.match(/\b(?:um+|uh+|erm+|hmm+)\b/gi) ?? [];
    cues.push({ start, end, words, speaker, fillers });
  }
  return cues.sort((a, b) => a.start - b.start);
}

export function answerGap(cues, time) {
  // Timed captions describe a gap between cues. Speaker tags improve turn matching.
  const index = cues.findLastIndex(cue => cue.start <= time);
  const question = cues[index - 1], reply = cues[index];
  if (!question?.words.endsWith('?') || !reply || reply.end < time || reply.start < question.end) return null;
  if (question.speaker && question.speaker === reply.speaker) return null;
  return reply.start - question.end;
}
