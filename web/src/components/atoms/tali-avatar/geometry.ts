/**
 * Tali's face, direction C "Regard" (docs/design/pistes/tali-avatar-accueil).
 *
 * Pure geometry, no DOM: a superellipse tile and a face drawn with "ribbons"
 * (a quadratic curve thickened into a filled polygon with round caps). A pose
 * is a flat record of numbers, so any two poses can be interpolated.
 *
 * One optical master per size (24, 32, 56 px): small sizes get thicker strokes
 * and wider eyes so the face stays legible, not a scaled-down 56.
 */

export type TaliSize = 24 | 32 | 56;
export type TaliState = 'repos' | 'sourire' | 'clin' | 'parle';
export type Viseme = 'A' | 'E' | 'O' | 'U' | 'M' | 'S';

export interface Ribbon {
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
  /** Thickness at the ends (round caps). */
  w0: number;
  /** Thickness in the middle. */
  w1: number;
  /** Shape of the bulge (sin^pw). */
  pw: number;
  /** Vertical stretch around the middle line (open eyes are oval). */
  sy: number;
  /** Share of the bulge sent downwards (0.9: the jaw drops, the top lip holds). */
  bias: number;
}

/** Flat pose: `group.key` → number, e.g. `eL.x0`, `bR.o`, `g.x`. */
export type Pose = Record<string, number>;

interface Master {
  S: TaliSize;
  /** Stroke. */
  sw: number;
  /** Half gap between the eyes. */
  eDX: number;
  /** Open eye: y, diameter, vertical stretch. */
  eY: number;
  eD: number;
  eSy: number;
  /** Closed happy eye arc: half width, peak y, ends y. */
  aHW: number;
  aPk: number;
  aEnd: number;
  /** Wide smile: half width, ends y, bottom y. */
  sHW: number;
  sEnd: number;
  sBot: number;
  /** Resting smile. */
  rHW: number;
  rEnd: number;
  rBot: number;
  /** Cheek: gap, y, radius, opacity (0 at 24 px: a 3 px blush reads as dirt). */
  bDX: number;
  bY: number;
  bR: number;
  bO: number;
}

const MASTERS: Record<TaliSize, Master> = {
  56: {
    S: 56,
    sw: 2.75,
    eDX: 8.6,
    eY: 25.6,
    eD: 5.2,
    eSy: 1.12,
    aHW: 4,
    aPk: 23.6,
    aEnd: 27.2,
    sHW: 12.6,
    sEnd: 35.4,
    sBot: 41.8,
    rHW: 6.2,
    rEnd: 36.4,
    rBot: 39.4,
    bDX: 14.2,
    bY: 32,
    bR: 3.3,
    bO: 0.24,
  },
  32: {
    S: 32,
    sw: 2,
    eDX: 5.1,
    eY: 14.8,
    eD: 3.3,
    eSy: 1.1,
    aHW: 2.5,
    aPk: 13.4,
    aEnd: 15.7,
    sHW: 7.4,
    sEnd: 20.4,
    sBot: 24.2,
    rHW: 3.8,
    rEnd: 21,
    rBot: 22.9,
    bDX: 8.4,
    bY: 18.4,
    bR: 2,
    bO: 0.24,
  },
  24: {
    S: 24,
    sw: 1.75,
    eDX: 4,
    eY: 11.1,
    eD: 2.7,
    eSy: 1.08,
    aHW: 2,
    aPk: 10,
    aEnd: 11.9,
    sHW: 5.6,
    sEnd: 15.4,
    sBot: 18.3,
    rHW: 3,
    rEnd: 15.8,
    rBot: 17.3,
    bDX: 6.4,
    bY: 13.8,
    bR: 1.5,
    bO: 0,
  },
};

const fx = (n: number) => (Math.round(n * 100) / 100).toString();
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Lamé superellipse |x|^n + |y|^n = 1, exponent 4.6: close to the app's cards. */
export function tilePath(S: number, n = 4.6, steps = 120): string {
  const a = S / 2;
  let d = '';
  for (let i = 0; i < steps; i++) {
    const t = (2 * Math.PI * i) / steps;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const x = a + a * Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
    const y = a + a * Math.sign(s) * Math.pow(Math.abs(s), 2 / n);
    d += (i ? 'L' : 'M') + fx(x) + ' ' + fx(y);
  }
  return d + 'Z';
}

/** A ribbon as a filled outline, with round caps. */
export function ribbonPath(o: Ribbon): string {
  const N = 22;
  const CAP = 7;
  const top: [number, number][] = [];
  const bot: [number, number][] = [];
  const tan = (t: number): [number, number] => {
    let dx = 2 * ((1 - t) * (o.cx - o.x0) + t * (o.x1 - o.cx));
    let dy = 2 * ((1 - t) * (o.cy - o.y0) + t * (o.y1 - o.cy));
    let len = Math.hypot(dx, dy);
    if (len < 1e-3) {
      dx = o.x1 - o.x0;
      dy = o.y1 - o.y0;
      len = Math.hypot(dx, dy);
    }
    if (len < 1e-4) return [1, 0];
    return [dx / len, dy / len];
  };
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const m = 1 - t;
    const x = m * m * o.x0 + 2 * m * t * o.cx + t * t * o.x1;
    const y = m * m * o.y0 + 2 * m * t * o.cy + t * t * o.y1;
    const [tx, ty] = tan(t);
    const nx = ty;
    const ny = -tx;
    const extra = (o.w1 - o.w0) * Math.pow(Math.sin(Math.PI * t), o.pw);
    const hu = o.w0 / 2 + (extra * (1 - o.bias)) / 2;
    const hd = o.w0 / 2 + (extra * (1 + o.bias)) / 2;
    top.push([x + nx * hu, y + ny * hu]);
    bot.push([x - nx * hd, y - ny * hd]);
  }
  const r = o.w0 / 2;
  const pts: [number, number][] = [];
  const [ax, ay] = tan(0);
  for (let k = 0; k <= CAP; k++) {
    const ph = -Math.PI / 2 + (Math.PI * k) / CAP;
    pts.push([
      o.x0 + r * (-ax * Math.cos(ph) + ay * Math.sin(ph)),
      o.y0 + r * (-ay * Math.cos(ph) - ax * Math.sin(ph)),
    ]);
  }
  for (let i = 1; i < N; i++) pts.push(top[i]);
  const [bx, by] = tan(1);
  for (let k = 0; k <= CAP; k++) {
    const ph = Math.PI / 2 - (Math.PI * k) / CAP;
    pts.push([
      o.x1 + r * (bx * Math.cos(ph) + by * Math.sin(ph)),
      o.y1 + r * (by * Math.cos(ph) - bx * Math.sin(ph)),
    ]);
  }
  for (let i = N - 1; i > 0; i--) pts.push(bot[i]);
  const py = (o.y0 + o.y1) / 2;
  let d = '';
  for (let i = 0; i < pts.length; i++) {
    d +=
      (i ? 'L' : 'M') + fx(pts[i][0]) + ' ' + fx(py + (pts[i][1] - py) * o.sy);
  }
  return d + 'Z';
}

const dot = (cx: number, y: number, D: number, sy: number): Ribbon => ({
  x0: cx - 0.01,
  y0: y,
  cx,
  cy: y,
  x1: cx + 0.01,
  y1: y,
  w0: D,
  w1: D,
  pw: 2,
  sy,
  bias: 0,
});

const arc = (
  cx: number,
  hw: number,
  pk: number,
  end: number,
  w: number,
): Ribbon => ({
  x0: cx - hw,
  y0: end,
  cx,
  cy: 2 * pk - end,
  x1: cx + hw,
  y1: end,
  w0: w,
  w1: w,
  pw: 2,
  sy: 1,
  bias: 0,
});

const smile = (
  C: number,
  hw: number,
  end: number,
  bot: number,
  w0: number,
  w1: number,
  bias: number,
  pw: number,
): Ribbon => ({
  x0: C - hw,
  y0: end,
  cx: C,
  cy: 2 * bot - end,
  x1: C + hw,
  y1: end,
  w0,
  w1,
  pw,
  sy: 1,
  bias,
});

export const flat = (groups: Record<string, object>): Pose => {
  const out: Pose = {};
  for (const g in groups) {
    const group = groups[g] as Record<string, number>;
    for (const k in group) out[`${g}.${k}`] = group[k];
  }
  return out;
};

export const mixPose = (A: Pose, B: Pose, t: number): Pose => {
  const o: Pose = {};
  for (const k in A) o[k] = lerp(A[k], B[k] ?? A[k], t);
  return o;
};

/** Read one group (`eL`, `m`, `g`…) back out of a flat pose. */
export const group = <T>(pose: Pose, name: string): T => {
  const o: Record<string, number> = {};
  const p = `${name}.`;
  for (const k in pose) if (k.startsWith(p)) o[k.slice(p.length)] = pose[k];
  return o as T;
};

export interface Poses {
  repos: Pose;
  sourire: Pose;
  clin: Pose;
  /** Mouth half open, held: talking with reduced motion. */
  parleStill: Pose;
  blink: Pose;
  visemes: Record<Viseme, Ribbon>;
  /** Scale of the 56 px design units at this size. */
  k: number;
}

const NEUTRAL = { f: { tx: 0, ty: 0, rot: 0 }, g: { x: 0, y: 0 } };

const cache = new Map<TaliSize, Poses>();

export function posesFor(size: TaliSize): Poses {
  const hit = cache.get(size);
  if (hit) return hit;
  const M = MASTERS[size];
  const C = M.S / 2;
  const k = M.S / 56;
  const sw = M.sw;
  const eDot = (s: number, grow = 1, dy = 0) =>
    dot(C + s * M.eDX, M.eY + dy, M.eD * grow, M.eSy);
  const eArc = (s: number, dy = 0) =>
    arc(C + s * M.eDX, M.aHW, M.aPk + dy, M.aEnd + dy, sw);
  const cheek = (s: number, up: number, sc: number, o: number) => ({
    x: C + s * M.bDX,
    y: M.bY + up * k,
    r: M.bR * sc,
    o: M.bO * o,
  });
  const soft = smile(C, M.rHW, M.rEnd, M.rBot, sw, sw, 0.9, 1);
  const wide = smile(C, M.sHW, M.sEnd, M.sBot, sw, sw, 0.9, 1);

  // Talking mouths, derived from the resting smile line.
  const y = M.rEnd - 0.2 * k;
  const v = (hw: number, dy: number, depth: number, open: number) =>
    smile(
      C,
      hw * k,
      y + dy * k,
      y + (dy + depth) * k,
      sw,
      sw + open * k,
      0.9,
      0.8,
    );
  const round = (hw: number, dy: number, d: number, sy: number): Ribbon => ({
    x0: C - hw * k,
    y0: y + dy * k,
    cx: C,
    cy: y + dy * k,
    x1: C + hw * k,
    y1: y + dy * k,
    w0: d * k,
    w1: d * k,
    pw: 0.8,
    sy,
    bias: 0.9,
  });
  const visemes: Record<Viseme, Ribbon> = {
    A: v(6.6, 0, 0.9, 7.2),
    E: v(9.4, -0.2, 1.6, 4.2),
    O: round(1.3, 3, 6, 1.12),
    U: round(0.7, 2.6, 4.4, 1.1),
    M: v(6.2, 0.9, 1.3, 0),
    S: v(7.8, 0.2, 2.2, 1.7),
  };

  const repos = flat({
    eL: eDot(-1),
    eR: eDot(1),
    m: soft,
    bL: cheek(-1, 0.9, 0.86, 0.7),
    bR: cheek(1, 0.9, 0.86, 0.7),
    ...NEUTRAL,
  });
  const sourire = flat({
    eL: eArc(-1),
    eR: eArc(1),
    m: wide,
    bL: cheek(-1, 0, 1, 1),
    bR: cheek(1, 0, 1, 1),
    ...NEUTRAL,
  });
  const clin = flat({
    eL: eDot(-1, 1.06, -0.3 * k),
    eR: eArc(1, 0.5 * k),
    m: {
      x0: C - M.sHW * 0.78,
      y0: M.sEnd + 1.1 * k,
      cx: C + 2 * k,
      cy: 2 * M.sBot - M.sEnd - 1.2 * k,
      x1: C + M.sHW * 0.97,
      y1: M.sEnd - 1 * k,
      w0: sw,
      w1: sw,
      pw: 1,
      sy: 1,
      bias: 0.9,
    },
    bL: cheek(-1, 0.7, 0.9, 0.75),
    bR: cheek(1, -0.9, 1.12, 1.1),
    f: { tx: 0, ty: 0, rot: 5 },
    g: { x: 0.8 * k, y: 0 },
  });
  const closed = (s: number): Ribbon => ({
    x0: C + s * M.eDX - M.eD * 0.62,
    y0: M.eY + M.eD * 0.1,
    cx: C + s * M.eDX,
    cy: M.eY + M.eD * 0.36,
    x1: C + s * M.eDX + M.eD * 0.62,
    y1: M.eY + M.eD * 0.1,
    w0: sw * 0.92,
    w1: sw * 0.92,
    pw: 2,
    sy: 1,
    bias: 0,
  });
  const poses: Poses = {
    repos,
    sourire,
    clin,
    parleStill: {
      ...repos,
      ...mixPose(flat({ m: visemes.M }), flat({ m: visemes.A }), 0.8),
    },
    blink: flat({ eL: closed(-1), eR: closed(1) }),
    visemes,
    k,
  };
  cache.set(size, poses);
  return poses;
}

/** Where Tali looks, in 56 px design units (eyes lead, mouth and cheeks follow less). */
export const GAZE = {
  person: { x: 0, y: 0 },
  field: { x: 0.8, y: 2.4 },
  text: { x: 2.6, y: 0.8 },
} as const;
export type TaliGaze = keyof typeof GAZE;

export interface SpeechEvent {
  t: number;
  kind: 'open' | 'shut' | 'soft' | 'rest';
  vis?: Viseme;
  amp?: number;
  stop?: boolean;
}

/**
 * Text → mouth timeline: one shape per syllable (vowel groups), closed on
 * m/b/p, relaxed on spaces, at rest on commas and full stops. The last syllable
 * before a pause opens the widest, as in spoken French.
 */
export function buildSpeech(
  text: string,
  rnd: () => number,
): { events: SpeechEvent[]; total: number } {
  const CH = 54;
  const low = text.toLowerCase();
  const isV = (c: string) => 'aàâeéèêëiîïoôuùûüyœ'.includes(c);
  const ev: SpeechEvent[] = [];
  let t = 0;
  let last = -999;
  let i = 0;
  while (i < low.length) {
    const c = low[i];
    if (isV(c)) {
      let j = i;
      while (j < low.length && isV(low[j])) j++;
      const g = low.slice(i, j);
      let vis: Viseme = 'E';
      if (/^(ou|u|ù|û)/.test(g)) vis = 'U';
      else if (/^(o|ô|au|eau)/.test(g)) vis = 'O';
      else if (/^(a|à|â|oi)/.test(g) && !g.startsWith('ai')) vis = 'A';
      if (
        'nm'.includes(low[j] || ' ') &&
        !isV(low[j + 1] || ' ') &&
        vis !== 'U'
      ) {
        vis = 'O';
      }
      if (t - last >= 96) {
        ev.push({ t, kind: 'open', vis, amp: 0.66 + rnd() * 0.34 });
        last = t;
      }
      t += CH * (j - i);
      i = j;
      continue;
    }
    if (c === ' ') {
      ev.push({ t, kind: 'soft' });
      t += CH * 1.2;
    } else if (',;:'.includes(c)) {
      ev.push({ t, kind: 'rest', stop: false });
      t += CH + 200;
    } else if ('.!?'.includes(c)) {
      ev.push({ t, kind: 'rest', stop: true });
      t += CH + 380;
    } else {
      if ('mbp'.includes(c)) ev.push({ t, kind: 'shut' });
      t += CH;
    }
    i++;
  }
  for (let n = 0; n < ev.length; n++) {
    if (ev[n].kind !== 'rest') continue;
    for (let q = n - 1; q >= 0; q--) {
      if (ev[q].kind === 'open') {
        ev[q].amp = 1;
        break;
      }
    }
  }
  const out: SpeechEvent[] = [];
  ev.forEach((e, n) => {
    out.push(e);
    const next = ev[n + 1];
    if (e.kind === 'shut' && (!next || next.t - e.t > 130)) {
      out.push({ t: e.t + 96, kind: 'soft' });
    }
  });
  return { events: out, total: t };
}

/** Small deterministic PRNG (mulberry32), so idle life is testable. */
export const prng = (seed: number) => () => {
  let a = (seed = (seed + 0x6d2b79f5) | 0);
  a = Math.imul(a ^ (a >>> 15), 1 | a);
  a = (a + Math.imul(a ^ (a >>> 7), 61 | a)) ^ a;
  return ((a ^ (a >>> 14)) >>> 0) / 4294967296;
};
