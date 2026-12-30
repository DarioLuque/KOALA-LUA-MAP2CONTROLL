// Web MIDI API wrapper with live port discovery, message decoding, and virtual MIDI testing

import { midiNoteToName } from './koala-schema.js';

export class MidiEngine {
  constructor({ onMessage, onPortsChanged, onStatusChanged }) {
    this.onMessage = onMessage;
    this.onPortsChanged = onPortsChanged;
    this.onStatusChanged = onStatusChanged;
    this.access = null;
    this.selectedInputId = 'all';
    this.inputs = [];
    this.supported = typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
  }

  async connect() {
    if (!this.supported) {
      this.onStatusChanged?.({
        state: 'unsupported',
        message: 'Web MIDI unavailable in this browser (manual & virtual MIDI still work)',
      });
      return false;
    }

    try {
      this.access = await navigator.requestMIDIAccess({ sysex: false });
      this.access.onstatechange = () => this.refreshPorts();
      this.refreshPorts();
      return true;
    } catch (err) {
      this.onStatusChanged?.({
        state: 'error',
        message: `MIDI access denied or unavailable: ${err?.message || 'Permission error'}`,
      });
      return false;
    }
  }

  refreshPorts() {
    if (!this.access) return;
    const list = [];
    for (const input of this.access.inputs.values()) {
      list.push({
        id: input.id,
        name: input.name || 'Unnamed MIDI Port',
        manufacturer: input.manufacturer || '',
        state: input.state,
      });
      input.onmidimessage = (evt) => this.handleRawMessage(input, evt.data);
    }
    this.inputs = list;
    this.onPortsChanged?.(list);

    if (list.length === 0) {
      this.onStatusChanged?.({
        state: 'waiting',
        message: 'Web MIDI ready — plug in a USB/Bluetooth MIDI controller or use manual/virtual input',
      });
    } else {
      this.onStatusChanged?.({
        state: 'connected',
        message: `${list.length} MIDI input${list.length === 1 ? '' : 's'} connected`,
      });
    }
  }

  setSelectedInput(inputId) {
    this.selectedInputId = inputId || 'all';
  }

  handleRawMessage(input, data) {
    if (!data || data.length < 2) return;
    if (this.selectedInputId !== 'all' && input.id !== this.selectedInputId) return;

    const status = data[0] & 0xf0;
    // Ignore clock / active sensing / sysex
    if (data[0] >= 0xf0) return;

    const channel = (data[0] & 0x0f) + 1;
    const d1 = data[1];
    const d2 = data.length > 2 ? data[2] : 0;

    let decoded = null;
    if (status === 0x90 && d2 > 0) {
      decoded = {
        midiType: 'note',
        isPress: true,
        number: d1,
        value: d2,
        channel,
        portName: input.name || 'MIDI Input',
        label: `Note On ${d1} (${midiNoteToName(d1)}) vel ${d2}`,
      };
    } else if (status === 0x80 || (status === 0x90 && d2 === 0)) {
      decoded = {
        midiType: 'note',
        isPress: false,
        number: d1,
        value: 0,
        channel,
        portName: input.name || 'MIDI Input',
        label: `Note Off ${d1} (${midiNoteToName(d1)})`,
      };
    } else if (status === 0xb0) {
      decoded = {
        midiType: 'cc',
        isPress: d2 > 0,
        number: d1,
        value: d2,
        channel,
        portName: input.name || 'MIDI Input',
        label: `CC ${d1} = ${d2}`,
      };
    } else if (status === 0xc0) {
      decoded = {
        midiType: 'pc',
        isPress: true,
        number: d1,
        value: 127,
        channel,
        portName: input.name || 'MIDI Input',
        label: `Program Change ${d1}`,
      };
    }

    if (decoded) {
      decoded.timestamp = Date.now();
      this.onMessage?.(decoded);
    }
  }

  simulateMessage({ midiType, number, value = 127, channel = 1 }) {
    const num = Math.max(0, Math.min(127, Number(number) || 0));
    const ch = Math.max(1, Math.min(16, Number(channel) || 1));
    const val = Math.max(0, Math.min(127, Number(value) || 0));

    const label =
      midiType === 'note'
        ? `Note On ${num} (${midiNoteToName(num)}) vel ${val}`
        : midiType === 'cc'
          ? `CC ${num} = ${val}`
          : `Program Change ${num}`;

    this.onMessage?.({
      midiType,
      isPress: val > 0 || midiType === 'pc',
      number: num,
      value: val,
      channel: ch,
      portName: 'Virtual MIDI',
      label,
      simulated: true,
      timestamp: Date.now(),
    });
  }
}
