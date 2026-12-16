import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ForgotPasswordForm } from '.';

vi.mock('@/hooks/auth/useServices', () => ({
  usePostPasswordResetRequest: vi.fn(() => ({
    mutate: vi.fn(),
    isPending: false,
  })),
}));

vi.mock('@tanstack/react-router', () => ({
  useRouter: vi.fn(() => ({ navigate: vi.fn() })),
  Link: ({
    children,
    to,
    ...rest
  }: {
    children: React.ReactNode;
    to: string;
  }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

describe('ForgotPasswordForm', () => {
  it('names the email field with its visible label', () => {
    render(<ForgotPasswordForm />);

    const email = screen.getByLabelText('Email');
    expect(email).not.toHaveAttribute('aria-label');
    expect(email).toHaveAttribute('name', 'email');
    expect(email).toHaveAttribute('id', 'forgot-password-email');
    expect(screen.getByText('Email', { selector: 'label' })).not.toHaveClass(
      'sr-only',
    );
  });
});
