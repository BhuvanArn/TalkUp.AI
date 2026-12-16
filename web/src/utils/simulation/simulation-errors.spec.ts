import { AxiosError, AxiosHeaders, CanceledError } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  SIMULATION_ERROR_KEYS as KEYS,
  describeSocketClose,
  describeSocketPacket,
  describeStartError,
} from './simulation-errors';

/** The core server relays the AI's packet JSON-encoded in `data`. */
const relayed = (inner: object) => ({
  type: 'error',
  data: JSON.stringify(inner),
});

describe('describeSocketPacket', () => {
  it.each([
    [
      {
        type: 'error',
        text: 'Audio trop court. Parlez un peu plus longtemps.',
      },
      KEYS.audioTooShort,
    ],
    [
      relayed({
        type: 'error',
        text: "Je n'ai pas bien entendu votre réponse. Pouvez-vous répéter, s'il vous plaît ?",
      }),
      KEYS.notHeard,
    ],
    [
      relayed({
        type: 'warning',
        text: "Erreur temporaire lors de l'accueil. Vous pouvez commencer a parler.",
      }),
      KEYS.greetingFailed,
    ],
    [
      relayed({
        type: 'warning',
        text: 'Erreur temporaire de synthese vocale. Reessayez.',
      }),
      KEYS.voiceFailed,
    ],
    [relayed({ type: 'error', error: 'Read timeout' }), KEYS.timeout],
    [
      { type: 'error', data: 'STS connection not available' },
      KEYS.serviceUnavailable,
    ],
    [
      { type: 'error', data: 'microservices manager unavailable' },
      KEYS.serviceUnavailable,
    ],
    [
      relayed({
        type: 'error',
        text: 'interview_id does not match session token',
      }),
      KEYS.sessionInvalid,
    ],
    [{ type: 'error', data: { message: 'unknown type: foo' } }, KEYS.unknown],
  ])('maps %j to its key', (packet, key) => {
    expect(describeSocketPacket(packet)).toBe(key);
  });

  it('uses an explicit code before the text', () => {
    expect(
      describeSocketPacket({
        type: 'error',
        code: 'audio_too_short',
        text: 'Read timeout',
      }),
    ).toBe(KEYS.audioTooShort);
  });

  it('reads a code whatever its case', () => {
    expect(
      describeSocketPacket({ type: 'error', code: 'AUDIO_TOO_SHORT' }),
    ).toBe(KEYS.audioTooShort);
  });

  it('matches texts with or without accents', () => {
    expect(
      describeSocketPacket({
        type: 'warning',
        text: 'Erreur temporaire de synthèse vocale.',
      }),
    ).toBe(KEYS.voiceFailed);
  });

  it('falls back to the generic key for unknown codes and empty packets', () => {
    expect(describeSocketPacket({ type: 'error', code: 'nope' })).toBe(
      KEYS.unknown,
    );
    expect(describeSocketPacket({ type: 'warning' })).toBe(KEYS.unknown);
    expect(describeSocketPacket(null)).toBe(KEYS.unknown);
    expect(describeSocketPacket({ type: 'error', data: '{not json' })).toBe(
      KEYS.unknown,
    );
  });
});

describe('describeSocketClose', () => {
  it('stays silent on a normal close', () => {
    expect(describeSocketClose(1000)).toBeNull();
    expect(describeSocketClose(1001)).toBeNull();
  });

  it('reports a lost connection otherwise', () => {
    expect(describeSocketClose(1006)).toBe(KEYS.connectionLost);
    expect(describeSocketClose(1011)).toBe(KEYS.connectionLost);
  });
});

describe('describeStartError', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('names the queue timeout and a session ended before start', () => {
    expect(describeStartError(new Error('Queue wait timed out'))).toBe(
      KEYS.queueTimedOut,
    );
    expect(
      describeStartError(new Error('Simulation session ended before start')),
    ).toBe(KEYS.sessionEnded);
  });

  it('asks to check the connection when the request never got an answer', () => {
    const networkError = new AxiosError('Network Error', 'ERR_NETWORK');
    expect(describeStartError(networkError)).toBe(KEYS.offline);

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(describeStartError(new Error('anything'))).toBe(KEYS.offline);
  });

  it('does not call a timeout or a cancelled request offline', () => {
    expect(describeStartError(new AxiosError('timeout', 'ECONNABORTED'))).toBe(
      KEYS.startFailed,
    );
    expect(describeStartError(new AxiosError('canceled', 'ERR_CANCELED'))).toBe(
      KEYS.startFailed,
    );
    expect(describeStartError(new CanceledError())).toBe(KEYS.startFailed);
  });

  it('keeps the generic start error for a server answer', () => {
    const serverError = new AxiosError('Server Error', 'ERR_BAD_RESPONSE');
    serverError.response = {
      status: 500,
      statusText: 'Server Error',
      data: {},
      headers: {},
      config: { headers: new AxiosHeaders() },
    };
    expect(describeStartError(serverError)).toBe(KEYS.startFailed);
  });
});
