import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAudioPlayback } from './useAudioPlayback';

// Shared mocks (re-used by later tests in this file).
class MockAudioBufferSourceNode {
  buffer: unknown = null;
  onended: (() => void) | null = null;
  connect = vi.fn();
  start = vi.fn();
  stop = vi.fn();
}

class MockAudioContext {
  state = 'running';
  currentTime = 0;
  destination = {};
  createGain = vi.fn(() => ({ gain: { value: 1 }, connect: vi.fn() }));
  resume = vi.fn().mockResolvedValue(undefined);
  close = vi.fn().mockResolvedValue(undefined);
  decodeAudioData = vi.fn().mockResolvedValue({ duration: 1 });
  createBufferSource = vi.fn(() => new MockAudioBufferSourceNode());
}

function buildPacket(audioChunks: string[]) {
  return {
    type: 'sts_result',
    key: 'k',
    stream_id: 's',
    format: 'audio',
    timestamp: 1,
    data: JSON.stringify({
      type: 'sts_result',
      transcription: 'hi',
      response: 'hello there',
      audio_chunks: audioChunks,
    }),
  };
}

describe('useAudioPlayback', () => {
  beforeEach(() => {
    global.AudioContext = vi.fn(
      () => new MockAudioContext(),
    ) as unknown as typeof AudioContext;
    global.atob = (b64: string) =>
      Buffer.from(b64, 'base64').toString('binary');
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('ignores messages that are not sts_result', () => {
    const { result, rerender } = renderHook(
      ({ message }) => useAudioPlayback({ message }),
      { initialProps: { message: { type: 'pong' } as unknown } },
    );
    expect(result.current.isAiSpeaking).toBe(false);
    rerender({ message: { type: 'error', data: '{}' } as unknown });
    expect(result.current.isAiSpeaking).toBe(false);
  });

  it('does not speak on a valid sts_result with empty audio_chunks', () => {
    const { result } = renderHook(() =>
      useAudioPlayback({ message: buildPacket([]) as unknown }),
    );
    expect(result.current.isAiSpeaking).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('plays audio_chunks and sets isAiSpeaking true, then false on end', async () => {
    const sources: MockAudioBufferSourceNode[] = [];
    const ctx = new MockAudioContext();
    ctx.createBufferSource = vi.fn(() => {
      const s = new MockAudioBufferSourceNode();
      sources.push(s);
      return s;
    });
    global.AudioContext = vi.fn(() => ctx) as unknown as typeof AudioContext;

    const { result, rerender } = renderHook(
      ({ message }) => useAudioPlayback({ message }),
      { initialProps: { message: null as unknown } },
    );

    await act(async () => {
      rerender({ message: buildPacket(['QUFB', 'QkJC']) as unknown });
    });

    await waitFor(() => expect(result.current.isAiSpeaking).toBe(true));
    expect(ctx.decodeAudioData).toHaveBeenCalledTimes(2);
    expect(sources.length).toBe(2);
    expect(sources[0].start).toHaveBeenCalledWith(0);
    expect(sources[1].start).toHaveBeenCalledWith(1);

    await act(async () => {
      sources[sources.length - 1].onended?.();
    });
    expect(result.current.isAiSpeaking).toBe(false);
  });

  it('defers simulationComplete until the closing farewell audio finishes', async () => {
    const sources: MockAudioBufferSourceNode[] = [];
    const ctx = new MockAudioContext();
    ctx.createBufferSource = vi.fn(() => {
      const s = new MockAudioBufferSourceNode();
      sources.push(s);
      return s;
    });
    global.AudioContext = vi.fn(() => ctx) as unknown as typeof AudioContext;

    const completePacket = {
      type: 'sts_result',
      data: JSON.stringify({
        type: 'sts_result',
        transcription: '',
        response: 'Merci, au revoir.',
        audio_chunks: ['QUFB'],
        simulation_complete: true,
      }),
    };

    const { result, rerender } = renderHook(
      ({ message }) => useAudioPlayback({ message }),
      { initialProps: { message: null as unknown } },
    );

    await act(async () => {
      rerender({ message: completePacket as unknown });
    });

    // While the farewell audio is still playing, completion must NOT be signaled
    // yet — otherwise the workspace tears down the socket mid-speech.
    await waitFor(() => expect(result.current.isAiSpeaking).toBe(true));
    expect(result.current.simulationComplete).toBe(false);

    await act(async () => {
      sources[sources.length - 1].onended?.();
    });
    expect(result.current.isAiSpeaking).toBe(false);
    expect(result.current.simulationComplete).toBe(true);
  });

  it('signals simulationComplete immediately when the closing turn has no audio', () => {
    const noAudioComplete = {
      type: 'sts_result',
      data: JSON.stringify({
        type: 'sts_result',
        transcription: '',
        response: '',
        audio_chunks: [],
        simulation_complete: true,
      }),
    };

    const { result } = renderHook(() =>
      useAudioPlayback({ message: noAudioComplete as unknown }),
    );

    expect(result.current.simulationComplete).toBe(true);
    expect(result.current.isAiSpeaking).toBe(false);
  });

  it('stopPlayback stops sources and clears isAiSpeaking', async () => {
    const sources: MockAudioBufferSourceNode[] = [];
    const ctx = new MockAudioContext();
    ctx.createBufferSource = vi.fn(() => {
      const s = new MockAudioBufferSourceNode();
      sources.push(s);
      return s;
    });
    global.AudioContext = vi.fn(() => ctx) as unknown as typeof AudioContext;

    const { result, rerender } = renderHook(
      ({ message }) => useAudioPlayback({ message }),
      { initialProps: { message: null as unknown } },
    );
    await act(async () => {
      rerender({ message: buildPacket(['QUFB']) as unknown });
    });
    await waitFor(() => expect(result.current.isAiSpeaking).toBe(true));

    act(() => result.current.stopPlayback());
    expect(result.current.isAiSpeaking).toBe(false);
    expect(sources[0].stop).toHaveBeenCalled();
  });

  it('sets error on malformed data', () => {
    const { result, rerender } = renderHook(
      ({ message }) => useAudioPlayback({ message }),
      { initialProps: { message: null as unknown } },
    );
    act(() => {
      rerender({
        message: { type: 'sts_result', data: 'not-json' } as unknown,
      });
    });
    expect(result.current.error).toBe('Malformed AI answer payload');
    expect(result.current.isAiSpeaking).toBe(false);
  });

  it('exposes the transcription and response from the latest sts_result', () => {
    const { result, rerender } = renderHook(
      ({ message }) => useAudioPlayback({ message }),
      { initialProps: { message: null as unknown } },
    );
    expect(result.current.transcript).toBeNull();

    rerender({ message: buildPacket([]) as unknown });
    expect(result.current.transcript).toEqual({
      transcription: 'hi',
      response: 'hello there',
      transcriptionShownEarly: false,
    });
  });

  describe('early transcription', () => {
    const early = (text: string) => ({
      type: 'transcription',
      key: 'k',
      stream_id: 's',
      format: 'text',
      timestamp: 1,
      data: JSON.stringify({ type: 'transcription', request_id: 7, text }),
    });

    const renderPlayback = () =>
      renderHook(({ message }) => useAudioPlayback({ message }), {
        initialProps: { message: null as unknown },
      });

    it('shows the candidate text and waits for the recruiter', () => {
      const { result, rerender } = renderPlayback();

      rerender({ message: early('hi') });

      expect(result.current.candidateTurn).toEqual({ id: 1, text: 'hi' });
      expect(result.current.isRecruiterThinking).toBe(true);
      expect(result.current.transcript).toBeNull();
    });

    it('marks the reply transcription as already shown', () => {
      const { result, rerender } = renderPlayback();

      rerender({ message: early('hi') });
      rerender({ message: buildPacket([]) });

      expect(result.current.isRecruiterThinking).toBe(false);
      expect(result.current.transcript).toEqual({
        transcription: 'hi',
        response: 'hello there',
        transcriptionShownEarly: true,
      });
    });

    it('keeps a different reply transcription to show', () => {
      const { result, rerender } = renderPlayback();

      rerender({ message: early('something else') });
      rerender({ message: buildPacket([]) });

      expect(result.current.transcript?.transcriptionShownEarly).toBe(false);
    });

    it('gives the same turn said twice a new transcript', () => {
      const { result, rerender } = renderPlayback();

      rerender({ message: buildPacket([]) });
      const first = result.current.transcript;
      rerender({ message: early('hi') });
      rerender({ message: buildPacket([]) });

      expect(result.current.transcript).not.toBe(first);
      expect(result.current.transcript?.transcriptionShownEarly).toBe(true);
      expect(result.current.candidateTurn?.id).toBe(1);
    });

    it.each([
      ['an error', { type: 'error', data: '{"type":"warning"}' }],
      [
        'a silent reply',
        {
          type: 'sts_result',
          data: JSON.stringify({
            type: 'sts_result',
            transcription: '',
            response: '',
            audio_chunks: [],
          }),
        },
      ],
    ])('stops waiting on %s', (_name, packet) => {
      const { result, rerender } = renderPlayback();

      rerender({ message: early('hi') });
      rerender({ message: packet });

      expect(result.current.isRecruiterThinking).toBe(false);
      expect(result.current.transcript).toBeNull();
    });

    it.each([
      ['empty text', early('  ')],
      ['malformed data', { type: 'transcription', data: 'not-json' }],
    ])('ignores a transcription with %s', (_name, packet) => {
      const { result, rerender } = renderPlayback();

      rerender({ message: packet });

      expect(result.current.candidateTurn).toBeNull();
      expect(result.current.isRecruiterThinking).toBe(false);
      expect(result.current.error).toBeNull();
    });

    it('forgets the wait when the socket drops', () => {
      const { result, rerender } = renderHook(
        ({ message, connected }) => useAudioPlayback({ message, connected }),
        { initialProps: { message: null as unknown, connected: true } },
      );

      const message = early('hi');
      rerender({ message, connected: true });
      rerender({ message, connected: false });

      expect(result.current.isRecruiterThinking).toBe(false);
    });

    it('forgets the wait when the interview changes', () => {
      const { result, rerender } = renderHook(
        ({ message, interviewID }) =>
          useAudioPlayback({ message, interviewID }),
        { initialProps: { message: null as unknown, interviewID: 'a' } },
      );

      const message = early('hi');
      rerender({ message, interviewID: 'a' });
      rerender({ message, interviewID: 'b' });

      expect(result.current.isRecruiterThinking).toBe(false);
      expect(result.current.candidateTurn).toBeNull();
    });
  });

  it('keeps transcript null for non-sts_result messages', () => {
    const { result } = renderHook(() =>
      useAudioPlayback({ message: { type: 'pong' } as unknown }),
    );
    expect(result.current.transcript).toBeNull();
  });

  it('keeps transcript null when sts_result data is malformed', () => {
    const { result, rerender } = renderHook(
      ({ message }) => useAudioPlayback({ message }),
      { initialProps: { message: null as unknown } },
    );
    act(() => {
      rerender({
        message: { type: 'sts_result', data: 'not-json' } as unknown,
      });
    });
    expect(result.current.transcript).toBeNull();
  });

  it('skips undecodable chunks but still plays the rest', async () => {
    const ctx = new MockAudioContext();
    ctx.decodeAudioData = vi
      .fn()
      .mockRejectedValueOnce(new Error('bad chunk'))
      .mockResolvedValueOnce({ duration: 1 });
    global.AudioContext = vi.fn(() => ctx) as unknown as typeof AudioContext;

    const { result, rerender } = renderHook(
      ({ message }) => useAudioPlayback({ message }),
      { initialProps: { message: null as unknown } },
    );
    await act(async () => {
      rerender({ message: buildPacket(['QUFB', 'QkJC']) as unknown });
    });
    await waitFor(() => expect(result.current.isAiSpeaking).toBe(true));
    expect(ctx.createBufferSource).toHaveBeenCalledTimes(1);
  });

  it('delegates audio to the avatar in avatar playback mode', async () => {
    const { result, rerender } = renderHook(
      ({ message }) => useAudioPlayback({ message, playbackMode: 'avatar' }),
      { initialProps: { message: null as unknown } },
    );

    await act(async () => {
      rerender({ message: buildPacket(['QUFB']) as unknown });
    });

    await waitFor(() => expect(result.current.isAiSpeaking).toBe(true));
    expect(result.current.speechTurn).toEqual({
      id: 1,
      response: 'hello there',
      audioChunks: ['QUFB'],
    });
  });

  it('always publishes speechTurn even in direct playback mode', async () => {
    const { result, rerender } = renderHook(
      ({ message }) => useAudioPlayback({ message }),
      { initialProps: { message: null as unknown } },
    );

    await act(async () => {
      rerender({ message: buildPacket(['QUFB']) as unknown });
    });

    await waitFor(() => expect(result.current.isAiSpeaking).toBe(true));
    expect(result.current.speechTurn).toEqual({
      id: 1,
      response: 'hello there',
      audioChunks: ['QUFB'],
    });
  });

  const phasePacket = (phase: string) => ({
    type: 'sts_result',
    data: JSON.stringify({ response: phase, audio_chunks: [], phase }),
  });

  it('reports the last known phase of the current interview', () => {
    const { result, rerender } = renderHook(
      ({ message, interviewID }) => useAudioPlayback({ message, interviewID }),
      {
        initialProps: {
          message: phasePacket('skills') as unknown,
          interviewID: 'a',
        },
      },
    );
    expect(result.current.phase).toBe('skills');

    rerender({ message: phasePacket('nonsense'), interviewID: 'a' });
    expect(result.current.phase).toBe('skills');
    // As received: keeping the step track from going back is the room's job.
    rerender({ message: phasePacket('background'), interviewID: 'a' });
    expect(result.current.phase).toBe('background');
    rerender({ message: phasePacket('closing'), interviewID: 'a' });
    expect(result.current.phase).toBe('closing');

    rerender({ message: null, interviewID: 'b' });
    expect(result.current.phase).toBeNull();
  });

  it('mutes the recruiter voice without stopping it', async () => {
    const ctx = new MockAudioContext();
    const gain = { gain: { value: 1 }, connect: vi.fn() };
    ctx.createGain = vi.fn(() => gain);
    global.AudioContext = vi.fn(() => ctx) as unknown as typeof AudioContext;

    const { result, rerender } = renderHook(
      ({ message, muted }) => useAudioPlayback({ message, muted }),
      { initialProps: { message: null as unknown, muted: true } },
    );
    await act(async () => {
      rerender({ message: buildPacket(['QUFB']), muted: true });
    });
    await waitFor(() => expect(result.current.isAiSpeaking).toBe(true));
    expect(gain.gain.value).toBe(0);

    rerender({ message: null, muted: false });
    expect(gain.gain.value).toBe(1);
  });
});

describe('useAudioPlayback word reveal', () => {
  let ctx: MockAudioContext;
  let sources: MockAudioBufferSourceNode[];

  beforeEach(() => {
    sources = [];
    ctx = new MockAudioContext();
    ctx.currentTime = 2;
    ctx.createBufferSource = vi.fn(() => {
      const s = new MockAudioBufferSourceNode();
      sources.push(s);
      return s;
    });
    global.AudioContext = vi.fn(() => ctx) as unknown as typeof AudioContext;
    global.atob = (b64: string) =>
      Buffer.from(b64, 'base64').toString('binary');
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  const play = async () => {
    const hook = renderHook(({ message }) => useAudioPlayback({ message }), {
      initialProps: { message: null as unknown },
    });
    await act(async () => {
      hook.rerender({ message: buildPacket(['QUFB', 'QkJC']) as unknown });
    });
    return hook;
  };

  it('starts the reveal on the audio clock once the voice is scheduled', async () => {
    const { result } = await play();

    await waitFor(() => expect(result.current.isAiSpeaking).toBe(true));
    expect(result.current.speechReveal).toMatchObject({
      text: 'hello there',
      startTime: 2,
      duration: 2,
    });
    expect(result.current.getAudioTime()).toBe(2);
  });

  it('subtracts the output latency from the audio clock', async () => {
    const { result } = await play();
    await waitFor(() => expect(result.current.isAiSpeaking).toBe(true));
    (ctx as unknown as { outputLatency: number }).outputLatency = 0.5;
    expect(result.current.getAudioTime()).toBe(1.5);
  });

  it('holds the words back while the audio decodes', async () => {
    ctx.decodeAudioData = vi.fn(() => new Promise(() => {}));
    const { result } = await play();
    expect(result.current.speechReveal).toMatchObject({
      text: 'hello there',
      startTime: null,
    });
  });

  it('shows the full text when the voice ends', async () => {
    const { result } = await play();
    await waitFor(() => expect(result.current.speechReveal).not.toBeNull());
    await act(async () => {
      sources[sources.length - 1].onended?.();
    });
    expect(result.current.speechReveal).toBeNull();
  });

  it('shows the full text when playback is interrupted', async () => {
    const { result } = await play();
    await waitFor(() => expect(result.current.speechReveal).not.toBeNull());
    act(() => result.current.stopPlayback());
    expect(result.current.speechReveal).toBeNull();
  });

  it('shows the full text when no chunk can be decoded', async () => {
    ctx.decodeAudioData = vi.fn().mockRejectedValue(new Error('bad'));
    const { result } = await play();
    await waitFor(() => expect(result.current.speechReveal).toBeNull());
  });

  it('shows the full text when the audio context stops', async () => {
    const { result } = await play();
    await waitFor(() => expect(result.current.speechReveal).not.toBeNull());
    ctx.state = 'suspended';
    act(() =>
      (ctx as unknown as { onstatechange: () => void }).onstatechange(),
    );
    expect(result.current.speechReveal).toBeNull();
  });

  it('keeps the turn id from decoding to playback', async () => {
    let decoded: (buffer: { duration: number }) => void = () => {};
    ctx.decodeAudioData = vi.fn(
      () =>
        new Promise((resolve) => {
          decoded = resolve;
        }),
    );
    const { result, rerender } = renderHook(
      ({ message }) => useAudioPlayback({ message }),
      { initialProps: { message: null as unknown } },
    );
    await act(async () => {
      rerender({ message: buildPacket(['QUFB']) as unknown });
    });
    const pending = result.current.speechReveal;
    expect(pending).toMatchObject({ startTime: null });

    await act(async () => decoded({ duration: 1 }));
    expect(result.current.speechReveal).toMatchObject({
      id: pending?.id,
      startTime: 2,
      duration: 1,
    });
  });

  it('does not clear the next turn when the previous voice ends', async () => {
    const { result, rerender } = await play();
    await waitFor(() => expect(result.current.speechReveal).not.toBeNull());
    const endOfFirst = sources[sources.length - 1];

    ctx.decodeAudioData = vi.fn(() => new Promise(() => {}));
    await act(async () => {
      rerender({
        message: {
          type: 'sts_result',
          data: JSON.stringify({
            type: 'sts_result',
            response: 'et ensuite ?',
            audio_chunks: ['QUFB'],
          }),
        } as unknown,
      });
    });
    await act(async () => endOfFirst.onended?.());

    expect(result.current.speechReveal).toMatchObject({
      text: 'et ensuite ?',
      startTime: null,
    });
  });

  it('has no audio clock before any playback', () => {
    const { result } = renderHook(() => useAudioPlayback({ message: null }));
    expect(result.current.getAudioTime()).toBeNull();
    expect(result.current.speechReveal).toBeNull();
  });
});
