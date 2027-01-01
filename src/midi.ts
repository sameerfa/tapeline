// Minimal Standard MIDI File reader: notes only, timed in beats. Enough for
// chord packs and basslines (format 0 and 1, ticks-per-quarter timing).

export type MidiNote = { pitch: number; start: number; duration: number; velocity: number };

export function parseMidi(bytes: Uint8Array): MidiNote[] {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (at: number): string => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (bytes.length < 14 || text(0) !== "MThd") throw new Error("not a MIDI file");
  const headerLength = v.getUint32(4);
  const trackCount = v.getUint16(10);
  const division = v.getUint16(12);
  if (division & 0x8000) throw new Error("SMPTE timing not supported");
  const ppq = division || 480;

  const notes: MidiNote[] = [];
  let pos = 8 + headerLength;
  for (let t = 0; t < trackCount && pos + 8 <= bytes.length; t++) {
    if (text(pos) !== "MTrk") break;
    const end = Math.min(bytes.length, pos + 8 + v.getUint32(pos + 4));
    pos += 8;
    let tick = 0;
    let status = 0;
    const open = new Map<number, { tick: number; velocity: number }[]>();
    const vlq = (): number => {
      let n = 0;
      for (let i = 0; i < 4 && pos < end; i++) {
        const b = bytes[pos++] as number;
        n = (n << 7) | (b & 0x7f);
        if (!(b & 0x80)) break;
      }
      return n;
    };
    while (pos < end) {
      tick += vlq();
      let b = bytes[pos] as number;
      if (b & 0x80) {
        status = b;
        pos++;
      } else if (status === 0) {
        break; // running status with nothing to run on: corrupt
      }
      b = status;
      // Careful: `pos += vlq()` would read pos before vlq() moves it.
      if (b === 0xff) {
        pos++; // meta type
        const length = vlq();
        pos += length;
        status = 0;
        continue;
      }
      if (b === 0xf0 || b === 0xf7) {
        const length = vlq();
        pos += length;
        status = 0;
        continue;
      }
      const type = b & 0xf0;
      const d1 = bytes[pos++] as number;
      const d2 = type === 0xc0 || type === 0xd0 ? 0 : (bytes[pos++] as number);
      if (type === 0x90 && d2 > 0) {
        const list = open.get(d1) ?? [];
        list.push({ tick, velocity: d2 });
        open.set(d1, list);
      } else if (type === 0x80 || (type === 0x90 && d2 === 0)) {
        const on = open.get(d1)?.shift();
        if (on) notes.push({ pitch: d1, start: on.tick / ppq, duration: Math.max(1, tick - on.tick) / ppq, velocity: on.velocity });
      }
    }
    pos = end;
  }
  return notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}
