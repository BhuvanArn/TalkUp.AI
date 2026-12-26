import { changeLanguage } from '@/i18n';
import type { OrganizationInvite } from '@/services/organization/types';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import InvitesPanel from './index';

const invites: OrganizationInvite[] = [
  {
    invite_id: 'i1',
    code: 'ABCDEFGHJKLM',
    email: null,
    role: 'user',
    status: 'pending',
    expires_at: '2026-07-23T00:00:00Z',
    created_at: '2026-07-09T00:00:00Z',
    accepted_at: null,
  },
  {
    invite_id: 'i2',
    code: 'NPQRSTUVWXYZ',
    email: 'a@b.co',
    role: 'user',
    status: 'accepted',
    expires_at: '2026-07-23T00:00:00Z',
    created_at: '2026-07-08T00:00:00Z',
    accepted_at: '2026-07-09T00:00:00Z',
  },
];

describe('InvitesPanel', () => {
  it('lists invites with status', () => {
    render(
      <InvitesPanel
        invites={invites}
        isAdmin={true}
        callerRole="admin"
        onCreate={vi.fn()}
        onRevoke={vi.fn()}
        isCreating={false}
      />,
    );
    expect(screen.getByText('ABCDEFGHJKLM')).toBeInTheDocument();
    expect(screen.getByText('pending')).toBeInTheDocument();
    expect(screen.getByText('accepted')).toBeInTheDocument();
  });

  it('opens the create modal from the Create invite button', () => {
    render(
      <InvitesPanel
        invites={[]}
        isAdmin={true}
        callerRole="admin"
        onCreate={vi.fn()}
        onRevoke={vi.fn()}
        isCreating={false}
      />,
    );
    // Modal (and its role select) is not mounted until the button is clicked.
    expect(screen.queryByLabelText(/invite role/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /create invite/i }));
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription(
      /generate a code/i,
    );
    // Not the optional email: a phone would open its keyboard over the form.
    expect(
      screen.getByRole('heading', { name: /create invite/i }),
    ).toHaveFocus();
    expect(screen.getByLabelText(/invite role/i)).toBeInTheDocument();
  });

  it('keeps the keyboard inside the create modal, and Escape goes back to the button', async () => {
    const user = userEvent.setup();
    render(
      <InvitesPanel
        invites={[]}
        isAdmin={true}
        callerRole="admin"
        onCreate={vi.fn()}
        onRevoke={vi.fn()}
        isCreating={false}
      />,
    );
    await user.click(screen.getByRole('button', { name: /create invite/i }));
    const dialog = screen.getByRole('dialog');

    // The heading sits between the close button and the email field.
    await user.tab();
    expect(within(dialog).getByRole('textbox')).toHaveFocus();
    await user.tab({ shift: true });
    expect(
      within(dialog).getByRole('button', { name: /close/i }),
    ).toHaveFocus();
    await user.tab({ shift: true });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /create invite/i }),
    ).toHaveFocus();
  });

  it('offers employee role option to admins only', () => {
    const { unmount } = render(
      <InvitesPanel
        invites={[]}
        isAdmin={true}
        callerRole="admin"
        onCreate={vi.fn()}
        onRevoke={vi.fn()}
        isCreating={false}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /create invite/i }));
    expect(screen.getByLabelText(/invite role/i)).toContainHTML('employee');
    unmount();

    render(
      <InvitesPanel
        invites={[]}
        isAdmin={false}
        callerRole="employee"
        onCreate={vi.fn()}
        onRevoke={vi.fn()}
        isCreating={false}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /create invite/i }));
    expect(screen.getByLabelText(/invite role/i)).not.toContainHTML('employee');
  });

  it('revoke shown to admins on pending invites only', () => {
    render(
      <InvitesPanel
        invites={invites}
        isAdmin={true}
        callerRole="admin"
        onCreate={vi.fn()}
        onRevoke={vi.fn()}
        isCreating={false}
      />,
    );
    expect(screen.getAllByRole('button', { name: /revoke/i }).length).toBe(1);
  });

  it('creates an invite with optional email + role from the modal', () => {
    const onCreate = vi.fn();
    render(
      <InvitesPanel
        invites={[]}
        isAdmin={true}
        callerRole="admin"
        onCreate={onCreate}
        onRevoke={vi.fn()}
        isCreating={false}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /create invite/i }));
    fireEvent.change(screen.getByPlaceholderText(/email \(optional\)/i), {
      target: { value: 'new@member.co' },
    });
    fireEvent.change(screen.getByLabelText(/invite role/i), {
      target: { value: 'employee' },
    });
    fireEvent.click(screen.getByRole('button', { name: /generate invite/i }));

    expect(onCreate).toHaveBeenCalledWith({
      email: 'new@member.co',
      role: 'employee',
    });
  });

  it('does not show the create button to plain users', () => {
    render(
      <InvitesPanel
        invites={invites}
        isAdmin={false}
        callerRole="user"
        onCreate={vi.fn()}
        onRevoke={vi.fn()}
        isCreating={false}
      />,
    );
    expect(
      screen.queryByRole('button', { name: /create invite/i }),
    ).not.toBeInTheDocument();
  });
});

describe('InvitesPanel in French', () => {
  afterEach(async () => {
    await act(() => changeLanguage('en'));
    localStorage.clear();
  });

  it('translates statuses, roles and the empty email', async () => {
    await act(() => changeLanguage('fr'));
    render(
      <InvitesPanel
        invites={invites}
        isAdmin={true}
        callerRole="admin"
        onCreate={vi.fn()}
        onRevoke={vi.fn()}
        isCreating={false}
      />,
    );
    expect(screen.getByText('Invitations')).toBeInTheDocument();
    expect(screen.getByText('en attente')).toBeInTheDocument();
    expect(screen.getByText('acceptée')).toBeInTheDocument();
    expect(screen.getByText('toute adresse')).toBeInTheDocument();
    expect(screen.getAllByText('utilisateur')).toHaveLength(2);
    expect(
      screen.getByRole('button', { name: 'Révoquer' }),
    ).toBeInTheDocument();
  });
});
