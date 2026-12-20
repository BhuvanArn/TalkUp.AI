import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAudioStreaming } from './useAudioStreaming';

describe('useAudioStreaming', () => {
  let mockMediaStream: MediaStream;
  let mockAudioTrack: MediaStreamTrack;

  beforeEach(() => {
    // Mock MediaStreamTrack
    mockAudioTrack = {
      kind: 'audio',
      enabled: true,
      stop: vi.fn(),
    } as any;

    // Mock MediaStream
    mockMediaStream = {
      getAudioTracks: vi.fn(() => [mockAudioTrack]),
      getTracks: vi.fn(() => [mockAudioTrack]),
    } as any;

    // Mock import.meta.env
    vi.stubEnv('VITE_WEBSOCKET_KEY', 'test-key-123');

    // Mock MediaRecorder - minimal mock that doesn't require full lifecycle
    global.MediaRecorder = vi.fn() as any;
    (global.MediaRecorder as any).isTypeSupported = vi.fn((mimeType: string) =>
      mimeType.includes('audio/webm'),
    );

    class MockAnalyserNode {
      fftSize = 2048;
      smoothingTimeConstant = 0.4;
      getFloatTimeDomainData(buffer: Float32Array) {
        buffer.fill(0);
      }
    }

    class MockAudioContext {
      state = 'running';
      resume = vi.fn().mockResolvedValue(undefined);
      close = vi.fn().mockResolvedValue(undefined);
      createAnalyser = vi.fn(() => new MockAnalyserNode());
      createMediaStreamSource = vi.fn(() => ({
        connect: vi.fn(),
        disconnect: vi.fn(),
      }));
    }

    global.MediaStream = vi.fn(
      (tracks?: MediaStreamTrack[]) =>
        ({
          getAudioTracks: () => tracks ?? [],
        }) as MediaStream,
    ) as unknown as typeof MediaStream;

    global.AudioContext = vi.fn(
      () => new MockAudioContext(),
    ) as unknown as typeof AudioContext;

    // Mock Blob.arrayBuffer for packet processing
    global.Blob.prototype.arrayBuffer = vi
      .fn()
      .mockResolvedValue(new ArrayBuffer(8));

    // Mock btoa for base64 encoding
    global.btoa = vi.fn((str: string) =>
      Buffer.from(str, 'binary').toString('base64'),
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  describe('Hook Interface', () => {
    it('should return expected interface', () => {
      const onAudioPacket = vi.fn();
      const { result } = renderHook(() =>
        useAudioStreaming({
          stream: null,
          interviewID: null,
          onAudioPacket,
          isActive: false,
        }),
      );

      expect(result.current).toHaveProperty('isListening');
      expect(result.current).toHaveProperty('isSpeaking');
      expect(result.current).toHaveProperty('isRecording');
      expect(result.current).toHaveProperty('startStreaming');
      expect(result.current).toHaveProperty('stopStreaming');
      expect(result.current).toHaveProperty('packetsSent');
      expect(result.current).toHaveProperty('supportedMimeType');
      expect(result.current).toHaveProperty('error');

      expect(typeof result.current.startStreaming).toBe('function');
      expect(typeof result.current.stopStreaming).toBe('function');
    });

    it('should initialize with default state', () => {
      const onAudioPacket = vi.fn();
      const { result } = renderHook(() =>
        useAudioStreaming({
          stream: null,
          interviewID: null,
          onAudioPacket,
          isActive: false,
        }),
      );

      expect(result.current.isListening).toBe(false);
      expect(result.current.isSpeaking).toBe(false);
      expect(result.current.isRecording).toBe(false);
      expect(result.current.packetsSent).toBe(0);
      expect(result.current.supportedMimeType).toBeNull();
      expect(result.current.error).toBeNull();
    });
  });

  describe('Stream Validation', () => {
    it('should handle null stream when active', async () => {
      const onAudioPacket = vi.fn();
      const { result } = renderHook(() =>
        useAudioStreaming({
          stream: null,
          interviewID: null,
          onAudioPacket,
          isActive: true,
        }),
      );

      // Should eventually set an error or handle gracefully
      await waitFor(() => {
        // Either has an error or is still not recording
        expect(
          result.current.error !== null || result.current.isRecording === false,
        ).toBe(true);
      });
    });

    it('should set error when stream has no audio tracks', async () => {
      const streamWithoutAudio = {
        getAudioTracks: vi.fn(() => []),
      } as any;

      const onAudioPacket = vi.fn();
      const { result } = renderHook(() =>
        useAudioStreaming({
          stream: streamWithoutAudio,
          interviewID: null,
          onAudioPacket,
          isActive: true,
        }),
      );

      await waitFor(() => {
        expect(result.current.error).toBe('No audio tracks in stream');
      });
      expect(result.current.isRecording).toBe(false);
    });

    it('should not error when stream is null but inactive', () => {
      const onAudioPacket = vi.fn();
      const { result } = renderHook(() =>
        useAudioStreaming({
          stream: null,
          interviewID: null,
          onAudioPacket,
          isActive: false,
        }),
      );

      expect(result.current.error).toBeNull();
      expect(result.current.isRecording).toBe(false);
    });
  });

  describe('MIME Type Selection', () => {
    it('should detect supported MIME type', async () => {
      const onAudioPacket = vi.fn();

      // Make MediaRecorder constructor set supportedMimeType
      (global.MediaRecorder as any).mockImplementation(function (this: any) {
        this.start = vi.fn();
        this.stop = vi.fn();
        this.requestData = vi.fn();
        this.state = 'inactive';
        return this;
      });

      const { result } = renderHook(() =>
        useAudioStreaming({
          stream: mockMediaStream,
          interviewID: 'test-interview-id',
          onAudioPacket,
          isActive: true,
        }),
      );

      await waitFor(() => {
        expect(result.current.supportedMimeType).not.toBeNull();
      });

      expect(result.current.supportedMimeType).toContain('audio/webm');
    });

    it('should use custom MIME type when provided and supported', async () => {
      (global.MediaRecorder as any).isTypeSupported = vi.fn(
        (type: string) => type === 'audio/mp4',
      );

      (global.MediaRecorder as any).mockImplementation(function (this: any) {
        this.start = vi.fn();
        this.stop = vi.fn();
        this.requestData = vi.fn();
        this.state = 'inactive';
        return this;
      });

      const onAudioPacket = vi.fn();
      const { result } = renderHook(() =>
        useAudioStreaming({
          stream: mockMediaStream,
          interviewID: 'test-interview-id',
          onAudioPacket,
          isActive: true,
          mimeType: 'audio/mp4',
        }),
      );

      await waitFor(() => {
        expect(result.current.supportedMimeType).toBe('audio/mp4');
      });
    });

    it('should error when no MIME type is supported', async () => {
      (global.MediaRecorder as any).isTypeSupported = vi.fn(() => false);

      const onAudioPacket = vi.fn();
      const { result } = renderHook(() =>
        useAudioStreaming({
          stream: mockMediaStream,
          interviewID: 'test-interview-id',
          onAudioPacket,
          isActive: true,
        }),
      );

      await waitFor(() => {
        expect(result.current.error).toBe('No supported audio MIME type found');
      });
      expect(result.current.isRecording).toBe(false);
    });
  });

  describe('Configuration', () => {
    it('should accept mimeType parameter', () => {
      const onAudioPacket = vi.fn();

      // Should not throw when accepting mimeType
      expect(() =>
        renderHook(() =>
          useAudioStreaming({
            stream: mockMediaStream,
            interviewID: 'test-interview-id',
            onAudioPacket,
            isActive: false,
            mimeType: 'audio/mp4',
          }),
        ),
      ).not.toThrow();
    });
  });

  describe('Error Handling', () => {
    it('should handle AudioContext initialization errors', async () => {
      (
        global.AudioContext as unknown as ReturnType<typeof vi.fn>
      ).mockImplementation(() => {
        throw new Error('AudioContext not available');
      });

      const onAudioPacket = vi.fn();
      const { result } = renderHook(() =>
        useAudioStreaming({
          stream: mockMediaStream,
          interviewID: 'test-interview-id',
          onAudioPacket,
          isActive: true,
        }),
      );

      await waitFor(() => {
        expect(result.current.error).toContain(
          'Failed to start voice detection',
        );
      });
      expect(result.current.isListening).toBe(false);
    });

    it('should expose error state when issues occur', () => {
      const onAudioPacket = vi.fn();
      const { result } = renderHook(() =>
        useAudioStreaming({
          stream: mockMediaStream,
          interviewID: 'test-interview-id',
          onAudioPacket,
          isActive: false,
        }),
      );

      // Should have an error property that can be set
      expect(result.current).toHaveProperty('error');
      expect(result.current.error).toBeNull();
    });
  });

  describe('Imperative API', () => {
    it('should expose startStreaming method', () => {
      const onAudioPacket = vi.fn();
      const { result } = renderHook(() =>
        useAudioStreaming({
          stream: mockMediaStream,
          interviewID: 'test-interview-id',
          onAudioPacket,
          isActive: false,
        }),
      );

      expect(typeof result.current.startStreaming).toBe('function');

      // Should not throw when called
      expect(() =>
        act(() => {
          result.current.startStreaming();
        }),
      ).not.toThrow();
    });

    it('should expose stopStreaming method', () => {
      const onAudioPacket = vi.fn();
      const { result } = renderHook(() =>
        useAudioStreaming({
          stream: mockMediaStream,
          interviewID: 'test-interview-id',
          onAudioPacket,
          isActive: false,
        }),
      );

      expect(typeof result.current.stopStreaming).toBe('function');

      // Should not throw when called even if not recording
      expect(() =>
        act(() => {
          result.current.stopStreaming();
        }),
      ).not.toThrow();
    });

    it('should set error when calling startStreaming with null stream', async () => {
      const onAudioPacket = vi.fn();
      const { result } = renderHook(() =>
        useAudioStreaming({
          stream: null,
          interviewID: null,
          onAudioPacket,
          isActive: false,
        }),
      );

      act(() => {
        result.current.startStreaming();
      });

      await waitFor(() => {
        expect(result.current.error).toBe('No media stream available');
      });
    });
  });

  describe('Lifecycle Management', () => {
    it('should not start VAD when isActive is false', () => {
      const onAudioPacket = vi.fn();
      const audioContextSpy = global.AudioContext as unknown as ReturnType<
        typeof vi.fn
      >;
      audioContextSpy.mockClear();

      renderHook(() =>
        useAudioStreaming({
          stream: mockMediaStream,
          onAudioPacket,
          isActive: false,
        }),
      );

      expect(audioContextSpy).not.toHaveBeenCalled();
      expect(global.MediaRecorder).not.toHaveBeenCalled();
    });

    it('should handle stream prop updates', () => {
      const onAudioPacket = vi.fn();
      const { rerender } = renderHook(
        ({ stream }: { stream: MediaStream | null }) =>
          useAudioStreaming({
            stream,
            interviewID: 'test-interview-id',
            onAudioPacket,
            isActive: false,
          }),
        { initialProps: { stream: mockMediaStream } },
      );

      // Should not throw when stream changes
      expect(() => rerender({ stream: null as any })).not.toThrow();
    });

    it('should handle unmounting gracefully', () => {
      const onAudioPacket = vi.fn();
      const { unmount } = renderHook(() =>
        useAudioStreaming({
          stream: mockMediaStream,
          onAudioPacket,
          isActive: false,
        }),
      );

      // Should not throw on unmount
      expect(() => unmount()).not.toThrow();
    });
  });

  describe('Props Handling', () => {
    it('should accept all required props', () => {
      const onAudioPacket = vi.fn();

      expect(() =>
        renderHook(() =>
          useAudioStreaming({
            stream: mockMediaStream,
            interviewID: 'test-interview-id',
            onAudioPacket,
            isActive: true,
          }),
        ),
      ).not.toThrow();
    });

    it('should accept optional mimeType prop', () => {
      const onAudioPacket = vi.fn();

      expect(() =>
        renderHook(() =>
          useAudioStreaming({
            stream: mockMediaStream,
            interviewID: 'test-interview-id',
            onAudioPacket,
            isActive: true,
            mimeType: 'audio/webm',
          }),
        ),
      ).not.toThrow();
    });

    it('should update when callback changes', () => {
      const callback1 = vi.fn();
      const callback2 = vi.fn();

      const { rerender } = renderHook(
        ({ callback }: { callback: typeof callback1 }) =>
          useAudioStreaming({
            stream: mockMediaStream,
            interviewID: 'test-interview-id',
            onAudioPacket: callback,
            isActive: false,
          }),
        { initialProps: { callback: callback1 } },
      );

      expect(() => rerender({ callback: callback2 })).not.toThrow();
    });
  });

  describe('State Tracking', () => {
    it('should track packetsSent counter', () => {
      const onAudioPacket = vi.fn();
      const { result } = renderHook(() =>
        useAudioStreaming({
          stream: mockMediaStream,
          interviewID: 'test-interview-id',
          onAudioPacket,
          isActive: false,
        }),
      );

      expect(result.current.packetsSent).toBe(0);
    });

    it('should track supportedMimeType', () => {
      const onAudioPacket = vi.fn();
      const { result } = renderHook(() =>
        useAudioStreaming({
          stream: mockMediaStream,
          interviewID: 'test-interview-id',
          onAudioPacket,
          isActive: false,
        }),
      );

      expect(result.current.supportedMimeType).toBeNull();
    });

    it('should track error state', () => {
      const onAudioPacket = vi.fn();
      const { result } = renderHook(() =>
        useAudioStreaming({
          stream: mockMediaStream,
          interviewID: 'test-interview-id',
          onAudioPacket,
          isActive: false,
        }),
      );

      expect(result.current.error).toBeNull();
    });

    it('should track isRecording state', () => {
      const onAudioPacket = vi.fn();
      const { result } = renderHook(() =>
        useAudioStreaming({
          stream: mockMediaStream,
          interviewID: 'test-interview-id',
          onAudioPacket,
          isActive: false,
        }),
      );

      expect(result.current.isRecording).toBe(false);
    });
  });

  describe('Utterances (#321)', () => {
    /** Amplitude the microphone hears: 0.2 is speech, 0 silence. */
    let level = 0;
    /** Size of the blob an utterance gives. */
    let utteranceBytes = 4096;
    let recorders: MockRecorder[] = [];

    class MockRecorder {
      state: RecordingState = 'inactive';
      ondataavailable: ((event: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor() {
        recorders.push(this);
      }
      start() {
        this.state = 'recording';
      }
      requestData() {
        const data = new Blob([new Uint8Array(utteranceBytes)]);
        setTimeout(() => this.ondataavailable?.({ data }), 0);
      }
      stop() {
        this.state = 'inactive';
        // The tail stop() adds after requestData(), then the stop.
        setTimeout(() => {
          this.ondataavailable?.({ data: new Blob([new Uint8Array(4096)]) });
          this.onstop?.();
        }, 0);
      }
    }

    beforeEach(() => {
      vi.useFakeTimers();
      level = 0;
      utteranceBytes = 4096;
      recorders = [];
      global.MediaRecorder = MockRecorder as unknown as typeof MediaRecorder;
      (global.MediaRecorder as any).isTypeSupported = () => true;
      class LevelAnalyser {
        fftSize = 2048;
        smoothingTimeConstant = 0.4;
        getFloatTimeDomainData(buffer: Float32Array) {
          buffer.fill(level);
        }
      }
      global.AudioContext = vi.fn(() => ({
        state: 'running',
        resume: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
        createAnalyser: () => new LevelAnalyser(),
        createMediaStreamSource: () => ({
          connect: vi.fn(),
          disconnect: vi.fn(),
        }),
      })) as unknown as typeof AudioContext;
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    async function listen(
      props: {
        keepShortUtterance?: () => boolean;
      } = {},
    ) {
      const onAudioPacket = vi.fn();
      const onSpeechConfirmed = vi.fn();
      const onUtteranceSent = vi.fn();
      const hook = renderHook(() =>
        useAudioStreaming({
          stream: mockMediaStream,
          interviewID: 'int-1',
          onAudioPacket,
          isActive: true,
          onSpeechConfirmed,
          onUtteranceSent,
          ...props,
        }),
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      return { ...hook, onAudioPacket, onSpeechConfirmed, onUtteranceSent };
    }

    async function speak(ms: number, silenceMs = 1500) {
      level = 0.2;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
      level = 0;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(silenceMs);
      });
    }

    it('sends one packet per utterance, named by its turn', async () => {
      const { onAudioPacket, onSpeechConfirmed, onUtteranceSent } =
        await listen();

      await speak(800);

      expect(onSpeechConfirmed).toHaveBeenCalledTimes(1);
      expect(onAudioPacket).toHaveBeenCalledTimes(1);
      const packet = onAudioPacket.mock.calls[0][0];
      expect(packet.turn_id).toEqual(expect.any(String));
      expect(onUtteranceSent).toHaveBeenCalledWith(packet.turn_id);
    });

    it('gives each utterance its own turn', async () => {
      const { onAudioPacket } = await listen();

      await speak(800);
      await speak(800);

      const [first, second] = onAudioPacket.mock.calls.map(
        ([packet]) => packet.turn_id,
      );
      expect(first).not.toEqual(second);
    });

    it('drops a short utterance, unless it ends an answer taken back', async () => {
      utteranceBytes = 100;
      let keep = false;
      const { onAudioPacket } = await listen({
        keepShortUtterance: () => keep,
      });

      await speak(800);
      expect(onAudioPacket).not.toHaveBeenCalled();

      keep = true;
      await speak(800);
      expect(onAudioPacket).toHaveBeenCalledTimes(1);
    });

    it('cuts a 30 s answer and goes on recording the rest', async () => {
      const { onAudioPacket, onSpeechConfirmed } = await listen();

      await speak(31_000);

      expect(onAudioPacket).toHaveBeenCalledTimes(2);
      // The rest is speech too: it takes the cut part back (#321).
      expect(onSpeechConfirmed).toHaveBeenCalledTimes(2);
    });
  });
});
