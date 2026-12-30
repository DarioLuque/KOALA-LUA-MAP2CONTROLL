// Authoritative catalog of Koala Sampler targets, addresses, and pad layout
// Derived from https://koalasampler.com/developer/lua/ and elf-audio/koala-controller-scripts

export const BANKS = [
  { id: 0, key: 'A', label: 'Bank A', padStart: 0, accent: '#e07a38' },
  { id: 1, key: 'B', label: 'Bank B', padStart: 16, accent: '#3d9970' },
  { id: 2, key: 'C', label: 'Bank C', padStart: 32, accent: '#3b82b6' },
  { id: 3, key: 'D', label: 'Bank D', padStart: 48, accent: '#c95d63' },
];

export const PERFORM_FX = [
  { index: 0, name: 'CRUSH', row: 1, bidirectional: false },
  { index: 1, name: 'PITCH', row: 1, bidirectional: true },
  { index: 2, name: 'COMB', row: 1, bidirectional: false },
  { index: 3, name: 'RING', row: 1, bidirectional: false },
  { index: 4, name: 'REVERB', row: 1, bidirectional: false },
  { index: 5, name: 'STUTTER', row: 1, bidirectional: false },
  { index: 6, name: 'GATE', row: 1, bidirectional: false },
  { index: 7, name: 'FILTER', row: 1, bidirectional: true },
  { index: 8, name: 'CUTTER', row: 2, bidirectional: false },
  { index: 9, name: 'REVERSE', row: 2, bidirectional: false },
  { index: 10, name: 'DUB', row: 2, bidirectional: false },
  { index: 11, name: 'TEMPO DELAY', row: 2, bidirectional: false },
  { index: 12, name: 'TALKBOX', row: 2, bidirectional: false },
  { index: 13, name: 'VIBROFLANGE', row: 2, bidirectional: false },
  { index: 14, name: 'DIRTY', row: 2, bidirectional: false },
  { index: 15, name: 'COMPRESSOR', row: 2, bidirectional: false },
];

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function midiNoteToName(note) {
  const n = Number(note);
  if (!Number.isInteger(n) || n < 0 || n > 127) return '—';
  const octave = Math.floor(n / 12) - 1;
  return `${NOTE_NAMES[n % 12]}${octave}`;
}

export function padLabel(padIndex) {
  const bankIdx = Math.floor(padIndex / 16);
  const slot = (padIndex % 16) + 1;
  const bankKey = BANKS[bankIdx]?.key || 'A';
  return `${bankKey}${slot}`;
}

// Koala pad grid order is top-left (0) to bottom-right (15) within each bank.
// MPC / hardware drum pad order is bottom-left (12) to top-right (3).
export const MPC_BOTTOM_LEFT_ORDER = [
  12, 13, 14, 15,
  8, 9, 10, 11,
  4, 5, 6, 7,
  0, 1, 2, 3,
];

export function buildAllTargets() {
  const targets = [];

  // 1. Sample Pads (0..63 across Banks A..D)
  for (let i = 0; i < 64; i++) {
    const bankIdx = Math.floor(i / 16);
    const localSlot = i % 16;
    targets.push({
      id: `pad:${i}`,
      category: 'pads',
      section: 'sample',
      label: padLabel(i),
      shortLabel: padLabel(i),
      description: `Trigger Koala sample pad ${padLabel(i)} (index ${i})`,
      kind: 'pad',
      padIndex: i,
      bankIndex: bankIdx,
      localSlot,
      defaultBehavior: 'pad',
    });
  }

  // 2. Bank-relative 16 pads (follows active Sample Bank)
  for (let slot = 0; slot < 16; slot++) {
    targets.push({
      id: `activePad:${slot}`,
      category: 'activePads',
      section: 'sample',
      label: `Pad ${slot + 1} (Active Bank)`,
      shortLabel: `P${slot + 1}`,
      description: `Trigger slot ${slot + 1} on whichever Sample Bank (A–D) is currently active`,
      kind: 'activePad',
      localSlot: slot,
      defaultBehavior: 'pad',
    });
  }

  // 3. Transport & Sequencer Buttons
  const transportButtons = [
    {
      id: 'btn:play',
      label: 'Play / Stop',
      shortLabel: 'PLAY',
      description: 'Toggle sequencer playback (/sequencer/play/toggle)',
      address: '/sequencer/play/toggle',
      kind: 'button',
      section: 'sequence',
      group: 'transport',
      defaultBehavior: 'trigger',
      ledState: 'playing',
    },
    {
      id: 'btn:playOnly',
      label: 'Play (Start Only)',
      shortLabel: 'START',
      description: 'Start playback only if currently stopped',
      address: '/sequencer/play/toggle',
      kind: 'button',
      section: 'sequence',
      group: 'transport',
      defaultBehavior: 'playOnly',
      ledState: 'playing',
    },
    {
      id: 'btn:stopOnly',
      label: 'Stop (Stop Only)',
      shortLabel: 'STOP',
      description: 'Stop playback only if currently playing',
      address: '/sequencer/play/toggle',
      kind: 'button',
      section: 'sequence',
      group: 'transport',
      defaultBehavior: 'stopOnly',
      ledState: 'stopped',
    },
    {
      id: 'btn:record',
      label: 'Record Sequence',
      shortLabel: 'REC',
      description: 'Toggle sequence recording (/sequencer/record/toggle)',
      address: '/sequencer/record/toggle',
      kind: 'button',
      section: 'sequence',
      group: 'transport',
      defaultBehavior: 'trigger',
      ledState: 'recording',
    },
    {
      id: 'btn:metro',
      label: 'Metronome',
      shortLabel: 'METRO',
      description: 'Toggle click metronome (/metro/toggle)',
      address: '/metro/toggle',
      kind: 'button',
      section: 'sequence',
      group: 'transport',
      defaultBehavior: 'trigger',
    },
    {
      id: 'btn:tapTempo',
      label: 'Tap Tempo',
      shortLabel: 'TAP',
      description: 'Tap tempo button (/sequencer/tapTempo)',
      address: '/sequencer/tapTempo',
      kind: 'button',
      section: 'sequence',
      group: 'transport',
      defaultBehavior: 'trigger',
    },
    {
      id: 'btn:undo',
      label: 'Undo',
      shortLabel: 'UNDO',
      description: 'Undo last action (/undo)',
      address: '/undo',
      kind: 'button',
      section: 'sequence',
      group: 'transport',
      defaultBehavior: 'trigger',
    },
    {
      id: 'btn:redo',
      label: 'Redo',
      shortLabel: 'REDO',
      description: 'Redo last undone action (/redo)',
      address: '/redo',
      kind: 'button',
      section: 'sequence',
      group: 'transport',
      defaultBehavior: 'trigger',
    },
    {
      id: 'btn:barsDouble',
      label: 'Double Bars (x2)',
      shortLabel: 'BARS x2',
      description: 'Double current sequence bar length (/currSequence/numBars/*2)',
      address: '/currSequence/numBars/*2',
      kind: 'button',
      section: 'sequence',
      group: 'sequencer',
      defaultBehavior: 'trigger',
    },
    {
      id: 'btn:barsInc',
      label: 'Bars +',
      shortLabel: 'BARS +',
      description: 'Increase sequence bar length (/currSequence/numBars/++)',
      address: '/currSequence/numBars/++',
      kind: 'button',
      section: 'sequence',
      group: 'sequencer',
      defaultBehavior: 'trigger',
    },
    {
      id: 'btn:barsDec',
      label: 'Bars -',
      shortLabel: 'BARS -',
      description: 'Decrease sequence bar length (/currSequence/numBars/--)',
      address: '/currSequence/numBars/--',
      kind: 'button',
      section: 'sequence',
      group: 'sequencer',
      defaultBehavior: 'trigger',
    },
    {
      id: 'btn:bpmInc',
      label: 'BPM +',
      shortLabel: 'BPM +',
      description: 'Increment tempo by 1 BPM (/sequencer/bpm/++)',
      address: '/sequencer/bpm/++',
      kind: 'button',
      section: 'sequence',
      group: 'sequencer',
      defaultBehavior: 'trigger',
    },
    {
      id: 'btn:bpmDec',
      label: 'BPM -',
      shortLabel: 'BPM -',
      description: 'Decrement tempo by 1 BPM (/sequencer/bpm/--)',
      address: '/sequencer/bpm/--',
      kind: 'button',
      section: 'sequence',
      group: 'sequencer',
      defaultBehavior: 'trigger',
    },
    {
      id: 'btn:recQuantize',
      label: 'Record Quantize',
      shortLabel: 'REC Q',
      description: 'Toggle record quantize (/sequencer/recordQuantize/toggle)',
      address: '/sequencer/recordQuantize/toggle',
      kind: 'button',
      section: 'sequence',
      group: 'sequencer',
      defaultBehavior: 'trigger',
    },
    {
      id: 'btn:quantizeNext',
      label: 'Quantize Next',
      shortLabel: 'QUANT +',
      description: 'Step to next quantize division (/sequencer/quantize/next)',
      address: '/sequencer/quantize/next',
      kind: 'button',
      section: 'sequence',
      group: 'sequencer',
      defaultBehavior: 'trigger',
    },
    {
      id: 'btn:quantizePrev',
      label: 'Quantize Prev',
      shortLabel: 'QUANT -',
      description: 'Step to previous quantize division (/sequencer/quantize/prev)',
      address: '/sequencer/quantize/prev',
      kind: 'button',
      section: 'sequence',
      group: 'sequencer',
      defaultBehavior: 'trigger',
    },
  ];
  targets.push(...transportButtons.map((b) => ({ ...b, category: 'buttons' })));

  // 4. Sample / Pad Mode & Bank Buttons
  const sampleButtons = [
    {
      id: 'btn:keys',
      label: 'Keyboard Mode (KEYS)',
      shortLabel: 'KEYS',
      description: 'Toggle chromatic/scale keyboard mode (/keyboard/toggle)',
      address: '/keyboard/toggle',
      kind: 'button',
      section: 'sample',
      group: 'padModes',
      defaultBehavior: 'trigger',
      ledState: 'keyboard',
    },
    {
      id: 'btn:muteMode',
      label: 'Mute Mode (Hold)',
      shortLabel: 'MUTE',
      description: 'Hold MUTE button over pads, then tap pads to mute (/mute)',
      address: '/mute',
      kind: 'button',
      section: 'sample',
      group: 'padModes',
      defaultBehavior: 'momentary',
    },
    {
      id: 'btn:soloMode',
      label: 'Solo Mode (Hold)',
      shortLabel: 'SOLO',
      description: 'Hold SOLO button over pads, then tap pads to solo (/solo)',
      address: '/solo',
      kind: 'button',
      section: 'sample',
      group: 'padModes',
      defaultBehavior: 'momentary',
    },
    {
      id: 'btn:editMode',
      label: 'Edit Mode (Hold)',
      shortLabel: 'EDIT',
      description: 'Hold EDIT button to select pads for editing (/edit)',
      address: '/edit',
      kind: 'button',
      section: 'sample',
      group: 'padModes',
      defaultBehavior: 'momentary',
    },
    {
      id: 'btn:sampleBankPrev',
      label: 'Sample Bank Prev',
      shortLabel: 'BANK ◀',
      description: 'Switch to previous sample pad bank (/sample/bank/prev)',
      address: '/sample/bank/prev',
      kind: 'button',
      section: 'sample',
      group: 'banks',
      defaultBehavior: 'trigger',
      updatesBank: true,
    },
    {
      id: 'btn:sampleBankNext',
      label: 'Sample Bank Next',
      shortLabel: 'BANK ▶',
      description: 'Switch to next sample pad bank (/sample/bank/next)',
      address: '/sample/bank/next',
      kind: 'button',
      section: 'sample',
      group: 'banks',
      defaultBehavior: 'trigger',
      updatesBank: true,
    },
    ...BANKS.map((bank) => ({
      id: `btn:sampleBank:${bank.id}`,
      label: `Sample Bank ${bank.key}`,
      shortLabel: `BANK ${bank.key}`,
      description: `Jump directly to Sample Bank ${bank.key} (/sample/bank/${bank.id})`,
      address: `/sample/bank/${bank.id}`,
      kind: 'button',
      section: 'sample',
      group: 'banks',
      defaultBehavior: 'trigger',
      updatesBank: true,
      ledState: `sampleBank:${bank.id}`,
    })),
    {
      id: 'btn:currPadOneshot',
      label: 'Pad One-Shot',
      shortLabel: '1-SHOT',
      description: 'Toggle One-Shot on selected pad (/currPad/sample/oneshot/toggle)',
      address: '/currPad/sample/oneshot/toggle',
      kind: 'button',
      section: 'sample',
      group: 'padToggles',
      defaultBehavior: 'trigger',
    },
    {
      id: 'btn:currPadLoop',
      label: 'Pad Loop',
      shortLabel: 'LOOP',
      description: 'Toggle Loop on selected pad (/currPad/sample/loop/toggle)',
      address: '/currPad/sample/loop/toggle',
      kind: 'button',
      section: 'sample',
      group: 'padToggles',
      defaultBehavior: 'trigger',
    },
    {
      id: 'btn:currPadReverse',
      label: 'Pad Reverse',
      shortLabel: 'REV',
      description: 'Toggle Reverse on selected pad (/currPad/sample/reverse/toggle)',
      address: '/currPad/sample/reverse/toggle',
      kind: 'button',
      section: 'sample',
      group: 'padToggles',
      defaultBehavior: 'trigger',
    },
  ];
  targets.push(...sampleButtons.map((b) => ({ ...b, category: 'buttons' })));

  // 5. Navigation & Page Switching Buttons
  const navButtons = [
    {
      id: 'btn:secSample',
      label: 'Page: SAMPLE',
      shortLabel: 'SAMPLE',
      description: 'Switch Koala to the SAMPLE page (/section/0)',
      address: '/section/0',
      kind: 'button',
      section: 'nav',
      group: 'pages',
      defaultBehavior: 'trigger',
      ledState: 'section:0',
    },
    {
      id: 'btn:secSequence',
      label: 'Page: SEQUENCE',
      shortLabel: 'SEQUENCE',
      description: 'Switch Koala to the SEQUENCE page (/section/1)',
      address: '/section/1',
      kind: 'button',
      section: 'nav',
      group: 'pages',
      defaultBehavior: 'trigger',
      ledState: 'section:1',
    },
    {
      id: 'btn:secPerform',
      label: 'Page: PERFORM',
      shortLabel: 'PERFORM',
      description: 'Switch Koala to the PERFORM page (/section/2)',
      address: '/section/2',
      kind: 'button',
      section: 'nav',
      group: 'pages',
      defaultBehavior: 'trigger',
      ledState: 'section:2',
    },
    {
      id: 'btn:secPrev',
      label: 'Prev Page',
      shortLabel: 'PAGE ◀',
      description: 'Switch to previous Koala page (/section/prev)',
      address: '/section/prev',
      kind: 'button',
      section: 'nav',
      group: 'pages',
      defaultBehavior: 'trigger',
    },
    {
      id: 'btn:secNext',
      label: 'Next Page',
      shortLabel: 'PAGE ▶',
      description: 'Switch to next Koala page (/section/next)',
      address: '/section/next',
      kind: 'button',
      section: 'nav',
      group: 'pages',
      defaultBehavior: 'trigger',
    },
    {
      id: 'btn:seqBankPrev',
      label: 'Seq Bank Prev',
      shortLabel: 'SEQ ◀',
      description: 'Previous sequence pattern bank (/sequencer/bank/prev)',
      address: '/sequencer/bank/prev',
      kind: 'button',
      section: 'nav',
      group: 'seqBanks',
      defaultBehavior: 'trigger',
    },
    {
      id: 'btn:seqBankNext',
      label: 'Seq Bank Next',
      shortLabel: 'SEQ ▶',
      description: 'Next sequence pattern bank (/sequencer/bank/next)',
      address: '/sequencer/bank/next',
      kind: 'button',
      section: 'nav',
      group: 'seqBanks',
      defaultBehavior: 'trigger',
    },
  ];
  targets.push(...navButtons.map((b) => ({ ...b, category: 'buttons' })));

  // 6. Sequence Pattern Select Buttons (0..15)
  for (let i = 0; i < 16; i++) {
    targets.push({
      id: `seq:${i}`,
      category: 'buttons',
      section: 'sequence',
      group: 'patterns',
      label: `Pattern ${i + 1}`,
      shortLabel: `PAT ${i + 1}`,
      description: `Select or cue sequence pattern ${i + 1} (index ${i})`,
      kind: 'sequence',
      sequenceIndex: i,
      defaultBehavior: 'selectSequence',
    });
  }

  // 7. Perform FX Controls (0..15) + HOLD
  targets.push({
    id: 'btn:performHold',
    label: 'Perform HOLD',
    shortLabel: 'HOLD',
    description: 'Toggle Perform FX HOLD latch (/perform/hold/toggle)',
    address: '/perform/hold/toggle',
    kind: 'button',
    category: 'buttons',
    section: 'perform',
    group: 'performGlobal',
    defaultBehavior: 'trigger',
    ledState: 'hold',
  });

  for (const fx of PERFORM_FX) {
    targets.push({
      id: `perform:${fx.index}`,
      category: 'perform',
      section: 'perform',
      group: `row${fx.row}`,
      label: `FX: ${fx.name}`,
      shortLabel: fx.name,
      description: `Punch in or sweep Perform FX #${fx.index + 1} (${fx.name})`,
      kind: 'performFx',
      fxIndex: fx.index,
      fxName: fx.name,
      bidirectional: fx.bidirectional,
      defaultBehavior: 'performTouch',
      defaultPunchValue: fx.bidirectional ? 0.75 : 0.7,
    });
  }

  // 8. Mixer Channels (1..4 + Main)
  const mixerChannels = [
    { index: 0, addrKey: '1', label: 'Bus 1' },
    { index: 1, addrKey: '2', label: 'Bus 2' },
    { index: 2, addrKey: '3', label: 'Bus 3' },
    { index: 3, addrKey: '4', label: 'Bus 4' },
    { index: -1, addrKey: 'main', label: 'Main' },
  ];

  for (const ch of mixerChannels) {
    targets.push({
      id: `mixer:vol:${ch.addrKey}`,
      category: 'controls',
      section: 'perform',
      group: 'mixer',
      label: `${ch.label} Volume`,
      shortLabel: `${ch.label} VOL`,
      description: `Mixer ${ch.label} fader (/mixer/channels/${ch.addrKey}/volume)`,
      address: `/mixer/channels/${ch.addrKey}/volume`,
      kind: 'continuous',
      mixerChannel: ch.index,
      defaultBehavior: 'absoluteCC',
    });
    targets.push({
      id: `mixer:mute:${ch.addrKey}`,
      category: 'buttons',
      section: 'perform',
      group: 'mixer',
      label: `${ch.label} Mute`,
      shortLabel: `${ch.label} MUTE`,
      description: `Toggle mute on Mixer ${ch.label}`,
      address: `/mixer/channels/${ch.addrKey}/mute/toggle`,
      kind: 'button',
      mixerChannel: ch.index,
      mixerAction: 'mute',
      defaultBehavior: 'trigger',
    });
    if (ch.addrKey !== 'main') {
      targets.push({
        id: `mixer:solo:${ch.addrKey}`,
        category: 'buttons',
        section: 'perform',
        group: 'mixer',
        label: `${ch.label} Solo`,
        shortLabel: `${ch.label} SOLO`,
        description: `Toggle solo on Mixer ${ch.label}`,
        address: `/mixer/channels/${ch.addrKey}/solo/toggle`,
        kind: 'button',
        mixerChannel: ch.index,
        mixerAction: 'solo',
        defaultBehavior: 'trigger',
      });
    }
  }

  // 9. Selected Pad & Sequencer Continuous Controls (Knobs/Encoders)
  const continuousControls = [
    {
      id: 'ctrl:padVol',
      label: 'Selected Pad Volume',
      shortLabel: 'PAD VOL',
      description: 'Volume of selected pad (/currPad/volume)',
      address: '/currPad/volume',
      section: 'sample',
    },
    {
      id: 'ctrl:padPitch',
      label: 'Selected Pad Pitch',
      shortLabel: 'PAD PITCH',
      description: 'Pitch of selected pad (/currPad/pitch)',
      address: '/currPad/pitch',
      section: 'sample',
    },
    {
      id: 'ctrl:padPan',
      label: 'Selected Pad Pan',
      shortLabel: 'PAD PAN',
      description: 'Pan of selected pad (/currPad/pan)',
      address: '/currPad/pan',
      section: 'sample',
    },
    {
      id: 'ctrl:padStart',
      label: 'Sample Start',
      shortLabel: 'START',
      description: 'Sample start trim (/currPad/sample/start)',
      address: '/currPad/sample/start',
      section: 'sample',
    },
    {
      id: 'ctrl:padLength',
      label: 'Sample Length / End',
      shortLabel: 'LENGTH',
      description: 'Sample length trim (/currPad/sample/length)',
      address: '/currPad/sample/length',
      section: 'sample',
    },
    {
      id: 'ctrl:padTone',
      label: 'Selected Pad Tone',
      shortLabel: 'TONE',
      description: 'Sample tone control (/currPad/sample/tone)',
      address: '/currPad/sample/tone',
      section: 'sample',
    },
    {
      id: 'ctrl:padAttack',
      label: 'Amp Attack',
      shortLabel: 'ATTACK',
      description: 'Selected pad amp envelope attack (/currPad/sample/ampEnvelope/attack)',
      address: '/currPad/sample/ampEnvelope/attack',
      section: 'sample',
    },
    {
      id: 'ctrl:padRelease',
      label: 'Amp Release',
      shortLabel: 'RELEASE',
      description: 'Selected pad amp envelope release (/currPad/sample/ampEnvelope/release)',
      address: '/currPad/sample/ampEnvelope/release',
      section: 'sample',
    },
    {
      id: 'ctrl:bpm',
      label: 'Tempo (BPM)',
      shortLabel: 'BPM',
      description: 'Sequencer tempo 50–200 BPM (/sequencer/bpm)',
      address: '/sequencer/bpm',
      section: 'sequence',
    },
    {
      id: 'ctrl:swing',
      label: 'Sequencer Swing',
      shortLabel: 'SWING',
      description: 'Sequencer swing amount (/sequencer/swing)',
      address: '/sequencer/swing',
      section: 'sequence',
    },
  ];

  targets.push(
    ...continuousControls.map((c) => ({
      ...c,
      category: 'controls',
      group: 'knobs',
      kind: 'continuous',
      defaultBehavior: 'absoluteCC',
    })),
  );

  return targets;
}

export const ALL_TARGETS = buildAllTargets();
export const TARGET_BY_ID = Object.fromEntries(ALL_TARGETS.map((t) => [t.id, t]));
