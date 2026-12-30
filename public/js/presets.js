// Curated controller presets to get users mapping immediately

import { MPC_BOTTOM_LEFT_ORDER } from './koala-schema.js';

function makeMpcActiveBankPads(baseNote = 36, channel = 'any') {
  const map = {};
  MPC_BOTTOM_LEFT_ORDER.forEach((slot, idx) => {
    map[`activePad:${slot}`] = {
      midiType: 'note',
      number: baseNote + idx,
      channel,
      behavior: 'pad',
    };
  });
  return map;
}

function makeFixed64Pads(baseNote = 36, channel = 'any') {
  const map = {};
  for (let i = 0; i < 64; i++) {
    map[`pad:${i}`] = {
      midiType: 'note',
      number: baseNote + i,
      channel,
      behavior: 'pad',
    };
  }
  return map;
}

export const PRESETS = [
  {
    id: 'beatmaker-16',
    name: '16-Pad Beatmaker (MPC / SMC-PAD)',
    description: '16 velocity pads following the active Sample Bank (A–D) + transport & bank CCs',
    state: {
      controllerName: 'My 16-Pad Controller',
      fileSlug: 'my-16-pad-controller',
      matchPatterns: ['MPD218', 'SMC-PAD', 'My 16-Pad Controller'],
      portFilter: '',
      excludePatterns: [],
      alsoListen: '',
      outPort: '',
      apiVersion: 'tree',
      padMode: 'activeBank',
      padMapChannel: 'any',
      ownMappedCCsOnly: true,
      swallowButtonNotes: true,
      ledFeedback: {
        enabled: true,
        loadedVelocity: 64,
        playingVelocity: 127,
        emptyVelocity: 0,
        ledChannel: 1,
      },
      mappings: {
        ...makeMpcActiveBankPads(36, 'any'),
        'btn:sampleBankPrev': { midiType: 'cc', number: 25, channel: 'any', behavior: 'trigger' },
        'btn:sampleBankNext': { midiType: 'cc', number: 26, channel: 'any', behavior: 'trigger' },
        'btn:playOnly': { midiType: 'cc', number: 27, channel: 'any', behavior: 'playOnly' },
        'btn:stopOnly': { midiType: 'cc', number: 28, channel: 'any', behavior: 'stopOnly' },
        'btn:record': { midiType: 'cc', number: 29, channel: 'any', behavior: 'trigger' },
        'btn:keys': { midiType: 'cc', number: 30, channel: 'any', behavior: 'trigger' },
        'btn:muteMode': { midiType: 'cc', number: 31, channel: 'any', behavior: 'momentary' },
        'btn:soloMode': { midiType: 'cc', number: 32, channel: 'any', behavior: 'momentary' },
        'btn:undo': { midiType: 'cc', number: 33, channel: 'any', behavior: 'trigger' },
        'ctrl:padVol': { midiType: 'cc', number: 70, channel: 'any', behavior: 'absoluteCC' },
        'ctrl:padPitch': { midiType: 'cc', number: 71, channel: 'any', behavior: 'absoluteCC' },
        'ctrl:padPan': { midiType: 'cc', number: 72, channel: 'any', behavior: 'absoluteCC' },
      },
    },
  },
  {
    id: 'grid-64',
    name: '64-Pad Grid (All 4 Banks)',
    description: 'Direct 1-to-1 pad mapping across all 64 pads (Banks A–D, notes 36–99) + page navigation',
    state: {
      controllerName: 'My 64-Pad Grid',
      fileSlug: 'my-64-pad-grid',
      matchPatterns: ['Launchpad', 'APC mini', 'My 64-Pad Grid'],
      portFilter: 'MIDI',
      excludePatterns: [],
      alsoListen: '',
      outPort: '',
      apiVersion: 'tree',
      padMode: 'fixed64',
      padMapChannel: 'any',
      ownMappedCCsOnly: true,
      swallowButtonNotes: true,
      ledFeedback: {
        enabled: true,
        loadedVelocity: 41,
        playingVelocity: 127,
        emptyVelocity: 0,
        ledChannel: 1,
      },
      mappings: {
        ...makeFixed64Pads(36, 'any'),
        'btn:play': { midiType: 'cc', number: 91, channel: 'any', behavior: 'trigger' },
        'btn:record': { midiType: 'cc', number: 92, channel: 'any', behavior: 'trigger' },
        'btn:keys': { midiType: 'cc', number: 97, channel: 'any', behavior: 'trigger' },
        'btn:secSample': { midiType: 'cc', number: 104, channel: 'any', behavior: 'trigger' },
        'btn:secSequence': { midiType: 'cc', number: 105, channel: 'any', behavior: 'trigger' },
        'btn:secPerform': { midiType: 'cc', number: 106, channel: 'any', behavior: 'trigger' },
      },
    },
  },
  {
    id: 'perform-fx',
    name: 'Perform FX & Mixer Box',
    description: 'Punch-in buttons for Perform FX + HOLD latch + 4 bus faders & mutes',
    state: {
      controllerName: 'Koala Perform Box',
      fileSlug: 'koala-perform-box',
      matchPatterns: ['MIDI Fighter', 'Launch Control', 'Koala Perform Box'],
      portFilter: '',
      excludePatterns: [],
      alsoListen: '',
      outPort: '',
      apiVersion: 'tree',
      padMode: 'activeBank',
      padMapChannel: 'any',
      ownMappedCCsOnly: true,
      swallowButtonNotes: true,
      ledFeedback: {
        enabled: false,
        loadedVelocity: 64,
        playingVelocity: 127,
        emptyVelocity: 0,
        ledChannel: 1,
      },
      mappings: {
        'btn:performHold': { midiType: 'cc', number: 20, channel: 'any', behavior: 'trigger' },
        'perform:0': { midiType: 'note', number: 36, channel: 'any', behavior: 'performTouch', punchValue: 0.7 },
        'perform:1': { midiType: 'note', number: 37, channel: 'any', behavior: 'performTouch', punchValue: 0.75 },
        'perform:4': { midiType: 'note', number: 38, channel: 'any', behavior: 'performTouch', punchValue: 0.65 },
        'perform:5': { midiType: 'note', number: 39, channel: 'any', behavior: 'performTouch', punchValue: 0.7 },
        'perform:7': { midiType: 'cc', number: 16, channel: 'any', behavior: 'performSlider' },
        'perform:8': { midiType: 'note', number: 40, channel: 'any', behavior: 'performTouch', punchValue: 0.7 },
        'perform:9': { midiType: 'note', number: 41, channel: 'any', behavior: 'performTouch', punchValue: 0.8 },
        'perform:10': { midiType: 'note', number: 42, channel: 'any', behavior: 'performTouch', punchValue: 0.65 },
        'mixer:vol:1': { midiType: 'cc', number: 77, channel: 'any', behavior: 'absoluteCC' },
        'mixer:vol:2': { midiType: 'cc', number: 78, channel: 'any', behavior: 'absoluteCC' },
        'mixer:vol:3': { midiType: 'cc', number: 79, channel: 'any', behavior: 'absoluteCC' },
        'mixer:vol:4': { midiType: 'cc', number: 80, channel: 'any', behavior: 'absoluteCC' },
        'mixer:vol:main': { midiType: 'cc', number: 81, channel: 'any', behavior: 'absoluteCC' },
        'mixer:mute:1': { midiType: 'cc', number: 41, channel: 'any', behavior: 'trigger' },
        'mixer:mute:2': { midiType: 'cc', number: 42, channel: 'any', behavior: 'trigger' },
        'mixer:mute:3': { midiType: 'cc', number: 43, channel: 'any', behavior: 'trigger' },
        'mixer:mute:4': { midiType: 'cc', number: 44, channel: 'any', behavior: 'trigger' },
      },
    },
  },
  {
    id: 'blank',
    name: 'Blank Controller',
    description: 'Start from an empty canvas and map only the incoming MIDI controls you want',
    state: {
      controllerName: 'Custom MIDI Controller',
      fileSlug: 'custom-midi-controller',
      matchPatterns: ['My Controller'],
      portFilter: '',
      excludePatterns: [],
      alsoListen: '',
      outPort: '',
      apiVersion: 'tree',
      padMode: 'fixed64',
      padMapChannel: 'any',
      ownMappedCCsOnly: true,
      swallowButtonNotes: true,
      ledFeedback: {
        enabled: true,
        loadedVelocity: 64,
        playingVelocity: 127,
        emptyVelocity: 0,
        ledChannel: 1,
      },
      mappings: {},
    },
  },
];

export function clonePresetState(presetId) {
  const preset = PRESETS.find((p) => p.id === presetId) || PRESETS[0];
  return JSON.parse(JSON.stringify(preset.state));
}
