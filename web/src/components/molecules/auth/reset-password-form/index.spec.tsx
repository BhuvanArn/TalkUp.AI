import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ResetPasswordForm } from '.';

vi.mock('@/hooks/auth/useServices', () => ({
  usePasswordResetComplete: vi.fn(() => ({
    mutate: vi.fn(),
    isPending: false,
  })),
  usePostResendOtp: vi.fn(() => ({
    mutate: vi.fn(),
    isPending: false,
  })),
}));

vi.mock('@tanstack/react-router', () => ({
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

describe('ResetPasswordForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders heading and OTP field when email is present', () => {
    render(<ResetPasswordForm initialEmail="user@example.com" />);

    expect(
      screen.getByRole('heading', { name: /Reset your password/i }),
    ).toBeInTheDocument();
    const code = screen.getByLabelText('Verification code');
    expect(code).not.toHaveAttribute('aria-label');
    expect(code).toHaveAttribute('name', 'otpCode');
    expect(
      screen.getByText('Verification code', { selector: 'label' }),
    ).toHaveClass('sr-only');

    const newPassword = screen.getByLabelText('New password');
    expect(newPassword).not.toHaveAttribute('aria-label');
    expect(newPassword).toHaveAttribute('name', 'newPassword');
    expect(screen.getByText('New password', { selector: 'label' })).toHaveClass(
      'sr-only',
    );

    const confirmPassword = screen.getByLabelText('Confirm new password');
    expect(confirmPassword).not.toHaveAttribute('aria-label');
    expect(confirmPassword).toHaveAttribute('name', 'confirmPassword');
    expect(
      screen.getByText('Confirm new password', { selector: 'label' }),
    ).toHaveClass('sr-only');
    expect(
      screen.getByRole('button', { name: /Update password/i }),
    ).toBeInTheDocument();
  });

  it('shows validation error for invalid OTP length', async () => {
    render(<ResetPasswordForm initialEmail="a@b.com" />);

    const otpInput = screen.getByPlaceholderText(/000000/i);
    const submit = screen.getByRole('button', { name: /Update password/i });

    await act(async () => {
      fireEvent.change(otpInput, { target: { value: '123' } });
      fireEvent.click(submit);
    });

    await waitFor(() => {
      expect(screen.getByText(/Code must be 6 digits/i)).toBeInTheDocument();
    });
  });
});
