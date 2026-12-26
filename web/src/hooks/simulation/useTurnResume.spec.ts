import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useTurnResume } from './useTurnResume';

/** A message as the core relays it from the STS. */
function packet(type: string, inner: Record<string, unknown> = {}) {
  return { type, data: JSON.stringify({ type, ...inner }) };
}

function setup() {
  const sendCancel = vi.fn();
  const hook = renderHook(
    ({ message, connected, interviewID }) =>
      useTurnResume({ message, connected, interviewID, sendCancel }),
    {
      initialProps: {
        message: null as unknown,
        connected: true,
        interviewID: 'int-1' as string | null,
      },
    },
  );
  const receive = (message: unknown) =>
    hook.rerender({ message, connected: true, interviewID: 'int-1' });
  return { ...hook, sendCancel, receive };
}

describe('useTurnResume (#321)', () => {
  it('cancels the reply not heard yet when the candidate speaks again', () => {
    const { result, sendCancel } = setup();

    act(() => result.current.onUtteranceSent('a'));
    act(() => result.current.onSpeechConfirmed());

    expect(sendCancel).toHaveBeenCalledWith('a');
    expect(result.current.isResuming).toBe(true);
    expect(result.current.keepShortUtterance()).toBe(true);
  });

  it('cancels nothing when no answer waits for its reply', () => {
    const { result, sendCancel } = setup();

    act(() => result.current.onSpeechConfirmed());

    expect(sendCancel).not.toHaveBeenCalled();
    expect(result.current.isResuming).toBe(false);
    expect(result.current.keepShortUtterance()).toBe(false);
  });

  it('says a reply is awaited until it starts, fails or is cancelled (#320)', () => {
    const { result, receive } = setup();
    expect(result.current.isAwaitingReply).toBe(false);

    act(() => result.current.onUtteranceSent('a'));
    expect(result.current.isAwaitingReply).toBe(true);
    receive(packet('transcription', { turn_id: 'a' }));
    expect(result.current.isAwaitingReply).toBe(true);
    receive(packet('sts_chunk', { turn_id: 'a' }));
    expect(result.current.isAwaitingReply).toBe(false);

    act(() => result.current.onUtteranceSent('b'));
    receive(packet('error', { turn_id: 'b' }));
    expect(result.current.isAwaitingReply).toBe(false);

    act(() => result.current.onUtteranceSent('c'));
    act(() => result.current.onSpeechConfirmed());
    expect(result.current.isAwaitingReply).toBe(false);
  });

  it('says an answer is being spoken until it leaves or is lost (#320)', () => {
    const { result, rerender } = setup();
    expect(result.current.isAnswering).toBe(false);

    act(() => result.current.onSpeechConfirmed());
    expect(result.current.isAnswering).toBe(true);
    act(() => result.current.onUtteranceSent('a'));
    expect(result.current.isAnswering).toBe(false);

    act(() => result.current.onSpeechConfirmed());
    rerender({ message: null, connected: false, interviewID: 'int-1' });
    expect(result.current.isAnswering).toBe(false);
  });

  it('cancels a turn once, however long the candidate speaks', () => {
    const { result, sendCancel } = setup();

    act(() => result.current.onUtteranceSent('a'));
    act(() => result.current.onSpeechConfirmed());
    act(() => result.current.onSpeechConfirmed());

    expect(sendCancel).toHaveBeenCalledTimes(1);
  });

  it('sends the end of the answer, then waits for its reply again', () => {
    const { result, sendCancel } = setup();

    act(() => result.current.onUtteranceSent('a'));
    act(() => result.current.onSpeechConfirmed());
    act(() => result.current.onUtteranceSent('b'));

    expect(result.current.isResuming).toBe(false);
    expect(result.current.keepShortUtterance()).toBe(false);

    // A second pause: the end of the answer is taken back too.
    act(() => result.current.onSpeechConfirmed());
    expect(sendCancel).toHaveBeenLastCalledWith('b');
  });

  it('lets a reply that has started be heard', () => {
    const { result, sendCancel, receive } = setup();

    act(() => result.current.onUtteranceSent('a'));
    receive(packet('transcription', { turn_id: 'a', text: 'Bonjour' }));
    receive(packet('sts_chunk', { turn_id: 'a', index: 0, text: 'Merci.' }));
    act(() => result.current.onSpeechConfirmed());

    expect(sendCancel).not.toHaveBeenCalled();
  });

  it('cancels a later answer when an earlier reply starts anyway', () => {
    const { result, sendCancel, receive } = setup();

    act(() => result.current.onUtteranceSent('a'));
    act(() => result.current.onSpeechConfirmed());
    act(() => result.current.onUtteranceSent('b'));
    sendCancel.mockClear();

    // The cancel of `a` came too late: its reply starts.
    receive(packet('sts_chunk', { turn_id: 'a', index: 0, text: 'Merci.' }));

    expect(sendCancel).toHaveBeenCalledWith('b');
    expect(result.current.isResuming).toBe(false);
    expect(result.current.keepShortUtterance()).toBe(false);
  });

  it('forgets a turn once it has ended', () => {
    const { result, sendCancel, receive } = setup();

    act(() => result.current.onUtteranceSent('a'));
    receive(packet('sts_result', { turn_id: 'a', response: '' }));
    act(() => result.current.onSpeechConfirmed());

    expect(sendCancel).not.toHaveBeenCalled();
  });

  it('ends the oldest turn on an error that names none', () => {
    const { result, sendCancel, receive } = setup();

    act(() => result.current.onUtteranceSent('a'));
    act(() => result.current.onUtteranceSent('b'));
    receive(packet('error', { error: 'Read timeout' }));
    expect(result.current.isAwaitingReply).toBe(true);
    act(() => result.current.onSpeechConfirmed());

    expect(sendCancel.mock.calls).toEqual([['b']]);
  });

  it('ignores the greeting result, which names no turn', () => {
    const { result, sendCancel, receive } = setup();

    act(() => result.current.onUtteranceSent('a'));
    receive(packet('sts_result', { response: 'Bonjour' }));
    act(() => result.current.onSpeechConfirmed());

    expect(sendCancel).toHaveBeenCalledWith('a');
  });

  it('forgets everything when the socket drops', () => {
    const { result, rerender, sendCancel } = setup();

    act(() => result.current.onUtteranceSent('a'));
    act(() => result.current.onSpeechConfirmed());
    act(() => result.current.onUtteranceSent('b'));
    expect(result.current.isAwaitingReply).toBe(true);
    rerender({ message: null, connected: false, interviewID: 'int-1' });
    expect(result.current.isAwaitingReply).toBe(false);
    rerender({ message: null, connected: true, interviewID: 'int-1' });
    sendCancel.mockClear();
    act(() => result.current.onSpeechConfirmed());

    expect(sendCancel).not.toHaveBeenCalled();
    expect(result.current.isResuming).toBe(false);
  });

  it('forgets everything for a new interview', () => {
    const { result, rerender, sendCancel } = setup();

    act(() => result.current.onUtteranceSent('a'));
    rerender({ message: null, connected: true, interviewID: 'int-2' });
    act(() => result.current.onSpeechConfirmed());

    expect(sendCancel).not.toHaveBeenCalled();
  });
});
