import { describe, expect, it, vi } from 'vitest';

import axiosInstance from '../axiosInstance';
import {
  canUndoTaliAction,
  groupTaliActions,
  patchTaliAction,
  runTaliAction,
  taliChangedObjects,
  withTaliAction,
} from './actions';
import type { TaliAction, TaliConversation, TaliMessage } from './types';

vi.mock('../axiosInstance', () => ({ default: { post: vi.fn() } }));

const action = (over: Partial<TaliAction> = {}): TaliAction => ({
  actionId: 'x1',
  messageId: 'm1',
  type: 'application.rename',
  status: 'done',
  target: { kind: 'application', id: 'a1' },
  labelParams: { from: 'Qonto', to: 'Qonto · Backend Go' },
  createdAt: '2026-12-19T13:32:00.000Z',
  expiresAt: '2026-12-20T13:32:00.000Z',
  ...over,
});

const answer = (actions: TaliAction[], id = 'm1'): TaliMessage => ({
  messageId: id,
  role: 'assistant',
  content: 'Done.',
  status: 'complete',
  createdAt: '2026-12-19T13:32:00.000Z',
  actions,
});

const conversation = (messages: TaliMessage[]): TaliConversation => ({
  conversationId: 'c1',
  title: 'Rename',
  lastActivityAt: '2026-12-19T13:32:00.000Z',
  messages,
});

describe('runTaliAction', () => {
  it('posts the verb on the action and answers the receipt', async () => {
    const next = action({ status: 'undone' });
    vi.mocked(axiosInstance.post).mockResolvedValueOnce({ data: next });
    await expect(runTaliAction('x 1', 'undo')).resolves.toEqual(next);
    expect(axiosInstance.post).toHaveBeenCalledWith(
      expect.stringMatching(/\/tali\/actions\/x%201\/undo$/),
    );
  });
});

describe('groupTaliActions', () => {
  it('puts the changes of one object in one card, in order', () => {
    const rename = action();
    const event = action({
      actionId: 'x2',
      type: 'agenda.create_event',
      status: 'pending',
      target: null,
    });
    const day = action({
      actionId: 'x3',
      type: 'application.set_interview_day',
    });
    const groups = groupTaliActions([rename, event, day]);
    expect(groups.map((g) => g.key)).toEqual(['application:a1', 'new:x2']);
    expect(groups[0].actions).toEqual([rename, day]);
    expect(groups[1].target).toBeNull();
  });

  it('keeps two creations apart', () => {
    const groups = groupTaliActions([
      action({ actionId: 'n1', type: 'note.create', target: null }),
      action({ actionId: 'n2', type: 'note.create', target: null }),
    ]);
    expect(groups).toHaveLength(2);
  });
});

describe('canUndoTaliAction', () => {
  const now = new Date('2026-12-19T15:00:00.000Z').getTime();
  it('offers Undo on a done action within its 24 hours', () => {
    expect(canUndoTaliAction(action(), now)).toBe(true);
  });
  it('not once the 24 hours are over, after a stale refusal, or not done', () => {
    expect(
      canUndoTaliAction(action({ expiresAt: '2026-12-19T14:00:00.000Z' }), now),
    ).toBe(false);
    expect(canUndoTaliAction(action({ stale: true }), now)).toBe(false);
    expect(canUndoTaliAction(action({ status: 'undone' }), now)).toBe(false);
    expect(canUndoTaliAction(action({ expiresAt: null }), now)).toBe(false);
  });
});

describe('taliChangedObjects', () => {
  it('names the objects of done actions only', () => {
    const changed = taliChangedObjects([
      answer([
        action(),
        action({
          actionId: 'x2',
          status: 'pending',
          type: 'agenda.move_event',
          target: { kind: 'agenda_event', id: 'e1' },
        }),
        action({
          actionId: 'x3',
          status: 'undone',
          target: { kind: 'application', id: 'a2' },
        }),
      ]),
      answer(
        [
          action({
            actionId: 'x4',
            type: 'note.create',
            target: { kind: 'note', id: 'n1' },
          }),
          action({ actionId: 'x5', type: 'note.create', target: null }),
        ],
        'm2',
      ),
    ]);
    expect(changed).toEqual({
      'application:a1': 'changed',
      'note:n1': 'created',
    });
  });

  it('says created when Tali made the object, whatever came after', () => {
    const changed = taliChangedObjects([
      answer([
        action({
          actionId: 'x1',
          type: 'note.create',
          target: { kind: 'note', id: 'n1' },
        }),
        action({
          actionId: 'x2',
          type: 'note.append',
          target: { kind: 'note', id: 'n1' },
        }),
      ]),
    ]);
    expect(changed).toEqual({ 'note:n1': 'created' });
  });
});

describe('withTaliAction and patchTaliAction', () => {
  it('adds an action to its answer, then replaces it', () => {
    const c = conversation([answer([]), answer([], 'm2')]);
    const added = withTaliAction(c, action());
    expect(added.messages[0].actions).toEqual([action()]);
    expect(added.messages[1].actions).toEqual([]);
    const replaced = withTaliAction(added, action({ status: 'undone' }), {
      stale: false,
    });
    expect(replaced.messages[0].actions).toEqual([
      action({ status: 'undone', stale: false }),
    ]);
  });

  it('patches the web-only fields of one action', () => {
    const c = conversation([answer([action(), action({ actionId: 'x2' })])]);
    const patched = patchTaliAction(c, 'x2', { stale: true });
    expect(patched.messages[0].actions?.map((a) => a.stale)).toEqual([
      undefined,
      true,
    ]);
  });
});
