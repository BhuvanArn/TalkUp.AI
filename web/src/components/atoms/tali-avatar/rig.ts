/**
 * Animation rig for Tali's face (direction C "Regard").
 *
 * Plain DOM, outside React: every frame writes SVG attributes directly instead
 * of re-rendering. Each value of the pose is tweened on its own channel and
 * restarts from where it is, so any state change can interrupt another.
 * With reduced motion every change snaps to its final pose.
 */
import {
  GAZE,
  type Pose,
  type Ribbon,
  type TaliGaze,
  type TaliSize,
  type TaliState,
  buildSpeech,
  flat,
  group,
  mixPose,
  posesFor,
  prng,
  ribbonPath,
} from './geometry';

export interface RigParts {
  face: SVGGElement;
  eyes: SVGGElement;
  mouthGroup: SVGGElement;
  cheeks: SVGGElement;
  eyeL: SVGPathElement;
  eyeR: SVGPathElement;
  mouth: SVGPathElement;
  cheekL: SVGCircleElement;
  cheekR: SVGCircleElement;
}

type Ease = (t: number) => number;
const E = {
  linear: (t: number) => t,
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  outQuart: (t: number) => 1 - Math.pow(1 - t, 4),
  outQuint: (t: number) => 1 - Math.pow(1 - t, 5),
  inQuad: (t: number) => t * t,
  inOutCubic: (t: number) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
} satisfies Record<string, Ease>;

const EYES = ['eL', 'eR'];
const CHEEKS = ['bL', 'bR'];
const ALL = ['eL', 'eR', 'm', 'bL', 'bR', 'f', 'g'];

/**
 * Never shown. Replies are not streamed yet, so while Tali writes the mouth
 * follows these sentences for a believable rhythm (vowels, pauses at full
 * stops). Once the side panel (backlog G2) streams the reply, `talk` should
 * follow the real text instead.
 */
const BABBLE = [
  'Je regarde votre offre, puis on prépare trois questions.',
  'Pour cet entretien, commencez par votre projet le plus récent.',
  'Bonne idée. Voici comment je la formulerais.',
];

const fx = (n: number) => (Math.round(n * 100) / 100).toString();

const pick = (pose: Pose, groups: string[]): Pose => {
  const o: Pose = {};
  for (const k in pose) if (groups.includes(k.split('.')[0])) o[k] = pose[k];
  return o;
};

interface Tween {
  to: number;
  t0: number;
  dur: number;
  ease: Ease;
  from: number | null;
}

const now = () =>
  typeof performance !== 'undefined' ? performance.now() : Date.now();
const nextFrame = (cb: (t: number) => void): number =>
  typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame(cb)
    : (setTimeout(() => cb(now()), 16) as unknown as number);
const cancelFrame = (id: number) =>
  typeof cancelAnimationFrame === 'function'
    ? cancelAnimationFrame(id)
    : clearTimeout(id);

export class TaliRig {
  private readonly P;
  private v: Pose;
  /** Per channel, a queue: a delayed tween waits its turn, a newer one supersedes what was queued after it. */
  private tw: Record<string, Tween[]> = {};
  private raf = 0;
  private token = 0;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  private idle = false;
  private destroyed = false;
  private readonly rnd: () => number;
  state: TaliState = 'repos';
  gaze: TaliGaze = 'person';

  constructor(
    private readonly parts: RigParts,
    size: TaliSize,
    private readonly reducedMotion: () => boolean,
    initial: TaliState = 'repos',
    seed = size,
  ) {
    this.P = posesFor(size);
    this.rnd = prng(seed * 7919);
    this.state = initial;
    this.v = { ...this.poseOf(initial) };
    this.render(this.v);
    // Born talking (the "Tali is writing…" row): setState('parle') would be a
    // no-op, so start the mouth here.
    if (initial === 'parle' && !reducedMotion()) void this.talk(this.token);
  }

  private poseOf(state: TaliState): Pose {
    if (state === 'parle') {
      return this.reducedMotion() ? this.P.parleStill : this.P.repos;
    }
    return this.P[state];
  }

  private gazePose(g: TaliGaze): Pose {
    const k = this.P.k;
    return flat({ g: { x: GAZE[g].x * k, y: GAZE[g].y * k } });
  }

  private render(v: Pose) {
    const p = this.parts;
    const f = group<{ tx: number; ty: number; rot: number }>(v, 'f');
    const g = group<{ x: number; y: number }>(v, 'g');
    const S = this.P.k * 56;
    p.face.setAttribute(
      'transform',
      `translate(${fx(f.tx)} ${fx(f.ty)}) rotate(${fx(f.rot)} ${S / 2} ${fx(S * 0.58)})`,
    );
    // Gaze parallax: the eyes lead, the mouth and cheeks follow less.
    p.eyes.setAttribute('transform', `translate(${fx(g.x)} ${fx(g.y)})`);
    p.mouthGroup.setAttribute(
      'transform',
      `translate(${fx(g.x * 0.72)} ${fx(g.y * 0.8)})`,
    );
    p.cheeks.setAttribute(
      'transform',
      `translate(${fx(g.x * 0.5)} ${fx(g.y * 0.6)})`,
    );
    p.eyeL.setAttribute('d', ribbonPath(group<Ribbon>(v, 'eL')));
    p.eyeR.setAttribute('d', ribbonPath(group<Ribbon>(v, 'eR')));
    p.mouth.setAttribute('d', ribbonPath(group<Ribbon>(v, 'm')));
    for (const [name, el] of [
      ['bL', p.cheekL],
      ['bR', p.cheekR],
    ] as const) {
      const c = group<{ x: number; y: number; r: number; o: number }>(v, name);
      el.setAttribute('cx', fx(c.x));
      el.setAttribute('cy', fx(c.y));
      el.setAttribute('r', fx(Math.max(0, c.r)));
      el.setAttribute('opacity', fx(Math.max(0, c.o)));
    }
  }

  private tween(
    pose: Pose,
    groups: string[],
    dur: number,
    ease: Ease,
    delay = 0,
  ) {
    const target = pick(pose, groups);
    const t = now();
    if (this.reducedMotion()) {
      dur = 0;
      delay = 0;
    }
    const t0 = t + delay;
    for (const k in target) {
      const queue = (this.tw[k] ?? []).filter((q) => q.t0 < t0);
      queue.push({ to: target[k], t0, dur, ease, from: null });
      this.tw[k] = queue;
    }
    this.wake();
  }

  private wake() {
    if (!this.raf && !this.destroyed) {
      this.raf = nextFrame(() => this.step(now()));
    }
  }

  private step(t: number) {
    this.raf = 0;
    if (this.destroyed) return;
    let busy = false;
    for (const k in this.tw) {
      const queue = this.tw[k];
      // A later tween that has started takes over from the current value.
      while (queue.length > 1 && queue[1].t0 <= t) queue.shift();
      const tw = queue[0];
      if (t < tw.t0) {
        busy = true;
        continue;
      }
      if (tw.from === null) tw.from = this.v[k];
      const p = tw.dur <= 0 ? 1 : Math.min(1, (t - tw.t0) / tw.dur);
      this.v[k] = tw.from + (tw.to - tw.from) * tw.ease(p);
      if (p >= 1) {
        this.v[k] = tw.to;
        queue.shift();
        if (queue.length) busy = true;
        else delete this.tw[k];
      } else {
        busy = true;
      }
    }
    this.render(this.v);
    if (busy) this.wake();
  }

  /** Resolves after `ms`: true if no state change came in between and the rig is alive. */
  private wait(ms: number, tk: number) {
    return new Promise<boolean>((res) =>
      setTimeout(() => res(tk === this.token && !this.destroyed), ms),
    );
  }

  setState(next: TaliState) {
    if (next === this.state) return;
    const tk = ++this.token;
    this.state = next;
    if (this.reducedMotion()) {
      this.tween(
        { ...this.poseOf(next), ...this.gazePose(this.restingGaze()) },
        ALL,
        0,
        E.linear,
      );
      return;
    }
    if (next === 'sourire') {
      this.tween(this.P.sourire, EYES, 160, E.outQuart);
      this.tween(this.P.sourire, ['m'], 220, E.outQuint, 30);
      this.tween(this.P.sourire, CHEEKS, 240, E.outQuart, 50);
      this.tween(this.P.sourire, ['g'], 180, E.outQuart);
      // A small nod: the face drops 1.5 px and comes back.
      this.tween(
        flat({ f: { tx: 0, ty: 1.5 * this.P.k, rot: 0 } }),
        ['f'],
        120,
        E.outCubic,
      );
      this.tween(this.P.sourire, ['f'], 240, E.inOutCubic, 120);
    } else if (next === 'clin') {
      this.tween(this.P.clin, ['f', 'g'], 220, E.outQuart);
      this.tween(this.P.clin, ['eL'], 140, E.outCubic, 40);
      this.tween(this.P.clin, ['eR'], 90, E.inQuad, 60);
      this.tween(this.P.clin, ['m'], 200, E.outQuart, 60);
      this.tween(this.P.clin, CHEEKS, 200, E.outQuart, 60);
    } else {
      this.tween(this.P.repos, ['m'], 200, E.inOutCubic);
      this.tween(this.P.repos, EYES, 180, E.outCubic, 20);
      this.tween(this.P.repos, CHEEKS, 220, E.inOutCubic);
      this.tween(this.P.repos, ['f'], 220, E.inOutCubic);
      if (next === 'parle') {
        void this.talk(tk);
      } else {
        this.tween(this.gazePose(this.gaze), ['g'], 170, E.outQuart);
      }
    }
  }

  private restingGaze(): TaliGaze {
    return this.state === 'parle' ? 'person' : this.gaze;
  }

  setGaze(g: TaliGaze) {
    if (g === this.gaze) return;
    this.gaze = g;
    if (this.state === 'repos') this.look(g);
  }

  /** A saccade comes with a blink, as it does for people. */
  private look(g: TaliGaze) {
    if (this.reducedMotion()) {
      this.tween(this.gazePose(g), ['g'], 0, E.linear);
      return;
    }
    if (this.state === 'repos' || this.state === 'parle') {
      this.tween(this.P.blink, EYES, 60, E.inQuad);
      this.tween(this.P.repos, EYES, 130, E.outCubic, 90);
    }
    this.tween(this.gazePose(g), ['g'], 170, E.outQuart, 20);
  }

  /** Looks at the text being written; the mouth follows a syllable rhythm. */
  private async talk(tk: number) {
    if (!(await this.wait(240, tk))) return;
    this.look('text');
    let n = Math.floor(this.rnd() * BABBLE.length);
    while (tk === this.token && !this.destroyed) {
      const { events, total } = buildSpeech(
        BABBLE[n % BABBLE.length],
        this.rnd,
      );
      n++;
      let elapsed = 0;
      for (const e of events) {
        if (!(await this.wait(e.t - elapsed, tk))) return;
        elapsed = e.t;
        const V = this.P.visemes;
        if (e.kind === 'open' && e.vis) {
          this.tween(
            mixPose(flat({ m: V.M }), flat({ m: V[e.vis] }), e.amp ?? 1),
            ['m'],
            72,
            E.outCubic,
          );
        } else if (e.kind === 'shut') {
          this.tween(flat({ m: V.M }), ['m'], 58, E.inOutCubic);
        } else if (e.kind === 'soft') {
          this.tween(flat({ m: V.S }), ['m'], 84, E.inOutCubic);
        } else {
          this.tween(this.P.repos, ['m'], 170, E.inOutCubic);
          if (e.stop) {
            // Back to the person at each full stop, then to the text again.
            this.tween(this.gazePose('person'), ['g'], 150, E.outQuart, 40);
            this.tween(this.gazePose('text'), ['g'], 150, E.outQuart, 330);
          }
        }
      }
      if (!(await this.wait(total - elapsed + 300, tk))) return;
    }
  }

  setIdle(on: boolean) {
    this.idle = on;
    clearTimeout(this.idleTimer);
    if (on) this.scheduleIdle();
  }

  private scheduleIdle() {
    this.idleTimer = setTimeout(
      () => {
        if (!this.idle || this.destroyed) return;
        if (this.state === 'repos' && !this.reducedMotion()) {
          if (this.rnd() < 0.55) this.blink();
          else this.glance();
        }
        this.scheduleIdle();
      },
      2400 + this.rnd() * 3200,
    );
  }

  private blink() {
    this.tween(this.P.blink, EYES, 70, E.inQuad);
    this.tween(this.P.repos, EYES, 140, E.outCubic, 100);
  }

  private glance() {
    const k = this.P.k;
    const base = GAZE[this.gaze];
    const to = flat({
      g: {
        x: (base.x + (this.rnd() - 0.5) * 2.4) * k,
        y: (base.y + (this.rnd() - 0.5) * 1) * k,
      },
    });
    this.tween(to, ['g'], 130, E.outQuart);
    this.tween(
      this.gazePose(this.gaze),
      ['g'],
      150,
      E.outQuart,
      700 + this.rnd() * 700,
    );
  }

  destroy() {
    this.destroyed = true;
    this.token++;
    clearTimeout(this.idleTimer);
    if (this.raf) cancelFrame(this.raf);
  }
}
