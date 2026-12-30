import {
  ALL_TARGETS,
  BANKS,
  MPC_BOTTOM_LEFT_ORDER,
  PERFORM_FX,
  TARGET_BY_ID,
  midiNoteToName,
} from './koala-schema.js';
import {
  detectConflicts,
  formatMidiBadge,
  formatMidiSummary,
  generateKoalaLua,
} from './lua-generator.js';
import { MidiEngine } from './midi-engine.js';
import { PRESETS, clonePresetState } from './presets.js';

const STORAGE_KEY = 'koala_lua_mapper_v1';

// Application State
let state = loadInitialState();
let activeSection = 'sample'; // 'sample' | 'sequence' | 'perform' | 'nav'
let activeBank = 0; // 0..3 when padMode === 'fixed64'
let selectedTargetId = state.padMode === 'activeBank' ? 'activePad:12' : 'pad:0';
let activeInspectorTab = 'map'; // 'map' | 'list' | 'config' | 'lua'
let midiLearnArmed = false;
let autoLearnOnClick = false;
let autoAdvancePads = true;
let connectedPorts = [];
let toastTimer = null;
let flashTimers = new Map();

// DOM Elements
const $ = (id) => document.getElementById(id);

const els = {
  presetSelect: $('preset-select'),
  btnConnectMidi: $('btn-connect-midi'),
  midiLed: $('midi-led'),
  midiConnectLabel: $('midi-connect-label'),
  midiPortSelect: $('midi-port-select'),
  midiMonitor: $('midi-monitor'),
  midiLastMsg: $('midi-last-msg'),
  btnImportJson: $('btn-import-json'),
  fileImportJson: $('file-import-json'),
  btnExportJson: $('btn-export-json'),
  btnInstallGuide: $('btn-install-guide'),
  btnDownloadLua: $('btn-download-lua'),
  btnDownloadLuaInline: $('btn-download-lua-inline'),
  btnCopyLua: $('btn-copy-lua'),
  toggleAutoLearn: $('toggle-auto-learn'),
  surfaceCountBadge: $('surface-count-badge'),
  koalaSurface: $('koala-surface'),
  tabMappingsCount: $('tab-mappings-count'),
  conflictBanner: $('conflict-banner'),
  // Inspector Map tab
  targetCategoryTag: $('target-category-tag'),
  targetTitle: $('target-title'),
  targetDescription: $('target-description'),
  targetAddressRow: $('target-address-row'),
  targetAddressCode: $('target-address-code'),
  btnClearMapping: $('btn-clear-mapping'),
  learnCard: $('learn-card'),
  btnMidiLearn: $('btn-midi-learn'),
  btnMidiLearnText: $('btn-midi-learn-text'),
  toggleAutoAdvance: $('toggle-auto-advance'),
  learnHint: $('learn-hint'),
  mappingForm: $('mapping-form'),
  inputMidiType: $('input-midi-type'),
  inputMidiChannel: $('input-midi-channel'),
  labelMidiNumber: $('label-midi-number'),
  inputMidiNumber: $('input-midi-number'),
  midiNoteNameBadge: $('midi-note-name-badge'),
  fieldBehavior: $('field-behavior'),
  inputBehavior: $('input-behavior'),
  fieldPunchValue: $('field-punch-value'),
  inputPunchValue: $('input-punch-value'),
  punchValueReadout: $('punch-value-readout'),
  fieldEncoderMode: $('field-encoder-mode'),
  inputEncoderMode: $('input-encoder-mode'),
  btnTestMidi: $('btn-test-midi'),
  btnOpenLuaTab: $('btn-open-lua-tab'),
  miniLuaPreview: $('mini-lua-preview'),
  // Mappings List tab
  mappingsFilter: $('mappings-filter'),
  btnClearAllMappings: $('btn-clear-all-mappings'),
  mappingsTableContainer: $('mappings-table-container'),
  // Controller Config tab
  cfgName: $('cfg-name'),
  cfgFilename: $('cfg-filename'),
  cfgMatch: $('cfg-match'),
  btnUseConnectedPort: $('btn-use-connected-port'),
  cfgApiVersion: $('cfg-api-version'),
  cfgPadChannel: $('cfg-pad-channel'),
  cfgPortFilter: $('cfg-port-filter'),
  cfgExclude: $('cfg-exclude'),
  cfgAlsoListen: $('cfg-also-listen'),
  cfgOutPort: $('cfg-out-port'),
  cfgOwnMappedCCs: $('cfg-own-mapped-ccs'),
  cfgSwallowButtonNotes: $('cfg-swallow-button-notes'),
  cfgLedEnabled: $('cfg-led-enabled'),
  ledSettingsGrid: $('led-settings-grid'),
  cfgLedChannel: $('cfg-led-channel'),
  cfgLedEmpty: $('cfg-led-empty'),
  cfgLedLoaded: $('cfg-led-loaded'),
  cfgLedPlaying: $('cfg-led-playing'),
  // Lua Output tab
  luaFilenamePill: $('lua-filename-pill'),
  luaCodeOutput: $('lua-code-output'),
  // Modal & Toast
  installDialog: $('install-dialog'),
  btnCloseDialog: $('btn-close-dialog'),
  toast: $('toast'),
};

function loadInitialState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.mappings) {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return clonePresetState('beatmaker-16');
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2600);
}

function sanitizeSlug(str) {
  const cleaned = String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'koala-controller';
}

function getActiveMappingsEntries() {
  return Object.entries(state.mappings).filter(([targetId, mapping]) => {
    if (!mapping) return false;
    const t = TARGET_BY_ID[targetId];
    if (!t) return false;
    if (state.padMode === 'activeBank' && t.kind === 'pad') return false;
    if (state.padMode === 'fixed64' && t.kind === 'activePad') return false;
    return true;
  });
}

// ---------------------------------------------------------------------------
// MIDI Engine
// ---------------------------------------------------------------------------
const midiEngine = new MidiEngine({
  onMessage: handleIncomingMidi,
  onPortsChanged: (ports) => {
    connectedPorts = ports;
    const prev = els.midiPortSelect.value;
    els.midiPortSelect.innerHTML = '<option value="all">All MIDI Inputs</option>';
    for (const p of ports) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      els.midiPortSelect.appendChild(opt);
    }
    els.midiPortSelect.disabled = ports.length === 0;
    if (ports.some((p) => p.id === prev)) {
      els.midiPortSelect.value = prev;
    }
    els.btnUseConnectedPort.hidden = ports.length === 0;
  },
  onStatusChanged: ({ state: status, message }) => {
    els.midiLed.className = 'status-led';
    if (status === 'connected') {
      els.midiLed.classList.add('is-connected');
      els.midiConnectLabel.textContent = 'MIDI Ready';
    } else if (status === 'waiting') {
      els.midiLed.classList.add('is-waiting');
      els.midiConnectLabel.textContent = 'MIDI Ready';
    } else {
      els.midiLed.classList.add('is-error');
      els.midiConnectLabel.textContent = 'Connect MIDI';
    }
    els.midiLastMsg.textContent = message;
  },
});

function handleIncomingMidi(msg) {
  // Update live monitor display
  els.midiLastMsg.textContent = `${msg.label} · Ch ${msg.channel}`;
  els.midiMonitor.classList.add('is-flash');
  setTimeout(() => els.midiMonitor.classList.remove('is-flash'), 140);

  // If MIDI Learn is armed, capture press/CC/PC messages
  if (midiLearnArmed && selectedTargetId) {
    // Ignore Note Off or CC=0 release events when learning
    if (msg.midiType === 'note' && !msg.isPress) return;
    if (msg.midiType === 'cc' && msg.value === 0) return;

    const target = TARGET_BY_ID[selectedTargetId];
    if (!target) return;

    const existing = state.mappings[selectedTargetId];
    let behavior = existing?.behavior || target.defaultBehavior;
    // Pick smart behavior if switching between CC and Note on Perform FX
    if (target.kind === 'performFx') {
      behavior = msg.midiType === 'cc' ? 'performSlider' : 'performTouch';
    }

    const newMapping = {
      midiType: msg.midiType,
      number: msg.number,
      channel: 'any',
      behavior,
      ...(target.kind === 'performFx'
        ? { punchValue: existing?.punchValue ?? target.defaultPunchValue ?? 0.7 }
        : {}),
      ...(target.kind === 'continuous' && behavior === 'relativeEncoder'
        ? { encoderMode: existing?.encoderMode || 'binaryOffset' }
        : {}),
    };

    state.mappings[selectedTargetId] = newMapping;
    saveState();

    // Auto-populate match pattern if still default and from real MIDI hardware
    if (!msg.simulated && msg.portName && state.matchPatterns.length === 1 && state.matchPatterns[0] === 'My Controller') {
      state.matchPatterns = [msg.portName];
      syncConfigInputsFromState();
    }

    flashControl(selectedTargetId);
    showToast(`Mapped ${target.label} → ${formatMidiSummary(newMapping)}`);

    // Auto-advance to next pad slot if enabled and mapping pads
    if (autoAdvancePads && (target.kind === 'pad' || target.kind === 'activePad')) {
      const nextId = findNextPadTarget(selectedTargetId);
      if (nextId) {
        selectedTargetId = nextId;
        midiLearnArmed = true;
      } else {
        midiLearnArmed = false;
      }
    } else {
      midiLearnArmed = false;
    }

    renderAll();
    return;
  }

  // Otherwise, highlight every mapped Koala control that matches this incoming MIDI message
  if (msg.midiType === 'note' && !msg.isPress) return;
  for (const [targetId, m] of getActiveMappingsEntries()) {
    if (m.midiType !== msg.midiType || Number(m.number) !== Number(msg.number)) continue;
    if (m.channel && m.channel !== 'any' && Number(m.channel) !== Number(msg.channel)) continue;
    flashControl(targetId);
  }
}

function findNextPadTarget(currentId) {
  const t = TARGET_BY_ID[currentId];
  if (!t) return null;
  if (t.kind === 'activePad') {
    // Advance in MPC bottom-left order if currently in MPC order, or sequential slot order
    const mpcIdx = MPC_BOTTOM_LEFT_ORDER.indexOf(t.localSlot);
    if (mpcIdx >= 0 && mpcIdx < 15) {
      return `activePad:${MPC_BOTTOM_LEFT_ORDER[mpcIdx + 1]}`;
    }
    return null;
  }
  if (t.kind === 'pad') {
    const bankStart = t.bankIndex * 16;
    const localIdx = t.padIndex - bankStart;
    if (localIdx < 15) return `pad:${t.padIndex + 1}`;
  }
  return null;
}

function flashControl(targetId) {
  const el = els.koalaSurface.querySelector(`[data-target-id="${CSS.escape(targetId)}"]`);
  if (!el) return;
  el.classList.add('is-triggered');
  clearTimeout(flashTimers.get(targetId));
  flashTimers.set(
    targetId,
    setTimeout(() => {
      el.classList.remove('is-triggered');
    }, 220),
  );
}

// ---------------------------------------------------------------------------
// Surface Rendering
// ---------------------------------------------------------------------------
function getConflictTargetSet() {
  const conflicts = detectConflicts(state.mappings, state.padMode);
  const set = new Set();
  for (const c of conflicts) {
    for (const id of c.targets) set.add(id);
  }
  return { conflicts, set };
}

function renderSurface() {
  const { set: conflictSet } = getConflictTargetSet();
  els.koalaSurface.innerHTML = '';

  if (activeSection === 'sample') {
    renderSampleSection(conflictSet);
  } else if (activeSection === 'sequence') {
    renderSequenceSection(conflictSet);
  } else if (activeSection === 'perform') {
    renderPerformSection(conflictSet);
  } else {
    renderNavSection(conflictSet);
  }
}

function makePadButton(target, accentColor, conflictSet) {
  const mapping = state.mappings[target.id];
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'koala-pad';
  btn.dataset.targetId = target.id;
  btn.style.setProperty('--led-color', accentColor);
  if (mapping) btn.classList.add('is-mapped');
  if (selectedTargetId === target.id) btn.classList.add('is-selected');
  if (midiLearnArmed && selectedTargetId === target.id) btn.classList.add('is-learning');
  if (conflictSet.has(target.id)) btn.classList.add('has-conflict');

  const subText = target.kind === 'activePad' ? `Slot ${target.localSlot + 1}` : `Idx ${target.padIndex}`;
  btn.innerHTML = `
    <div class="pad-top">
      <span class="pad-label">${target.shortLabel}</span>
      <span class="pad-led" aria-hidden="true"></span>
    </div>
    <span class="pad-index-sub">${subText}</span>
    <span class="pad-midi-badge">${mapping ? formatMidiBadge(mapping) : 'Unmapped'}</span>
  `;
  btn.addEventListener('click', () => selectTarget(target.id));
  return btn;
}

function makeHardwareButton(target, conflictSet, ledColor = '#e3a73b') {
  const mapping = state.mappings[target.id];
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'hw-btn';
  btn.dataset.targetId = target.id;
  btn.style.setProperty('--led-color', ledColor);
  if (mapping) btn.classList.add('is-mapped');
  if (selectedTargetId === target.id) btn.classList.add('is-selected');
  if (midiLearnArmed && selectedTargetId === target.id) btn.classList.add('is-learning');
  if (conflictSet.has(target.id)) btn.classList.add('has-conflict');

  btn.innerHTML = `
    <div class="hw-btn-top">
      <span class="hw-btn-label">${target.shortLabel}</span>
      <span class="btn-led" aria-hidden="true"></span>
    </div>
    <span class="hw-btn-badge">${mapping ? formatMidiBadge(mapping) : 'Unmapped'}</span>
  `;
  btn.addEventListener('click', () => selectTarget(target.id));
  return btn;
}

function makeKnobTile(target, conflictSet) {
  const mapping = state.mappings[target.id];
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'knob-tile';
  btn.dataset.targetId = target.id;
  btn.style.setProperty('--led-color', '#468bc4');
  if (mapping) btn.classList.add('is-mapped');
  if (selectedTargetId === target.id) btn.classList.add('is-selected');
  if (midiLearnArmed && selectedTargetId === target.id) btn.classList.add('is-learning');
  if (conflictSet.has(target.id)) btn.classList.add('has-conflict');

  btn.innerHTML = `
    <div class="knob-dial" aria-hidden="true"></div>
    <span class="knob-label">
      <span>${target.shortLabel}</span>
      <span class="btn-led" aria-hidden="true"></span>
    </span>
    <span class="hw-btn-badge">${mapping ? formatMidiBadge(mapping) : 'Unmapped'}</span>
  `;
  btn.addEventListener('click', () => selectTarget(target.id));
  return btn;
}

function renderSampleSection(conflictSet) {
  // Top Toolbar: Pad Mode (Active Bank vs Fixed 64) + Bank Switcher + Quick Auto-Map
  const toolbar = document.createElement('div');
  toolbar.className = 'surface-toolbar';

  const modeSeg = document.createElement('div');
  modeSeg.className = 'segmented-control';
  modeSeg.innerHTML = `
    <button type="button" class="seg-btn ${state.padMode === 'activeBank' ? 'is-active' : ''}" data-pad-mode="activeBank" title="16 hardware pads dynamically follow Koala's active Sample Bank (A-D)">16-Pad Active Bank</button>
    <button type="button" class="seg-btn ${state.padMode === 'fixed64' ? 'is-active' : ''}" data-pad-mode="fixed64" title="Map distinct MIDI notes to all 64 pads across Banks A-D">All 64 Pads (A–D)</button>
  `;
  modeSeg.querySelectorAll('.seg-btn').forEach((b) => {
    b.addEventListener('click', () => {
      const nextMode = b.dataset.padMode;
      if (state.padMode === nextMode) return;
      state.padMode = nextMode;
      selectedTargetId = nextMode === 'activeBank' ? 'activePad:12' : `pad:${activeBank * 16}`;
      saveState();
      renderAll();
    });
  });
  toolbar.appendChild(modeSeg);

  if (state.padMode === 'fixed64') {
    const bankSwitcher = document.createElement('div');
    bankSwitcher.className = 'bank-switcher';
    for (const bank of BANKS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `bank-tab ${activeBank === bank.id ? 'is-active' : ''}`;
      b.innerHTML = `<span class="bank-dot" style="background:${bank.accent}"></span>${bank.label}`;
      b.addEventListener('click', () => {
        activeBank = bank.id;
        selectedTargetId = `pad:${bank.padStart}`;
        renderAll();
      });
      bankSwitcher.appendChild(b);
    }
    toolbar.appendChild(bankSwitcher);
  }

  const quickActions = document.createElement('div');
  quickActions.className = 'quick-actions';
  quickActions.innerHTML = `
    <button type="button" class="btn btn-secondary btn-sm" id="btn-automap-mpc" title="Map 16 pads starting at C2 (36) from bottom-left to top-right">Auto-Map MPC (36–51)</button>
    <button type="button" class="btn btn-secondary btn-sm" id="btn-automap-grid" title="Map pads top-left to bottom-right starting at C2 (36)">Auto-Map Top-Left</button>
    <button type="button" class="btn btn-danger-ghost" id="btn-clear-pads">Clear Pads</button>
  `;
  quickActions.querySelector('#btn-automap-mpc').addEventListener('click', () => autoMapPads('mpc'));
  quickActions.querySelector('#btn-automap-grid').addEventListener('click', () => autoMapPads('koala'));
  quickActions.querySelector('#btn-clear-pads').addEventListener('click', clearVisiblePads);
  toolbar.appendChild(quickActions);

  els.koalaSurface.appendChild(toolbar);

  // Main Sample Layout: 4x4 Pad Grid + Side Sample Buttons
  const layout = document.createElement('div');
  layout.className = 'sample-layout';

  const padGrid = document.createElement('div');
  padGrid.className = 'pad-grid';
  const accent = state.padMode === 'activeBank' ? '#e86f33' : BANKS[activeBank].accent;

  for (let slot = 0; slot < 16; slot++) {
    const id = state.padMode === 'activeBank' ? `activePad:${slot}` : `pad:${activeBank * 16 + slot}`;
    padGrid.appendChild(makePadButton(TARGET_BY_ID[id], accent, conflictSet));
  }
  layout.appendChild(padGrid);

  // Right side of Sample Surface: Mode & Bank Buttons
  const sideStack = document.createElement('div');
  sideStack.className = 'control-section';

  const modeTitle = document.createElement('h3');
  modeTitle.className = 'control-section-title';
  modeTitle.textContent = 'Pad Modes & Bank Buttons';
  sideStack.appendChild(modeTitle);

  const modeRack = document.createElement('div');
  modeRack.className = 'button-rack compact';
  const sampleBtnIds = [
    'btn:keys',
    'btn:muteMode',
    'btn:soloMode',
    'btn:editMode',
    'btn:sampleBankPrev',
    'btn:sampleBankNext',
    'btn:sampleBank:0',
    'btn:sampleBank:1',
    'btn:sampleBank:2',
    'btn:sampleBank:3',
    'btn:currPadOneshot',
    'btn:currPadLoop',
    'btn:currPadReverse',
  ];
  for (const id of sampleBtnIds) {
    modeRack.appendChild(makeHardwareButton(TARGET_BY_ID[id], conflictSet));
  }
  sideStack.appendChild(modeRack);
  layout.appendChild(sideStack);
  els.koalaSurface.appendChild(layout);

  // Selected Pad Knobs / Encoders
  const knobSec = document.createElement('div');
  knobSec.className = 'control-section';
  knobSec.innerHTML = '<h3 class="control-section-title">Selected Pad Knobs &amp; Encoders (/currPad/...)</h3>';
  const knobRack = document.createElement('div');
  knobRack.className = 'knob-rack';
  const padKnobs = [
    'ctrl:padVol',
    'ctrl:padPitch',
    'ctrl:padPan',
    'ctrl:padStart',
    'ctrl:padLength',
    'ctrl:padTone',
    'ctrl:padAttack',
    'ctrl:padRelease',
  ];
  for (const id of padKnobs) {
    knobRack.appendChild(makeKnobTile(TARGET_BY_ID[id], conflictSet));
  }
  knobSec.appendChild(knobRack);
  els.koalaSurface.appendChild(knobSec);
}

function renderSequenceSection(conflictSet) {
  // Transport Buttons
  const transSec = document.createElement('div');
  transSec.className = 'control-section';
  transSec.innerHTML = '<h3 class="control-section-title">Transport &amp; Edit Buttons</h3>';
  const transRack = document.createElement('div');
  transRack.className = 'button-rack';
  const transIds = [
    { id: 'btn:play', color: '#3ca374' },
    { id: 'btn:playOnly', color: '#3ca374' },
    { id: 'btn:stopOnly', color: '#e3a73b' },
    { id: 'btn:record', color: '#d94b4b' },
    { id: 'btn:metro', color: '#e3a73b' },
    { id: 'btn:tapTempo', color: '#e3a73b' },
    { id: 'btn:undo', color: '#468bc4' },
    { id: 'btn:redo', color: '#468bc4' },
  ];
  for (const item of transIds) {
    transRack.appendChild(makeHardwareButton(TARGET_BY_ID[item.id], conflictSet, item.color));
  }
  transSec.appendChild(transRack);
  els.koalaSurface.appendChild(transSec);

  // Sequencer Controls + Knobs
  const seqCtrlSec = document.createElement('div');
  seqCtrlSec.className = 'control-section';
  seqCtrlSec.innerHTML = '<h3 class="control-section-title">Timing, Bars &amp; Quantize</h3>';
  const seqRack = document.createElement('div');
  seqRack.className = 'button-rack';
  const seqBtnIds = [
    'btn:barsDouble',
    'btn:barsInc',
    'btn:barsDec',
    'btn:bpmInc',
    'btn:bpmDec',
    'btn:recQuantize',
    'btn:quantizePrev',
    'btn:quantizeNext',
    'btn:seqBankPrev',
    'btn:seqBankNext',
  ];
  for (const id of seqBtnIds) {
    seqRack.appendChild(makeHardwareButton(TARGET_BY_ID[id], conflictSet));
  }
  seqCtrlSec.appendChild(seqRack);

  const seqKnobs = document.createElement('div');
  seqKnobs.className = 'knob-rack';
  seqKnobs.appendChild(makeKnobTile(TARGET_BY_ID['ctrl:bpm'], conflictSet));
  seqKnobs.appendChild(makeKnobTile(TARGET_BY_ID['ctrl:swing'], conflictSet));
  seqCtrlSec.appendChild(seqKnobs);
  els.koalaSurface.appendChild(seqCtrlSec);

  // Sequence Pattern Launchers 1..16
  const patSec = document.createElement('div');
  patSec.className = 'control-section';
  patSec.innerHTML = '<h3 class="control-section-title">Sequence Patterns (1–16)</h3>';
  const patGrid = document.createElement('div');
  patGrid.className = 'pattern-grid';
  for (let i = 0; i < 16; i++) {
    patGrid.appendChild(makeHardwareButton(TARGET_BY_ID[`seq:${i}`], conflictSet, '#3ca374'));
  }
  patSec.appendChild(patGrid);
  els.koalaSurface.appendChild(patSec);
}

function renderPerformSection(conflictSet) {
  // Perform FX + HOLD
  const fxSec = document.createElement('div');
  fxSec.className = 'control-section';
  const headerRow = document.createElement('div');
  headerRow.className = 'surface-toolbar';
  headerRow.innerHTML = '<h3 class="control-section-title" style="margin:0">Perform FX (Punch-In Buttons or Continuous CC Sliders)</h3>';
  headerRow.appendChild(makeHardwareButton(TARGET_BY_ID['btn:performHold'], conflictSet, '#e86f33'));
  fxSec.appendChild(headerRow);

  const fxGrid = document.createElement('div');
  fxGrid.className = 'fx-grid';
  for (const fx of PERFORM_FX) {
    const target = TARGET_BY_ID[`perform:${fx.index}`];
    const mapping = state.mappings[target.id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fx-pad';
    btn.dataset.targetId = target.id;
    btn.style.setProperty('--led-color', fx.row === 1 ? '#e86f33' : '#468bc4');
    if (mapping) btn.classList.add('is-mapped');
    if (selectedTargetId === target.id) btn.classList.add('is-selected');
    if (midiLearnArmed && selectedTargetId === target.id) btn.classList.add('is-learning');
    if (conflictSet.has(target.id)) btn.classList.add('has-conflict');

    btn.innerHTML = `
      <div class="hw-btn-top">
        <span class="fx-name">${fx.name}</span>
        <span class="pad-led" aria-hidden="true"></span>
      </div>
      <span class="hw-btn-badge">${mapping ? formatMidiBadge(mapping) : 'Unmapped'}</span>
    `;
    btn.addEventListener('click', () => selectTarget(target.id));
    fxGrid.appendChild(btn);
  }
  fxSec.appendChild(fxGrid);
  els.koalaSurface.appendChild(fxSec);

  // Mixer Strips (Bus 1..4 + Main)
  const mixSec = document.createElement('div');
  mixSec.className = 'control-section';
  mixSec.innerHTML = '<h3 class="control-section-title">Mixer Buses &amp; Main Channel</h3>';
  const mixRack = document.createElement('div');
  mixRack.className = 'mixer-rack';

  const channels = [
    { key: '1', label: 'Bus 1' },
    { key: '2', label: 'Bus 2' },
    { key: '3', label: 'Bus 3' },
    { key: '4', label: 'Bus 4' },
    { key: 'main', label: 'Main' },
  ];

  for (const ch of channels) {
    const strip = document.createElement('div');
    strip.className = 'mixer-strip';
    strip.innerHTML = `<div class="mixer-strip-title">${ch.label}</div>`;
    strip.appendChild(makeKnobTile(TARGET_BY_ID[`mixer:vol:${ch.key}`], conflictSet));
    strip.appendChild(makeHardwareButton(TARGET_BY_ID[`mixer:mute:${ch.key}`], conflictSet, '#d94b4b'));
    if (ch.key !== 'main') {
      strip.appendChild(makeHardwareButton(TARGET_BY_ID[`mixer:solo:${ch.key}`], conflictSet, '#e3a73b'));
    }
    mixRack.appendChild(strip);
  }
  mixSec.appendChild(mixRack);
  els.koalaSurface.appendChild(mixSec);
}

function renderNavSection(conflictSet) {
  const sec = document.createElement('div');
  sec.className = 'control-section';
  sec.innerHTML = '<h3 class="control-section-title">Koala Page Navigation</h3>';
  const rack = document.createElement('div');
  rack.className = 'button-rack';
  for (const id of ['btn:secSample', 'btn:secSequence', 'btn:secPerform', 'btn:secPrev', 'btn:secNext']) {
    rack.appendChild(makeHardwareButton(TARGET_BY_ID[id], conflictSet, '#e86f33'));
  }
  sec.appendChild(rack);
  els.koalaSurface.appendChild(sec);

  const bankSec = document.createElement('div');
  bankSec.className = 'control-section';
  bankSec.innerHTML = '<h3 class="control-section-title">Bank Navigation</h3>';
  const bankRack = document.createElement('div');
  bankRack.className = 'button-rack';
  for (const id of [
    'btn:sampleBankPrev',
    'btn:sampleBankNext',
    'btn:sampleBank:0',
    'btn:sampleBank:1',
    'btn:sampleBank:2',
    'btn:sampleBank:3',
    'btn:seqBankPrev',
    'btn:seqBankNext',
  ]) {
    bankRack.appendChild(makeHardwareButton(TARGET_BY_ID[id], conflictSet, '#3ca374'));
  }
  bankSec.appendChild(bankRack);
  els.koalaSurface.appendChild(bankSec);
}

function autoMapPads(order) {
  const baseNote = state.padMode === 'activeBank' ? 36 : 36 + activeBank * 16;
  const slots = order === 'mpc' ? MPC_BOTTOM_LEFT_ORDER : Array.from({ length: 16 }, (_, i) => i);

  slots.forEach((slot, idx) => {
    const id = state.padMode === 'activeBank' ? `activePad:${slot}` : `pad:${activeBank * 16 + slot}`;
    const note = Math.min(127, baseNote + idx);
    state.mappings[id] = {
      midiType: 'note',
      number: note,
      channel: 'any',
      behavior: 'pad',
    };
  });

  saveState();
  renderAll();
  showToast(
    order === 'mpc'
      ? `Auto-mapped 16 pads in MPC bottom-left order (Notes ${baseNote}–${baseNote + 15})`
      : `Auto-mapped 16 pads in top-left order (Notes ${baseNote}–${baseNote + 15})`,
  );
}

function clearVisiblePads() {
  for (let slot = 0; slot < 16; slot++) {
    const id = state.padMode === 'activeBank' ? `activePad:${slot}` : `pad:${activeBank * 16 + slot}`;
    delete state.mappings[id];
  }
  saveState();
  renderAll();
  showToast('Cleared pad mappings for current bank');
}

// ---------------------------------------------------------------------------
// Inspector & Mapping Form
// ---------------------------------------------------------------------------
function selectTarget(targetId) {
  selectedTargetId = targetId;
  if (autoLearnOnClick) {
    midiLearnArmed = true;
  } else {
    midiLearnArmed = false;
  }
  switchInspectorTab('map');
  renderAll();
}

function getBehaviorOptionsForTarget(target) {
  if (!target) return [];
  if (target.kind === 'pad' || target.kind === 'activePad') {
    return [{ value: 'pad', label: 'Trigger Pad (padMap)' }];
  }
  if (target.kind === 'sequence') {
    return [{ value: 'selectSequence', label: 'Select / Cue Sequence Pattern' }];
  }
  if (target.kind === 'performFx') {
    return [
      { value: 'performTouch', label: 'Momentary Punch-In (Touch / Lift)' },
      { value: 'performSlider', label: 'Continuous CC Slider (0–127)' },
    ];
  }
  if (target.kind === 'continuous') {
    return [
      { value: 'absoluteCC', label: 'Absolute Knob / Fader (0–127)' },
      { value: 'relativeEncoder', label: 'Endless Relative Encoder (step)' },
    ];
  }
  // Buttons
  return [
    { value: 'trigger', label: 'Trigger / Toggle on Press' },
    { value: 'momentary', label: 'Momentary Hold (Touch / Lift)' },
    { value: 'playOnly', label: 'Play Only (Ignore if already playing)' },
    { value: 'stopOnly', label: 'Stop Only (Ignore if already stopped)' },
  ];
}

function renderInspector() {
  const target = TARGET_BY_ID[selectedTargetId];
  if (!target) return;

  const mapping = state.mappings[selectedTargetId];
  const categoryLabel =
    target.kind === 'pad' || target.kind === 'activePad'
      ? 'SAMPLE PAD'
      : target.kind === 'performFx'
        ? 'PERFORM FX'
        : target.kind === 'continuous'
          ? 'KNOB / FADER'
          : target.kind === 'sequence'
            ? 'PATTERN'
            : 'BUTTON';

  els.targetCategoryTag.textContent = categoryLabel;
  els.targetTitle.textContent = target.label;
  els.targetDescription.textContent = target.description;
  els.btnClearMapping.disabled = !mapping;

  if (target.address) {
    els.targetAddressRow.hidden = false;
    els.targetAddressCode.textContent = target.address;
  } else {
    els.targetAddressRow.hidden = true;
  }

  // Learn state
  els.btnMidiLearn.disabled = false;
  els.btnMidiLearn.classList.toggle('is-armed', midiLearnArmed);
  els.learnCard.classList.toggle('is-armed', midiLearnArmed);
  els.btnMidiLearnText.textContent = midiLearnArmed ? 'Listening… Hit Controller (Esc)' : 'MIDI Learn (L)';
  els.learnHint.textContent = midiLearnArmed
    ? `Waiting for incoming MIDI message to assign to ${target.label}…`
    : mapping
      ? `Currently mapped to ${formatMidiSummary(mapping)}. Press MIDI Learn to replace.`
      : 'Press MIDI Learn, then hit a pad, button, or turn a knob on your MIDI controller.';

  // Form defaults
  const defaultMidiType =
    target.kind === 'continuous'
      ? 'cc'
      : target.kind === 'pad' || target.kind === 'activePad'
        ? 'note'
        : 'cc';

  const midiType = mapping?.midiType || defaultMidiType;
  const midiNumber = mapping?.number ?? (midiType === 'note' ? 36 : 20);
  const midiChannel = mapping?.channel || 'any';
  const behavior = mapping?.behavior || target.defaultBehavior;

  els.inputMidiType.value = midiType;
  els.inputMidiNumber.value = midiNumber;
  els.inputMidiChannel.value = String(midiChannel);

  const options = getBehaviorOptionsForTarget(target);
  els.inputBehavior.innerHTML = '';
  for (const opt of options) {
    const o = document.createElement('option');
    o.value = opt.value;
    o.textContent = opt.label;
    els.inputBehavior.appendChild(o);
  }
  els.inputBehavior.value = options.some((o) => o.value === behavior) ? behavior : options[0].value;

  const punchVal = mapping?.punchValue ?? target.defaultPunchValue ?? 0.7;
  els.inputPunchValue.value = punchVal;
  els.punchValueReadout.textContent = `${Math.round(punchVal * 100)}%`;

  els.inputEncoderMode.value = mapping?.encoderMode || 'binaryOffset';

  syncFormDynamicVisibility();
}

function syncFormDynamicVisibility() {
  const midiType = els.inputMidiType.value;
  const behavior = els.inputBehavior.value;
  const num = Number(els.inputMidiNumber.value);

  if (midiType === 'note') {
    els.labelMidiNumber.textContent = 'Note Number (0–127)';
    els.midiNoteNameBadge.hidden = false;
    els.midiNoteNameBadge.textContent = midiNoteToName(num);
  } else if (midiType === 'cc') {
    els.labelMidiNumber.textContent = 'CC Number (0–127)';
    els.midiNoteNameBadge.hidden = true;
  } else {
    els.labelMidiNumber.textContent = 'Program Number (0–127)';
    els.midiNoteNameBadge.hidden = true;
  }

  els.fieldPunchValue.hidden = behavior !== 'performTouch';
  els.fieldEncoderMode.hidden = behavior !== 'relativeEncoder';
}

// ---------------------------------------------------------------------------
// Mappings List, Conflicts, Config & Lua Preview
// ---------------------------------------------------------------------------
function renderConflicts() {
  const conflicts = detectConflicts(state.mappings, state.padMode);
  if (conflicts.length === 0) {
    els.conflictBanner.hidden = true;
    els.conflictBanner.innerHTML = '';
    return;
  }
  els.conflictBanner.hidden = false;
  const items = conflicts.map((c) => {
    const names = c.targets.map((id) => TARGET_BY_ID[id]?.label || id).join(' & ');
    return `<div><strong>Duplicate MIDI:</strong> ${c.summary} is assigned to ${names}.</div>`;
  });
  els.conflictBanner.innerHTML = items.join('');
}

function renderMappingsList() {
  const entries = getActiveMappingsEntries();
  els.surfaceCountBadge.textContent = `${entries.length} mapped`;
  els.tabMappingsCount.textContent = String(entries.length);

  const q = els.mappingsFilter.value.trim().toLowerCase();
  const { set: conflictSet } = getConflictTargetSet();
  const filtered = entries.filter(([id, m]) => {
    const t = TARGET_BY_ID[id];
    if (!q) return true;
    const hay = `${t.label} ${t.address || ''} ${formatMidiSummary(m)}`.toLowerCase();
    return hay.includes(q);
  });

  if (filtered.length === 0) {
    els.mappingsTableContainer.innerHTML =
      '<div class="empty-state">No mappings match. Click any pad or button on the left to map incoming MIDI messages.</div>';
    return;
  }

  els.mappingsTableContainer.innerHTML = '';
  for (const [id, m] of filtered) {
    const t = TARGET_BY_ID[id];
    const row = document.createElement('div');
    row.className = `mapping-row ${conflictSet.has(id) ? 'has-conflict' : ''}`;
    row.innerHTML = `
      <div class="mapping-row-main">
        <span class="mapping-row-title">${t.label}</span>
        <span class="mapping-row-sub">${formatMidiSummary(m)}</span>
      </div>
      <button type="button" class="btn btn-danger-ghost" aria-label="Remove mapping for ${t.label}">Remove</button>
    `;
    row.addEventListener('click', (evt) => {
      if (evt.target.closest('button')) return;
      // Jump to target's section
      activeSection = t.section || 'sample';
      if (t.kind === 'pad') activeBank = t.bankIndex;
      updateSectionTabsUI();
      selectTarget(id);
    });
    row.querySelector('button').addEventListener('click', (evt) => {
      evt.stopPropagation();
      delete state.mappings[id];
      saveState();
      renderAll();
    });
    els.mappingsTableContainer.appendChild(row);
  }
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function highlightLua(code) {
  const tokenRegex =
    /(--\[\[[\s\S]*?\]\]|--[^\n]*|"(?:\\.|[^"\\])*"|\b(?:local|function|end|if|then|elseif|else|for|in|do|return|and|or|not|true|false|nil|ipairs|pairs)\b|\bkoala(?:\.[A-Za-z0-9_]+)?\b|\b0x[0-9A-Fa-f]+\b|\b\d+(?:\.\d+)?\b)/g;

  let out = '';
  let lastIndex = 0;
  let match;
  while ((match = tokenRegex.exec(code)) !== null) {
    if (match.index > lastIndex) {
      out += escapeHtml(code.slice(lastIndex, match.index));
    }
    const tok = match[0];
    let cls = '';
    if (tok.startsWith('--')) cls = 'tok-comment';
    else if (tok.startsWith('"')) cls = 'tok-string';
    else if (tok.startsWith('koala')) cls = 'tok-api';
    else if (/^(0x|\d)/.test(tok)) cls = 'tok-number';
    else cls = 'tok-keyword';

    out += `<span class="${cls}">${escapeHtml(tok)}</span>`;
    lastIndex = tokenRegex.lastIndex;
  }
  if (lastIndex < code.length) {
    out += escapeHtml(code.slice(lastIndex));
  }
  return out;
}

function renderLuaOutput() {
  const lua = generateKoalaLua(state);
  const filename = `${sanitizeSlug(state.fileSlug || state.controllerName)}.lua`;
  els.luaFilenamePill.textContent = filename;
  els.luaCodeOutput.innerHTML = highlightLua(lua);

  // Compact preview snippet showing header + first ~12 non-empty lines
  const previewLines = lua.split('\n').slice(0, 14).join('\n') + '\n-- ...';
  els.miniLuaPreview.innerHTML = highlightLua(previewLines);
}

function syncConfigInputsFromState() {
  els.cfgName.value = state.controllerName || '';
  els.cfgFilename.value = state.fileSlug || sanitizeSlug(state.controllerName);
  els.cfgMatch.value = (state.matchPatterns || []).join(', ');
  els.cfgApiVersion.value = state.apiVersion || 'tree';
  els.cfgPadChannel.value = String(state.padMapChannel || 'any');
  els.cfgPortFilter.value = state.portFilter || '';
  els.cfgExclude.value = (state.excludePatterns || []).join(', ');
  els.cfgAlsoListen.value = state.alsoListen || '';
  els.cfgOutPort.value = state.outPort || '';
  els.cfgOwnMappedCCs.checked = state.ownMappedCCsOnly !== false;
  els.cfgSwallowButtonNotes.checked = state.swallowButtonNotes !== false;

  const led = state.ledFeedback || {};
  els.cfgLedEnabled.checked = Boolean(led.enabled);
  els.ledSettingsGrid.style.opacity = led.enabled ? '1' : '0.45';
  els.cfgLedChannel.value = led.ledChannel ?? 1;
  els.cfgLedEmpty.value = led.emptyVelocity ?? 0;
  els.cfgLedLoaded.value = led.loadedVelocity ?? 64;
  els.cfgLedPlaying.value = led.playingVelocity ?? 127;
}

function updateSectionTabsUI() {
  document.querySelectorAll('.section-tab').forEach((btn) => {
    const isAct = btn.dataset.section === activeSection;
    btn.classList.toggle('is-active', isAct);
    btn.setAttribute('aria-selected', String(isAct));
  });
}

function switchInspectorTab(tabId) {
  activeInspectorTab = tabId;
  document.querySelectorAll('.inspector-tab').forEach((btn) => {
    const isAct = btn.dataset.itab === tabId;
    btn.classList.toggle('is-active', isAct);
    btn.setAttribute('aria-selected', String(isAct));
  });
  document.querySelectorAll('.inspector-pane').forEach((pane) => {
    pane.classList.toggle('is-active', pane.id === `pane-${tabId}`);
  });
}

function renderAll() {
  renderSurface();
  renderInspector();
  renderConflicts();
  renderMappingsList();
  renderLuaOutput();
}

// ---------------------------------------------------------------------------
// Export / Import Helpers
// ---------------------------------------------------------------------------
function downloadTextFile(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function downloadLuaScript() {
  const lua = generateKoalaLua(state);
  const filename = `${sanitizeSlug(state.fileSlug || state.controllerName)}.lua`;
  downloadTextFile(filename, lua, 'text/x-lua;charset=utf-8');
  showToast(`Downloaded ${filename}`);
}

async function copyLuaScript() {
  const lua = generateKoalaLua(state);
  try {
    await navigator.clipboard.writeText(lua);
    showToast('Copied Lua controller script to clipboard');
  } catch {
    showToast('Copy failed — use Download .lua instead');
  }
}

// ---------------------------------------------------------------------------
// Event Wiring
// ---------------------------------------------------------------------------
function init() {
  // Populate presets
  for (const p of PRESETS) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name;
    els.presetSelect.appendChild(opt);
  }
  els.presetSelect.value = '';

  els.presetSelect.addEventListener('change', () => {
    const id = els.presetSelect.value;
    if (!id) return;
    state = clonePresetState(id);
    selectedTargetId = state.padMode === 'activeBank' ? 'activePad:12' : 'pad:0';
    midiLearnArmed = false;
    saveState();
    syncConfigInputsFromState();
    renderAll();
    showToast(`Loaded preset: ${PRESETS.find((p) => p.id === id)?.name}`);
    els.presetSelect.value = '';
  });

  // Section tabs
  document.querySelectorAll('.section-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeSection = btn.dataset.section;
      updateSectionTabsUI();
      renderSurface();
    });
  });

  // Inspector tabs
  document.querySelectorAll('.inspector-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchInspectorTab(btn.dataset.itab));
  });

  els.btnOpenLuaTab.addEventListener('click', () => switchInspectorTab('lua'));

  // MIDI Connect & Port selection
  els.btnConnectMidi.addEventListener('click', () => midiEngine.connect());
  els.midiPortSelect.addEventListener('change', () => {
    midiEngine.setSelectedInput(els.midiPortSelect.value);
  });

  // Learn toggles
  els.toggleAutoLearn.addEventListener('change', () => {
    autoLearnOnClick = els.toggleAutoLearn.checked;
    if (!autoLearnOnClick) midiLearnArmed = false;
    renderAll();
  });

  els.toggleAutoAdvance.addEventListener('change', () => {
    autoAdvancePads = els.toggleAutoAdvance.checked;
  });

  els.btnMidiLearn.addEventListener('click', async () => {
    if (!midiEngine.access && midiEngine.supported) {
      await midiEngine.connect();
    }
    midiLearnArmed = !midiLearnArmed;
    renderAll();
  });

  // Keyboard shortcuts: L = toggle MIDI learn, Escape = cancel learn
  window.addEventListener('keydown', (evt) => {
    const tag = evt.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (evt.key === 'Escape' && midiLearnArmed) {
      midiLearnArmed = false;
      renderAll();
    } else if ((evt.key === 'l' || evt.key === 'L') && !evt.metaKey && !evt.ctrlKey) {
      evt.preventDefault();
      midiLearnArmed = !midiLearnArmed;
      renderAll();
    }
  });

  // Mapping form controls
  els.inputMidiType.addEventListener('change', syncFormDynamicVisibility);
  els.inputMidiNumber.addEventListener('input', syncFormDynamicVisibility);
  els.inputBehavior.addEventListener('change', syncFormDynamicVisibility);
  els.inputPunchValue.addEventListener('input', () => {
    els.punchValueReadout.textContent = `${Math.round(Number(els.inputPunchValue.value) * 100)}%`;
  });

  els.mappingForm.addEventListener('submit', (evt) => {
    evt.preventDefault();
    if (!selectedTargetId) return;
    const target = TARGET_BY_ID[selectedTargetId];
    if (!target) return;

    const midiType = els.inputMidiType.value;
    const number = Math.max(0, Math.min(127, Math.round(Number(els.inputMidiNumber.value) || 0)));
    const channel = els.inputMidiChannel.value;
    const behavior = els.inputBehavior.value;

    state.mappings[selectedTargetId] = {
      midiType,
      number,
      channel,
      behavior,
      ...(behavior === 'performTouch' ? { punchValue: Number(els.inputPunchValue.value) } : {}),
      ...(behavior === 'relativeEncoder' ? { encoderMode: els.inputEncoderMode.value } : {}),
    };
    midiLearnArmed = false;
    saveState();
    renderAll();
    flashControl(selectedTargetId);
    showToast(`Assigned ${target.label} → ${formatMidiSummary(state.mappings[selectedTargetId])}`);
  });

  els.btnClearMapping.addEventListener('click', () => {
    if (!selectedTargetId) return;
    delete state.mappings[selectedTargetId];
    saveState();
    renderAll();
    showToast('Cleared mapping');
  });

  els.btnTestMidi.addEventListener('click', () => {
    midiEngine.simulateMessage({
      midiType: els.inputMidiType.value,
      number: Number(els.inputMidiNumber.value),
      channel: els.inputMidiChannel.value === 'any' ? 1 : Number(els.inputMidiChannel.value),
      value: 110,
    });
  });

  // Mappings list filter & clear all
  els.mappingsFilter.addEventListener('input', renderMappingsList);
  els.btnClearAllMappings.addEventListener('click', () => {
    state.mappings = {};
    saveState();
    renderAll();
    showToast('Cleared all mappings');
  });

  // Controller Settings bindings
  const bindConfig = () => {
    state.controllerName = els.cfgName.value.trim() || 'My Controller';
    state.fileSlug = sanitizeSlug(els.cfgFilename.value || state.controllerName);
    state.matchPatterns = els.cfgMatch.value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    state.apiVersion = els.cfgApiVersion.value;
    state.padMapChannel = els.cfgPadChannel.value;
    state.portFilter = els.cfgPortFilter.value.trim();
    state.excludePatterns = els.cfgExclude.value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    state.alsoListen = els.cfgAlsoListen.value.trim();
    state.outPort = els.cfgOutPort.value.trim();
    state.ownMappedCCsOnly = els.cfgOwnMappedCCs.checked;
    state.swallowButtonNotes = els.cfgSwallowButtonNotes.checked;
    state.ledFeedback = {
      enabled: els.cfgLedEnabled.checked,
      ledChannel: Math.max(1, Math.min(16, Number(els.cfgLedChannel.value) || 1)),
      emptyVelocity: Math.max(0, Math.min(127, Number(els.cfgLedEmpty.value) || 0)),
      loadedVelocity: Math.max(0, Math.min(127, Number(els.cfgLedLoaded.value) || 0)),
      playingVelocity: Math.max(0, Math.min(127, Number(els.cfgLedPlaying.value) || 0)),
    };
    els.ledSettingsGrid.style.opacity = state.ledFeedback.enabled ? '1' : '0.45';
    saveState();
    renderLuaOutput();
  };

  [
    els.cfgName,
    els.cfgFilename,
    els.cfgMatch,
    els.cfgApiVersion,
    els.cfgPadChannel,
    els.cfgPortFilter,
    els.cfgExclude,
    els.cfgAlsoListen,
    els.cfgOutPort,
    els.cfgOwnMappedCCs,
    els.cfgSwallowButtonNotes,
    els.cfgLedEnabled,
    els.cfgLedChannel,
    els.cfgLedEmpty,
    els.cfgLedLoaded,
    els.cfgLedPlaying,
  ].forEach((el) => {
    el.addEventListener('input', bindConfig);
    el.addEventListener('change', bindConfig);
  });

  els.btnUseConnectedPort.addEventListener('click', () => {
    const selectedId = els.midiPortSelect.value;
    const port =
      connectedPorts.find((p) => p.id === selectedId) || connectedPorts[0];
    if (!port) return;
    if (!state.matchPatterns.includes(port.name)) {
      state.matchPatterns = [port.name, ...state.matchPatterns.filter((m) => m !== 'My Controller')];
      syncConfigInputsFromState();
      saveState();
      renderLuaOutput();
      showToast(`Added MIDI port "${port.name}" to match list`);
    }
  });

  // Download / Copy / JSON Save & Import
  els.btnDownloadLua.addEventListener('click', downloadLuaScript);
  els.btnDownloadLuaInline.addEventListener('click', downloadLuaScript);
  els.btnCopyLua.addEventListener('click', copyLuaScript);

  els.btnExportJson.addEventListener('click', () => {
    const slug = sanitizeSlug(state.fileSlug || state.controllerName);
    downloadTextFile(`${slug}.koala-mapper.json`, JSON.stringify(state, null, 2), 'application/json');
    showToast(`Saved ${slug}.koala-mapper.json`);
  });

  els.btnImportJson.addEventListener('click', () => els.fileImportJson.click());
  els.fileImportJson.addEventListener('change', async () => {
    const file = els.fileImportJson.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== 'object' || !parsed.mappings) {
        throw new Error('Invalid project file');
      }
      state = parsed;
      selectedTargetId = state.padMode === 'activeBank' ? 'activePad:12' : 'pad:0';
      saveState();
      syncConfigInputsFromState();
      renderAll();
      showToast(`Imported ${file.name}`);
    } catch {
      showToast('Could not import JSON — invalid project file');
    } finally {
      els.fileImportJson.value = '';
    }
  });

  // Install Guide modal
  els.btnInstallGuide.addEventListener('click', () => els.installDialog.showModal());
  els.btnCloseDialog.addEventListener('click', () => els.installDialog.close());
  els.installDialog.addEventListener('click', (evt) => {
    if (evt.target === els.installDialog) els.installDialog.close();
  });

  // Initial sync & render
  syncConfigInputsFromState();
  renderAll();
}

init();
