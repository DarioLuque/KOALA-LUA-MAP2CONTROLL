# Koala Lua Mapper

An interactive web app for mapping incoming MIDI messages (Notes, Control Changes, and Program Changes) to **Koala Sampler** pads, buttons, Perform FX, mixer channels, and knobs, then exporting a ready-to-install `.lua` controller script.

## Features

- **Interactive Koala Surface** covering all 4 pages:
  - **SAMPLE**: 16-Pad Active Bank mode (dynamically tracks Koala's active Sample Bank A–D via `koala.setPadMap`) or All 64 Pads (A–D), MPC bottom-left & Koala top-left auto-mapping, Pad Modes (`KEYS`, `MUTE`, `SOLO`, `EDIT`), Bank switching, pad toggles (`1-SHOT`, `LOOP`, `REV`), and selected-pad knobs (`/currPad/...`).
  - **SEQUENCE**: Transport buttons (`PLAY/STOP`, `START`, `STOP`, `REC`, `METRO`, `TAP`, `UNDO`, `REDO`), timing/bar/quantize controls, `BPM`/`SWING` knobs, and 16 Sequence Pattern launchers.
  - **PERFORM & MIXER**: `HOLD` toggle, all 16 Perform FX (momentary punch-in with depth slider or continuous CC slider), and Mixer Bus 1–4 + Main volume, mute, and solo controls.
  - **PAGES**: Direct & prev/next page navigation (`SAMPLE`, `SEQUENCE`, `PERFORM`).
- **Live Web MIDI Learn & Simulator**: Connect USB or Bluetooth MIDI controllers in the browser, arm MIDI Learn (`L`) with optional Quick Learn & Auto-Advance, or test mappings with simulated MIDI messages.
- **Koala API Compatibility**: Supports both **Koala 2.0.36+ (Object Tree API)** and **Koala 2.0.35 (Function API)**, generating valid Lua 5.4 scripts with `--[[koala-controller ... ]]` headers, `ctl.ownedCCs`, `koala.DO_NOT_MAP` note-swallowing, cached Pad LED feedback, and relative encoder decoding (`koala.relativeCCDetents`).
- **Presets & Project Save/Import**: Includes starter templates (16-Pad Beatmaker, 64-Pad Grid, Perform FX & Mixer Box, Blank) plus JSON project save/import.

## Running Locally

Requires Node.js 20+.

```bash
npm start
```

Then open `http://localhost:8080`.

Run the generator test suite:

```bash
npm test
```

## Installing Your Exported `.lua` Script in Koala Sampler

Copy your downloaded `.lua` file into Koala's `settings/controllers` directory, then plug in (or unplug & re-plug) your MIDI controller:

- **macOS**: `~/Music/Koala Sampler/settings/controllers`
- **Windows**: `Documents\Koala Sampler\settings\controllers`
- **Linux**: `~/Documents/Koala Sampler/settings/controllers`
- **Android**: `Android/data/com.elf.koalasampler/files/settings/controllers`
