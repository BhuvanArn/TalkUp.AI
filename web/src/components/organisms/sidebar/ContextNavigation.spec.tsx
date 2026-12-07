import type {
  Application,
  ApplicationStatus,
} from '@/services/applications/types';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ContextNavigation } from './ContextNavigation';

const useNavigationMock = vi.fn();
const useApplicationsMock = vi.fn();

vi.mock('@/contexts/NavigationContext', () => ({
  useNavigation: () => useNavigationMock(),
}));

vi.mock('@/services/applications/hooks', () => ({
  useApplications: (options?: { enabled?: boolean }) =>
    useApplicationsMock(options),
}));

const application = (
  status: ApplicationStatus,
  companyName: string,
): Application => ({
  applicationId: `app-${status}`,
  companyName,
  jobTitle: null,
  status,
  offerUrl: null,
  offerDetails: null,
  cvDetails: null,
  appliedAt: '2026-01-01T00:00:00.000Z',
  interviewAt: null,
  updatedAt: '2026-01-01T00:00:00.000Z',
  matchScore: null,
  matchScoreStatus: 'failed',
});

const rows: {
  status: ApplicationStatus;
  company: string;
  word: string;
  dotClass: string;
}[] = [
  {
    status: 'sent',
    company: 'Qonto',
    word: 'Sent',
    dotClass: 'bg-status-sent',
  },
  {
    status: 'interview',
    company: 'Alan',
    word: 'Interview',
    dotClass: 'bg-warning',
  },
  {
    status: 'accepted',
    company: 'Doctolib',
    word: 'Accepted',
    dotClass: 'bg-success',
  },
  {
    status: 'rejected',
    company: 'BlaBlaCar',
    word: 'Rejected',
    dotClass: 'bg-error',
  },
];

describe('ContextNavigation application status', () => {
  beforeEach(() => {
    useNavigationMock.mockReturnValue({
      contextType: 'application',
      contextData: {},
    });
    useApplicationsMock.mockReturnValue({
      data: rows.map((row) => application(row.status, row.company)),
    });
  });

  it.each(rows)(
    'marks $company as $word with $dotClass',
    ({ company, word, dotClass }) => {
      render(<ContextNavigation />);
      const button = screen.getByRole('button', {
        name: `${company}, ${word}`,
      });
      const dot = button.querySelector('.rounded-full');

      expect(dot).toHaveClass(dotClass);
      expect(dot).not.toHaveClass('bg-accent');
      expect(button).toHaveTextContent(word);
    },
  );
});
