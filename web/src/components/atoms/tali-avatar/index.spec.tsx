import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildSpeech, posesFor, prng, ribbonPath, tilePath } from './geometry';
import { TaliAvatar } from './index';
import { TaliRig } from './rig';

const setReducedMotion = (reduce: boolean) => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reduce && query.includes('reduce'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
};

const makeParts = () => {
  const ns = 'http://www.w3.org/2000/svg';
  const g = () => document.createElementNS(ns, 'g');
  const p = () => document.createElementNS(ns, 'path');
  const c = () => document.createElementNS(ns, 'circle');
  return {
    face: g(),
    eyes: g(),
    mouthGroup: g(),
    cheeks: g(),
    eyeL: p(),
    eyeR: p(),
    mouth: p(),
    cheekL: c(),
    cheekR: c(),
  };
};

describe('geometry', () => {
  it('draws a closed tile path inside its box', () => {
    const d = tilePath(32);
    expect(d.startsWith('M')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    expect(Math.min(...nums)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...nums)).toBeLessThanOrEqual(32);
  });

  it('draws every pose of every size as a valid outline', () => {
    for (const size of [24, 32, 56] as const) {
      const P = posesFor(size);
      for (const pose of [P.repos, P.sourire, P.clin, P.parleStill, P.blink]) {
        const keys = Object.keys(pose).filter((k) => k.startsWith('eL.'));
        expect(keys.length).toBeGreaterThan(0);
      }
      for (const v of Object.values(P.visemes)) {
        expect(ribbonPath(v)).toMatch(/^M[\d. L-]+Z$/);
      }
    }
  });

  it('hides the cheeks at 24 px only', () => {
    expect(posesFor(24).sourire['bL.o']).toBe(0);
    expect(posesFor(32).sourire['bL.o']).toBeGreaterThan(0);
  });

  it('turns text into a mouth timeline that rests on full stops', () => {
    const { events, total } = buildSpeech('Bonjour. On y va, ok ?', prng(1));
    expect(total).toBeGreaterThan(0);
    expect(events.some((e) => e.kind === 'open' && e.vis === 'O')).toBe(true);
    expect(events.some((e) => e.kind === 'shut')).toBe(true);
    expect(events.some((e) => e.kind === 'rest' && e.stop)).toBe(true);
    expect(events.some((e) => e.kind === 'rest' && !e.stop)).toBe(true);
    // Events are in time order.
    expect(events.map((e) => e.t)).toEqual(
      events.map((e) => e.t).sort((a, b) => a - b),
    );
  });
});

describe('TaliRig', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Drive frames from the fake clock.
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) =>
      setTimeout(() => cb(performance.now()), 16),
    );
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('renders its first pose at once', () => {
    const parts = makeParts();
    const rig = new TaliRig(parts, 56, () => false, 'sourire');
    expect(parts.mouth.getAttribute('d')).toMatch(/^M/);
    expect(Number(parts.cheekL.getAttribute('opacity'))).toBeGreaterThan(0);
    rig.destroy();
  });

  it('animates towards a new state and settles on it', () => {
    const parts = makeParts();
    const rig = new TaliRig(parts, 56, () => false);
    const before = parts.mouth.getAttribute('d');
    rig.setState('sourire');
    vi.advanceTimersByTime(40);
    const during = parts.mouth.getAttribute('d');
    vi.advanceTimersByTime(1000);
    const after = parts.mouth.getAttribute('d');
    expect(during).not.toBe(before);
    expect(after).not.toBe(during);

    const ref = makeParts();
    const refRig = new TaliRig(ref, 56, () => false, 'sourire');
    expect(after).toBe(ref.mouth.getAttribute('d'));
    refRig.destroy();
    rig.destroy();
  });

  it('snaps without movement when motion is reduced', () => {
    const parts = makeParts();
    const rig = new TaliRig(parts, 32, () => true);
    rig.setState('clin');
    vi.advanceTimersByTime(16);
    const ref = makeParts();
    const refRig = new TaliRig(ref, 32, () => true, 'clin');
    expect(parts.eyeR.getAttribute('d')).toBe(ref.eyeR.getAttribute('d'));
    refRig.destroy();
    rig.destroy();
  });

  it('keeps moving its mouth while it talks, then stops', async () => {
    const parts = makeParts();
    const rig = new TaliRig(parts, 24, () => false);
    rig.setState('parle');
    const shapes = new Set<string | null>();
    let lookedAway = false;
    for (let i = 0; i < 120; i++) {
      // Async: the talking loop awaits between syllables.
      await vi.advanceTimersByTimeAsync(25);
      shapes.add(parts.mouth.getAttribute('d'));
      // Looks at the text it writes.
      if (parts.eyes.getAttribute('transform') !== 'translate(0 0)') {
        lookedAway = true;
      }
    }
    expect(shapes.size).toBeGreaterThan(5);
    expect(lookedAway).toBe(true);

    rig.setState('repos');
    await vi.advanceTimersByTimeAsync(1000);
    const settled = parts.mouth.getAttribute('d');
    await vi.advanceTimersByTimeAsync(1000);
    expect(parts.mouth.getAttribute('d')).toBe(settled);
    expect(parts.eyes.getAttribute('transform')).toBe('translate(0 0)');
    rig.destroy();
  });

  it('looks where it is told, and blinks or glances when idle', () => {
    const parts = makeParts();
    const rig = new TaliRig(parts, 32, () => false);
    rig.setGaze('field');
    vi.advanceTimersByTime(400);
    const field = parts.eyes.getAttribute('transform');
    expect(field).not.toBe('translate(0 0)');

    rig.setIdle(true);
    const seen = new Set<string | null>();
    for (let i = 0; i < 1000; i++) {
      vi.advanceTimersByTime(20);
      seen.add(parts.eyeL.getAttribute('d'));
      seen.add(parts.eyes.getAttribute('transform'));
    }
    expect(seen.size).toBeGreaterThan(2);
    rig.setIdle(false);
    rig.destroy();
  });
});

describe('TaliAvatar', () => {
  afterEach(() => setReducedMotion(false));

  it('is decorative and sized to its master', () => {
    setReducedMotion(false);
    const { container } = render(<TaliAvatar size={32} />);
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('width', '32');
    expect(svg).toHaveAttribute('data-state', 'repos');
    expect(svg.querySelectorAll('path').length).toBe(4);
  });

  it('follows its state prop', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) =>
      setTimeout(() => cb(performance.now()), 16),
    );
    setReducedMotion(true);
    const { container, rerender, unmount } = render(<TaliAvatar size={56} />);
    const mouth = () => container.querySelectorAll('path')[1].getAttribute('d');
    const idle = mouth();
    rerender(<TaliAvatar size={56} state="sourire" gaze="text" idle />);
    expect(container.querySelector('svg')).toHaveAttribute(
      'data-state',
      'sourire',
    );
    await vi.advanceTimersByTimeAsync(100);
    expect(mouth()).not.toBe(idle);
    unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('talks when it is mounted talking, and keeps its state across a size change', async () => {
    // The "Tali is writing…" row mounts the avatar already in `parle`.
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) =>
      setTimeout(() => cb(performance.now()), 16),
    );
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
    setReducedMotion(false);
    const { container, rerender, unmount } = render(
      <TaliAvatar size={24} state="parle" />,
    );
    const mouth = () => container.querySelectorAll('path')[1].getAttribute('d');
    const shapes = new Set<string | null>();
    for (let i = 0; i < 80; i++) {
      await vi.advanceTimersByTimeAsync(25);
      shapes.add(mouth());
    }
    expect(shapes.size).toBeGreaterThan(5);

    rerender(<TaliAvatar size={32} state="parle" />);
    shapes.clear();
    for (let i = 0; i < 80; i++) {
      await vi.advanceTimersByTimeAsync(25);
      shapes.add(mouth());
    }
    expect(shapes.size).toBeGreaterThan(5);
    unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
});
