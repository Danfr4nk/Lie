export function reviewToolbar(icon) {
  return `<div class="review-toolbar" aria-label="Review range controls">
    <span class="range-time" id="range-time">Review range</span>
    <button id="mark-in" class="btn caption-btn" title="Set range start (I)" disabled>Set in</button>
    <button id="mark-out" class="btn caption-btn" title="Set range end (O)" disabled>Set out</button>
    <button id="loop" class="btn caption-btn" aria-pressed="false" disabled>${icon('repeat-2')} Loop</button>
    <button id="clear-range" class="icon-btn" aria-label="Clear review range" title="Clear review range" hidden>${icon('x')}</button>
    <button id="add-note" class="btn caption-btn note-action" disabled>${icon('bookmark')} Add note</button>
  </div>`;
}

export function reviewPanel(icon) {
  return `<div class="review-panel" id="review-panel" hidden>
    <div class="section-title"><h3>Observation</h3><span id="observation-time">—</span></div>
    <div class="observation-card">
      <h3 id="observation-title">Choose a cluster</h3>
      <p id="observation-description">Select a cluster on the timeline to see which cues crossed their thresholds.</p>
      <ul class="evidence" id="evidence"></ul>
      <p id="caption-context" class="caption-context" hidden></p>
      <button id="inspect-selected" class="btn caption-btn" disabled>${icon('focus')} Replay close-up</button>
    </div>
    <div class="pitch-card">
      <div class="section-title"><h3>Voice pitch</h3><span id="pitch-reference-name">FULL CLIP REFERENCE</span></div>
      <div class="pitch-comparison"><strong id="pitch-current">—</strong><strong id="pitch-delta">—</strong></div>
      <p id="pitch-median"></p>
    </div>
    <div class="section-title"><h3>Timestamped notes</h3><span>ON THIS DEVICE</span></div>
    <div id="note-list" class="note-list"></div>
  </div>`;
}

export function reviewDialogs(icon) {
  return `<dialog id="settings">
    <form id="settings-form">
      <div class="dialog-head"><div class="head-label">${icon('settings-2')}<h2>Cluster settings</h2></div><button type="button" class="icon-btn cancel-dialog" aria-label="Close">${icon('x')}</button></div>
      <div class="dialog-content">
        <label class="setting-row">Sensitivity<select id="sensitivity"><option value="broad">Broad</option><option value="balanced">Balanced</option><option value="focused">Focused</option></select></label>
        <label class="setting-row">Include audio peaks<input id="audio-peaks" type="checkbox" checked /></label>
        <label class="setting-row">Reference<select id="reference"><option value="full">Full clip</option><option value="range">Review range</option><option value="saved" hidden>Current baseline</option></select></label>
        <p id="reference-detail"></p>
        <p>Choose a reference with the same speaker and camera setup. Set in and out points or Shift-drag on the timeline to mark a range.</p>
        <div class="dialog-actions"><button class="btn primary" type="submit">Apply settings</button></div>
      </div>
    </form>
  </dialog>
  <dialog id="note-dialog">
    <form id="note-form">
      <div class="dialog-head"><div class="head-label">${icon('bookmark')}<h2 id="note-heading">Add note</h2></div><button type="button" class="icon-btn cancel-dialog" aria-label="Close">${icon('x')}</button></div>
      <div class="dialog-content">
        <p id="note-time"></p>
        <label for="note-text">Observation</label>
        <textarea id="note-text" rows="4" maxlength="1200" required placeholder="What did you observe at this moment?"></textarea>
        <div class="dialog-actions"><button class="btn primary" type="submit">Save note</button></div>
      </div>
    </form>
  </dialog>`;
}
