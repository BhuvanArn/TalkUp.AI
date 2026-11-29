import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { RegisterOrganizationForm } from '.';

const mutateMock = vi.fn();

/**
 * Mocks the `usePostRegisterOrganization` hook.
 */
vi.mock('@/hooks/auth/useServices', () => ({
  usePostRegisterOrganization: vi.fn(() => ({
    mutate: mutateMock,
  })),
}));
vi.mock('@tanstack/react-router', () => ({
  useRouter: vi.fn(() => ({
    navigate: vi.fn(),
    history: { push: vi.fn() },
  })),
  useNavigate: vi.fn(() => vi.fn()),
  createRouter: vi.fn(),
  RouterProvider: ({ children }: { children: React.ReactNode }) => children,
  Link: ({ children, to, ...rest }: any) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  createMemoryHistory: vi.fn(),
}));

describe('RegisterOrganizationForm (F12)', () => {
  it('renders org name, email and password fields', () => {
    render(<RegisterOrganizationForm />);
    // getByRole computes the real accessible name: it fails if aria-label={name}
    // overrides the visible label, which getByLabelText would not notice.
    expect(
      screen.getByRole('textbox', { name: 'Organization name' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('textbox', { name: 'Admin email' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
  });

  it('submits organizationName, email and password', async () => {
    render(<RegisterOrganizationForm />);

    await act(async () => {
      fireEvent.change(screen.getByLabelText('Organization name'), {
        target: { value: 'Acme School' },
      });
      fireEvent.change(screen.getByLabelText('Admin email'), {
        target: { value: 'admin@acme.example' },
      });
      fireEvent.change(screen.getByLabelText('Password'), {
        target: { value: 'Abcdefg1*' },
      });
      fireEvent.click(
        screen.getByRole('button', { name: /create organization/i }),
      );
    });

    await waitFor(() => {
      expect(mutateMock).toHaveBeenCalledWith(
        {
          organizationName: 'Acme School',
          email: 'admin@acme.example',
          password: 'Abcdefg1*',
        },
        expect.anything(),
      );
    });
  });
});
