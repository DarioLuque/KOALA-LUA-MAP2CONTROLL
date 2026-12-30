// Deterministic Lua 5.4 script generator for Koala Sampler controller scripts.
// Supports both:
//   - "tree" (Koala 2.0.36+ Object Tree API from https://koalasampler.com/developer/lua/)
//   - "v2035" (Koala 2.0.35 Function API used by bundled scripts in elf-audio/koala-controller-scripts)

import { TARGET_BY_ID, midiNoteToName } from './koala-schema.js';

function luaString(str) {
  const escaped = String(str ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '')
    .replace(/\n/g, '\\n');
  return `"${escaped}"`;
}

function luaStringList(values) {
  const cleaned = values
    .map((v) => String(v).trim())
    .filter(Boolean);
  if (cleaned.length === 0) return '{"My MIDI Controller"}';
  return `{ ${cleaned.map(luaString).join(', ')} }`;
}

function formatChannelGuard(channel) {
  if (!channel || channel === 'any') return null;
  const chNum = Number(channel);
  if (!Number.isInteger(chNum) || chNum < 1 || chNum > 16) return null;
  return `ch == ${chNum}`;
}

export function formatMidiSummary(mapping) {
  if (!mapping) return 'Unmapped';
  const ch = mapping.channel && mapping.channel !== 'any' ? `Ch ${mapping.channel}` : 'Any Ch';
  if (mapping.midiType === 'note') {
    return `Note ${mapping.number} (${midiNoteToName(mapping.number)}) · ${ch}`;
  }
  if (mapping.midiType === 'cc') {
    return `CC ${mapping.number} · ${ch}`;
  }
  if (mapping.midiType === 'pc') {
    return `PC ${mapping.number} · ${ch}`;
  }
  return 'Unmapped';
}

export function formatMidiBadge(mapping) {
  if (!mapping) return '';
  if (mapping.midiType === 'note') {
    return `N${mapping.number} ${midiNoteToName(mapping.number)}`;
  }
  if (mapping.midiType === 'cc') {
    return `CC ${mapping.number}`;
  }
  if (mapping.midiType === 'pc') {
    return `PC ${mapping.number}`;
  }
  return '';
}

export function detectConflicts(mappings, padMode) {
  const buckets = new Map();
  const activeMappings = Object.entries(mappings).filter(([targetId, m]) => {
    if (!m) return false;
    const t = TARGET_BY_ID[targetId];
    if (!t) return false;
    if (padMode === 'activeBank' && t.kind === 'pad') return false;
    if (padMode === 'fixed64' && t.kind === 'activePad') return false;
    return true;
  });

  for (const [targetId, m] of activeMappings) {
    const key = `${m.midiType}:${m.number}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push({ targetId, mapping: m });
  }

  const conflicts = [];
  for (const [key, entries] of buckets.entries()) {
    if (entries.length < 2) continue;
    // Check if channels overlap (either same channel or one is 'any')
    let overlaps = false;
    for (let i = 0; i < entries.length; i++) {
      for (let j = i + 1; j < entries.length; j++) {
        const chA = entries[i].mapping.channel || 'any';
        const chB = entries[j].mapping.channel || 'any';
        if (chA === 'any' || chB === 'any' || Number(chA) === Number(chB)) {
          overlaps = true;
        }
      }
    }
    if (overlaps) {
      conflicts.push({
        key,
        targets: entries.map((e) => e.targetId),
        summary: formatMidiSummary(entries[0].mapping),
      });
    }
  }
  return conflicts;
}

export function generateKoalaLua(state) {
  const {
    controllerName = 'My Custom Controller',
    matchPatterns = ['My Controller'],
    portFilter = '',
    excludePatterns = [],
    alsoListen = '',
    outPort = '',
    apiVersion = 'tree', // 'tree' | 'v2035'
    padMode = 'fixed64', // 'fixed64' | 'activeBank'
    padMapChannel = 'any',
    ownMappedCCsOnly = true,
    swallowButtonNotes = true,
    ledFeedback = {
      enabled: true,
      loadedVelocity: 64,
      playingVelocity: 127,
      emptyVelocity: 0,
      ledChannel: 1,
    },
    mappings = {},
  } = state;

  const isTree = apiVersion === 'tree';
  const lines = [];

  // Partition active mappings according to padMode
  const padEntries = [];
  const activePadEntries = [];
  const buttonEntries = [];
  const controlEntries = [];
  const performEntries = [];

  for (const [targetId, m] of Object.entries(mappings)) {
    if (!m) continue;
    const target = TARGET_BY_ID[targetId];
    if (!target) continue;
    if (target.kind === 'pad') {
      if (padMode === 'fixed64') padEntries.push({ target, mapping: m });
    } else if (target.kind === 'activePad') {
      if (padMode === 'activeBank') activePadEntries.push({ target, mapping: m });
    } else if (target.kind === 'performFx') {
      performEntries.push({ target, mapping: m });
    } else if (target.kind === 'continuous') {
      controlEntries.push({ target, mapping: m });
    } else {
      buttonEntries.push({ target, mapping: m });
    }
  }

  padEntries.sort((a, b) => a.target.padIndex - b.target.padIndex);
  activePadEntries.sort((a, b) => a.target.localSlot - b.target.localSlot);
  performEntries.sort((a, b) => a.target.fxIndex - b.target.fxIndex);

  // Collect all CCs handled in midiReceived + Note-mapped non-pad actions
  const ownedCCSet = new Set();
  const swallowedNotes = new Set();
  const nonPadActions = [...buttonEntries, ...controlEntries, ...performEntries];

  // Also allow CC-mapped pads (handled via midiReceived -> pad:press / padPressed)
  const ccMappedPads = [];
  const noteMappedPads = [];
  for (const entry of padEntries) {
    if (entry.mapping.midiType === 'note') noteMappedPads.push(entry);
    else ccMappedPads.push(entry);
  }
  const ccMappedActivePads = [];
  const noteMappedActivePads = [];
  for (const entry of activePadEntries) {
    if (entry.mapping.midiType === 'note') noteMappedActivePads.push(entry);
    else ccMappedActivePads.push(entry);
  }

  for (const entry of [...nonPadActions, ...ccMappedPads, ...ccMappedActivePads]) {
    if (entry.mapping.midiType === 'cc') {
      ownedCCSet.add(Number(entry.mapping.number));
    } else if (entry.mapping.midiType === 'note' && swallowButtonNotes) {
      swallowedNotes.add(Number(entry.mapping.number));
    }
  }

  // -------------------------------------------------------------------------
  // 1. Metadata header block (--[[koala-controller ... ]])
  // -------------------------------------------------------------------------
  lines.push('--[[koala-controller');
  lines.push('{');
  lines.push(`    match = ${luaStringList(matchPatterns)},`);
  if (excludePatterns && excludePatterns.filter((x) => x.trim()).length > 0) {
    lines.push(`    exclude = ${luaStringList(excludePatterns)},`);
  }
  if (portFilter && portFilter.trim()) {
    const parts = portFilter.split(',').map((s) => s.trim()).filter(Boolean);
    lines.push(`    port = ${parts.length === 1 ? luaString(parts[0]) : luaStringList(parts)},`);
  }
  if (alsoListen && alsoListen.trim()) {
    const parts = alsoListen.split(',').map((s) => s.trim()).filter(Boolean);
    lines.push(`    alsoListen = ${parts.length === 1 ? luaString(parts[0]) : luaStringList(parts)},`);
  }
  if (outPort && outPort.trim()) {
    lines.push(`    outPort = ${luaString(outPort.trim())},`);
  }
  lines.push('}');
  lines.push(']]');
  lines.push('');
  lines.push(`-- Generated by Koala Lua Controller Mapper`);
  lines.push(
    `-- Target API: ${isTree ? 'Koala 2.0.36+ (Object Tree API)' : 'Koala 2.0.35 (Function API)'}`,
  );
  lines.push(`-- Drop into Koala's settings/controllers/ folder and reconnect your controller.`);
  lines.push('');
  lines.push('local ctl = {}');
  lines.push(`ctl.name = ${luaString(controllerName)}`);

  if (padMapChannel && padMapChannel !== 'any') {
    lines.push(`ctl.padMapChannel = ${Number(padMapChannel)}`);
  }

  // ownedCCs
  const sortedOwnedCCs = [...ownedCCSet].sort((a, b) => a - b);
  if (ownMappedCCsOnly && sortedOwnedCCs.length > 0) {
    lines.push('');
    lines.push('-- Only claim CCs handled by this script; all other CCs stay free for Koala MIDI Learn.');
    lines.push(`ctl.ownedCCs = { ${sortedOwnedCCs.join(', ')} }`);
  }

  // -------------------------------------------------------------------------
  // 2. Pad Mapping (fixed 64-pad table OR dynamic bank-following table)
  // -------------------------------------------------------------------------
  const hasBankRelative = padMode === 'activeBank';
  const sortedSwallowed = [...swallowedNotes].sort((a, b) => a - b);

  lines.push('');
  lines.push('-------------------------------------------------------------------------------');
  lines.push('-- Pad Mapping');
  lines.push('-------------------------------------------------------------------------------');

  if (hasBankRelative) {
    lines.push('local ACTIVE_BANK_PAD_NOTES = {');
    if (noteMappedActivePads.length === 0) {
      lines.push('    -- No hardware pad notes mapped yet');
    } else {
      for (const { target, mapping } of noteMappedActivePads) {
        lines.push(
          `    { note = ${mapping.number}, slot = ${target.localSlot} }, -- ${midiNoteToName(mapping.number)} -> Active Bank Pad ${target.localSlot + 1}`,
        );
      }
    }
    lines.push('}');
    lines.push('');
    lines.push('local function current_sample_bank()');
    lines.push(isTree ? '    return koala.pads.bank or 0' : '    return koala.sampleBank() or 0');
    lines.push('end');
    lines.push('');
    lines.push('local function build_pad_map()');
    lines.push('    local map = {}');
    lines.push('    local base = current_sample_bank() * 16');
    lines.push('    for _, entry in ipairs(ACTIVE_BANK_PAD_NOTES) do');
    lines.push('        map[entry.note] = base + entry.slot');
    lines.push('    end');
    if (sortedSwallowed.length > 0) {
      lines.push('    -- Swallow MIDI notes mapped to non-pad buttons so they never trigger pads');
      for (const n of sortedSwallowed) {
        lines.push(`    map[${n}] = koala.DO_NOT_MAP`);
      }
    }
    lines.push('    return map');
    lines.push('end');
    lines.push('');
    lines.push('ctl.padMap = build_pad_map()');
    lines.push('');
    lines.push('local function refresh_pad_map()');
    lines.push('    koala.setPadMap(build_pad_map())');
    lines.push('end');
  } else {
    lines.push('ctl.padMap = {');
    if (noteMappedPads.length === 0 && sortedSwallowed.length === 0) {
      lines.push('    -- Map pads in the editor to populate ctl.padMap');
    } else {
      for (const { target, mapping } of noteMappedPads) {
        lines.push(
          `    [${mapping.number}] = ${target.padIndex}, -- ${midiNoteToName(mapping.number)} -> Pad ${target.label}`,
        );
      }
      if (sortedSwallowed.length > 0) {
        lines.push('    -- Swallow MIDI notes used by custom buttons below');
        for (const n of sortedSwallowed) {
          lines.push(`    [${n}] = koala.DO_NOT_MAP,`);
        }
      }
    }
    lines.push('}');
  }

  // -------------------------------------------------------------------------
  // 3. LED Feedback Helpers (optional)
  // -------------------------------------------------------------------------
  const ledEnabled = Boolean(ledFeedback?.enabled);
  const hasLedPads =
    ledEnabled && (noteMappedPads.length > 0 || noteMappedActivePads.length > 0);
  const ledStatusByte = `0x${(0x90 + ((Number(ledFeedback?.ledChannel) || 1) - 1)).toString(16).toUpperCase()}`;

  if (hasLedPads) {
    lines.push('');
    lines.push('-------------------------------------------------------------------------------');
    lines.push('-- Pad LED Feedback (cached to save USB/Bluetooth bandwidth)');
    lines.push('-------------------------------------------------------------------------------');
    lines.push(`local LED_LOADED  = ${Number(ledFeedback.loadedVelocity) ?? 64}`);
    lines.push(`local LED_PLAYING = ${Number(ledFeedback.playingVelocity) ?? 127}`);
    lines.push(`local LED_EMPTY   = ${Number(ledFeedback.emptyVelocity) ?? 0}`);
    lines.push('local led_cache = {}');
    lines.push('local active_pads = {}');
    lines.push('');
    lines.push('local function send_pad_led(note, velocity)');
    lines.push('    if led_cache[note] == velocity then return end');
    lines.push('    led_cache[note] = velocity');
    lines.push(`    koala.sendMidi(${ledStatusByte}, note, velocity)`);
    lines.push('end');
    lines.push('');
    lines.push('local function pad_exists(pad)');
    if (isTree) {
      lines.push('    local p = koala.pads[pad]');
      lines.push('    return p ~= nil and p.exists == true');
    } else {
      lines.push('    return koala.padColour(pad) ~= nil');
    }
    lines.push('end');
    lines.push('');

    if (hasBankRelative) {
      lines.push('local function paint_all_pads()');
      lines.push('    local base = current_sample_bank() * 16');
      lines.push('    for _, entry in ipairs(ACTIVE_BANK_PAD_NOTES) do');
      lines.push('        local pad = base + entry.slot');
      lines.push('        local vel = LED_EMPTY');
      lines.push('        if active_pads[pad] then');
      lines.push('            vel = LED_PLAYING');
      lines.push('        elseif pad_exists(pad) then');
      lines.push('            vel = LED_LOADED');
      lines.push('        end');
      lines.push('        send_pad_led(entry.note, vel)');
      lines.push('    end');
      lines.push('end');
      lines.push('');
      lines.push('local function paint_pad(pad)');
      lines.push('    local base = current_sample_bank() * 16');
      lines.push('    local slot = pad - base');
      lines.push('    if slot < 0 or slot > 15 then return end');
      lines.push('    for _, entry in ipairs(ACTIVE_BANK_PAD_NOTES) do');
      lines.push('        if entry.slot == slot then');
      lines.push('            local vel = active_pads[pad] and LED_PLAYING or (pad_exists(pad) and LED_LOADED or LED_EMPTY)');
      lines.push('            send_pad_led(entry.note, vel)');
      lines.push('        end');
      lines.push('    end');
      lines.push('end');
    } else {
      lines.push('local PAD_TO_NOTE = {');
      for (const { target, mapping } of noteMappedPads) {
        lines.push(`    [${target.padIndex}] = ${mapping.number}, -- Pad ${target.label}`);
      }
      lines.push('}');
      lines.push('');
      lines.push('local function paint_pad(pad)');
      lines.push('    local note = PAD_TO_NOTE[pad]');
      lines.push('    if not note then return end');
      lines.push('    local vel = active_pads[pad] and LED_PLAYING or (pad_exists(pad) and LED_LOADED or LED_EMPTY)');
      lines.push('    send_pad_led(note, vel)');
      lines.push('end');
      lines.push('');
      lines.push('local function paint_all_pads()');
      lines.push('    for pad, _ in pairs(PAD_TO_NOTE) do');
      lines.push('        paint_pad(pad)');
      lines.push('    end');
      lines.push('end');
    }
  }

  // -------------------------------------------------------------------------
  // 4. Perform FX helpers (if any perform FX are mapped)
  // -------------------------------------------------------------------------
  if (performEntries.length > 0 && !isTree) {
    lines.push('');
    lines.push('-- Discover Perform FX addresses by position (Koala 2.0.35 API)');
    lines.push('local perform_fx = {}');
    lines.push('local function load_perform_fx()');
    lines.push('    perform_fx = {}');
    lines.push('    for _, c in ipairs(koala.controls()) do');
    lines.push('        if c.group == "perform" then perform_fx[c.position] = c end');
    lines.push('    end');
    lines.push('end');
    lines.push('load_perform_fx()');
  }

  // -------------------------------------------------------------------------
  // 5. Lifecycle callbacks: connected(), noteOn(), noteOff(), changed()
  // -------------------------------------------------------------------------
  if (hasLedPads || hasBankRelative || (!isTree && performEntries.length > 0)) {
    lines.push('');
    lines.push('-------------------------------------------------------------------------------');
    lines.push('-- Lifecycle Callbacks');
    lines.push('-------------------------------------------------------------------------------');
    lines.push('function ctl.connected()');
    if (!isTree && performEntries.length > 0) {
      lines.push('    load_perform_fx()');
    }
    if (hasBankRelative) {
      lines.push('    refresh_pad_map()');
    }
    if (hasLedPads) {
      lines.push('    led_cache = {}');
      lines.push('    active_pads = {}');
      lines.push('    paint_all_pads()');
    }
    lines.push('end');
  }

  if (hasLedPads) {
    lines.push('');
    lines.push('function ctl.noteOn(pad)');
    lines.push('    active_pads[pad] = true');
    lines.push('    paint_pad(pad)');
    lines.push('end');
    lines.push('');
    lines.push('function ctl.noteOff(pad)');
    lines.push('    active_pads[pad] = nil');
    lines.push('    paint_pad(pad)');
    lines.push('end');
  }

  if (hasLedPads || hasBankRelative) {
    lines.push('');
    lines.push('function ctl.changed(what)');
    if (hasBankRelative) {
      lines.push('    if what == "sampleBank" or what == "song" then');
      lines.push('        refresh_pad_map()');
      if (hasLedPads) {
        lines.push('        led_cache = {}');
        lines.push('        paint_all_pads()');
      }
      lines.push('    end');
    }
    if (hasLedPads) {
      lines.push('    if what == "pads" or what == "song" then');
      lines.push('        paint_all_pads()');
      lines.push('    end');
    }
    lines.push('end');
  }

  // -------------------------------------------------------------------------
  // 6. Incoming MIDI handler: ctl.midiReceived(bytes, port)
  // -------------------------------------------------------------------------
  const incomingHandlers = [
    ...buttonEntries,
    ...performEntries,
    ...controlEntries,
    ...ccMappedPads,
    ...ccMappedActivePads,
  ];

  if (incomingHandlers.length > 0) {
    lines.push('');
    lines.push('-------------------------------------------------------------------------------');
    lines.push('-- Incoming MIDI Mapping Handler');
    lines.push('-------------------------------------------------------------------------------');
    lines.push('function ctl.midiReceived(bytes, port)');
    lines.push('    if #bytes < 2 then return end');
    lines.push('    local status = bytes[1] & 0xF0');
    lines.push('    local ch = (bytes[1] & 0x0F) + 1');
    lines.push('    local data1 = bytes[2]');
    lines.push('    local data2 = bytes[3] or 0');
    lines.push('');

    const byType = {
      note: incomingHandlers.filter((h) => h.mapping.midiType === 'note'),
      cc: incomingHandlers.filter((h) => h.mapping.midiType === 'cc'),
      pc: incomingHandlers.filter((h) => h.mapping.midiType === 'pc'),
    };

    const emitActionBody = (entry, indent, isPressExpr, isReleaseExpr) => {
      const { target, mapping } = entry;
      const behavior = mapping.behavior || target.defaultBehavior;

      // Pads triggered via CC or PC
      if (target.kind === 'pad' || target.kind === 'activePad') {
        const padExpr =
          target.kind === 'activePad'
            ? `current_sample_bank() * 16 + ${target.localSlot}`
            : `${target.padIndex}`;
        lines.push(`${indent}if ${isPressExpr} then`);
        if (isTree) {
          lines.push(`${indent}    koala.pads[${padExpr}]:press(data2)`);
        } else {
          lines.push(`${indent}    koala.padPressed(${padExpr}, data2)`);
        }
        lines.push(`${indent}elseif ${isReleaseExpr} then`);
        if (isTree) {
          lines.push(`${indent}    koala.pads[${padExpr}]:release()`);
        } else {
          lines.push(`${indent}    koala.padReleased(${padExpr})`);
        }
        lines.push(`${indent}end`);
        return;
      }

      // Sequence pattern selection
      if (target.kind === 'sequence') {
        lines.push(`${indent}if ${isPressExpr} then`);
        if (isTree) {
          lines.push(`${indent}    koala.sequences.current = ${target.sequenceIndex}`);
        } else {
          lines.push(`${indent}    koala.selectSequence(${target.sequenceIndex})`);
        }
        lines.push(`${indent}end`);
        return;
      }

      // Perform FX
      if (target.kind === 'performFx') {
        const punchVal =
          typeof mapping.punchValue === 'number'
            ? mapping.punchValue
            : target.defaultPunchValue ?? 0.7;
        if (behavior === 'performSlider' && mapping.midiType === 'cc') {
          if (isTree) {
            lines.push(`${indent}if data2 > 0 then`);
            lines.push(`${indent}    koala.perform[${target.fxIndex}]:touch(data2 / 127)`);
            lines.push(`${indent}else`);
            lines.push(`${indent}    koala.perform[${target.fxIndex}]:lift()`);
            lines.push(`${indent}end`);
          } else {
            lines.push(`${indent}local fx = perform_fx[${target.fxIndex}]`);
            lines.push(`${indent}if fx then`);
            lines.push(`${indent}    if data2 > 0 then koala.touchDown(fx.address, data2 / 127) else koala.touchUp(fx.address) end`);
            lines.push(`${indent}end`);
          }
        } else {
          // Momentary punch-in button
          lines.push(`${indent}if ${isPressExpr} then`);
          if (isTree) {
            lines.push(`${indent}    koala.perform[${target.fxIndex}]:touch(${punchVal.toFixed(2)})`);
          } else {
            lines.push(`${indent}    local fx = perform_fx[${target.fxIndex}]`);
            lines.push(`${indent}    if fx then koala.touchDown(fx.address, ${punchVal.toFixed(2)}) end`);
          }
          lines.push(`${indent}elseif ${isReleaseExpr} then`);
          if (isTree) {
            lines.push(`${indent}    koala.perform[${target.fxIndex}]:lift()`);
          } else {
            lines.push(`${indent}    local fx = perform_fx[${target.fxIndex}]`);
            lines.push(`${indent}    if fx then koala.touchUp(fx.address) end`);
          }
          lines.push(`${indent}end`);
        }
        return;
      }

      // Continuous Controls (Absolute CC or Relative Encoder)
      if (target.kind === 'continuous') {
        if (behavior === 'relativeEncoder') {
          const encMode = mapping.encoderMode || 'binaryOffset';
          lines.push(`${indent}local detents = koala.relativeCCDetents(data2, ${luaString(encMode)})`);
          lines.push(`${indent}if detents ~= 0 then`);
          if (isTree) {
            lines.push(`${indent}    koala.step(${luaString(target.address)}, detents)`);
          } else {
            lines.push(`${indent}    koala.stepControl(${luaString(target.address)}, detents)`);
          }
          lines.push(`${indent}end`);
        } else {
          if (isTree) {
            lines.push(`${indent}koala.set(${luaString(target.address)}, data2 / 127)`);
          } else {
            lines.push(`${indent}koala.setControl(${luaString(target.address)}, data2 / 127)`);
          }
        }
        return;
      }

      // Play-only / Stop-only guarded transport buttons
      if (behavior === 'playOnly') {
        lines.push(`${indent}if ${isPressExpr} then`);
        const check = isTree ? 'not koala.transport.playing' : 'not koala.isPlaying()';
        lines.push(`${indent}    if ${check} then koala.trigger("/sequencer/play/toggle") end`);
        lines.push(`${indent}end`);
        return;
      }
      if (behavior === 'stopOnly') {
        lines.push(`${indent}if ${isPressExpr} then`);
        const check = isTree ? 'koala.transport.playing' : 'koala.isPlaying()';
        lines.push(`${indent}    if ${check} then koala.trigger("/sequencer/play/toggle") end`);
        lines.push(`${indent}end`);
        return;
      }

      // Momentary buttons (/mute, /solo, /edit)
      if (behavior === 'momentary') {
        lines.push(`${indent}if ${isPressExpr} then`);
        if (isTree) {
          lines.push(`${indent}    koala.touch(${luaString(target.address)}, 1)`);
        } else {
          lines.push(`${indent}    koala.touchDown(${luaString(target.address)}, 1)`);
        }
        lines.push(`${indent}elseif ${isReleaseExpr} then`);
        if (isTree) {
          lines.push(`${indent}    koala.lift(${luaString(target.address)})`);
        } else {
          lines.push(`${indent}    koala.touchUp(${luaString(target.address)})`);
        }
        lines.push(`${indent}end`);
        return;
      }

      // Standard button trigger
      lines.push(`${indent}if ${isPressExpr} then`);
      lines.push(`${indent}    koala.trigger(${luaString(target.address)})`);
      if (target.updatesBank && hasBankRelative) {
        lines.push(`${indent}    refresh_pad_map()`);
      }
      lines.push(`${indent}end`);
    };

    // 6a. MIDI Note handlers (Note On 0x90 / Note Off 0x80)
    if (byType.note.length > 0) {
      lines.push('    -- MIDI Note mappings (non-pad buttons & actions)');
      lines.push('    if status == 0x90 or status == 0x80 then');
      lines.push('        local pressed = (status == 0x90 and data2 > 0)');
      lines.push('        local released = (status == 0x80 or (status == 0x90 and data2 == 0))');
      byType.note.forEach((entry, idx) => {
        const chGuard = formatChannelGuard(entry.mapping.channel);
        const cond = chGuard
          ? `data1 == ${entry.mapping.number} and ${chGuard}`
          : `data1 == ${entry.mapping.number}`;
        const kw = idx === 0 ? 'if' : 'elseif';
        lines.push(`        ${kw} ${cond} then -- ${entry.target.label}`);
        emitActionBody(entry, '            ', 'pressed', 'released');
      });
      lines.push('        end');
      lines.push('        return');
      lines.push('    end');
      lines.push('');
    }

    // 6b. MIDI CC handlers (0xB0)
    if (byType.cc.length > 0) {
      lines.push('    -- MIDI Control Change (CC) mappings');
      lines.push('    if status == 0xB0 then');
      byType.cc.forEach((entry, idx) => {
        const chGuard = formatChannelGuard(entry.mapping.channel);
        const cond = chGuard
          ? `data1 == ${entry.mapping.number} and ${chGuard}`
          : `data1 == ${entry.mapping.number}`;
        const kw = idx === 0 ? 'if' : 'elseif';
        lines.push(`        ${kw} ${cond} then -- ${entry.target.label}`);
        emitActionBody(entry, '            ', 'data2 > 0', 'data2 == 0');
      });
      lines.push('        end');
      lines.push('        return');
      lines.push('    end');
      lines.push('');
    }

    // 6c. MIDI Program Change handlers (0xC0)
    if (byType.pc.length > 0) {
      lines.push('    -- MIDI Program Change (PC) mappings');
      lines.push('    if status == 0xC0 then');
      byType.pc.forEach((entry, idx) => {
        const chGuard = formatChannelGuard(entry.mapping.channel);
        const cond = chGuard
          ? `data1 == ${entry.mapping.number} and ${chGuard}`
          : `data1 == ${entry.mapping.number}`;
        const kw = idx === 0 ? 'if' : 'elseif';
        lines.push(`        ${kw} ${cond} then -- ${entry.target.label}`);
        emitActionBody(entry, '            ', 'true', 'false');
      });
      lines.push('        end');
      lines.push('        return');
      lines.push('    end');
    }

    lines.push('end');
  }

  lines.push('');
  lines.push('return ctl');
  lines.push('');

  return lines.join('\n');
}
