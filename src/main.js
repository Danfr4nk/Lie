import '@fontsource-variable/inter';
import '@fontsource-variable/manrope';
import '@fontsource-variable/jetbrains-mono';
import {
  createIcons, Activity, ArrowDownToLine, AudioLines, Bookmark, Captions, ChevronDown,
  ChevronRight, CircleHelp, Film, Focus, Info, Layers3, Maximize, Repeat2, Settings2, Trash2,
  Pause, Play, ScanFace, ShieldCheck, SkipBack, SkipForward, Upload, Volume2,
  VolumeX, X,
} from 'lucide';
import { scanVideo } from './analysis.js';
import { analyzeReview, audioCue, cues, quietIntervals } from './clusters.js';
import { subjectFrames, visibleFace } from './face-tracking.js';
import { reviewDialogs, reviewToolbar, reviewPanel } from './review-view.js';
import { drawCrop, drawSource, drawTracks, spark } from './graphics.js';
import { answerGap, parseTranscript } from './transcript.js';
import './style.css';

const icons = { Activity, ArrowDownToLine, AudioLines, Bookmark, Captions, ChevronDown, ChevronRight,
  CircleHelp, Film, Focus, Info, Layers3, Maximize, Repeat2, Settings2, Trash2, Pause, Play, ScanFace,
  ShieldCheck, SkipBack, SkipForward, Upload, Volume2, VolumeX, X };
const icon = (name) => `<i data-lucide="${name}" aria-hidden="true"></i>`;
const refreshIcons = () => createIcons({ icons, attrs: { 'stroke-width': 1.65 } });
const metric = (key, name, color) => `<div class="metric" style="--signal:${color}">
  <span class="metric-name"><i></i>${name}</span><canvas id="spark-${key}"></canvas><span id="metric-${key}" class="metric-value">—</span>
</div>`;

document.querySelector('#app').innerHTML = `
<header class="topbar">
  <a class="brand" href="./"><img src="./favicon.svg" alt="" width="34" height="34" /><span>Cueframe</span></a>
  <div class="top-divider"></div><span class="product-type">Analysis Studio</span>
  <div class="top-actions">
    <span class="local">${icon('shield-check')} Local processing</span>
    <button class="btn ghost" id="help" title="About this analyzer" aria-label="About this analyzer">${icon('circle-help')}</button>
    <button class="btn primary" id="open">${icon('upload')} Open video</button>
    <input type="file" id="file" accept="video/*,.mp4,.webm,.mov,.m4v" hidden />
  </div>
</header>

<main>
  <div class="heading">
    <div>
      <div class="eyebrow"><span>WORKSPACE</span>${icon('chevron-right')} Video review</div>
      <h1>Video analysis</h1>
      <p>Inspect facial movement and audio in sync.</p>
    </div>
    <div class="heading-actions">
      <button id="demo" class="btn muted hidden">${icon('film')} Load sample</button>
      <button id="export" class="btn outline" disabled>${icon('arrow-down-to-line')} Export report</button>
    </div>
  </div>

  <div class="workspace">
    <div class="editor">
      <section class="panel monitor" id="monitor" aria-label="Video monitors">
        <div class="monitor-head">
          <div class="session"><span class="session-icon">${icon('film')}</span><div><h2 id="title">Interview sample</h2><p id="file-meta">interview.mp4</p></div></div>
          <span id="session-label" class="tag">SAMPLE SESSION</span>
        </div>
        <div class="viewports">
          <div class="view source">
            <div class="view-heading"><span><b class="dot amber"></b> Source video</span><span id="resolution">—</span></div>
            <div class="video-frame" id="source-frame" title="Play or pause video">
              <video id="video" preload="auto" playsinline></video>
              <canvas id="source-overlay" aria-hidden="true"></canvas>
              <div class="video-time" id="video-time">00:00.00</div>
              <div id="caption" class="caption" hidden></div>
              <button id="big-play" class="big-play" aria-label="Play video">${icon('play')}</button>
            </div>
          </div>
          <div class="view crop">
            <div class="view-heading"><span><b class="dot mint"></b> Face close-up</span><div class="view-controls"><select id="subject" class="subject-select" aria-label="Face to analyze" title="Choose the face to analyze" hidden></select><button id="exit-focus" class="mesh-toggle" hidden>Exit close-up</button><button id="mesh" class="mesh-toggle" aria-pressed="true" title="Toggle face mesh">${icon('scan-face')} Mesh</button></div></div>
            <div class="video-frame crop-frame"><canvas id="crop-overlay" aria-label="Tracked face close-up"></canvas><span id="crop-empty" class="crop-empty" hidden>Face not tracked here</span><div id="focus-caption" class="caption" hidden></div><span id="tracking" class="tracking"><b class="dot mint"></b><span>Looking for face</span></span></div>
          </div>
        </div>
        <div class="transport">
          <div class="transport-actions">
            <button id="previous" class="icon-btn" title="Previous cluster" aria-label="Previous cluster">${icon('skip-back')}</button>
            <button id="play" class="icon-btn play" title="Play / pause (Space)" aria-label="Play video">${icon('play')}</button>
            <button id="next" class="icon-btn" title="Next cluster" aria-label="Next cluster">${icon('skip-forward')}</button>
          </div>
          <span class="transport-time"><b id="current">00:00.00</b><span>/</span><span id="duration">00:00.00</span></span>
          <input id="scrub" class="scrub" type="range" min="0" max="1000" aria-label="Playback position" value="0" />
          <div class="transport-actions end">
            <label class="speed" title="Playback speed"><select id="speed" aria-label="Playback speed"><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="0.75">0.75×</option><option value="1" selected>1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select>${icon('chevron-down')}</label>
            <button id="mute" class="icon-btn" title="Mute" aria-label="Mute">${icon('volume-2')}</button>
            <button id="full" class="icon-btn" title="Fullscreen" aria-label="Fullscreen">${icon('maximize')}</button>
          </div>
        </div>
      </section>

      <section class="panel timeline" aria-labelledby="timeline-title">
        <div class="panel-head"><div class="head-label">${icon('layers-3')}<h2 id="timeline-title">Signal timeline</h2></div><div class="timeline-actions"><span class="panel-help">Click any track to seek</span><button class="btn caption-btn" id="add-captions" title="Import timed captions (VTT or SRT)">${icon('captions')} Add captions</button><button class="icon-btn" id="clear-captions" title="Remove captions" aria-label="Remove captions" hidden>${icon('x')}</button><input type="file" id="caption-file" accept=".vtt,.srt,text/vtt" hidden /></div></div>
        ${reviewToolbar(icon)}
        <div class="timeline-grid" id="timeline-grid">
          <div class="track-label ruler-label">TIMECODE</div>
          <div class="track ruler" id="ruler"></div>
          <div class="track-label film-label">${icon('film')} Video</div>
          <div class="track film" id="film"></div>
          <div class="track-label wave-label">${icon('audio-lines')} Waveform</div>
          <div class="track wave"><canvas id="wave"></canvas><div class="quiet-overlay" id="quiet-overlay" title="Quiet intervals below −42 dBFS"></div></div>
          <div class="track-label spec-label">${icon('activity')} Spectrum</div>
          <div class="track spectrum"><canvas id="spectrum"></canvas></div>
          <div class="track-label face-label">${icon('scan-face')} Face cues</div>
          <div class="track face"><canvas id="face"></canvas></div>
          <div class="track-label cluster-label">${icon('focus')} Clusters</div>
          <div class="track cluster-track" id="cluster-track"></div>
          <div class="track-label speech-label" id="speech-label" hidden>${icon('captions')} Captions</div>
          <div class="track speech" id="speech" hidden></div>
          <div class="time-overlay" id="time-overlay"><span class="baseline-range" id="baseline-range" hidden></span><span class="review-range" id="review-range" hidden></span><span class="mark-handle" id="in-handle" hidden></span><span class="mark-handle" id="out-handle" hidden></span><span class="playhead" id="playhead"></span></div>
        </div>
        <div class="legend">${cues.map(c => `<span><b class="dot" style="background:${c.color}"></b>${c.name}</span>`).join('')}<span><b class="dot" style="background:#67aad8"></b> Audio energy</span><span><b class="legend-quiet"></b> Quiet ≥ 0.24 s</span></div>
      </section>
    </div>

    <aside class="panel inspector" aria-label="Signal inspector">
      <div class="panel-head"><div class="head-label">${icon('activity')}<h2>Signal inspector</h2></div><button id="cluster-settings" class="icon-btn" aria-label="Cluster settings" title="Cluster settings">${icon('settings-2')}</button></div>
      <div class="inspector-tabs" role="group" aria-label="Inspector view">
        <button id="show-signals" class="inspector-tab" aria-pressed="true">Signals</button>
        <button id="show-review" class="inspector-tab" aria-pressed="false">Review <span id="note-count" hidden></span></button>
        <span class="live" id="coverage"></span>
      </div>
      <div class="inspector-body">
        <div id="cluster-feature" class="cluster-feature">
          <div class="feature-heading"><span>${icon('focus')} ACTIVE CLUSTER</span><button id="cluster-info" class="icon-btn" aria-label="How are clusters detected?" title="How are clusters detected?">${icon('info')}</button></div>
          <div class="feature-main"><div class="feature-number" id="feature-number">—</div><div class="feature-meta"><b id="feature-label">Cues aligned</b><span id="feature-time">Waiting for analysis</span></div></div>
          <div class="segments" id="segments" aria-hidden="true"></div>
          <button id="inspect-active" class="btn caption-btn inspect-active" disabled>${icon('focus')} Review close-up</button>
        </div>

        <div class="signals">
          <div class="section-title"><h3>Facial movement</h3><span>0—1</span></div>
          ${cues.map(c => metric(c.key, c.name, c.color)).join('')}
          <div class="section-title audio-title"><h3>Audio</h3><span>ESTIMATES</span></div>
          ${metric('level', 'Audio level', '#75bff2')}
          ${metric('pitch', 'Pitch', '#8badfa')}
          <div id="pitch-baseline" class="pitch-baseline"></div>
          <div class="metric quiet"><span class="metric-name"><i></i>Quiet interval</span><span id="quiet" class="metric-value">—</span></div>
        </div>

        <div id="speech-metrics" hidden>
          <div class="section-title audio-title"><h3>Timed captions</h3><span>ESTIMATES</span></div>
          <div class="metric quiet"><span class="metric-name"><i></i>Answer gap</span><span id="answer-gap" class="metric-value">—</span></div>
          <div class="metric quiet"><span class="metric-name"><i></i>Fillers in cue</span><span id="fillers" class="metric-value">—</span></div>
        </div>
        <div class="cluster-list-wrap">
          <div class="section-title"><h3>Detected clusters</h3><span class="cluster-count-wrap"><span id="baseline-name">Full clip</span><span class="count" id="cluster-count">0</span></span></div>
          <div class="cluster-list" id="cluster-list"></div>
        </div>
      </div>
      ${reviewPanel(icon)}
    </aside>
  </div>
  <footer>${icon('info')} Clusters flag overlapping cues for review. Body language alone can’t establish deception.</footer>
</main>

<dialog id="about">
  <div class="dialog-head"><div class="head-label">${icon('circle-help')}<h2>How Cueframe works</h2></div><button id="close-help" class="icon-btn" aria-label="Close">${icon('x')}</button></div>
  <div class="dialog-content">
    <p>Cueframe tracks up to three visible faces per sampled frame and analyzes the face you select. Face numbers follow a person’s position within a shot. The face menu shows time ranges when a clip contains multiple tracks.</p>
    <p>Face cues cover head movement, eye closure, brow lift, jaw opening, smiles, and lip pressing. Tracking gaps are left out of the facial measurements. A one-sample gap can be bridged in the preview and is labeled there.</p>
    <p>A cluster marks nearby peaks above the reference thresholds. Use Cluster settings to choose a reference, adjust sensitivity, or exclude audio peaks. Tracking quality depends on lighting, camera angle, and face size.</p>
    <p>Import a timed VTT or SRT transcript to see captions and fillers. The answer gap estimates the time between a caption ending in a question mark and the next caption. VTT speaker tags can distinguish turns.</p>
    <p>Ordinary speech, editing, and camera movement can all produce clusters. Body language alone can’t establish deception. Files are processed in this browser.</p>
    <p class="credit">Sample video adapted from <a href="https://github.com/KwaiVGI/LivePortrait" target="_blank" rel="noreferrer">LivePortrait</a>.</p>
  </div>
</dialog>
${reviewDialogs(icon)}
<div id="notice" class="notice" role="status" hidden></div>
`;
refreshIcons();

const $ = (id) => document.getElementById(id);
const video = $('video');
const demoSource = `${import.meta.env.BASE_URL}demo/interview.mp4`;
const demoReport = `${import.meta.env.BASE_URL}demo/analysis.json`;
const tracks = { wave: $('wave'), spectrum: $('spectrum'), face: $('face') };
const cueName = Object.fromEntries(cues.map(c => [c.key, c.name]));
cueName.audio = audioCue.name;
const sourceOverlay = $('source-overlay'), cropOverlay = $('crop-overlay');
let report, job, localUrl;
let meshOn = true, sourceName = 'interview.mp4';
let hovered = false, lastCluster = -2, lastSpark = -1;
let noticeTimer;
let isLoading = true;
let currentIsDemo = true;
let captions = [];
let reference = null, sensitivity = 'balanced', includeAudio = true;
let reviewIn = null, reviewOut = null, looping = false;
let selectedCluster = null, activeCluster = null;
let notes = [], noteKey = '', noteDraft;
let playbackFrame, rangeAnchor = null;
let framesWithFaces = new Map(), selectedFace = null;

function timecode(seconds, precision = true) {
  const cs = Math.floor(Math.max(0, seconds) * 100 + 0.0001);
  return `${String(Math.floor(cs / 6000)).padStart(2, '0')}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}${precision ? '.' + String(cs % 100).padStart(2, '0') : ''}`;
}

function notice(message, persistent = false) {
  clearTimeout(noticeTimer);
  $('notice').textContent = message;
  $('notice').hidden = !message;
  if (message && !persistent) noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 4800);
}

function seek(t) {
  if (Number.isFinite(t) && Number.isFinite(video.duration)) video.currentTime = Math.min(video.duration, Math.max(0, t));
}

function playback() {
  if (video.paused) startPlayback();
  else video.pause();
}

function startPlayback() {
  keepInLoop();
  video.play().catch(error => {
    if (error.name !== 'AbortError') notice('Playback is unavailable for this file.');
  });
}

function reviewRange() {
  return reviewIn != null && reviewOut != null && reviewOut - reviewIn >= 0.1
    ? { start: reviewIn, end: reviewOut } : null;
}

function rangeText(range) {
  return `${timecode(range.start)} – ${timecode(range.end)}`;
}

function placeSpan(element, range) {
  element.hidden = !report || !range;
  if (!report || !range) return;
  element.style.left = (range.start / report.duration * 100) + '%';
  element.style.width = ((range.end - range.start) / report.duration * 100) + '%';
}

function updateRange() {
  const range = reviewRange();
  if (!range) looping = false;
  $('range-time').textContent = reviewIn == null && reviewOut == null ? 'Review range'
    : `${reviewIn == null ? '—' : timecode(reviewIn)} – ${reviewOut == null ? '—' : timecode(reviewOut)}`;
  $('loop').disabled = !range;
  $('loop').setAttribute('aria-pressed', String(looping));
  $('clear-range').hidden = reviewIn == null && reviewOut == null;
  placeSpan($('review-range'), range);
  placeSpan($('baseline-range'), reference);
  for (const [name, time] of [['in', reviewIn], ['out', reviewOut]]) {
    const handle = $(name + '-handle');
    handle.hidden = time == null || !report;
    if (!handle.hidden) handle.style.left = (time / report.duration * 100) + '%';
  }
}

function markRange(which) {
  if (!report) return;
  if (which === 'in') {
    reviewIn = video.currentTime;
    if (reviewOut != null && reviewOut - reviewIn < 0.1) reviewOut = null;
  } else {
    reviewOut = video.currentTime;
    if (reviewIn != null && reviewOut - reviewIn < 0.1) reviewIn = null;
  }
  updateRange();
}

function keepInLoop() {
  if (looping && !video.seeking && (video.currentTime >= reviewOut || video.currentTime < reviewIn - 0.03)) {
    seek(reviewIn);
  }
}

function setInspectorReview(show) {
  document.querySelector('.inspector-body').hidden = show;
  $('review-panel').hidden = !show;
  $('show-signals').setAttribute('aria-pressed', String(!show));
  $('show-review').setAttribute('aria-pressed', String(show));
  lastSpark = -1;
  if (show) renderObservation();
  paint();
}

function selectCluster(cluster) {
  selectedCluster = cluster;
  renderObservation();
  seek(cluster.start);
}

function closeup(cluster) {
  if (!report || !cluster) return;
  selectedCluster = cluster;
  reviewIn = Math.max(0, cluster.start - 0.5);
  reviewOut = Math.min(report.duration, cluster.end + 0.6);
  looping = true;
  updateRange();
  $('monitor').classList.add('focus-mode');
  $('exit-focus').hidden = false;
  $('speed').value = '0.5';
  video.playbackRate = 0.5;
  setInspectorReview(true);
  seek(reviewIn);
  startPlayback();
}

function renderObservation() {
  const cluster = selectedCluster;
  $('evidence').replaceChildren();
  $('inspect-selected').disabled = !cluster;
  $('observation-title').textContent = cluster ? `${cluster.members.length} overlapping cues` : 'Choose a cluster';
  $('observation-time').textContent = cluster ? rangeText(cluster) : '—';
  $('observation-description').textContent = cluster ? 'Measured peak compared with the reference median.'
    : 'Select a cluster on the timeline to see its measurements.';
  $('caption-context').hidden = true;
  if (!cluster) return;
  const caption = captions.find(cue => cue.start <= cluster.end && cue.end > cluster.start);
  if (caption) {
    $('caption-context').textContent = caption.speaker ? `${caption.speaker} · “${caption.words}”` : `“${caption.words}”`;
    $('caption-context').hidden = false;
  }
  for (const member of cluster.members) {
    const format = member.key === 'audio' ? n => `${Math.round(n)} dB` : n => n.toFixed(2);
    const item = document.createElement('li');
    const label = document.createElement('span');
    const value = document.createElement('strong');
    label.textContent = cueName[member.key];
    value.textContent = `${format(member.value)} vs ${format(member.baseline)}`;
    item.title = `Threshold ${format(member.threshold)} at ${timecode(member.time)}`;
    item.append(label, value);
    $('evidence').append(item);
  }
}

function renderPitch(audio) {
  const median = report?.stats?.pitch.median;
  const hz = audio?.pitch || null;
  const delta = hz && median ? Math.round((hz / median - 1) * 100) : null;
  const change = delta == null ? '—' : `${delta > 0 ? '+' : ''}${delta}%`;
  $('pitch-current').textContent = hz ? `${hz} Hz` : '—';
  $('pitch-delta').textContent = change;
  $('pitch-reference-name').textContent = reference ? 'SELECTED REFERENCE' : 'FULL CLIP REFERENCE';
  $('pitch-median').textContent = median ? `Median ${median} Hz · ${report.stats.pitch.samples} voiced samples`
    : 'Reference needs at least five pitch estimates.';
  $('pitch-baseline').textContent = median ? `${change} · ${median} Hz reference median` : '';
}

function renderNotes() {
  const list = $('note-list');
  list.replaceChildren();
  $('note-count').hidden = !notes.length;
  $('note-count').textContent = notes.length;
  if (!notes.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'Add a note at the playhead or over a review range.';
    list.append(empty);
  }
  for (const note of notes) {
    const item = document.createElement('div');
    item.className = 'note-item';
    item.innerHTML = `<div class="note-head"><button class="btn caption-btn note-seek"></button><button class="icon-btn note-remove" aria-label="Delete note" title="Delete note">${icon('trash-2')}</button></div><button class="note-text" title="Edit note"></button>`;
    const jump = item.querySelector('.note-seek');
    const edit = item.querySelector('.note-text');
    jump.textContent = note.end == null ? timecode(note.start) : rangeText(note);
    jump.onclick = () => {
      if (note.end != null) { reviewIn = note.start; reviewOut = note.end; updateRange(); }
      seek(note.start);
    };
    edit.textContent = note.text;
    edit.onclick = () => openNote(note);
    item.querySelector('.note-remove').onclick = () => {
      notes = notes.filter(existing => existing.id !== note.id);
      saveNotes();
    };
    list.append(item);
  }
  refreshIcons();
}

function loadNotes(key) {
  noteKey = 'cueframe:v2:notes:' + key;
  try {
    const saved = JSON.parse(localStorage.getItem(noteKey) ?? '[]');
    notes = Array.isArray(saved) ? saved.filter(note => typeof note?.text === 'string' && Number.isFinite(note.start)) : [];
  } catch { notes = []; }
  renderNotes();
}

function saveNotes() {
  notes.sort((a, b) => a.start - b.start);
  try { localStorage.setItem(noteKey, JSON.stringify(notes)); }
  catch { notice('Notes are available in this session. Browser storage is unavailable.'); }
  renderNotes();
}

function openNote(note) {
  if (!report) return;
  noteDraft = note ?? reviewRange() ?? { start: video.currentTime };
  $('note-heading').textContent = note ? 'Edit note' : 'Add note';
  $('note-time').textContent = noteDraft.end == null ? timecode(noteDraft.start) : rangeText(noteDraft);
  $('note-text').value = note?.text ?? '';
  $('note-dialog').showModal();
  $('note-text').focus();
}

function updateTransport() {
  const paused = video.paused;
  $('play').innerHTML = icon(paused ? 'play' : 'pause');
  $('play').setAttribute('aria-label', paused ? 'Play video' : 'Pause video');
  $('big-play').hidden = !paused;
  refreshIcons();
}

function renderCaptions() {
  const duration = video.duration;
  $('speech').replaceChildren();
  const enabled = captions.length > 0;
  for (const id of ['speech', 'speech-label', 'speech-metrics', 'clear-captions']) $(id).hidden = !enabled;
  if (!Number.isFinite(duration) || duration <= 0) return;
  for (const cue of captions) {
    if (cue.start >= duration) continue;
    const button = document.createElement('button');
    button.className = 'caption-chip';
    button.style.left = (cue.start / duration * 100) + '%';
    button.style.width = ((Math.min(cue.end, duration) - cue.start) / duration * 100) + '%';
    button.textContent = cue.words;
    button.title = cue.speaker ? `${cue.speaker}: ${cue.words}` : cue.words;
    button.onclick = () => seek(cue.start + 0.001);
    $('speech').append(button);
  }
}

function renderTimeline() {
  renderCaptions();
  updateRange();
  $('ruler').replaceChildren();
  $('film').replaceChildren();
  $('cluster-track').replaceChildren();
  $('cluster-list').replaceChildren();
  $('quiet-overlay').replaceChildren();
  $('cluster-count').textContent = report?.clusters.length ?? 0;
  if (!report) {
    for (const canvas of Object.values(tracks)) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    return;
  }
  const width = $('ruler').clientWidth;
  const divisions = Math.max(2, Math.min(10, Math.floor(width / 72)));
  const interval = Math.max(1, Math.ceil(report.duration / divisions));
  for (let t = 0; t < report.duration; t += interval) {
    const tick = document.createElement('span');
    tick.className = 'tick';
    tick.textContent = timecode(t, false);
    tick.style.left = (t / report.duration * 100) + '%';
    $('ruler').append(tick);
  }
  for (const [index, { src, time }] of report.thumbnails.entries()) {
    const img = document.createElement('img');
    img.alt = '';
    img.src = src;
    img.style.left = (time / report.duration * 100) + '%';
    const following = report.thumbnails[index + 1];
    img.style.width = (((following?.time ?? report.duration) - time) / report.duration * 100) + '%';
    $('film').append(img);
  }
  for (const interval of quietIntervals(report.audio, report.duration)) {
    const shade = document.createElement('span');
    placeSpan(shade, interval);
    $('quiet-overlay').append(shade);
  }
  for (const [index, cluster] of report.clusters.entries()) {
    const title = cluster.members.map(member => cueName[member.key]).join(' · ');
    const marker = document.createElement('button');
    marker.className = 'cluster-marker';
    marker.style.left = (cluster.start / report.duration * 100) + '%';
    marker.style.width = ((cluster.end - cluster.start) / report.duration * 100) + '%';
    marker.title = title;
    marker.setAttribute('aria-label', `Seek to cluster ${index + 1} at ${timecode(cluster.start)}. ${title}`);
    marker.addEventListener('click', () => selectCluster(cluster));
    $('cluster-track').append(marker);

    const row = document.createElement('button');
    row.className = 'cluster-row';
    row.innerHTML = `<span class="cluster-icon">${icon('focus')}</span><span class="cluster-description"><b>${timecode(cluster.start)}</b><span></span></span><span class="row-arrow">${icon('chevron-right')}</span>`;
    row.querySelector('.cluster-description span').textContent = title;
    row.addEventListener('click', () => selectCluster(cluster));
    $('cluster-list').append(row);
  }
  if (!report.clusters.length) $('cluster-list').innerHTML = '<p class="empty">No overlapping cue peaks were detected.</p>';
  drawTracks(tracks, report);
  refreshIcons();
}

function drawReadout(t, frame, audio) {
  const index = report?.clusters.findIndex(c => t >= c.start - 0.02 && t <= c.end + 0.02) ?? -1;
  if (lastCluster !== index) {
    const cluster = report?.clusters[index];
    activeCluster = cluster ?? null;
    $('inspect-active').disabled = !cluster;
    $('feature-number').textContent = cluster ? String(cluster.members.length).padStart(2,'0') : '—';
    $('feature-label').textContent = cluster ? 'Cues aligned' : 'No active cluster';
    $('feature-time').textContent = cluster ? `${timecode(cluster.start)} – ${timecode(cluster.end)}` : isLoading ? 'Analyzing video' : 'Select a cluster to review';
    $('segments').innerHTML = Array.from({ length: cues.length + 1 }, (_, i) => `<span class="${i < (cluster?.members.length ?? 0) ? 'on' : ''}"></span>`).join('');
    for (const [i, row] of Array.from($('cluster-list').children).entries()) row.classList.toggle('active', i === index);
    for (const [i, marker] of Array.from($('cluster-track').children).entries()) marker.classList.toggle('active', i === index);
    const row = $('cluster-list').children[index];
    const list = $('cluster-list');
    if (row && !hovered) {
      const offset = row.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
      if (offset < list.scrollTop || offset + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = offset;
    }
    lastCluster = index;
  }
  const counter = Math.floor(t * 12);
  if (lastSpark === counter) return;
  lastSpark = counter;
  const ratio = report ? Math.min(1, t / report.duration) : 0;
  const stride = Math.max(1, Math.floor((report?.faces.length ?? 0) / 120));
  for (const cue of cues) {
    const value = frame?.[cue.key];
    $(`metric-${cue.key}`).textContent = value == null ? '—' : value.toFixed(2);
    spark($(`spark-${cue.key}`), report?.faces.filter((_, i) => i % stride === 0).map(f => f[cue.key]) ?? [], cue.color, 1, ratio);
  }
  $('metric-level').textContent = audio ? `${audio.db} dB` : '—';
  $('metric-pitch').textContent = audio?.pitch ? `${audio.pitch} Hz` : '—';
  $('quiet').textContent = audio ? `${audio.quiet.toFixed(2)} s` : '—';
  renderPitch(audio);
  const audioSamples = report?.audio?.samples ?? [];
  const audioStride = Math.max(1, Math.floor(audioSamples.length / 140));
  const chartAudio = audioSamples.filter((_, i) => i % audioStride === 0);
  spark($('spark-level'), chartAudio.map(s => s.db + 80), '#75bff2', 80, ratio);
  spark($('spark-pitch'), chartAudio.map(s => s.pitch || null), '#8badfa', 420, ratio);
}

function paint() {
  const t = video.currentTime || 0;
  const duration = Number.isFinite(video.duration) ? video.duration : (report?.duration ?? 0);
  const ratio = duration ? Math.min(1, t / duration) : 0;
  const center = report ? Math.min(report.faces.length - 1, Math.round(t / report.step)) : -1;
  const face = report ? visibleFace(report.faces, t, report.step) : null;
  const frame = face?.frame;
  const mesh = face?.mesh;
  const others = (framesWithFaces.get(center) ?? []).filter(({ id }) => id !== selectedFace?.id);
  const audio = report?.audio?.samples[Math.min(report.audio.samples.length - 1, Math.floor(t / report.audio.step))];
  const spoken = captions.findLast(cue => cue.start <= t && cue.end > t);
  const gap = answerGap(captions, t);
  $('caption').hidden = !spoken;
  $('caption').textContent = spoken?.words ?? '';
  $('focus-caption').hidden = !spoken;
  $('focus-caption').textContent = spoken?.words ?? '';
  $('answer-gap').textContent = gap == null ? '—' : `${gap.toFixed(2)} s`;
  $('fillers').textContent = spoken ? String(spoken.fillers.length) : '—';
  const formatted = timecode(t);
  $('current').textContent = $('video-time').textContent = formatted;
  $('duration').textContent = timecode(duration);
  $('scrub').value = Math.round(ratio * 1000);
  $('scrub').style.setProperty('--position', (ratio * 100) + '%');
  $('playhead').style.left = (ratio * 100) + '%';
  drawSource(sourceOverlay, video, meshOn ? mesh : null, selectedFace?.id, meshOn ? others : [], face?.estimated);
  drawCrop(cropOverlay, video, mesh, meshOn);
  $('crop-empty').hidden = isLoading || !!mesh;
  $('tracking').querySelector('span').textContent = face?.estimated ? 'Interpolated preview'
    : mesh ? `${mesh.length / 2} landmarks` : isLoading ? 'Analysis in progress' : 'Tracking gap';
  $('tracking').classList.toggle('no-face', !mesh || !!face?.estimated);
  drawReadout(t, frame, audio);
}

function drawWhilePlaying() {
  playbackFrame = null;
  keepInLoop();
  paint();
  if (!video.paused) schedulePlaybackFrame();
}

function schedulePlaybackFrame() {
  if (playbackFrame != null) return;
  playbackFrame = typeof video.requestVideoFrameCallback === 'function'
    ? video.requestVideoFrameCallback(drawWhilePlaying) : requestAnimationFrame(drawWhilePlaying);
}

function refreshReview() {
  const time = selectedCluster?.start ?? video.currentTime;
  Object.assign(report, analyzeReview(report, reference, sensitivity, includeAudio));
  selectedCluster = report.clusters.find(cluster => time >= cluster.start - 0.02 && time <= cluster.end + 0.02) ?? null;
  $('baseline-name').textContent = reference ? 'Range baseline' : 'Full clip';
  $('baseline-name').title = reference ? rangeText(reference) : 'Full clip baseline';
  lastCluster = -2;
  lastSpark = -1;
  renderTimeline();
  renderObservation();
  paint();
}

function setFace(track, refresh = true) {
  selectedFace = track ?? null;
  if (report.faceTracks) {
    report.faces = subjectFrames(track, report.frameCount, report.step);
    report.coverage = track?.coverage ?? 0;
  }
  $('coverage').textContent = `${Math.round(report.coverage * 100)}% TRACKED`;
  $('coverage').title = 'Share of sampled frames with usable measurements for this face';
  if (track) $('subject').value = String(track.id);
  if (refresh) {
    reference = null;
    selectedCluster = null;
    video.pause();
    looping = false;
    refreshReview();
    if (track && !report.faces[Math.min(report.faces.length - 1, Math.round(video.currentTime / report.step))]?.mesh) {
      seek(track.start);
    }
  }
}

function installReport(next, demo = false) {
  report = next;
  const tracks = next.faceTracks ?? [];
  $('subject').replaceChildren();
  framesWithFaces.clear();
  for (const track of tracks) {
    const option = document.createElement('option');
    option.value = track.id;
    option.textContent = `Face ${track.id} · ${timecode(track.start, false)}–${timecode(Math.min(next.duration, track.end), false)}`;
    $('subject').append(option);
    for (const frame of track.frames) {
      if (!framesWithFaces.has(frame.index)) framesWithFaces.set(frame.index, []);
      framesWithFaces.get(frame.index).push({ id: track.id, mesh: frame.mesh });
    }
  }
  $('subject').hidden = tracks.length < 2;
  setFace(tracks[0], false);
  isLoading = false;
  $('export').disabled = false;
  for (const id of ['cluster-settings', 'mark-in', 'mark-out', 'add-note']) $(id).disabled = false;
  $('session-label').textContent = demo ? 'SAMPLE SESSION' : 'ANALYZED';
  $('session-label').classList.remove('working');
  $('resolution').textContent = `${next.width} × ${next.height}`;
  $('file-meta').textContent = `${sourceName}  ·  ${timecode(next.duration)}`;
  refreshReview();
  if (demo && next.clusters.length) selectCluster(next.clusters.find(cluster => cluster.start > next.duration * 0.3) ?? next.clusters[0]);
  else if (selectedFace?.start) seek(selectedFace.start);
}

async function load(source, file) {
  job?.abort();
  const controller = new AbortController();
  job = controller;
  video.pause();
  if (localUrl && source !== localUrl) URL.revokeObjectURL(localUrl);
  localUrl = file ? source : null;
  currentIsDemo = !file;
  sourceName = file?.name ?? 'interview.mp4';
  $('title').textContent = file ? sourceName.replace(/\.[^.]*$/, '').replace(/[_-]/g, ' ') : 'Interview sample';
  $('file-meta').textContent = sourceName;
  $('demo').classList.toggle('hidden', !file);
  $('export').disabled = true;
  for (const id of ['cluster-settings', 'mark-in', 'mark-out', 'add-note']) $(id).disabled = true;
  $('coverage').textContent = '';
  $('subject').hidden = true;
  $('subject').replaceChildren();
  selectedFace = null;
  framesWithFaces.clear();
  $('resolution').textContent = '—';
  $('session-label').textContent = 'LOADING…';
  $('session-label').classList.add('working');
  notice('');
  report = null;
  captions = [];
  reviewIn = reviewOut = reference = selectedCluster = activeCluster = null;
  looping = false;
  sensitivity = 'balanced';
  includeAudio = true;
  $('monitor').classList.remove('focus-mode');
  $('exit-focus').hidden = true;
  loadNotes(file ? JSON.stringify([file.name, file.size, file.lastModified]) : 'sample-v2');
  setInspectorReview(false);
  renderObservation();
  isLoading = true;
  lastCluster = -2;
  lastSpark = -1;
  renderTimeline();
  video.src = source;
  try {
    let next;
    if (file) {
      next = await scanVideo(source, file.arrayBuffer(), (fraction) => {
        if (!controller.signal.aborted) $('session-label').textContent = `ANALYZING ${Math.floor(fraction * 100)}%`;
      }, controller.signal);
    } else {
      const response = await fetch(demoReport, { signal: controller.signal });
      if (!response.ok) throw new Error('The sample analysis could not be loaded.');
      next = await response.json();
    }
    if (controller.signal.aborted) return;
    if (video.readyState < 2) await new Promise((resolve, reject) => {
      video.addEventListener('loadeddata', resolve, { once: true, signal: controller.signal });
      video.addEventListener('error', () => reject(new Error('This video format is unavailable in this browser.')), { once: true, signal: controller.signal });
      controller.signal.addEventListener('abort', resolve, { once: true });
    });
    if (controller.signal.aborted) return;
    installReport(next, !file);
    if (file) notice(next.coverage ? 'Analysis complete' : 'Analysis complete. No face landmarks were detected.');
  } catch (error) {
    if (controller.signal.aborted) return;
    isLoading = false;
    lastCluster = -2;
    $('session-label').textContent = 'ANALYSIS UNAVAILABLE';
    $('session-label').classList.remove('working');
    notice(error.message, true);
    paint();
  }
}

function showHelp() { $('about').showModal(); }
$('help').onclick = $('cluster-info').onclick = showHelp;
$('close-help').onclick = () => $('about').close();
$('about').addEventListener('click', e => { if (e.target === $('about')) $('about').close(); });
for (const button of document.querySelectorAll('.cancel-dialog')) button.onclick = () => button.closest('dialog').close();
$('show-signals').onclick = () => setInspectorReview(false);
$('subject').onchange = () => {
  const track = report?.faceTracks.find(face => String(face.id) === $('subject').value);
  if (track && track !== selectedFace) setFace(track);
};
$('show-review').onclick = () => {
  if (activeCluster) selectedCluster = activeCluster;
  setInspectorReview(true);
};
$('inspect-active').onclick = () => closeup(activeCluster);
$('inspect-selected').onclick = () => closeup(selectedCluster);
$('exit-focus').onclick = () => {
  $('monitor').classList.remove('focus-mode');
  $('exit-focus').hidden = true;
  looping = false;
  updateRange();
};
$('cluster-settings').disabled = true;
$('cluster-settings').onclick = () => {
  $('sensitivity').value = sensitivity;
  $('audio-peaks').checked = includeAudio;
  const range = reviewRange();
  $('reference').querySelector('[value="saved"]').hidden = !reference;
  $('reference').querySelector('[value="range"]').disabled = !range;
  $('reference').value = reference ? 'saved' : 'full';
  $('reference-detail').textContent = reference ? `Current reference ${rangeText(reference)}`
    : range ? `Review range ${rangeText(range)}` : 'Mark a range to enable a custom reference.';
  $('settings').showModal();
};
$('settings-form').onsubmit = (event) => {
  event.preventDefault();
  const choice = $('reference').value;
  const next = choice === 'saved' ? reference : choice === 'range' ? reviewRange() : null;
  if (choice === 'range' && (!next || report.faces.filter(frame => frame.mesh && frame.time >= next.start && frame.time <= next.end).length < 6)) {
    $('reference-detail').textContent = 'Choose a longer reference range with at least six tracked samples.';
    return;
  }
  reference = next;
  sensitivity = $('sensitivity').value;
  includeAudio = $('audio-peaks').checked;
  $('settings').close();
  refreshReview();
};
$('mark-in').onclick = () => markRange('in');
$('mark-out').onclick = () => markRange('out');
$('clear-range').onclick = () => { reviewIn = reviewOut = null; updateRange(); };
$('loop').onclick = () => {
  looping = !looping;
  updateRange();
  if (looping) startPlayback();
};
$('add-note').onclick = () => openNote();
$('note-form').onsubmit = (event) => {
  event.preventDefault();
  const value = $('note-text').value.trim();
  if (!value) return;
  const note = { ...noteDraft, text: value, id: noteDraft.id ?? crypto.randomUUID() };
  notes = notes.filter(existing => existing.id !== note.id).concat(note);
  saveNotes();
  $('note-dialog').close();
  setInspectorReview(true);
};
$('open').onclick = () => $('file').click();
$('file').onchange = (e) => {
  const file = e.target.files[0];
  if (file) load(URL.createObjectURL(file), file);
  e.target.value = '';
};
$('demo').onclick = () => load(demoSource);
$('add-captions').onclick = () => $('caption-file').click();
$('caption-file').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const activeJob = job;
  try {
    const parsed = parseTranscript(await file.text());
    if (activeJob !== job) return;
    if (!parsed.length) return notice('No timed captions found. Choose a VTT or SRT file.');
    captions = parsed;
    renderCaptions();
    renderObservation();
    paint();
    notice(`Loaded ${parsed.length} timed captions`);
  } catch {
    notice('The caption file could not be read.');
  }
};
$('clear-captions').onclick = () => {
  captions = [];
  renderCaptions();
  renderObservation();
  paint();
};
$('play').onclick = $('big-play').onclick = (e) => { e.stopPropagation(); playback(); };
$('source-frame').onclick = playback;
$('scrub').oninput = (e) => seek(Number(e.target.value) / 1000 * video.duration);
$('speed').onchange = (e) => { video.playbackRate = Number(e.target.value); };
$('mesh').onclick = () => {
  meshOn = !meshOn;
  $('mesh').setAttribute('aria-pressed', String(meshOn));
  paint();
};
$('mute').onclick = () => {
  video.muted = !video.muted;
  $('mute').innerHTML = icon(video.muted ? 'volume-x' : 'volume-2');
  $('mute').title = video.muted ? 'Unmute' : 'Mute';
  $('mute').setAttribute('aria-label', $('mute').title);
  refreshIcons();
};
$('full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await $('monitor').requestFullscreen();
  } catch { notice('Fullscreen is unavailable in this window.'); }
};
$('previous').onclick = () => {
  const cluster = report?.clusters.findLast(c => c.start < video.currentTime - 0.15);
  if (cluster) selectCluster(cluster);
  else seek(0);
};
$('next').onclick = () => {
  const cluster = report?.clusters.find(c => c.start > video.currentTime + 0.15);
  if (cluster) selectCluster(cluster);
  else seek(video.duration);
};
$('cluster-list').onpointerenter = () => { hovered = true; };
$('cluster-list').onpointerleave = () => { hovered = false; };

function timelineTime(e) {
  const box = $('time-overlay').getBoundingClientRect();
  return Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * video.duration;
}

$('timeline-grid').addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.track') || e.target.closest('button') || e.button !== 0) return;
  $('timeline-grid').setPointerCapture(e.pointerId);
  const time = timelineTime(e);
  if (e.shiftKey && report) {
    video.pause();
    looping = false;
    rangeAnchor = time;
    reviewIn = time;
    reviewOut = null;
    updateRange();
  }
  seek(time);
});
$('timeline-grid').addEventListener('pointermove', e => {
  if (!$('timeline-grid').hasPointerCapture(e.pointerId)) return;
  const time = timelineTime(e);
  if (rangeAnchor != null) {
    reviewIn = Math.min(time, rangeAnchor);
    reviewOut = Math.max(time, rangeAnchor);
    updateRange();
  }
  seek(time);
});
$('timeline-grid').addEventListener('lostpointercapture', () => { rangeAnchor = null; });

$('export').onclick = () => {
  if (!report) return;
  const summary = {
    schemaVersion: 2, source: sourceName, durationSeconds: report.duration, sampleIntervalSeconds: report.step, faceTrackingCoverage: report.coverage,
    faceTrack: selectedFace ? { id: selectedFace.id, startSeconds: selectedFace.start, endSeconds: Math.min(report.duration, selectedFace.end) } : null,
    methodology: 'Clusters identify overlapping observable cue peaks for review. Body language alone cannot establish deception.',
    settings: { sensitivity, includeAudio, reference, statistics: report.stats },
    notes,
    quietIntervals: quietIntervals(report.audio, report.duration),
    clusters: report.clusters.map(c => ({
      startSeconds: c.start, endSeconds: c.end,
      cues: c.members.map(m => ({ label: cueName[m.key], timeSeconds: m.time, normalizedMagnitude: m.strength,
        measuredValue: m.value, referenceMedian: m.baseline, detectionThreshold: m.threshold, unit: m.key === 'audio' ? 'dBFS' : 'normalized' })),
    })),
    captions: captions.length ? captions.map(cue => ({ ...cue, estimatedAnswerGapSeconds: answerGap(captions, cue.start) })) : undefined,
    faceSignals: report.faces.map(({ mesh, orientation, ...values }) => values),
    audioSignals: report.audio ? {
      sampleIntervalSeconds: report.audio.step,
      samples: report.audio.samples.map(({ bins, max, ...values }) => values),
    } : null,
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(summary, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = sourceName.replace(/\.[^.]+$/, '') + '-cueframe.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  notice('Analysis report exported');
};

video.addEventListener('loadeddata', () => { video.playbackRate = Number($('speed').value); renderCaptions(); paint(); });
video.addEventListener('seeked', paint);
video.addEventListener('pause', () => { updateTransport(); paint(); });
video.addEventListener('play', () => { updateTransport(); schedulePlaybackFrame(); });
video.addEventListener('ended', () => {
  if (looping) { seek(reviewIn); startPlayback(); }
});
video.addEventListener('error', () => { if (currentIsDemo) notice('The sample video could not be played.', true); });
document.addEventListener('keydown', (e) => {
  if (e.target.closest('button, input, select, textarea, a') || document.querySelector('dialog[open]')) return;
  if (e.code === 'Space') { e.preventDefault(); playback(); }
  if (e.code === 'ArrowLeft') seek(video.currentTime - 1);
  if (e.code === 'ArrowRight') seek(video.currentTime + 1);
  if (e.code === 'KeyI') markRange('in');
  if (e.code === 'KeyO') markRange('out');
});
let resize;
new ResizeObserver(() => {
  clearTimeout(resize);
  resize = setTimeout(() => { renderTimeline(); lastSpark = -1; lastCluster = -2; paint(); }, 80);
}).observe($('timeline-grid'));
new ResizeObserver(paint).observe($('monitor'));
load(demoSource);
