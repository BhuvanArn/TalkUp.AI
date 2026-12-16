import { afterEach, describe, expect, it } from 'vitest';

import {
  type CallContext,
  clearCallContext,
  readResumableCall,
  saveCallContext,
} from './callContext';

const call: CallContext = {
  applicationId: 'a1',
  personaId: 'louis-moreau',
  cameraOn: true,
  startedAt: 1000,
  phase: 'skills',
  answers: 4,
  interviewId: 'i1',
};

describe('call context', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('comes back after a reload of the same page', () => {
    localStorage.setItem('currentInterviewID', 'i1');
    saveCallContext(call);

    expect(readResumableCall('a1')).toEqual(call);
    expect(readResumableCall('a2')).toBeNull();
  });

  it('is ignored without a stored interview, or once cleared', () => {
    saveCallContext(call);
    expect(readResumableCall('a1')).toBeNull();

    localStorage.setItem('currentInterviewID', 'i1');
    clearCallContext();
    expect(readResumableCall('a1')).toBeNull();
  });

  it('is ignored when it was saved for another interview', () => {
    localStorage.setItem('currentInterviewID', 'i2');
    saveCallContext(call);
    expect(readResumableCall('a1')).toBeNull();

    saveCallContext({ ...call, interviewId: undefined });
    expect(readResumableCall('a1')).toBeNull();
  });

  it('is ignored when it does not parse', () => {
    localStorage.setItem('currentInterviewID', 'i1');
    for (const raw of ['{', 'null', '{"applicationId":"a1","phase":"x"}']) {
      localStorage.setItem('talkup.simulation.call', raw);
      expect(readResumableCall('a1')).toBeNull();
    }
  });
});
