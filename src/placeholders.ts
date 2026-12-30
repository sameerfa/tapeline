// Placeholder one-shots for the Drum Rack pads. The SDK can't rename a pad
// or a Simpler, but a pad shows the name of the sample inside it. So every
// pad gets a short synthesised hit whose file is named after the pad
// ("snare.wav", "closed hat.wav"). It labels the pad, the JAM plays straight
// away, and dragging your own sample onto the pad replaces it.
//
// Pure: renders samples and WAV bytes, no file system, no Live.

const RATE = 44100;

/** File name shown on the pad: the label, with characters a file name can't hold swapped out. */
export function placeholderFileName(label: string): string {
  return `${label.replace(/\s*\/\s*/g, " or ").replace(/[^\w .-]/g, "").trim()}.wav`;
}

type Voice = { seconds: number; render: (t: number, i: number, noise: () => number) => number; highpass?: number };

const exp = (t: number, decay: number): number => Math.exp(-t / decay);
const sweep = (t: number, from: number, to: number, time: number): number => to + (from - to) * Math.exp(-t / time);

// Phase accumulators keep pitch sweeps click-free.
function sineSweep(from: number, to: number, time: number): (t: number) => number {
  let phase = 0;
  let last = 0;
  return (t) => {
    phase += 2 * Math.PI * sweep(t, from, to, time) * (t - last);
    last = t;
    return Math.sin(phase);
  };
}

function voiceFor(label: string): Voice {
  const l = label.toLowerCase();
  if (l.includes("kick")) {
    const osc = sineSweep(160, 45, 0.04);
    return { seconds: 0.5, render: (t) => osc(t) * exp(t, 0.18) };
  }
  if (l.includes("low tom")) {
    const osc = sineSweep(140, 90, 0.08);
    return { seconds: 0.5, render: (t) => osc(t) * exp(t, 0.16) };
  }
  if (l.includes("high tom")) {
    const osc = sineSweep(220, 150, 0.06);
    return { seconds: 0.4, render: (t) => osc(t) * exp(t, 0.12) };
  }
  if (l.includes("rim")) return { seconds: 0.08, render: (t, _i, n) => (Math.sin(2 * Math.PI * 1700 * t) * 0.7 + n() * 0.3) * exp(t, 0.012) };
  if (l.includes("snare")) return { seconds: 0.3, highpass: 0.97, render: (t, _i, n) => n() * exp(t, 0.07) + Math.sin(2 * Math.PI * 190 * t) * exp(t, 0.03) * 0.6 };
  if (l.includes("clap")) {
    // Three quick bursts, then the tail.
    return { seconds: 0.35, highpass: 0.95, render: (t, _i, n) => n() * (t < 0.03 ? exp(t % 0.01, 0.003) : exp(t - 0.03, 0.08)) };
  }
  if (l.includes("closed hat")) return { seconds: 0.08, highpass: 0.6, render: (t, _i, n) => n() * exp(t, 0.02) };
  if (l.includes("open hat")) return { seconds: 0.5, highpass: 0.6, render: (t, _i, n) => n() * exp(t, 0.15) };
  if (l.includes("shaker")) return { seconds: 0.12, highpass: 0.7, render: (t, _i, n) => n() * Math.min(1, t / 0.015) * exp(t, 0.035) * 0.7 };
  if (l.includes("ride")) {
    return { seconds: 1.2, highpass: 0.8, render: (t, _i, n) =>
      (n() * 0.4 + [3150, 4230, 5170].reduce((s, f) => s + Math.sin(2 * Math.PI * f * t), 0) * 0.2) * exp(t, 0.4) };
  }
  if (l.includes("impact")) {
    const osc = sineSweep(90, 38, 0.15);
    return { seconds: 2, render: (t, _i, n) => osc(t) * exp(t, 0.6) + n() * exp(t, 0.05) * 0.5 };
  }
  if (l.includes("riser")) return { seconds: 4, highpass: 0.9, render: (t, _i, n) => n() * (t / 4) ** 2 };
  if (l.includes("reverse")) return { seconds: 2, highpass: 0.85, render: (t, _i, n) => n() * exp(2 - t, 0.5) };
  if (l.includes("tape stop")) {
    const osc = sineSweep(220, 20, 0.35);
    return { seconds: 1, render: (t) => Math.sign(osc(t)) * 0.4 * (1 - t) };
  }
  return { seconds: 0.2, highpass: 0.8, render: (t, _i, n) => n() * exp(t, 0.05) };
}

/** Renders the placeholder hit for a pad label: mono, peaking at -6 dBFS, no click at the end. */
export function renderPlaceholder(label: string): Float32Array {
  const v = voiceFor(label);
  const length = Math.round(v.seconds * RATE);
  const out = new Float32Array(length);
  // Seeded noise: the same label always renders the same file.
  let seed = [...label].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
  const noise = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };
  let prevIn = 0;
  let prevOut = 0;
  let peak = 0;
  for (let i = 0; i < length; i++) {
    let x = v.render(i / RATE, i, noise);
    if (v.highpass !== undefined) {
      const y = v.highpass * (prevOut + x - prevIn);
      prevIn = x;
      prevOut = y;
      x = y;
    }
    out[i] = x;
    peak = Math.max(peak, Math.abs(x));
  }
  const gain = peak > 0 ? 0.5 / peak : 0;
  const fade = Math.min(length, Math.round(0.005 * RATE));
  for (let i = 0; i < length; i++) {
    const tail = i >= length - fade ? (length - i) / fade : 1;
    out[i] = (out[i] as number) * gain * tail;
  }
  return out;
}

/** 16-bit mono PCM WAV. */
export function wavBytes(samples: Float32Array, rate = RATE): Uint8Array {
  const data = samples.length * 2;
  const buf = new ArrayBuffer(44 + data);
  const v = new DataView(buf);
  const text = (at: number, s: string): void => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  v.setUint32(4, 36 + data, true);
  text(8, "WAVE");
  text(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, data, true);
  samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(s * 32767))), true));
  return new Uint8Array(buf);
}
