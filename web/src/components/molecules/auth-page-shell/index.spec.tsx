import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import AuthPageShell from './index';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, ...rest }: any) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

describe('AuthPageShell', () => {
  it('renders children', () => {
    render(
      <AuthPageShell>
        <p>Form content</p>
      </AuthPageShell>,
    );
    expect(screen.getByText('Form content')).toBeInTheDocument();
  });

  it('holds the form in the main landmark', () => {
    render(
      <AuthPageShell>
        <p>Form content</p>
      </AuthPageShell>,
    );
    expect(screen.getByRole('main')).toContainElement(
      screen.getByText('Form content'),
    );
  });

  it('renders a back-to-home link pointing to /', () => {
    render(
      <AuthPageShell>
        <span />
      </AuthPageShell>,
    );
    const back = screen.getByRole('link', { name: /back to home/i });
    expect(back).toHaveAttribute('href', '/');
  });

  it('renders a logo link pointing to /', () => {
    render(
      <AuthPageShell>
        <span />
      </AuthPageShell>,
    );
    const logo = screen.getByRole('link', { name: /talkup home/i });
    expect(logo).toHaveAttribute('href', '/');
  });

  it('says what TalkUp does next to the form, under the drawing', () => {
    const { container } = render(
      <AuthPageShell>
        <span />
      </AuthPageShell>,
    );
    expect(
      screen.getByRole('heading', { name: 'Prepare your next interview' }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole('listitem').map((item) => item.textContent),
    ).toEqual([
      'Your CV compared with the offerA match score, explained, with your gaps flagged.',
      'A path ranked by priorityThe topics to work on before the interview date.',
      'An interview out loudSophie, the AI recruiter, asks questions and follows up on your answers.',
    ]);
    const drawings = container.querySelectorAll('img[alt=""][width="160"]');
    expect(drawings).toHaveLength(1);
  });
});
