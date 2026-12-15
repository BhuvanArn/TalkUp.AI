import { Button } from '@/components/atoms/button';
import { CheckboxInput } from '@/components/atoms/checkbox-input';
import { FieldError } from '@/components/atoms/field-error';
import { InterviewDateField } from '@/components/molecules/cv-import-interview-date';
import {
  MAX_PDF_SIZE_MB,
  PdfDropZone,
} from '@/components/molecules/cv-import-pdf-drop-zone';
import { SelectedFile } from '@/components/molecules/cv-import-selected-file';
import {
  ANALYSIS_STEPS,
  type AnalysisStep,
  Stepper,
} from '@/components/molecules/cv-import-stepper';
import { useLocale } from '@/hooks/i18n/useLocale';
import { useCreateApplication } from '@/services/applications/hooks';
import { createApplicationErrorField } from '@/services/applications/http';
import type { Application } from '@/services/applications/types';
import { MY_CV_STATUS_QUERY_KEY, useMyCvStatus } from '@/services/users/hooks';
import { createAuthGuard } from '@/utils/auth.guards';
import { cn } from '@/utils/cn';
import { httpErrorKind } from '@/utils/error';
import { isAllowedJobUrl } from '@/utils/validators';
import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { iconMap } from '../components/atoms/icon/icon-map';
import { AIProcessingOverlay } from '../components/organisms/cv-import-ai-processing-overlay';
import { AnalysisResultCard } from '../components/organisms/cv-import-analysis-result-card';

const LinkIcon = iconMap.link;
const CheckIcon = iconMap.check;
const BackIcon = iconMap['arrow-left'];
const WarningIcon = iconMap.warning;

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
  beforeLoad: createAuthGuard('/cv-analysis'),
  component: CVAnalysisPage,
});

/** Which CV the analysis uses: the one saved on the profile, or a new PDF. */
type CvChoice = 'saved' | 'new';

/** Why the server could not read the offer, as shown under step 1. */
type OfferError = 'link' | 'pdf';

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
  const [offerFile, setOfferFile] = useState<File | null>(null);
  const [offerError, setOfferError] = useState<OfferError | null>(null);
  // Null until the user picks: then the saved CV wins when there is one.
  const [pickedCv, setPickedCv] = useState<CvChoice | null>(null);
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [cvError, setCvError] = useState(false);
  const [deadline, setDeadline] = useState<Date | null>(null);
  const [consent, setConsent] = useState(false);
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
  const offerValid = offerFile !== null || urlValid;
  const cvValid = cvChoice === 'saved' ? hasSavedCv : cvFile !== null;
  const valid: Record<AnalysisStep, boolean> = {
    offer: offerValid && !offerError,
    cv: cvValid && !cvError,
    date: consent,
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
    if (!offerValid || !cvValid || !consent) return;
    const newCv = cvChoice === 'new' ? cvFile : null;
    setStartError(null);
    setIsAnalyzing(true);
    try {
      const app = await createApplicationMutation.mutateAsync({
        url: offerFile ? undefined : jobUrl.trim(),
        offerFile: offerFile ?? undefined,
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
        setOfferError(offerFile ? 'pdf' : 'link');
        goTo('offer');
      } else if (field === 'cv') {
        // The server reads the offer before the CV: a CV error means the
        // offer was read this time, so an earlier offer error no longer holds.
        setOfferError(null);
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
    setOfferFile(null);
    setOfferError(null);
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

  const showInvalidUrl =
    !offerFile && urlTouched && jobUrl.trim() !== '' && !urlValid;
  const urlHintId = 'job-url-hint';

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
                  disabled={offerFile !== null}
                  aria-invalid={offerError === 'link' || showInvalidUrl}
                  aria-describedby={urlHintId}
                  className={cn(
                    'text-body-m text-text rounded-button h-12 w-full border pr-4 pl-11 outline-none',
                    'focus-visible:border-accent focus-visible:ring-accent focus-visible:ring-2',
                    'disabled:bg-disabled disabled:border-border disabled:text-text-disabled',
                    offerError === 'link' || showInvalidUrl
                      ? 'border-error ring-error ring-1'
                      : 'bg-surface border-border-input',
                  )}
                  placeholder={t('cv.offer.placeholder')}
                  value={jobUrl}
                  onBlur={() => setUrlTouched(true)}
                  onChange={(e) => {
                    setJobUrl(e.target.value);
                    setOfferError(null);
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
                    {offerFile
                      ? t('cv.offer.disabledHint')
                      : t('cv.offer.helper')}
                  </p>
                )}
              </div>

              <OrDivider />

              {offerFile ? (
                <SelectedFile
                  file={offerFile}
                  focusOnMount={fileSwapped}
                  onRemove={() => {
                    setOfferFile(null);
                    setOfferError(null);
                    setFileSwapped(true);
                  }}
                />
              ) : (
                <PdfDropZone
                  titleKey="cv.offer.pdfTitle"
                  focusOnMount={fileSwapped}
                  onFileSelect={(file) => {
                    setOfferFile(file);
                    setOfferError(null);
                    setFileSwapped(true);
                  }}
                />
              )}
              {offerError === 'pdf' && (
                <FieldError message={t('cv.offer.errors.pdf')} />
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
              <InterviewDateField value={deadline} onChange={setDeadline} />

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
            {t(`cv.startError.${startError}`, { max: MAX_PDF_SIZE_MB })}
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
  <div className="border-border bg-surface rounded-card border px-5 py-4">
    <div className="flex items-start gap-3">
      <CheckboxInput
        id={id}
        name={id}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 shrink-0"
        aria-describedby={`${id}-helper`}
      />
      <label htmlFor={id} className="text-body-s text-text cursor-pointer">
        {label}
      </label>
    </div>
    <p id={`${id}-helper`} className="text-body-s text-text-weaker mt-2 pl-7">
      {helper}
    </p>
  </div>
);
