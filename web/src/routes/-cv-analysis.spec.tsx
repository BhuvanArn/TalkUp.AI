import { changeLanguage } from '@/i18n';
import { useCreateApplication } from '@/services/applications/hooks';
import { useMyCvStatus } from '@/services/users/hooks';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CVAnalysisPage, Route } from './cv-analysis';

vi.mock('@/utils/auth.guards', () => ({
  createAuthGuard: vi.fn(() => () => Promise.resolve()),
}));

vi.mock('@/services/applications/hooks', () => ({
  useCreateApplication: vi.fn(),
}));

vi.mock('@/services/users/hooks', () => ({
  MY_CV_STATUS_QUERY_KEY: ['users', 'me', 'cv'],
  useMyCvStatus: vi.fn(),
}));

const URL = 'https://www.welcometothejungle.com/fr/jobs/backend-engineer-go';
const mutateAsync = vi.fn();

const application = {
  applicationId: 'app-1',
  companyName: 'Qonto',
  jobTitle: 'Backend Engineer',
  status: 'sent' as const,
  offerUrl: URL,
  offerDetails: null,
  cvDetails: null,
  appliedAt: '2026-12-05T00:00:00.000Z',
  interviewAt: null,
  updatedAt: '2026-12-05T00:00:00.000Z',
};

const pdf = (name: string) =>
  new File(['%PDF'], name, { type: 'application/pdf' });

/** A 400 shaped like the server's tagged errors. */
const fieldError = (field: 'offer' | 'cv') =>
  Object.assign(new Error('Bad Request'), {
    isAxiosError: true,
    response: { status: 400, data: { field } },
  });

const mockCvStatus = (hasCv: boolean) =>
  vi.mocked(useMyCvStatus).mockReturnValue({
    data: {
      hasCv,
      updatedAt: hasCv ? '2026-12-03T10:00:00.000Z' : null,
    },
  } as unknown as ReturnType<typeof useMyCvStatus>);

const renderPage = async (path = '/') => {
  const router = createRouter({
    routeTree: createRootRoute({
      component: CVAnalysisPage,
      validateSearch: Route.options.validateSearch,
    }),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  await act(async () => {
    await router.load();
  });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByRole('heading', { level: 1 });
  return router;
};

const PATH_PAGE = '/applications/app-1/roadmap';

const next = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));

const fillLink = (value = URL) =>
  fireEvent.change(screen.getByLabelText('Job offer link'), {
    target: { value },
  });

const pickOfferMode = (name: 'Link' | 'Text' | 'PDF') =>
  fireEvent.click(screen.getByRole('radio', { name }));

const OFFER_TEXT =
  'Backend Go developer – Qonto – Paris, permanent contract. Join the Payments team and run the transfer APIs.';

const fillOfferText = (value = OFFER_TEXT) =>
  fireEvent.change(screen.getByLabelText('Job offer text'), {
    target: { value },
  });

const chooseFile = (label: string, file: File) =>
  fireEvent.change(screen.getByLabelText(label, { selector: 'input' }), {
    target: { files: [file] },
  });

const consentAndStart = async () => {
  fireEvent.click(screen.getByLabelText(/I consent to TalkUp/));
  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', { name: 'Start TalkUp Analysis' }),
    );
  });
};

describe('CV analysis page (C3, three steps)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useCreateApplication).mockReturnValue({
      mutateAsync,
    } as unknown as ReturnType<typeof useCreateApplication>);
    mutateAsync.mockResolvedValue(application);
    mockCvStatus(true);
  });

  afterEach(async () => {
    await act(() => i18next.changeLanguage('en'));
    localStorage.clear();
  });

  it('starts on the job offer step with Next disabled', async () => {
    await renderPage();
    expect(
      screen.getByRole('heading', { name: 'Add a job offer' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Job offer link')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    // Step 1 has no Back.
    expect(
      screen.queryByRole('button', { name: 'Back' }),
    ).not.toBeInTheDocument();
  });

  it('explains an incomplete link once the field loses focus', async () => {
    await renderPage();
    fillLink('jobs.example.com');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.blur(screen.getByLabelText('Job offer link'));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter the full link of the offer',
    );
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('analyzes a link with the saved CV, without uploading a CV', async () => {
    const router = await renderPage();
    fillLink();
    next();
    // The saved CV is selected by default.
    expect(
      screen.getByRole('radio', { name: /Use my current CV/ }),
    ).toBeChecked();
    expect(screen.getByText(/updated on Dec 3, 2026/)).toBeInTheDocument();
    next();
    // No new CV: nothing to save, so no save checkbox.
    expect(
      screen.queryByLabelText(/Save this CV to my profile/),
    ).not.toBeInTheDocument();
    await consentAndStart();

    expect(mutateAsync).toHaveBeenCalledWith({
      url: URL,
      offerFile: undefined,
      cvFile: undefined,
      saveCv: false,
      interviewAt: null,
    });
    expect(router.state.location.pathname).toBe(PATH_PAGE);
  });

  it('starts on the form of the offer a link names, else on the link', async () => {
    await renderPage('/?offer=text');
    expect(screen.getByRole('radio', { name: 'Text' })).toBeChecked();
    expect(screen.getByLabelText('Job offer text')).toBeInTheDocument();
    cleanup();
    await renderPage('/?offer=fax');
    expect(screen.getByRole('radio', { name: 'Link' })).toBeChecked();
  });

  it('ticks the consent from anywhere in its card, named by its first line', async () => {
    await renderPage();
    fillLink();
    next();
    next();
    const box = screen.getByRole('checkbox', { name: /I consent to TalkUp/ });
    const helper = document.getElementById(
      box.getAttribute('aria-describedby')!,
    )!;
    expect(box).toHaveAccessibleDescription(helper.textContent!);
    expect(box).not.toHaveAccessibleName(
      expect.stringContaining(helper.textContent!),
    );
    fireEvent.click(helper);
    expect(box).toBeChecked();
    fireEvent.click(helper.closest('label')!);
    expect(box).not.toBeChecked();
  });

  it('keeps Start disabled until consent is given', async () => {
    await renderPage();
    fillLink();
    next();
    next();
    expect(
      screen.getByRole('button', { name: 'Start TalkUp Analysis' }),
    ).toBeDisabled();
  });

  it('offers the link first, then shows one field per form of the offer', async () => {
    await renderPage();
    expect(screen.getByRole('radio', { name: 'Link' })).toBeChecked();
    expect(screen.queryByLabelText('Job offer text')).not.toBeInTheDocument();
    pickOfferMode('Text');
    expect(screen.queryByLabelText('Job offer link')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Job offer text')).toBeInTheDocument();
    pickOfferMode('PDF');
    expect(screen.queryByLabelText('Job offer text')).not.toBeInTheDocument();
    expect(
      screen.getByLabelText('Drop the offer PDF here, or browse your files', {
        selector: 'input',
      }),
    ).toBeInTheDocument();
  });

  it('takes the offer as a PDF and sends only the PDF', async () => {
    await renderPage();
    // A link typed first is kept but not sent once the PDF is chosen.
    fillLink();
    pickOfferMode('PDF');
    chooseFile(
      'Drop the offer PDF here, or browse your files',
      pdf('qonto-offer.pdf'),
    );
    next();
    next();
    await consentAndStart();
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        url: undefined,
        offerFile: expect.objectContaining({ name: 'qonto-offer.pdf' }),
      }),
    );
  });

  it('analyzes pasted offer text, trimmed, without a link', async () => {
    await renderPage();
    fillLink();
    pickOfferMode('Text');
    fillOfferText(`  ${OFFER_TEXT}\n\n`);
    expect(
      screen.getByText(`${OFFER_TEXT.length + 4} / 15,000 characters`),
    ).toBeInTheDocument();
    next();
    next();
    await consentAndStart();
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        url: undefined,
        offerText: OFFER_TEXT,
        offerFile: undefined,
      }),
    );
  });

  it('asks for at least 80 characters of offer text', async () => {
    await renderPage();
    pickOfferMode('Text');
    expect(
      screen.getByText('Paste the whole offer, at least 80 characters.'),
    ).toBeInTheDocument();
    fillOfferText('Backend Go developer at Qonto');
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    fillOfferText(OFFER_TEXT);
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
  });

  it('holds Next until the text the server keeps reaches 80 characters', async () => {
    await renderPage();
    pickOfferMode('Text');
    // 40 one-letter words with runs of spaces, bidi isolates and controls:
    // 79 characters once cleaned, as on the server.
    const padded = `${'a   '.repeat(39)}a\u2066\u2069\u0007\n\n\n`;
    fillOfferText(padded);
    // The count is the raw length, like the textarea's maxLength.
    expect(
      screen.getByText(`${padded.length} / 15,000 characters`),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('counts an accent typed as two characters once, as the server does', async () => {
    await renderPage();
    pickOfferMode('Text');
    // 9 words, 89 characters in NFC, 98 decomposed: 80 decomposed characters
    // are fewer than 80 once composed.
    fillOfferText('Inge\u0301nieur '.repeat(8).slice(0, 80));
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    fillOfferText('Inge\u0301nieur '.repeat(9));
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
  });

  it('says when only the start of a long offer is analyzed', async () => {
    await renderPage();
    pickOfferMode('Text');
    fillOfferText('a'.repeat(8000));
    expect(screen.queryByText(/Only the first/)).not.toBeInTheDocument();
    fillOfferText('a'.repeat(8001));
    expect(
      screen.getByText(
        'Only the first 8,000 characters will be analyzed: keep the missions and the profile sought.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
  });

  it('shows an unreadable offer text under the text field only', async () => {
    mutateAsync.mockRejectedValue(fieldError('offer'));
    await renderPage();
    pickOfferMode('Text');
    fillOfferText();
    next();
    next();
    await consentAndStart();

    expect(screen.getByLabelText('Job offer text')).toHaveValue(OFFER_TEXT);
    expect(screen.getByLabelText('Job offer text')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'TalkUp couldn’t read this offer.',
    );
    // Another form of the offer is a new try: no error there.
    pickOfferMode('Link');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    // Back on the text, the error is still about it, until it changes.
    pickOfferMode('Text');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    fillOfferText(`${OFFER_TEXT} Hybrid, two days remote.`);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('sends a new CV and saves it only when the user asks', async () => {
    await renderPage();
    fillLink();
    next();
    fireEvent.click(screen.getByRole('radio', { name: 'Upload a new CV' }));
    chooseFile(
      'Drag and drop your CV here, or browse your files',
      pdf('camille-cv.pdf'),
    );
    next();
    const save = screen.getByLabelText(
      'Save this CV to my profile for my next analyses',
    );
    expect(save).not.toBeChecked();
    expect(
      screen.getByText('It replaces the CV saved on your profile.'),
    ).toBeInTheDocument();
    fireEvent.click(save);
    await consentAndStart();
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        cvFile: expect.objectContaining({ name: 'camille-cv.pdf' }),
        saveCv: true,
      }),
    );
  });

  it('asks for a CV when the profile has none', async () => {
    mockCvStatus(false);
    await renderPage();
    fillLink();
    next();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    chooseFile(
      'Drag and drop your CV here, or browse your files',
      pdf('cv.pdf'),
    );
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
    next();
    expect(
      screen.getByText('Next time, you won’t need to upload it again.'),
    ).toBeInTheDocument();
  });

  it('sends an unreadable offer back to step 1 and keeps the rest', async () => {
    mutateAsync.mockRejectedValue(fieldError('offer'));
    await renderPage();
    fillLink();
    next();
    next();
    fireEvent.change(
      screen.getByLabelText('Interview date (optional)', { selector: 'input' }),
      {
        target: { value: '01/12/2027' },
      },
    );
    await consentAndStart();

    expect(screen.getByLabelText('Job offer link')).toHaveValue(URL);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'We couldn’t read this page.',
    );
    expect(
      screen.getByText('Your CV, interview date and consent are kept.'),
    ).toBeInTheDocument();
    // Steps 2 and 3 stay done and reopen with what was entered.
    fireEvent.click(
      screen.getByRole('button', { name: /Interview date \(optional\)/ }),
    );
    expect(
      screen.getByLabelText('Interview date (optional)', { selector: 'input' }),
    ).toHaveValue('01/12/2027');
    expect(screen.getByLabelText(/I consent to TalkUp/)).toBeChecked();
  });

  it('clears the offer error as soon as the link changes', async () => {
    mutateAsync.mockRejectedValue(fieldError('offer'));
    await renderPage();
    fillLink();
    next();
    next();
    await consentAndStart();
    fillLink(`${URL}?v=2`);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('relaunches from step 1 once the other steps are done (C3)', async () => {
    mutateAsync.mockRejectedValueOnce(fieldError('offer'));
    const router = await renderPage();
    fillLink();
    next();
    next();
    await consentAndStart();
    // Back on step 1, the action is Start, not Next.
    expect(
      screen.queryByRole('button', { name: 'Next' }),
    ).not.toBeInTheDocument();
    fillLink(`${URL}?v=2`);
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Start TalkUp Analysis' }),
      );
    });
    expect(mutateAsync).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: `${URL}?v=2` }),
    );
    expect(router.state.location.pathname).toBe(PATH_PAGE);
  });

  it('names the PDF when an offer PDF cannot be read', async () => {
    mutateAsync.mockRejectedValue(fieldError('offer'));
    await renderPage();
    pickOfferMode('PDF');
    chooseFile(
      'Drop the offer PDF here, or browse your files',
      pdf('scan.pdf'),
    );
    next();
    next();
    await consentAndStart();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'We couldn’t read this PDF.',
    );
  });

  it('sends an unreadable CV back to step 2', async () => {
    mutateAsync.mockRejectedValue(fieldError('cv'));
    await renderPage();
    fillLink();
    next();
    fireEvent.click(screen.getByRole('radio', { name: 'Upload a new CV' }));
    chooseFile(
      'Drag and drop your CV here, or browse your files',
      pdf('photo.pdf'),
    );
    next();
    await consentAndStart();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'We couldn’t read this CV.',
    );
    expect(screen.getByText('photo.pdf')).toBeInTheDocument();
    expect(
      screen.getByText('The job offer, interview date and consent are kept.'),
    ).toBeInTheDocument();
    // Everything else is done: relaunch from step 2 without walking on.
    expect(
      screen.getByRole('button', { name: 'Start TalkUp Analysis' }),
    ).toBeEnabled();
  });

  it('reopens a step with an error from the stepper without marking it done', async () => {
    mutateAsync.mockRejectedValue(fieldError('offer'));
    await renderPage();
    fillLink();
    next();
    next();
    await consentAndStart();
    // Walk away from the offer step, then come back through the stepper.
    fireEvent.click(
      screen.getByRole('button', { name: /Interview date \(optional\)/ }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Job offer (needs attention)' }),
    );
    expect(screen.getByLabelText('Job offer link')).toHaveValue(URL);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'We couldn’t read this page.',
    );
  });

  it('marks the offer step completed again once the link is fixed', async () => {
    mutateAsync.mockRejectedValue(fieldError('offer'));
    await renderPage();
    fillLink();
    next();
    next();
    await consentAndStart();
    fillLink(`${URL}?v=2`);
    fireEvent.click(
      screen.getByRole('button', { name: /Interview date \(optional\)/ }),
    );
    expect(
      screen.getByRole('button', { name: 'Job offer (completed)' }),
    ).toBeInTheDocument();
  });

  it('clears an offer error when a retry fails on the CV instead', async () => {
    // Same link, read on the second try (page briefly down); the CV is not.
    mutateAsync
      .mockRejectedValueOnce(fieldError('offer'))
      .mockRejectedValueOnce(fieldError('cv'));
    await renderPage();
    fillLink();
    next();
    fireEvent.click(screen.getByRole('radio', { name: 'Upload a new CV' }));
    chooseFile(
      'Drag and drop your CV here, or browse your files',
      pdf('photo.pdf'),
    );
    next();
    await consentAndStart();
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Start TalkUp Analysis' }),
      );
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'We couldn’t read this CV.',
    );
    expect(
      screen.getByRole('button', { name: 'Job offer (completed)' }),
    ).toBeInTheDocument();
    // Everything else is done: Start is still the action on step 2.
    expect(
      screen.getByRole('button', { name: 'Start TalkUp Analysis' }),
    ).toBeEnabled();
  });

  it('reopens a CV step with an error from the stepper', async () => {
    mutateAsync.mockRejectedValue(fieldError('cv'));
    await renderPage();
    fillLink();
    next();
    fireEvent.click(screen.getByRole('radio', { name: 'Upload a new CV' }));
    chooseFile(
      'Drag and drop your CV here, or browse your files',
      pdf('photo.pdf'),
    );
    next();
    await consentAndStart();
    fireEvent.click(
      screen.getByRole('button', { name: /Interview date \(optional\)/ }),
    );
    // The kept note belongs to the step with the error, not to step 3.
    expect(
      screen.queryByText('The job offer, interview date and consent are kept.'),
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Your CV (needs attention)' }),
    );
    expect(screen.getByText('photo.pdf')).toBeInTheDocument();
    expect(
      screen.getByText('The job offer, interview date and consent are kept.'),
    ).toBeInTheDocument();
  });

  it('says what happened and what to do when no single input is at fault', async () => {
    const httpError = (status?: number) =>
      Object.assign(new Error('Request failed'), {
        isAxiosError: true,
        response: status === undefined ? undefined : { status, data: {} },
      });
    const start = () =>
      act(async () => {
        fireEvent.click(
          screen.getByRole('button', { name: 'Start TalkUp Analysis' }),
        );
      });

    mutateAsync.mockRejectedValue(httpError(429));
    await renderPage();
    fillLink();
    next();
    next();
    await consentAndStart();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'You started several analyses in a short time. Wait a minute',
    );
    // Focus goes back to the step, not to the page.
    expect(screen.getByRole('heading', { level: 2 })).toHaveFocus();

    const cases: [Error, string][] = [
      [httpError(500), 'because of a problem on our side'],
      [httpError(), 'Check your internet connection'],
      [httpError(413), 'The files you sent are too large'],
      [httpError(400), 'The analysis could not be completed'],
      [new Error('boom'), 'The analysis could not be completed'],
    ];
    for (const [error, text] of cases) {
      mutateAsync.mockRejectedValue(error);
      await start();
      expect(screen.getByRole('alert')).toHaveTextContent(text);
      expect(screen.getByRole('alert')).toHaveTextContent(
        /everything you entered is kept|Upload lighter PDFs/i,
      );
    }

    // A new attempt clears it at once, and a success leaves nothing behind.
    let succeed: (value: typeof application) => void = () => {};
    mutateAsync.mockReturnValue(
      new Promise<typeof application>((resolve) => {
        succeed = resolve;
      }),
    );
    await start();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await act(async () => succeed(application));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('clears the message when the user leaves the step', async () => {
    mutateAsync.mockRejectedValue(
      Object.assign(new Error('Request failed'), {
        isAxiosError: true,
        response: { status: 500, data: {} },
      }),
    );
    await renderPage();
    fillLink();
    next();
    next();
    await consentAndStart();
    expect(screen.getByRole('alert')).toBeInTheDocument();

    // Leaving the step clears the message: it was about the last attempt.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('does not start while the interview date is refused, and focuses it', async () => {
    await renderPage();
    fillLink();
    next();
    next();
    const date = screen.getByLabelText('Interview date (optional)', {
      selector: 'input',
    });
    fireEvent.change(date, { target: { value: '02/31/2027' } });
    await consentAndStart();
    await act(() => new Promise((r) => requestAnimationFrame(() => r(null))));
    expect(mutateAsync).not.toHaveBeenCalled();
    expect(date).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'This date does not exist.',
    );
  });

  it('sends the interview date as the start of that local day', async () => {
    await renderPage();
    fillLink();
    next();
    next();
    fireEvent.change(
      screen.getByLabelText('Interview date (optional)', { selector: 'input' }),
      {
        target: { value: '01/12/2027' },
      },
    );
    await consentAndStart();
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        interviewAt: new Date(2027, 0, 12).toISOString(),
      }),
    );
  });

  it('refreshes the saved-CV status only after saving a new CV', async () => {
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    await renderPage();
    fillLink();
    next();
    fireEvent.click(screen.getByRole('radio', { name: 'Upload a new CV' }));
    chooseFile(
      'Drag and drop your CV here, or browse your files',
      pdf('cv.pdf'),
    );
    next();
    fireEvent.click(
      screen.getByLabelText('Save this CV to my profile for my next analyses'),
    );
    await consentAndStart();
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ['users', 'me', 'cv'],
    });
    invalidate.mockRestore();
  });

  it('does not refresh the saved-CV status when nothing was saved', async () => {
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    await renderPage();
    fillLink();
    next();
    next();
    await consentAndStart();
    expect(invalidate).not.toHaveBeenCalled();
    invalidate.mockRestore();
  });

  it('drops a picked file when the user goes back to the saved CV', async () => {
    await renderPage();
    fillLink();
    next();
    fireEvent.click(screen.getByRole('radio', { name: 'Upload a new CV' }));
    chooseFile(
      'Drag and drop your CV here, or browse your files',
      pdf('cv.pdf'),
    );
    fireEvent.click(screen.getByRole('radio', { name: /Use my current CV/ }));
    next();
    expect(
      screen.queryByLabelText(/Save this CV to my profile/),
    ).not.toBeInTheDocument();
    await consentAndStart();
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ cvFile: undefined, saveCv: false }),
    );
  });

  it('says when it is checking for a saved CV', async () => {
    vi.mocked(useMyCvStatus).mockReturnValue({
      isPending: true,
    } as unknown as ReturnType<typeof useMyCvStatus>);
    await renderPage();
    fillLink();
    next();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Checking your saved CV…',
    );
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('asks for an upload when the saved-CV check fails', async () => {
    vi.mocked(useMyCvStatus).mockReturnValue({
      isError: true,
    } as unknown as ReturnType<typeof useMyCvStatus>);
    await renderPage();
    fillLink();
    next();
    expect(
      screen.getByText(/We couldn’t check for a saved CV/),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText(
        'Drag and drop your CV here, or browse your files',
        {
          selector: 'input',
        },
      ),
    ).toBeInTheDocument();
  });

  it('blocks a second Start while the analysis runs', async () => {
    let resolve: (app: typeof application) => void = () => {};
    mutateAsync.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    await renderPage();
    fillLink();
    next();
    next();
    await consentAndStart();
    expect(
      screen.getByRole('button', { name: 'Start TalkUp Analysis' }),
    ).toBeDisabled();
    await act(async () => resolve(application));
    expect(mutateAsync).toHaveBeenCalledTimes(1);
  });

  it('moves focus between a chosen file and the drop zone', async () => {
    await renderPage();
    pickOfferMode('PDF');
    chooseFile(
      'Drop the offer PDF here, or browse your files',
      pdf('offer.pdf'),
    );
    const remove = screen.getByRole('button', { name: /Remove offer.pdf/ });
    expect(remove).toHaveFocus();
    fireEvent.click(remove);
    expect(
      screen.getByLabelText('Drop the offer PDF here, or browse your files', {
        selector: 'input',
      }),
    ).toHaveFocus();
  });

  it('goes back a step with Back', async () => {
    await renderPage();
    fillLink();
    next();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByLabelText('Job offer link')).toHaveValue(URL);
  });

  it('opens the path page in place of the form once the application exists', async () => {
    let resolve: (app: typeof application) => void = () => {};
    mutateAsync.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    const router = await renderPage();
    const entries = router.history.length;
    fillLink();
    next();
    next();
    await consentAndStart();
    expect(
      screen.getByRole('dialog', { name: 'Reading the offer and your CV' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');

    await act(async () => resolve(application));
    expect(router.state.location.pathname).toBe(PATH_PAGE);
    // Replaced: Back must not lead to an empty form.
    expect(router.history.length).toBe(entries);
  });

  it('leaves the user where they went during the analysis', async () => {
    let resolve: (app: typeof application) => void = () => {};
    mutateAsync.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    const rootRoute = createRootRoute();
    const router = createRouter({
      routeTree: rootRoute.addChildren([
        createRoute({
          getParentRoute: () => rootRoute,
          path: '/',
          component: CVAnalysisPage,
        }),
        createRoute({
          getParentRoute: () => rootRoute,
          path: '/notes',
          component: () => <p>My notes</p>,
        }),
      ]),
      history: createMemoryHistory(),
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await screen.findByRole('heading', { level: 1 });
    fillLink();
    next();
    next();
    await consentAndStart();
    await act(() => router.history.push('/notes'));
    await screen.findByText('My notes');

    await act(async () => resolve(application));
    expect(router.state.location.pathname).toBe('/notes');
  });

  it('renders the steps and errors in French', async () => {
    await act(() => changeLanguage('fr'));
    await renderPage();
    expect(
      screen.getByRole('heading', { name: 'Ajouter une offre' }),
    ).toBeInTheDocument();
    const field = screen.getByLabelText('Lien de l’offre d’emploi');
    fireEvent.change(field, { target: { value: 'pas-un-lien' } });
    fireEvent.blur(field);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Saisissez le lien complet',
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Texte' }));
    expect(
      screen.getByLabelText('Texte de l’offre d’emploi'),
    ).toBeInTheDocument();
    expect(screen.getByText('0 / 15 000 caractères')).toBeInTheDocument();
  });

  it('names a step to fix and what is kept in French', async () => {
    mutateAsync.mockRejectedValue(fieldError('cv'));
    await act(() => changeLanguage('fr'));
    await renderPage();
    fireEvent.change(screen.getByLabelText('Lien de l’offre d’emploi'), {
      target: { value: URL },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Suivant' }));
    fireEvent.click(
      screen.getByRole('radio', { name: 'Importer un nouveau CV' }),
    );
    chooseFile(
      'Glissez-déposez votre CV ici, ou parcourez vos fichiers',
      pdf('photo.pdf'),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Suivant' }));
    fireEvent.click(screen.getByLabelText(/J’accepte que TalkUp/));
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Lancer l’analyse TalkUp' }),
      );
    });
    expect(
      screen.getByText(
        'L’offre d’emploi, la date d’entretien et votre consentement sont conservés.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: /Date de l’entretien/ }),
    );
    expect(
      screen.getByRole('button', { name: 'Votre CV (à revoir)' }),
    ).toBeInTheDocument();
  });
});
