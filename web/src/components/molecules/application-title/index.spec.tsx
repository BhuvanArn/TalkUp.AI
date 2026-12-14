import type { Application } from '@/services/applications/types';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApplicationTitle } from '.';

const mutate = vi.fn();
const renameState = { isPending: false, isError: false };

vi.mock('@/services/applications/hooks', () => ({
  useRenameApplication: () => ({ mutate, reset: vi.fn(), ...renameState }),
}));

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    children,
    to,
    className,
  }: {
    children: React.ReactNode;
    to: string;
    className?: string;
  }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

const app = (overrides: Partial<Application> = {}): Application => ({
  applicationId: 'a1',
  companyName: 'Qonto',
  jobTitle: 'Backend engineer (Go)',
  customName: null,
  status: 'interview',
  offerUrl: null,
  offerDetails: null,
  cvDetails: null,
  appliedAt: '2026-01-01T00:00:00.000Z',
  interviewAt: null,
  updatedAt: '2026-01-01T00:00:00.000Z',
  matchScore: null,
  matchScoreStatus: 'failed',
  ...overrides,
});

const openPopover = () =>
  fireEvent.click(
    screen.getByRole('button', { name: 'Rename the application' }),
  );

describe('ApplicationTitle', () => {
  beforeEach(() => {
    mutate.mockReset();
    renameState.isPending = false;
    renameState.isError = false;
  });

  it('links back to all applications', () => {
    render(<ApplicationTitle application={app()} fallback="Roadmap" />);
    expect(
      screen.getByRole('link', { name: 'All applications' }),
    ).toHaveAttribute('href', '/applications');
  });

  it('titles the page with the offer until the application is renamed', () => {
    render(<ApplicationTitle application={app()} fallback="Roadmap" />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Backend engineer (Go) at Qonto',
    );
    expect(screen.queryByText(/^Offer:/)).not.toBeInTheDocument();
  });

  it('shows the custom name, with the offer title kept under it', () => {
    render(
      <ApplicationTitle
        application={app({ customName: 'Qonto · Backend Go' })}
        fallback="Roadmap"
      />,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Qonto · Backend Go',
    );
    expect(
      screen.getByText('Offer: Backend engineer (Go) at Qonto'),
    ).toBeInTheDocument();
  });

  it('falls back, without a pencil, while the application loads', () => {
    render(<ApplicationTitle fallback="Roadmap" />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Roadmap',
    );
    expect(
      screen.queryByRole('button', { name: 'Rename the application' }),
    ).not.toBeInTheDocument();
  });

  it('renames from the popover', () => {
    render(<ApplicationTitle application={app()} fallback="Roadmap" />);
    openPopover();
    const input = screen.getByRole('textbox', { name: 'Application name' });
    expect(input).toHaveFocus();
    expect(
      screen.getByText('Original offer: Backend engineer (Go) at Qonto'),
    ).toBeInTheDocument();
    // Nothing to reset yet.
    expect(
      screen.queryByRole('button', { name: 'Use the offer title' }),
    ).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'Qonto · Backend Go' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(mutate).toHaveBeenCalledWith(
      { applicationId: 'a1', customName: 'Qonto · Backend Go' },
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    );
    // The popover closes once the server has the name.
    act(() => mutate.mock.calls[0][1].onSuccess());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Rename the application' }),
    ).toHaveFocus();
  });

  it('stays open while the name is being saved', () => {
    const { rerender } = render(
      <ApplicationTitle application={app()} fallback="Roadmap" />,
    );
    openPopover();
    renameState.isPending = true;
    // Re-render with the pending state, as the mutation would.
    rerender(<ApplicationTitle application={app()} fallback="Roadmap" />);
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.mouseDown(document.body);
    openPopover();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('counts an emoji as one character, as the server does', () => {
    render(<ApplicationTitle application={app()} fallback="Roadmap" />);
    openPopover();
    const input = screen.getByRole('textbox');
    // "❤️" is two code points: 60 of them make 120.
    fireEvent.change(input, { target: { value: '❤️'.repeat(60) } });
    expect(input).toHaveAttribute('aria-invalid', 'false');
    fireEvent.change(input, { target: { value: '❤️'.repeat(61) } });
    expect(input).toHaveAttribute('aria-invalid', 'true');
  });

  it('goes back to the offer title', () => {
    render(
      <ApplicationTitle
        application={app({ customName: 'Qonto · Backend Go' })}
        fallback="Roadmap"
      />,
    );
    openPopover();
    fireEvent.click(
      screen.getByRole('button', { name: 'Use the offer title' }),
    );
    expect(mutate).toHaveBeenCalledWith(
      { applicationId: 'a1', customName: null },
      expect.anything(),
    );
  });

  it('closes without a request when the name did not change', () => {
    render(
      <ApplicationTitle
        application={app({ customName: 'Qonto · Backend Go' })}
        fallback="Roadmap"
      />,
    );
    openPopover();
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: '  Qonto · Backend Go ' },
    });
    fireEvent.submit(screen.getByRole('dialog'));
    expect(mutate).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Rename the application' }),
    ).toHaveFocus();
  });

  it('refuses a name over 120 characters', () => {
    render(<ApplicationTitle application={app()} fallback="Roadmap" />);
    openPopover();
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'a'.repeat(121) } });
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(
      screen.getByText('120 characters at most (121 typed).'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.submit(screen.getByRole('dialog'));
    expect(mutate).not.toHaveBeenCalled();
  });

  it('says when the name could not be saved', () => {
    renameState.isError = true;
    render(<ApplicationTitle application={app()} fallback="Roadmap" />);
    openPopover();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The name could not be saved. Try again.',
    );
  });

  it('closes on Cancel and on Escape', () => {
    render(<ApplicationTitle application={app()} fallback="Roadmap" />);
    openPopover();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Rename the application' }),
    ).toHaveFocus();

    openPopover();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
