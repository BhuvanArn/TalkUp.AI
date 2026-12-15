import axios from 'axios';

/**
 * Translation keys of the errors the interview room can show. The server and
 * the AI send free text (French or English, sometimes JSON inside `data`):
 * it is never shown as is. Known cases map to a key, anything else to
 * `unknown`, so every message is in the user's language and says what to do.
 */
export const SIMULATION_ERROR_KEYS = {
  audioTooShort: 'app:simulationErrors.audioTooShort',
  notHeard: 'app:simulationErrors.notHeard',
  greetingFailed: 'app:simulationErrors.greetingFailed',
  voiceFailed: 'app:simulationErrors.voiceFailed',
  timeout: 'app:simulationErrors.timeout',
  serviceUnavailable: 'app:simulationErrors.serviceUnavailable',
  sessionInvalid: 'app:simulationErrors.sessionInvalid',
  unknown: 'app:simulationErrors.unknown',
  connectionLost: 'app:simulationErrors.connectionLost',
  queueTimedOut: 'app:simulationErrors.queueTimedOut',
  sessionEnded: 'app:simulationErrors.sessionEnded',
  offline: 'app:simulationErrors.offline',
  startFailed: 'app:simulations.toasts.startFailed',
} as const;

export type SimulationErrorCase = keyof typeof SIMULATION_ERROR_KEYS;
export type SimulationErrorKey =
  (typeof SIMULATION_ERROR_KEYS)[SimulationErrorCase];

/** Cases a packet can name directly with a `code` field. */
const PACKET_CASES = [
  'audioTooShort',
  'notHeard',
  'greetingFailed',
  'voiceFailed',
  'timeout',
  'serviceUnavailable',
  'sessionInvalid',
] as const satisfies readonly SimulationErrorCase[];

type PacketCase = (typeof PACKET_CASES)[number] | 'unknown';

/** Known server texts, checked in order on lower-case text without accents. */
const PACKET_PATTERNS: ReadonlyArray<[PacketCase, RegExp]> = [
  ['audioTooShort', /audio trop court|too short/],
  ['notHeard', /pas bien entendu|didn'?t (catch|hear)|could not hear/],
  ['greetingFailed', /accueil|greeting/],
  ['voiceFailed', /synthese vocale|speech synthesis|\btts\b/],
  ['timeout', /timeout|timed out/],
  [
    'sessionInvalid',
    /session token|does not match|requires (stream_id|interview_id)/,
  ],
  ['serviceUnavailable', /unavailable|not available|failed to register/],
];

const MAX_DEPTH = 3;

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Every text the packet carries: `text`, `error`, `message`, `data`. */
function collectTexts(value: unknown, depth = 0): string[] {
  if (depth > MAX_DEPTH || value == null) return [];
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.startsWith('{')) {
      try {
        return collectTexts(JSON.parse(trimmed), depth + 1);
      } catch {
        // Plain text that only starts like JSON.
      }
    }
    return trimmed ? [trimmed] : [];
  }
  if (typeof value !== 'object') return [];
  const record = value as Record<string, unknown>;
  return ['text', 'error', 'message', 'data'].flatMap((field) =>
    collectTexts(record[field], depth + 1),
  );
}

function caseFromCode(code: unknown): PacketCase | null {
  if (typeof code !== 'string') return null;
  const camel = code.replace(/[_-](\w)/g, (_, c: string) => c.toUpperCase());
  return (PACKET_CASES as readonly string[]).includes(camel)
    ? (camel as PacketCase)
    : null;
}

/**
 * The key of an `error` or `warning` packet received on the interview socket.
 * Unknown texts give the generic `unknown` key.
 */
export function describeSocketPacket(packet: unknown): SimulationErrorKey {
  if (!packet || typeof packet !== 'object') {
    return SIMULATION_ERROR_KEYS.unknown;
  }
  const record = packet as Record<string, unknown>;
  const fromCode = caseFromCode(record.code);
  if (fromCode) return SIMULATION_ERROR_KEYS[fromCode];

  const texts = collectTexts(record).map(normalize);
  for (const [errorCase, pattern] of PACKET_PATTERNS) {
    if (texts.some((text) => pattern.test(text))) {
      return SIMULATION_ERROR_KEYS[errorCase];
    }
  }
  return SIMULATION_ERROR_KEYS.unknown;
}

/** Close codes that end the call on purpose: nothing to tell the user. */
const NORMAL_CLOSE_CODES = new Set([1000, 1001]);

/**
 * The key to show when the socket closes, or null when it closed normally.
 * The hook reconnects on its own after an abnormal close.
 */
export function describeSocketClose(code: number): SimulationErrorKey | null {
  return NORMAL_CLOSE_CODES.has(code)
    ? null
    : SIMULATION_ERROR_KEYS.connectionLost;
}

/** The key to show when an interview could not be started. */
export function describeStartError(error: unknown): SimulationErrorKey {
  if (error instanceof Error) {
    if (error.message === 'Queue wait timed out') {
      return SIMULATION_ERROR_KEYS.queueTimedOut;
    }
    if (error.message === 'Simulation session ended before start') {
      return SIMULATION_ERROR_KEYS.sessionEnded;
    }
  }
  const offline =
    (typeof navigator !== 'undefined' && navigator.onLine === false) ||
    (axios.isAxiosError(error) && !error.response);
  return offline
    ? SIMULATION_ERROR_KEYS.offline
    : SIMULATION_ERROR_KEYS.startFailed;
}
