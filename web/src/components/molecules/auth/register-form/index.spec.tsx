import { usernameSchema, validateWithSchema } from '@/utils/validators';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RegisterForm } from '.';

const mutateMock = vi.fn();

/**
 * Mocks the `usePostRegister` hook.
 */
vi.mock('@/hooks/auth/useServices', () => ({
  usePostRegister: vi.fn(() => ({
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

/**
 * Test suite for the RegisterForm component.
 * This suite verifies the component's rendering, client-side and asynchronous validation,
 * user interactions, form submission, and integration with external hooks.
 */
describe('RegisterForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /**
   * Test Group: Initial Render and Basic Structure
   * Ensures that the form and its core elements are rendered correctly on initial load.
   */
  describe('Initial Render and Basic Structure', () => {
    it('renders the register form elements correctly', () => {
      render(<RegisterForm />);

      expect(
        screen.getByRole('heading', { name: /Register/i }),
      ).toBeInTheDocument();
      expect(screen.getByText(/Create your account/i)).toBeInTheDocument();

      expect(screen.getByLabelText(/^username$/i)).toHaveAttribute(
        'name',
        'username',
      );
      expect(screen.getByLabelText(/^email$/i)).toHaveAttribute(
        'name',
        'email',
      );
      expect(screen.getByLabelText(/^password$/i)).toHaveAttribute(
        'name',
        'password',
      );
      expect(screen.getByLabelText(/organization code/i)).toHaveAttribute(
        'name',
        'organizationCode',
      );

      expect(
        screen.getByRole('button', { name: /Register/i }),
      ).toBeInTheDocument();
    });
  });

  /**
   * Test Group: Client-Side Synchronous Validation
   * Tests the immediate validation rules for each field (e.g., length, format).
   */
  describe('Figma A2 layout', () => {
    it('labels every field, marks the optional one and states the password rule', () => {
      render(<RegisterForm />);
      for (const name of ['Username', 'Email', 'Password']) {
        expect(screen.getByText(name, { selector: 'label' })).toBeVisible();
      }
      expect(
        screen.getByLabelText('Organization code (optional)'),
      ).toHaveAttribute('placeholder', 'e.g. TALKUP-2026');
      // The rule is a hint under the field, not the placeholder: a long
      // placeholder gets cut off and disappears on typing.
      const password = screen.getByLabelText(/^password$/i);
      expect(password).toHaveAttribute('placeholder', 'Create a password');
      expect(screen.getByText(/^8\+ characters/)).toBeVisible();
      expect(password).toHaveAccessibleDescription(/^8\+ characters/);
    });
  });

  describe('Client-Side Synchronous Validation', () => {
    /**
     * Test Sub-Group: Username Validation
     * Tests the synchronous validation rules specific to the username field.
     */
    describe('Username Validation', () => {
      it('displays error for username less than 3 characters', async () => {
        render(<RegisterForm />);
        const usernameInput = screen.getByLabelText(/^username$/i);
        const signUpButton = screen.getByRole('button', { name: /Register/i });

        await act(async () => {
          fireEvent.change(usernameInput, { target: { value: 'ab' } });
          fireEvent.click(signUpButton);
        });

        await waitFor(() => {
          expect(
            screen.getByText('Username must be at least 3 characters'),
          ).toBeInTheDocument();
        });
      });

      it('displays error for username more than 20 characters', async () => {
        render(<RegisterForm />);
        const usernameInput = screen.getByLabelText(/^username$/i);
        const signUpButton = screen.getByRole('button', { name: /Register/i });

        await act(async () => {
          fireEvent.change(usernameInput, {
            target: { value: 'thisusernameiswaytoolongtobevalid' },
          });
          fireEvent.click(signUpButton);
        });

        await waitFor(() => {
          expect(
            screen.getByText('Username must be at most 20 characters'),
          ).toBeInTheDocument();
        });
      });

      it('displays error for username with special characters', async () => {
        render(<RegisterForm />);
        const usernameInput = screen.getByLabelText(/^username$/i);
        const signUpButton = screen.getByRole('button', { name: /Register/i });

        await act(async () => {
          fireEvent.change(usernameInput, { target: { value: 'user!@#' } });
          fireEvent.click(signUpButton);
        });

        await waitFor(() => {
          expect(
            screen.getByText('Username must contain only letters and numbers'),
          ).toBeInTheDocument();
        });
      });
    });

    /**
     * Test Sub-Group: Phone Number Validation
     * Tests the synchronous validation rules specific to the email field.
     */
    describe('Email Validation', () => {
      it('displays error for invalid email format', async () => {
        render(<RegisterForm />);
        const emailInput = screen.getByLabelText(/^email$/i);
        const signUpButton = screen.getByRole('button', { name: /Register/i });

        await act(async () => {
          fireEvent.change(emailInput, { target: { value: 'invalid-email' } });
          fireEvent.click(signUpButton);
        });

        await waitFor(() => {
          expect(screen.getByText('Invalid email address')).toBeInTheDocument();
        });
      });
    });

    /**
     * Test Sub-Group: Password Validation
     * Tests the synchronous validation rules for password complexity.
     */
    describe('Password Validation', () => {
      it('displays error for password less than 8 characters', async () => {
        render(<RegisterForm />);
        const passwordInput = screen.getByLabelText(/^password$/i);
        const signUpButton = screen.getByRole('button', { name: /Register/i });

        await act(async () => {
          fireEvent.change(passwordInput, { target: { value: 'Short1!' } });
          fireEvent.click(signUpButton);
        });

        await waitFor(() => {
          expect(
            screen.getByText('Password must be at least 8 characters'),
          ).toBeInTheDocument();
        });
      });

      it('displays error for password more than allowed characters', async () => {
        render(<RegisterForm />);
        const passwordInput = screen.getByLabelText(/^password$/i);
        const signUpButton = screen.getByRole('button', { name: /Register/i });

        await act(async () => {
          fireEvent.change(passwordInput, {
            target: {
              value:
                'ThisPasswordIsSuperLongAndDefinitelyExceedsTwentyCharacters',
            },
          });
          fireEvent.click(signUpButton);
        });

        await waitFor(() => {
          expect(
            screen.getByText('Password must be less than 50 characters'),
          ).toBeInTheDocument();
        });
      });

      it('displays error for password missing lowercase letter', async () => {
        render(<RegisterForm />);
        const passwordInput = screen.getByLabelText(/^password$/i);
        const signUpButton = screen.getByRole('button', { name: /Register/i });

        await act(async () => {
          fireEvent.change(passwordInput, {
            target: { value: 'NOLOWERCASE123!' },
          });
          fireEvent.click(signUpButton);
        });

        await waitFor(() => {
          expect(
            screen.getByText(
              'Password must contain at least one lowercase letter',
            ),
          ).toBeInTheDocument();
        });
      });

      it('displays error for password missing uppercase letter', async () => {
        render(<RegisterForm />);
        const passwordInput = screen.getByLabelText(/^password$/i);
        const signUpButton = screen.getByRole('button', { name: /Register/i });

        await act(async () => {
          fireEvent.change(passwordInput, {
            target: { value: 'nouppercase123!' },
          });
          fireEvent.click(signUpButton);
        });

        await waitFor(() => {
          expect(
            screen.getByText(
              'Password must contain at least one uppercase letter',
            ),
          ).toBeInTheDocument();
        });
      });

      it('displays error for password missing number', async () => {
        render(<RegisterForm />);
        const passwordInput = screen.getByLabelText(/^password$/i);
        const signUpButton = screen.getByRole('button', { name: /Register/i });

        await act(async () => {
          fireEvent.change(passwordInput, { target: { value: 'NoNumbers!' } });
          fireEvent.click(signUpButton);
        });

        await waitFor(() => {
          expect(
            screen.getByText('Password must contain at least one number'),
          ).toBeInTheDocument();
        });
      });
    });
  });

  /**
   * Test Group: Accessibility
   * Ensures that the form's elements have correct accessibility attributes.
   */
  describe('Accessibility', () => {
    it('ensures correct htmlFor attributes on labels and id on inputs', () => {
      render(<RegisterForm />);

      const usernameInput = screen.getByLabelText(/^username$/i);
      expect(usernameInput).toHaveAttribute('id', 'username');

      const emailInput = screen.getByLabelText(/^email$/i);
      expect(emailInput).toHaveAttribute('id', 'email');

      const passwordInput = screen.getByLabelText(/^password$/i);
      expect(passwordInput).toHaveAttribute('id', 'password');
    });
  });

  /**
   * Test Group: Organization code (F2)
   * Ensures the optional organization code field renders, prefills from
   * `initialCode`, and is included in (or omitted from) the submit payload.
   */
  describe('Organization code (F2)', () => {
    it('renders an optional organization code field', () => {
      render(<RegisterForm />);
      expect(screen.getByLabelText(/organization code/i)).toBeInTheDocument();
    });

    it('prefills the code from initialCode', () => {
      render(<RegisterForm initialCode="ABCDEFGHJKLM" />);
      expect(screen.getByLabelText(/organization code/i)).toHaveValue(
        'ABCDEFGHJKLM',
      );
    });

    it('submits the code with the registration payload', async () => {
      render(<RegisterForm initialCode="ABCDEFGHJKLM" />);

      await act(async () => {
        fireEvent.change(screen.getByLabelText(/^username$/i), {
          target: { value: 'candidate1' },
        });
        fireEvent.change(screen.getByLabelText(/^email$/i), {
          target: { value: 'c@example.com' },
        });
        fireEvent.change(screen.getByLabelText(/^password$/i), {
          target: { value: 'Abcdefg1*' },
        });
        fireEvent.click(screen.getByRole('button', { name: /Register/i }));
      });

      await waitFor(() => {
        expect(mutateMock).toHaveBeenCalledWith(
          expect.objectContaining({
            username: 'candidate1',
            email: 'c@example.com',
            organizationCode: 'ABCDEFGHJKLM',
          }),
          expect.anything(),
        );
      });
    });

    it('refuses a code shorter than the server accepts', async () => {
      render(<RegisterForm />);

      await act(async () => {
        fireEvent.change(screen.getByLabelText(/^username$/i), {
          target: { value: 'candidate1' },
        });
        fireEvent.change(screen.getByLabelText(/^email$/i), {
          target: { value: 'c@example.com' },
        });
        fireEvent.change(screen.getByLabelText(/^password$/i), {
          target: { value: 'Abcdefg1*' },
        });
        fireEvent.change(screen.getByLabelText(/organization code/i), {
          target: { value: ' ABC ' },
        });
        fireEvent.click(screen.getByRole('button', { name: /Register/i }));
      });

      expect(
        await screen.findByText(
          'The organization code has at least 4 characters. Check it, or leave the field empty.',
        ),
      ).toBeInTheDocument();
      expect(mutateMock).not.toHaveBeenCalled();
    });

    it('omits the code from the payload when left blank', async () => {
      render(<RegisterForm />);

      await act(async () => {
        fireEvent.change(screen.getByLabelText(/^username$/i), {
          target: { value: 'candidate1' },
        });
        fireEvent.change(screen.getByLabelText(/^email$/i), {
          target: { value: 'c@example.com' },
        });
        fireEvent.change(screen.getByLabelText(/^password$/i), {
          target: { value: 'Abcdefg1*' },
        });
        fireEvent.click(screen.getByRole('button', { name: /Register/i }));
      });

      await waitFor(() => {
        expect(mutateMock).toHaveBeenCalledWith(
          expect.objectContaining({
            username: 'candidate1',
            email: 'c@example.com',
            organizationCode: undefined,
          }),
          expect.anything(),
        );
      });
    });
  });
  describe('Username rule (#282)', () => {
    it('shows the server rule before any error and keeps it while typing', async () => {
      render(<RegisterForm />);
      const username = screen.getByLabelText(/^username$/i);
      const rule =
        '3–20 characters: letters without accents and numbers, no spaces or symbols';
      expect(screen.getByText(rule)).toBeVisible();
      expect(username).toHaveAccessibleDescription(rule);

      await act(async () => {
        fireEvent.change(username, { target: { value: 'camille_dev' } });
      });
      expect(
        await screen.findByText(
          'Username must contain only letters and numbers',
        ),
      ).toBeInTheDocument();
      expect(screen.getByText(rule)).toBeVisible();
    });

    it('suggests a placeholder that the rule accepts', () => {
      render(<RegisterForm />);
      const example = screen
        .getByLabelText(/^username$/i)
        .getAttribute('placeholder')
        ?.replace(/^e\.g\. /, '');
      expect(example).toBe('camille2026');
      expect(validateWithSchema(example ?? '', usernameSchema)).toBeUndefined();
    });
  });

  describe('Server errors (#282)', () => {
    const httpError = (status?: number, validation = false) =>
      Object.assign(new Error('Request failed'), {
        isAxiosError: true,
        response:
          status === undefined
            ? undefined
            : {
                status,
                data: {
                  message: 'raw server text',
                  ...(validation
                    ? { errors: [{ field: 'username', constraints: {} }] }
                    : {}),
                },
              },
      });

    const submitWith = async (error: unknown, code = '') => {
      mutateMock.mockImplementation(
        (_payload: unknown, options: { onError: (e: unknown) => void }) =>
          options.onError(error),
      );
      render(<RegisterForm initialCode={code} />);
      await act(async () => {
        fireEvent.change(screen.getByLabelText(/^username$/i), {
          target: { value: 'candidate1' },
        });
        fireEvent.change(screen.getByLabelText(/^email$/i), {
          target: { value: 'c@example.com' },
        });
        fireEvent.change(screen.getByLabelText(/^password$/i), {
          target: { value: 'Abcdefg1*' },
        });
        fireEvent.click(screen.getByRole('button', { name: /Register/i }));
      });
      return screen.findByRole('alert');
    };

    it.each([
      [409, '', 'An account already exists with this email'],
      [400, 'ABCDEFGHJKLM', 'This organization code is not valid'],
      [400, '', 'Some details were not accepted'],
      [429, '', 'Too many sign-up attempts. Wait a minute'],
      [500, '', 'because of a problem on our side'],
      [404, '', 'We could not create your account. Check the fields'],
      [undefined, '', 'Network error'],
    ])('explains a %s (code "%s")', async (status, code, text) => {
      const alert = await submitWith(httpError(status), code);
      expect(alert).toHaveTextContent(text);
      expect(alert).not.toHaveTextContent('raw server text');
    });

    it('does not blame the code for a field the server refused', async () => {
      const alert = await submitWith(httpError(400, true), 'ABCDEFGHJKLM');
      expect(alert).toHaveTextContent('Some details were not accepted');
      expect(alert).not.toHaveTextContent('organization code');
      expect(alert).not.toHaveTextContent('raw server text');
    });

    it('ties the rule to the field with a generated id', () => {
      render(<RegisterForm />);
      const id = screen
        .getByLabelText(/^username$/i)
        .getAttribute('aria-describedby');
      expect(id).toBeTruthy();
      expect(id).not.toBe('username-hint');
    });
  });
});
