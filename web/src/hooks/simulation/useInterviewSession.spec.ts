import { act, renderHook, waitFor } from '@testing-library/react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useInterviewSession } from './useInterviewSession';

const mockGetInterviewSession = vi.fn();
const mockCancelInterview = vi.fn();
const mockCreateInterview = vi.fn();
const mockUpdateInterview = vi.fn();
const mockHeartbeatInterview = vi.fn();

vi.mock('@/services/ai/http', () => ({
  getInterviewSession: (...args: unknown[]) => mockGetInterviewSession(...args),
  cancelInterview: (...args: unknown[]) => mockCancelInterview(...args),
  createInterview: (...args: unknown[]) => mockCreateInterview(...args),
  updateInterview: (...args: unknown[]) => mockUpdateInterview(...args),
  heartbeatInterview: (...args: unknown[]) => mockHeartbeatInterview(...args),
}));

vi.mock('react-hot-toast', () => ({
  default: {
    success: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
    dismiss: vi.fn(),
  },
}));

const localStorageMock = {
  store: new Map<string, string>(),
  getItem: vi.fn((key: string) => localStorageMock.store.get(key) ?? null),
  setItem: vi.fn((key: string, value: string) => {
    localStorageMock.store.set(key, value);
  }),
  removeItem: vi.fn((key: string) => {
    localStorageMock.store.delete(key);
  }),
  clear: vi.fn(() => {
    localStorageMock.store.clear();
  }),
};

Object.defineProperty(window, 'localStorage', {
  value: localStorageMock,
});

function makeAxiosError(status?: number) {
  const error = new Error('request failed') as Error & {
    isAxiosError: boolean;
    response?: { status: number };
  };
  error.isAxiosError = true;
  if (status !== undefined) {
    error.response = { status };
  }
  return error;
}

describe('useInterviewSession restore', () => {
  const onConnect = vi.fn();
  const onDisconnect = vi.fn();

  beforeEach(() => {
    localStorageMock.store.clear();
    vi.clearAllMocks();
    mockHeartbeatInterview.mockResolvedValue(undefined);
    vi.spyOn(axios, 'isAxiosError').mockImplementation(
      (error: unknown) =>
        typeof error === 'object' &&
        error !== null &&
        'isAxiosError' in error &&
        (error as { isAxiosError?: boolean }).isAxiosError === true,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps saved session on transient restore failures', async () => {
    localStorageMock.store.set('currentInterviewID', 'interview-1');
    localStorageMock.store.set('currentInterviewURL', 'wss://example.test/ws');
    mockGetInterviewSession.mockRejectedValue(makeAxiosError(503));

    renderHook(() =>
      useInterviewSession({
        applicationId: 'app-1',
        onConnect,
        onDisconnect,
      }),
    );

    await waitFor(() => {
      expect(mockGetInterviewSession).toHaveBeenCalledWith('interview-1');
    });

    expect(mockCancelInterview).not.toHaveBeenCalled();
    expect(localStorageMock.removeItem).not.toHaveBeenCalledWith(
      'currentInterviewID',
    );
    expect(toast.error).toHaveBeenCalledWith(
      'Unable to resume the simulation right now. Reload the page to try again.',
    );
  });

  it('cancels and clears storage when the saved session is gone', async () => {
    localStorageMock.store.set('currentInterviewID', 'interview-1');
    mockGetInterviewSession.mockRejectedValue(makeAxiosError(404));
    mockCancelInterview.mockResolvedValue(undefined);

    renderHook(() =>
      useInterviewSession({
        applicationId: 'app-1',
        onConnect,
        onDisconnect,
      }),
    );

    await waitFor(() => {
      expect(mockCancelInterview).toHaveBeenCalledWith('interview-1');
    });

    expect(localStorageMock.removeItem).toHaveBeenCalledWith(
      'currentInterviewID',
    );
    expect(toast.error).toHaveBeenCalledWith(
      'The previous session has expired. You can start a new interview.',
    );
  });

  it('does not cancel when reconnect fails after a valid session lookup', async () => {
    localStorageMock.store.set('currentInterviewID', 'interview-1');
    localStorageMock.store.set('currentInterviewURL', 'wss://example.test/ws');
    mockGetInterviewSession.mockResolvedValue({
      interviewID: 'interview-1',
      dbStatus: 'in_progress',
      sessionStatus: 'active',
      queuePosition: 0,
      entrypoint: 'wss://example.test/ws',
    });
    onConnect.mockImplementation(() => {
      throw new Error('WebSocket reconnect failed');
    });

    renderHook(() =>
      useInterviewSession({
        applicationId: 'app-1',
        onConnect,
        onDisconnect,
      }),
    );

    await waitFor(() => {
      expect(onConnect).toHaveBeenCalledWith('wss://example.test/ws');
    });

    expect(mockCancelInterview).not.toHaveBeenCalled();
    expect(localStorageMock.removeItem).not.toHaveBeenCalledWith(
      'currentInterviewID',
    );
    expect(toast.error).toHaveBeenCalledWith(
      'Unable to resume the simulation right now. Reload the page to try again.',
    );
  });

  it('sends the selected persona when the interview starts', async () => {
    mockCreateInterview.mockResolvedValue({
      interviewID: 'new-1',
      status: 'ready',
      entrypoint: 'wss://example.test/ws',
      queuePosition: 0,
    });
    mockUpdateInterview.mockResolvedValue(undefined);
    const onSessionEnd = vi.fn();

    const { result } = renderHook(() =>
      useInterviewSession({
        applicationId: 'app-1',
        onConnect,
        onDisconnect,
        onSessionEnd,
        personaId: 'louis-moreau',
      }),
    );

    await act(async () => {
      await result.current.handleStreamToggle(true);
    });

    expect(mockCreateInterview).toHaveBeenCalledWith(
      expect.objectContaining({ personaId: 'louis-moreau' }),
    );

    await act(async () => {
      await result.current.handleStreamToggle(false);
    });

    expect(onSessionEnd).toHaveBeenCalledTimes(1);
  });
});
