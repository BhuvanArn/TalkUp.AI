import {
  TaliChangedTag,
  useTaliChangedMark,
} from '@/components/molecules/tali-changed-tag';
import type { TaliAction, TaliMessage } from '@/services/tali/types';
import useTaliChangesStore, {
  useTaliChange,
} from '@/stores/useTaliChangesStore';
import { act, render, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { useTaliChangesSync } from './useTaliChangesSync';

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

const messagesWith = (actions: TaliAction[]): TaliMessage[] => [
  {
    messageId: 'm1',
    role: 'assistant',
    content: 'Done.',
    status: 'complete',
    createdAt: '2026-12-19T13:32:00.000Z',
    actions,
  },
];

type Props = Parameters<typeof useTaliChangesSync>[0];

const sync = (initial: Props) =>
  renderHook((props: Props) => useTaliChangesSync(props), {
    initialProps: initial,
  });

const changeOf = (target: NonNullable<TaliAction['target']>) =>
  renderHook(() => useTaliChange(target.kind, target.id)).result.current;

const open: Props = {
  isOpen: true,
  conversationId: 'c1',
  messages: messagesWith([action()]),
  pathname: '/applications',
};

beforeEach(() => {
  useTaliChangesStore.setState({
    live: {},
    pinned: null,
    notesRevision: 0,
    actionErrors: {},
  });
});

describe('useTaliChangesSync', () => {
  it('borders what the open conversation changed', () => {
    sync(open);
    expect(changeOf({ kind: 'application', id: 'a1' })).toBe('changed');
    expect(changeOf({ kind: 'application', id: 'a2' })).toBeNull();
  });

  it('forgets receipt refusals once another conversation opens', () => {
    const { rerender } = sync(open);
    useTaliChangesStore.getState().setActionError('t1', 'generic');

    rerender(open);
    expect(useTaliChangesStore.getState().actionErrors).toEqual({
      t1: 'generic',
    });

    rerender({ ...open, conversationId: 'c2' });
    expect(useTaliChangesStore.getState().actionErrors).toEqual({});
  });

  it('takes the border away on Undo, a new conversation or closing Tali', () => {
    const { rerender } = sync(open);
    rerender({
      ...open,
      messages: messagesWith([action({ status: 'undone' })]),
    });
    expect(useTaliChangesStore.getState().live).toEqual({});

    rerender(open);
    rerender({ ...open, conversationId: null, messages: undefined });
    expect(useTaliChangesStore.getState().live).toEqual({});

    rerender(open);
    rerender({ ...open, isOpen: false });
    expect(useTaliChangesStore.getState().live).toEqual({});
  });

  it('borders nothing for a pending change', () => {
    sync({ ...open, messages: messagesWith([action({ status: 'pending' })]) });
    expect(useTaliChangesStore.getState().live).toEqual({});
  });

  it('keeps the border of a change refused stale (the user edited it since)', () => {
    sync({ ...open, messages: messagesWith([action({ stale: true })]) });
    expect(useTaliChangesStore.getState().live).toEqual({
      'application:a1': 'changed',
    });
  });

  describe('after « Voir » on a phone', () => {
    const pin = {
      key: 'application:a1',
      change: 'changed' as const,
      conversationId: 'c1',
      path: '/applications/a1/roadmap',
    };

    it('keeps the object bordered once Tali closed, until the user leaves its page', () => {
      const { rerender } = sync({ ...open, isOpen: false });
      act(() => useTaliChangesStore.getState().pin(pin));
      // Still on the page the click came from: the object's page opens next.
      expect(changeOf({ kind: 'application', id: 'a1' })).toBe('changed');
      rerender({ ...open, isOpen: false, pathname: pin.path });
      expect(changeOf({ kind: 'application', id: 'a1' })).toBe('changed');
      rerender({ ...open, isOpen: false, pathname: '/notes' });
      expect(useTaliChangesStore.getState().pinned).toBeNull();
      expect(changeOf({ kind: 'application', id: 'a1' })).toBeNull();
    });

    it('goes when Tali opens on another conversation', () => {
      const { rerender } = sync({ ...open, isOpen: false, pathname: pin.path });
      act(() => useTaliChangesStore.getState().pin(pin));
      rerender({ ...open, pathname: pin.path, conversationId: 'c2' });
      expect(useTaliChangesStore.getState().pinned).toBeNull();
    });

    it('stays when Tali opens again on the same conversation', () => {
      const { rerender } = sync({ ...open, isOpen: false, pathname: pin.path });
      act(() => useTaliChangesStore.getState().pin(pin));
      rerender({ ...open, pathname: pin.path });
      expect(useTaliChangesStore.getState().pinned).toEqual(pin);
    });
  });
});

describe('TaliChangedTag and its mark', () => {
  const Card = ({ id }: { id: string }) => {
    const tali = useTaliChangedMark('note', id, 'ring');
    return (
      <div data-testid="card" className={tali.className}>
        {tali.change && <TaliChangedTag kind="note" change={tali.change} />}
      </div>
    );
  };

  it('says in words what Tali did, beside the border', () => {
    useTaliChangesStore.setState({
      live: { 'note:n1': 'created', 'note:n2': 'changed' },
    });
    render(
      <>
        <Card id="n1" />
        <Card id="n2" />
        <Card id="n3" />
      </>,
    );
    const [created, changed, other] = screen.getAllByTestId('card');
    expect(created).toHaveClass('tali-changed-ring');
    expect(created).toHaveTextContent('Created by Tali');
    expect(changed).toHaveTextContent('Changed by Tali');
    expect(other).not.toHaveClass('tali-changed-ring');
    expect(other).toBeEmptyDOMElement();
  });
});
