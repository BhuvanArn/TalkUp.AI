import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { VerifyEmailForm } from '.';

const { verifyMutate, resendMutate } = vi.hoisted(() => ({
  verifyMutate: vi.fn(),
  resendMutate: vi.fn(),
}));

vi.mock('@/hooks/auth/useServices', () => ({
  usePostVerifyEmail: vi.fn(() => ({
    mutate: verifyMutate,
    isPending: false,
  })),
  usePostResendOtp: vi.fn(() => ({
    mutate: resendMutate,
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

describe('VerifyEmailForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders heading and OTP field', () => {
    render(<VerifyEmailForm initialEmail="" redirectTo="/" />);

    expect(
      screen.getByRole('heading', { name: /Verify your email/i }),
    ).toBeInTheDocument();
    // The visible label is the accessible name (no aria-label={name} override).
    expect(
      screen.getByRole('textbox', { name: 'Verification code' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Verify and continue/i }),
    ).toBeInTheDocument();
  });

  it('shows the email from props in the intro copy', () => {
    render(<VerifyEmailForm initialEmail="user@example.com" redirectTo="/" />);

    expect(screen.getByText(/user@example\.com/i)).toBeInTheDocument();
  });

  it('shows validation error for invalid OTP length', async () => {
    render(<VerifyEmailForm initialEmail="a@b.com" redirectTo="/" />);

    const otpInput = screen.getByPlaceholderText(/000000/i);
    const submit = screen.getByRole('button', { name: /Verify and continue/i });

    await act(async () => {
      fireEvent.change(otpInput, { target: { value: '123' } });
      fireEvent.click(submit);
    });

    await waitFor(() => {
      expect(screen.getByText(/Code must be 6 digits/i)).toBeInTheDocument();
    });
  });
  describe('Server errors (#282)', () => {
    const httpError = (status?: number) =>
      Object.assign(new Error('Request failed'), {
        isAxiosError: true,
        response:
          status === undefined
            ? undefined
            : { status, data: { message: 'Invalid verification code' } },
      });
    const failWith =
      (error: unknown) =>
      (_payload: unknown, options: { onError: (e: unknown) => void }) =>
        options.onError(error);

    it.each([
      [401, 'This code is incorrect or has expired'],
      [400, 'This code is incorrect or has expired'],
      [429, 'Too many attempts. Wait a minute'],
      [500, 'because of a problem on our side'],
      [404, 'We could not verify your code. Check it'],
      [undefined, 'Network error'],
    ])('explains a %s on verify', async (status, text) => {
      verifyMutate.mockImplementation(failWith(httpError(status)));
      render(
        <VerifyEmailForm initialEmail="user@example.com" redirectTo="/" />,
      );
      await act(async () => {
        fireEvent.change(
          screen.getByRole('textbox', { name: 'Verification code' }),
          { target: { value: '123456' } },
        );
        fireEvent.click(
          screen.getByRole('button', { name: /Verify and continue/i }),
        );
      });
      const alert = await screen.findByText(text, { exact: false });
      expect(alert).toBeInTheDocument();
      expect(screen.queryByText('Invalid verification code')).toBeNull();
    });

    it('stays neutral for a field the server refused', async () => {
      verifyMutate.mockImplementation(
        failWith(
          Object.assign(new Error('Request failed'), {
            isAxiosError: true,
            response: {
              status: 400,
              data: {
                message: 'Badly formatted parameters',
                errors: [{ field: 'email' }],
              },
            },
          }),
        ),
      );
      render(
        <VerifyEmailForm initialEmail="user@example.com" redirectTo="/" />,
      );
      await act(async () => {
        fireEvent.change(
          screen.getByRole('textbox', { name: 'Verification code' }),
          { target: { value: '123456' } },
        );
        fireEvent.click(
          screen.getByRole('button', { name: /Verify and continue/i }),
        );
      });
      expect(
        await screen.findByText('We could not verify your code. Check it', {
          exact: false,
        }),
      ).toBeInTheDocument();
      expect(
        screen.queryByText('This code is incorrect', { exact: false }),
      ).toBeNull();
    });

    it.each([
      [undefined, 'Network error'],
      [500, 'Could not resend code. Please try again.'],
    ])('explains a %s on resend', async (status, text) => {
      resendMutate.mockImplementation(failWith(httpError(status)));
      render(
        <VerifyEmailForm initialEmail="user@example.com" redirectTo="/" />,
      );
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Resend code/i }));
      });
      expect(
        await screen.findByText(text, { exact: false }),
      ).toBeInTheDocument();
      // No cooldown: the user may ask again right away.
      expect(
        screen.getByRole('button', { name: /^Resend code$/ }),
      ).toBeEnabled();
    });

    it('asks to wait when a new code was just sent', async () => {
      resendMutate.mockImplementation(failWith(httpError(429)));
      render(
        <VerifyEmailForm initialEmail="user@example.com" redirectTo="/" />,
      );
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Resend code/i }));
      });
      expect(
        await screen.findByText('A code was just sent', { exact: false }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /Resend code \(\d+s\)/ }),
      ).toBeDisabled();
    });
  });
});
