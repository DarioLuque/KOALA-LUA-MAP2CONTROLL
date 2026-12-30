import assert from 'node:assert/strict';
import { PRESETS, clonePresetState } from './public/js/presets.js';
import { detectConflicts, generateKoalaLua } from './public/js/lua-generator.js';

function checkBalancedLuaBlocks(lua, label) {
  assert.ok(lua.startsWith('--[[koala-controller'), `${label}: must start with koala-controller header`);
  assert.ok(lua.includes('local ctl = {}'), `${label}: must declare ctl table`);
  assert.ok(lua.trimEnd().endsWith('return ctl'), `${label}: must return ctl`);

  // Strip comments and string literals before counting block keywords
  const stripped = lua
    .replace(/--\[\[[\s\S]*?\]\]/g, '')
    .replace(/--[^\n]*/g, '')
    .replace(/"(?:\\.|[^"\\])*"/g, '""');

  const openers = (stripped.match(/\b(function|then|do)\b/g) || []).length;
  const elseifCount = (stripped.match(/\belseif\b/g) || []).length;
  const closers = (stripped.match(/\bend\b/g) || []).length;
  // Each `elseif ... then` adds a `then` without needing an extra `end`
  assert.equal(
    openers - elseifCount,
    closers,
    `${label}: unbalanced Lua blocks (openers=${openers}, elseif=${elseifCount}, end=${closers})`,
  );
}

for (const preset of PRESETS) {
  for (const apiVersion of ['tree', 'v2035']) {
    const st = clonePresetState(preset.id);
    st.apiVersion = apiVersion;
    const lua = generateKoalaLua(st);
    checkBalancedLuaBlocks(lua, `${preset.id}/${apiVersion}`);

    if (preset.id === 'beatmaker-16') {
      assert.ok(lua.includes('ctl.ownedCCs = {'), 'beatmaker-16 should declare ownedCCs');
      assert.ok(lua.includes('koala.setPadMap(build_pad_map())'), 'beatmaker-16 should dynamically refresh padMap');
      if (apiVersion === 'tree') {
        assert.ok(lua.includes('koala.pads.bank'), 'tree API should read koala.pads.bank');
        assert.ok(lua.includes('koala.touch("/mute", 1)'), 'tree API should use koala.touch');
        assert.ok(lua.includes('koala.set("/currPad/volume", data2 / 127)'), 'tree API should use koala.set');
      } else {
        assert.ok(lua.includes('koala.sampleBank()'), 'v2035 API should read koala.sampleBank()');
        assert.ok(lua.includes('koala.touchDown("/mute", 1)'), 'v2035 API should use koala.touchDown');
        assert.ok(lua.includes('koala.setControl("/currPad/volume", data2 / 127)'), 'v2035 API should use koala.setControl');
      }
    }

    if (preset.id === 'perform-fx') {
      assert.ok(lua.includes('koala.DO_NOT_MAP'), 'perform-fx note buttons should be swallowed via DO_NOT_MAP');
      if (apiVersion === 'tree') {
        assert.ok(lua.includes('koala.perform[0]:touch('), 'tree API should punch perform FX via tree method');
      } else {
        assert.ok(lua.includes('load_perform_fx()'), 'v2035 API should discover perform FX addresses');
      }
    }
  }
}

// Verify conflict detection
const conflictMappings = {
  'btn:play': { midiType: 'cc', number: 27, channel: 'any', behavior: 'trigger' },
  'btn:record': { midiType: 'cc', number: 27, channel: '1', behavior: 'trigger' },
  'btn:undo': { midiType: 'cc', number: 28, channel: '1', behavior: 'trigger' },
  'btn:redo': { midiType: 'cc', number: 28, channel: '2', behavior: 'trigger' },
};
const conflicts = detectConflicts(conflictMappings, 'fixed64');
assert.equal(conflicts.length, 1, 'should detect exactly 1 overlapping CC conflict (any vs ch 1), ignoring ch 1 vs ch 2');
assert.deepEqual(conflicts[0].targets.sort(), ['btn:play', 'btn:record']);

// Verify relative encoder + Program Change + Sequence Pattern generation
const customState = clonePresetState('blank');
customState.mappings = {
  'ctrl:padPitch': { midiType: 'cc', number: 10, channel: '1', behavior: 'relativeEncoder', encoderMode: 'twosComplement' },
  'seq:3': { midiType: 'pc', number: 3, channel: 'any', behavior: 'selectSequence' },
  'pad:0': { midiType: 'cc', number: 50, channel: 'any', behavior: 'pad' },
};
for (const apiVersion of ['tree', 'v2035']) {
  customState.apiVersion = apiVersion;
  const lua = generateKoalaLua(customState);
  checkBalancedLuaBlocks(lua, `custom/${apiVersion}`);
  assert.ok(lua.includes('koala.relativeCCDetents(data2, "twosComplement")'));
  assert.ok(lua.includes('if status == 0xC0 then'));
  if (apiVersion === 'tree') {
    assert.ok(lua.includes('koala.sequences.current = 3'));
    assert.ok(lua.includes('koala.pads[0]:press(data2)'));
  } else {
    assert.ok(lua.includes('koala.selectSequence(3)'));
    assert.ok(lua.includes('koala.padPressed(0, data2)'));
  }
}

console.log('All Koala Lua generator & conflict detection tests passed!');
