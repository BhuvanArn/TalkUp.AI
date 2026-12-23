import { Button } from '@/components/atoms/button';
import { CheckboxInput } from '@/components/atoms/checkbox-input';
import { FieldError } from '@/components/atoms/field-error';
import { InterviewDateField } from '@/components/molecules/cv-import-interview-date';
import { PdfDropZone } from '@/components/molecules/cv-import-pdf-drop-zone';
import { SelectedFile } from '@/components/molecules/cv-import-selected-file';
import {
  ANALYSIS_STEPS,
  type AnalysisStep,
  Stepper,
} from '@/components/molecules/cv-import-stepper';
import { useLocale } from '@/hooks/i18n/useLocale';
import { useCreateApplication } from '@/services/applications/hooks';
import { createApplicationErrorField } from '@/services/applications/http';
import {
  OFFER_TEXT_ANALYZED_CHARS,
  OFFER_TEXT_MAX_CHARS,
  OFFER_TEXT_MIN_CHARS,
  cleanOfferText,
} from '@/services/applications/offer-text';
import type { Application } from '@/services/applications/types';
import { MY_CV_STATUS_QUERY_KEY, useMyCvStatus } from '@/services/users/hooks';
import { createAuthGuard } from '@/utils/auth.guards';
import { cn } from '@/utils/cn';
import { httpErrorKind } from '@/utils/error';
import { isAllowedJobUrl } from '@/utils/validators';
import { useQueryClient } from '@tanstack/react-query';
import {
  createFileRoute,
  useNavigate,
  useSearch,
} from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { iconMap } from '../components/atoms/icon/icon-map';
import { AIProcessingOverlay } from '../components/organisms/cv-import-ai-processing-overlay';
import { AnalysisResultCard } from '../components/organisms/cv-import-analysis-result-card';

const LinkIcon = iconMap.link;
const CheckIcon = iconMap.check;
const BackIcon = iconMap['arrow-left'];
const WarningIcon = iconMap.warning;

/** How the user gives the job offer: one of the three, chosen first. */
type OfferMode = 'link' | 'text' | 'pdf';
const OFFER_MODES: readonly OfferMode[] = ['link', 'text', 'pdf'];

export interface CvAnalysisSearch {
  offer?: OfferMode;
}

/**
 * @route /cv-analysis
 * @description Compatibility analysis (seminar items C1 and C3): three steps
 * that are the user's three inputs (job offer, CV, interview date), one at a
 * time, then one request that reads the offer and the CV and creates the
 * application.
 *
 * NOTE: This page handles user CVs (PII), so the auth guard is mandatory.
 */
export const Route = createFileRoute('/cv-analysis')({
  // The form of the offer to start on, for a link that names it (NewsBanner).
  validateSearch: (search: Record<string, unknown>): CvAnalysisSearch => ({
    offer: OFFER_MODES.find((mode) => mode === search.offer),
  }),
  beforeLoad: createAuthGuard('/cv-analysis'),
  component: CVAnalysisPage,
});

/** Which CV the analysis uses: the one saved on the profile, or a new PDF. */
type CvChoice = 'saved' | 'new';

/**
 * Why the analysis could not start when no single input is at fault, from
 * the status the server sends. Each one has its own message: what happened
 * and what to do (`cv.startError.*`).
 */
type StartError = 'network' | 'throttled' | 'tooLarge' | 'server' | 'unknown';

const startErrorOf = (error: unknown): StartError => {
  switch (httpErrorKind(error)) {
    case 'network':
      return 'network';
    case 'throttled':
      return 'throttled';
    case 'tooLarge':
      return 'tooLarge';
    case 'server':
      return 'server';
    // A 400 without a field is a file declared as something else than a PDF,
    // or an empty or malformed field: nothing precise to tell the user.
    default:
      return 'unknown';
  }
};

/**
 * CVAnalysisPage Component
 * @description Owns the three inputs, which step is on screen, and the
 * errors the server sends back. A server error on the offer or the CV
 * reopens that step and keeps everything else the user entered.
 */
export function CVAnalysisPage() {
  const { t } = useTranslation('app');
  const { intlLocale } = useLocale();
  const navigate = useNavigate();
  const { offer: askedMode = 'link' } = useSearch({ strict: false });
  const queryClient = useQueryClient();
  const createApplicationMutation = useCreateApplication();
  const cvStatus = useMyCvStatus();
  const savedCvDate = cvStatus.data?.hasCv ? cvStatus.data.updatedAt : null;
  const hasSavedCv = cvStatus.data?.hasCv === true;

  const [step, setStep] = useState<AnalysisStep>('offer');
  const [visited, setVisited] = useState<ReadonlySet<AnalysisStep>>(
    () => new Set(['offer']),
  );
  const [jobUrl, setJobUrl] = useState('');
  const [urlTouched, setUrlTouched] = useState(false);
  const [offerMode, setOfferMode] = useState<OfferMode>(askedMode);
  const [offerText, setOfferText] = useState('');
  const [offerFile, setOfferFile] = useState<File | null>(null);
  // The input the server could not read. It only counts while that input is
  // the one on screen: switching to another form of the offer is a new try,
  // and switching back shows the error again.
  const [failedOffer, setFailedOffer] = useState<OfferMode | null>(null);
  // Null until the user picks: then the saved CV wins when there is one.
  const [pickedCv, setPickedCv] = useState<CvChoice | null>(null);
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [cvError, setCvError] = useState(false);
  const [deadline, setDeadline] = useState<Date | null>(null);
  const [consent, setConsent] = useState(false);
  // False while the interview date field holds a refused date (31/02): it
  // is shown with its error, and the analysis must not start with the
  // previous date.
  const [dateValid, setDateValid] = useState(true);
  const [saveCv, setSaveCv] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [startError, setStartError] = useState<StartError | null>(null);
  const [createdApplication, setCreatedApplication] =
    useState<Application | null>(null);
  // True once the user picked or removed a file on this step: the file card
  // and the drop zone swap places, so the new one takes the focus.
  const [fileSwapped, setFileSwapped] = useState(false);

  const cvChoice: CvChoice = pickedCv ?? (hasSavedCv ? 'saved' : 'new');
  const urlValid = isAllowedJobUrl(jobUrl);
  // The minimum and the analyzed part are about what the server keeps once
  // it cleans the text; the maximum, like the textarea's maxLength, is raw.
  const offerTextLength = cleanOfferText(offerText).length;
  const offerValid = {
    link: urlValid,
    text: offerTextLength >= OFFER_TEXT_MIN_CHARS,
    pdf: offerFile !== null,
  }[offerMode];
  const offerError = failedOffer === offerMode ? failedOffer : null;
  const cvValid = cvChoice === 'saved' ? hasSavedCv : cvFile !== null;
  const valid: Record<AnalysisStep, boolean> = {
    offer: offerValid && !offerError,
    cv: cvValid && !cvError,
    date: consent && dateValid,
  };
  const done = new Set(
    ANALYSIS_STEPS.filter((s) => s !== step && visited.has(s) && valid[s]),
  );
  // A step the server could not read is not done, but the user must still be
  // able to reopen it from the stepper, not only with Back.
  const attention = new Set<AnalysisStep>();
  if (offerError) attention.add('offer');
  if (cvError) attention.add('cv');

  // Each step change moves focus to the step's heading so keyboard and
  // screen-reader users land on the new content, not on the old button.
  // Compared with the previous step rather than skipping the first run, so
  // StrictMode's double effect on mount does not focus it either.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const prevStep = useRef(step);
  useEffect(() => {
    if (prevStep.current === step) return;
    prevStep.current = step;
    headingRef.current?.focus();
  }, [step]);

  const goTo = (next: AnalysisStep) => {
    setVisited((prev) => new Set(prev).add(next));
    setStep(next);
    setFileSwapped(false);
    setStartError(null);
  };
  const stepIndex = ANALYSIS_STEPS.indexOf(step);
  const goNext = () => goTo(ANALYSIS_STEPS[stepIndex + 1]);
  // Once every step has been filled in (e.g. after a server error sent the
  // user back to step 1), the action is Start right away: fix and relaunch
  // without walking through the done steps again (C3).
  const canStartFromHere = ANALYSIS_STEPS.every(
    (s) => s === step || done.has(s),
  );
  const goBack = () => goTo(ANALYSIS_STEPS[stepIndex - 1]);

  const savedCvDateLabel = savedCvDate
    ? new Intl.DateTimeFormat(intlLocale, { dateStyle: 'medium' }).format(
        new Date(savedCvDate),
      )
    : null;

  const handleStartAnalysis = async () => {
    if (!dateValid) {
      setStep('date');
      // Wait for the date step to render if Start was pressed elsewhere.
      requestAnimationFrame(() =>
        document.getElementById('cv-interview-date')?.focus(),
      );
      return;
    }
    if (!offerValid || !cvValid || !consent) return;
    const newCv = cvChoice === 'new' ? cvFile : null;
    setStartError(null);
    setIsAnalyzing(true);
    try {
      const app = await createApplicationMutation.mutateAsync({
        url: offerMode === 'link' ? jobUrl.trim() : undefined,
        offerText: offerMode === 'text' ? offerText.trim() : undefined,
        offerFile: offerMode === 'pdf' ? (offerFile ?? undefined) : undefined,
        cvFile: newCv ?? undefined,
        saveCv: Boolean(newCv) && saveCv,
        interviewAt: deadline ? deadline.toISOString() : null,
      });
      if (newCv && saveCv) {
        queryClient.invalidateQueries({ queryKey: MY_CV_STATUS_QUERY_KEY });
      }
      setCreatedApplication(app);
    } catch (error) {
      const field = createApplicationErrorField(error);
      if (field === 'offer') {
        setFailedOffer(offerMode);
        goTo('offer');
      } else if (field === 'cv') {
        // The server reads the offer before the CV: a CV error means the
        // offer was read this time, so an earlier offer error no longer holds.
        setFailedOffer(null);
        setCvError(true);
        goTo('cv');
      } else {
        setStartError(startErrorOf(error));
      }
      // Start was disabled during the request and lost focus; when the step
      // does not change, put the user back at the top of the current step.
      headingRef.current?.focus();
    } finally {
      setIsAnalyzing(false);
    }
  };

  /** Starts a new analysis from scratch (the result card's "Analyze another"). */
  const handleReset = () => {
    setCreatedApplication(null);
    setStep('offer');
    setVisited(new Set(['offer']));
    setJobUrl('');
    setUrlTouched(false);
    setOfferMode('link');
    setOfferText('');
    setOfferFile(null);
    setFailedOffer(null);
    setPickedCv(null);
    setCvFile(null);
    setCvError(false);
    setDeadline(null);
    setConsent(false);
    setSaveCv(false);
    setFileSwapped(false);
    setStartError(null);
  };

  const handleStartCourse = () => {
    if (!createdApplication) return;
    navigate({
      to: '/applications/$applicationId/roadmap',
      params: { applicationId: createdApplication.applicationId },
    });
  };

  if (createdApplication) {
    return (
      <div className="bg-surface flex min-h-full flex-col px-5">
        <div className="flex flex-1 items-center justify-center">
          <AnalysisResultCard
            application={createdApplication}
            onRetry={handleReset}
            onStartCourse={handleStartCourse}
          />
        </div>
      </div>
    );
  }

  const showInvalidUrl = urlTouched && jobUrl.trim() !== '' && !urlValid;
  const urlHintId = 'job-url-hint';
  const offerTextHintId = 'job-offer-text-hint';
  const formatCount = (n: number) =>
    new Intl.NumberFormat(intlLocale).format(n);

  return (
    <div className="bg-surface flex min-h-full flex-col px-5 pt-16 pb-12">
      {isAnalyzing && <AIProcessingOverlay />}

      <header className="mb-10 text-center">
        <h1 className="text-h2 text-text">{t('cv.title')}</h1>
        <p className="text-body-l text-text-weaker mt-2">{t('cv.subtitle')}</p>
      </header>

      <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6">
        <Stepper
          current={step}
          done={done}
          attention={attention}
          reachable={visited}
          onSelect={goTo}
        />

        <section
          aria-labelledby="cv-step-title"
          className="bg-background border-border rounded-card border p-6"
        >
          <h2
            id="cv-step-title"
            ref={headingRef}
            tabIndex={-1}
            className="sr-only"
          >
            {t(`cv.steps.${step}`)}
          </h2>

          {step === 'offer' && (
            <>
              {/* The form of the offer comes first, then one field: three
                  inputs on screen at once made users hesitate. Native radios
                  give the arrow-key navigation of a radio group. */}
              <fieldset className="m-0 mb-5 border-0 p-0">
                <legend className="text-label-m text-text-weak mb-2">
                  {t('cv.offer.mode.legend')}
                </legend>
                <div className="bg-surface-raised rounded-button flex gap-1 p-1">
                  {OFFER_MODES.map((mode) => (
                    <label
                      key={mode}
                      className={cn(
                        'text-button-m relative flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-md px-3',
                        // Keyboard focus only, as the other segmented controls.
                        'has-[:focus-visible]:ring-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-offset-1',
                        offerMode === mode
                          ? 'bg-background text-text shadow-[inset_0_0_0_1px_var(--color-border-input)]'
                          : 'text-text-weak hover:text-text',
                      )}
                    >
                      <input
                        type="radio"
                        name="offer-mode"
                        value={mode}
                        checked={offerMode === mode}
                        onChange={() => {
                          setOfferMode(mode);
                          setFileSwapped(false);
                        }}
                        // Invisible but as large as its segment: the whole
                        // segment is the radio's target.
                        className="absolute inset-0 m-0 cursor-pointer appearance-none opacity-0"
                      />
                      {t(`cv.offer.mode.${mode}`)}
                    </label>
                  ))}
                </div>
              </fieldset>

              {offerMode === 'link' && (
                <>
                  <label
                    htmlFor="job-url"
                    className="text-label-m text-text-weak mb-2 block"
                  >
                    {t('cv.offer.label')}
                  </label>
                  {/* The input carries its own border and focus ring; the link
                      icon sits inside it. Border token is the input one (3:1). */}
                  <div className="relative">
                    <LinkIcon
                      size={18}
                      className="text-text-weakest pointer-events-none absolute top-1/2 left-4 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      id="job-url"
                      name="jobUrl"
                      type="url"
                      // The server's limit: a longer link would fail without a field.
                      maxLength={2048}
                      aria-invalid={offerError === 'link' || showInvalidUrl}
                      aria-describedby={urlHintId}
                      className={cn(
                        'text-body-m text-text rounded-button h-12 w-full border pr-4 pl-11 outline-none',
                        'focus-visible:border-accent focus-visible:ring-accent focus-visible:ring-2',
                        offerError === 'link' || showInvalidUrl
                          ? 'border-error ring-error ring-1'
                          : 'bg-surface border-border-input',
                      )}
                      placeholder={t('cv.offer.placeholder')}
                      value={jobUrl}
                      onBlur={() => setUrlTouched(true)}
                      onChange={(e) => {
                        setJobUrl(e.target.value);
                        setFailedOffer(null);
                      }}
                    />
                  </div>
                  <div id={urlHintId}>
                    {offerError === 'link' ? (
                      <FieldError message={t('cv.offer.errors.link')} />
                    ) : showInvalidUrl ? (
                      <FieldError message={t('cv.offer.invalid')} />
                    ) : (
                      <p className="text-body-s text-text-weaker mt-2">
                        {t('cv.offer.helper')}
                      </p>
                    )}
                  </div>
                </>
              )}

              {offerMode === 'text' && (
                <>
                  <label
                    htmlFor="job-offer-text"
                    className="text-label-m text-text-weak mb-2 block"
                  >
                    {t('cv.offer.textLabel')}
                  </label>
                  {/* Plain text only: it is sent to the server as is and never
                      rendered as HTML. Not the TextArea atom: it forces cols=50
                      and has no error state, and its label handling is #206. */}
                  <textarea
                    id="job-offer-text"
                    name="offerText"
                    rows={9}
                    maxLength={OFFER_TEXT_MAX_CHARS}
                    aria-invalid={offerError === 'text'}
                    aria-describedby={offerTextHintId}
                    className={cn(
                      'text-body-m text-text rounded-button block w-full resize-y border px-4 py-3 outline-none',
                      'focus-visible:border-accent focus-visible:ring-accent focus-visible:ring-2',
                      offerError === 'text'
                        ? 'border-error ring-error ring-1'
                        : 'bg-surface border-border-input',
                    )}
                    placeholder={t('cv.offer.textPlaceholder')}
                    value={offerText}
                    onChange={(e) => {
                      setOfferText(e.target.value);
                      setFailedOffer(null);
                    }}
                  />
                  <div id={offerTextHintId}>
                    {offerError === 'text' ? (
                      <FieldError
                        message={t('cv.offer.errors.text', {
                          min: OFFER_TEXT_MIN_CHARS,
                        })}
                      />
                    ) : (
                      <p className="text-body-s text-text-weaker mt-2 flex flex-wrap justify-between gap-x-4">
                        <span>
                          {t('cv.offer.textHelper', {
                            min: OFFER_TEXT_MIN_CHARS,
                          })}
                        </span>
                        <span>
                          {t('cv.offer.textCount', {
                            length: formatCount(offerText.length),
                            max: formatCount(OFFER_TEXT_MAX_CHARS),
                          })}
                        </span>
                      </p>
                    )}
                    {/* Kept up to the server's 15,000, but the LLM reads less:
                        say so rather than let the count suggest otherwise. */}
                    {offerTextLength > OFFER_TEXT_ANALYZED_CHARS && (
                      <p className="text-body-s text-text-weak mt-2">
                        {t('cv.offer.textTruncated', {
                          max: formatCount(OFFER_TEXT_ANALYZED_CHARS),
                        })}
                      </p>
                    )}
                  </div>
                </>
              )}

              {offerMode === 'pdf' && (
                <>
                  {offerFile ? (
                    <SelectedFile
                      file={offerFile}
                      focusOnMount={fileSwapped}
                      onRemove={() => {
                        setOfferFile(null);
                        setFailedOffer(null);
                        setFileSwapped(true);
                      }}
                    />
                  ) : (
                    <PdfDropZone
                      titleKey="cv.offer.pdfTitle"
                      focusOnMount={fileSwapped}
                      onFileSelect={(file) => {
                        setOfferFile(file);
                        setFailedOffer(null);
                        setFileSwapped(true);
                      }}
                    />
                  )}
                  {offerError === 'pdf' && (
                    <FieldError message={t('cv.offer.errors.pdf')} />
                  )}
                </>
              )}
            </>
          )}

          {step === 'cv' && (
            <fieldset className="m-0 border-0 p-0">
              <legend className="sr-only">{t('cv.cvStep.legend')}</legend>
              {hasSavedCv && (
                <>
                  <CvOption
                    checked={cvChoice === 'saved'}
                    onSelect={() => {
                      setPickedCv('saved');
                      setCvError(false);
                    }}
                    title={t('cv.cvStep.useCurrent')}
                    detail={
                      savedCvDateLabel
                        ? t('cv.cvStep.currentDetail', {
                            date: savedCvDateLabel,
                          })
                        : t('cv.cvStep.currentDetailNoDate')
                    }
                  />
                  <OrDivider />
                  <CvOption
                    checked={cvChoice === 'new'}
                    onSelect={() => setPickedCv('new')}
                    title={t('cv.cvStep.useNew')}
                  />
                </>
              )}
              {cvStatus.isPending ? (
                <div
                  role="status"
                  className="bg-surface-raised rounded-card text-body-s text-text-weak flex h-20 items-center justify-center motion-safe:animate-pulse"
                >
                  {t('cv.cvStep.loading')}
                </div>
              ) : (
                (!hasSavedCv || cvChoice === 'new') && (
                  <div className={cn(hasSavedCv && 'mt-3')}>
                    {cvStatus.isError && (
                      <p className="text-body-s text-text-weak mt-0 mb-3">
                        {t('cv.cvStep.statusError')}
                      </p>
                    )}
                    {cvFile ? (
                      <SelectedFile
                        file={cvFile}
                        focusOnMount={fileSwapped}
                        onRemove={() => {
                          setCvFile(null);
                          setCvError(false);
                          setFileSwapped(true);
                        }}
                      />
                    ) : (
                      <PdfDropZone
                        titleKey="cv.cvStep.dropTitle"
                        focusOnMount={fileSwapped}
                        onFileSelect={(file) => {
                          setCvFile(file);
                          setPickedCv('new');
                          setCvError(false);
                          setFileSwapped(true);
                        }}
                      />
                    )}
                  </div>
                )
              )}
              {cvError && <FieldError message={t('cv.cvStep.error')} />}
            </fieldset>
          )}

          {step === 'date' && (
            <>
              <InterviewDateField
                value={deadline}
                onChange={setDeadline}
                onValidityChange={setDateValid}
              />

              <div className="mt-6 flex flex-col gap-4">
                {cvChoice === 'new' && cvFile && (
                  <CheckRow
                    id="save-cv"
                    checked={saveCv}
                    onChange={setSaveCv}
                    label={t('cv.saveCv.label')}
                    helper={
                      hasSavedCv
                        ? t('cv.saveCv.replaces')
                        : t('cv.saveCv.helper')
                    }
                  />
                )}
                <CheckRow
                  id="data-consent"
                  checked={consent}
                  onChange={setConsent}
                  label={t('cv.consent.label')}
                  helper={t('cv.consent.helper')}
                />
              </div>
            </>
          )}
        </section>

        {/* After a server error on one input, say what the user does not
            have to enter again: everything but the step on screen. */}
        {((offerError && step === 'offer') || (cvError && step === 'cv')) && (
          <p className="bg-success-weaker text-body-s text-text rounded-button m-0 flex items-center gap-2 px-4 py-3">
            <CheckIcon
              size={14}
              className="text-success shrink-0"
              aria-hidden="true"
            />
            {step === 'offer'
              ? t('cv.offer.errors.kept')
              : t('cv.cvStep.errorKept')}
          </p>
        )}

        {/* Not tied to one input: stays next to Start, which relaunches the
            analysis with everything the user entered (C3). */}
        {startError && (
          <p
            role="alert"
            className="bg-error-weaker text-body-s text-text rounded-button m-0 flex items-start gap-2 px-4 py-3"
          >
            <WarningIcon
              size={16}
              className="text-error mt-0.5 shrink-0"
              aria-hidden="true"
            />
            {t(`cv.startError.${startError}`)}
          </p>
        )}

        <div className="flex items-center justify-between gap-4">
          {stepIndex > 0 ? (
            <Button variant="outlined" color="neutral" onClick={goBack}>
              <BackIcon size={16} aria-hidden="true" />
              {t('cv.actions.back')}
            </Button>
          ) : (
            <span />
          )}
          {/* Start stays available after a server error on the offer or the
              CV: a link that could not be read may work on a retry (page
              briefly down), so the user is not forced to change it. */}
          {step === 'date' || canStartFromHere ? (
            <Button
              color="accent"
              onClick={handleStartAnalysis}
              disabled={!consent || !offerValid || !cvValid || isAnalyzing}
            >
              {t('cv.start')}
            </Button>
          ) : (
            <Button color="accent" onClick={goNext} disabled={!valid[step]}>
              {t('cv.actions.next')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

const OrDivider = () => {
  const { t } = useTranslation('app');
  return (
    <div className="text-body-s text-text-weaker my-4 flex items-center gap-3">
      <span aria-hidden="true" className="bg-border h-px flex-1" />
      {t('cv.or')}
      <span aria-hidden="true" className="bg-border h-px flex-1" />
    </div>
  );
};

/** One radio card of the CV step. */
const CvOption = ({
  checked,
  onSelect,
  title,
  detail,
}: {
  checked: boolean;
  onSelect: () => void;
  title: string;
  detail?: string;
}) => (
  <label
    className={cn(
      'rounded-card flex cursor-pointer items-center gap-3 border p-4',
      'focus-within:ring-accent focus-within:ring-2',
      checked
        ? 'border-accent bg-accent-weaker shadow-[inset_0_0_0_1px_var(--color-accent)]'
        : 'border-border hover:bg-surface-hover',
    )}
  >
    <input
      type="radio"
      name="cv-choice"
      checked={checked}
      onChange={onSelect}
      className="accent-accent h-5 w-5 shrink-0"
    />
    <span>
      <span className="text-body-m text-text block font-semibold">{title}</span>
      {detail && (
        <span className="text-body-s text-text-weak block">{detail}</span>
      )}
    </span>
  </label>
);

/** A checkbox with its label and a quieter helper line under it. */
const CheckRow = ({
  id,
  checked,
  onChange,
  label,
  helper,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  helper: string;
}) => (
  // The whole card is the label: a click anywhere in it ticks the box. Named by
  // its first line only, so the helper is not read twice.
  <label
    htmlFor={id}
    className="border-border hover:border-border-strong hover:bg-surface-hover bg-surface rounded-card flex cursor-pointer items-start gap-3 border px-5 py-4 transition-colors"
  >
    <CheckboxInput
      id={id}
      name={id}
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
      className="accent-accent focus:ring-offset-surface focus:outline-none h-5 w-5 shrink-0 cursor-pointer focus:ring-offset-2"
      aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-helper`}
    />
    <span className="flex flex-col gap-2">
      <span id={`${id}-label`} className="text-body-s text-text">
        {label}
      </span>
      <span id={`${id}-helper`} className="text-body-s text-text-weaker">
        {helper}
      </span>
    </span>
  </label>
);
