import { iconMap } from '@/components/atoms/icon/icon-map';
import { useModalFocus } from '@/hooks/ui/useModalFocus';
import {
  educationLabel,
  experienceLabel,
  languageLabel,
} from '@/services/applications/cv-labels';
import type { Application } from '@/services/applications/types';
import { formatJobAtCompany } from '@/utils/jobAtCompany';
import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

const CloseIcon = iconMap.times;
const ExternalIcon = iconMap['arrow-right-up'];
const SourcesIcon = iconMap.cv;

/**
 * "Sources used" modal for the roadmap page: the job-offer URL that seeded the
 * application plus the parsed CV snapshot captured at analysis time. All data
 * comes from the already-loaded `application` — no fetch. Rendered only while
 * open (caller mounts/unmounts).
 *
 * Visually the two sources are two "document" cards on a plain sheet: the
 * offer card carries the modal's only outbound action, the CV card carries
 * the frozen-snapshot caption. Accent is reserved for the header badge, the
 * offer link, and the skill chips (matched signal); languages get neutral
 * outlined chips (attributes).
 */
export function RoadmapSourcesModal({
  application,
  onClose,
}: {
  application: Application;
  onClose: () => void;
}) {
  const { t } = useTranslation('app');

  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useModalFocus(dialogRef, closeRef, onClose);

  const heading =
    formatJobAtCompany(application.jobTitle, application.companyName) ||
    t('roadmap.sourcesModal.jobOffer');
  const offer = application.offerDetails;
  const offerFacts = [offer?.sector, offer?.location, offer?.contract_type]
    .filter(Boolean)
    .join(' · ');
  const cv = application.cvDetails;

  const experiences = (cv?.experiences ?? []).filter(
    (e) => experienceLabel(e) !== '',
  );
  const education = (cv?.education ?? []).filter(
    (e) => educationLabel(e) !== '',
  );
  const languages = (cv?.languages ?? []).filter(
    (l) => languageLabel(l) !== '',
  );

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label={t('roadmap.sourcesModal.dismiss')}
        onClick={onClose}
        className="absolute inset-0 h-full w-full bg-scrim/40"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="roadmap-sources-title"
        className="bg-background border-border animate-fadeIn relative z-10 flex max-h-[85vh] w-full max-w-lg flex-col gap-5 overflow-y-auto rounded-2xl border p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-4">
          <h2
            id="roadmap-sources-title"
            className="text-h5 text-text flex items-center gap-3"
          >
            <span
              aria-hidden="true"
              className="bg-accent-weak text-accent flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
            >
              <SourcesIcon size={18} />
            </span>
            {t('roadmap.sourcesModal.title')}
          </h2>
          <button
            ref={closeRef}
            type="button"
            aria-label={t('roadmap.sourcesModal.close')}
            onClick={onClose}
            className="text-text-weaker hover:text-text hover:bg-surface focus-visible:ring-accent -m-1.5 rounded-lg p-1.5 transition-colors focus-visible:ring-2 focus-visible:outline-none"
          >
            <CloseIcon size={20} aria-hidden="true" />
          </button>
        </div>

        {/* Job offer */}
        <section className="bg-surface border-border flex flex-col gap-2 rounded-xl border p-4">
          <h3 className="text-label-s text-text-weaker uppercase tracking-wider">
            {t('roadmap.sourcesModal.jobOffer')}
          </h3>
          <p className="text-body-l-strong text-text">{heading}</p>
          {offerFacts && (
            <p className="text-body-m text-text-weak">{offerFacts}</p>
          )}
          {application.offerUrl ? (
            <a
              href={application.offerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent hover:text-accent-hover text-body-m focus-visible:ring-accent inline-flex w-fit items-center gap-1 rounded-sm underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:outline-none"
            >
              {t('roadmap.sourcesModal.openJobOffer')}
              <ExternalIcon size={14} aria-hidden="true" />
            </a>
          ) : (
            <p className="text-body-s text-text-weaker">
              {t('roadmap.sourcesModal.noUrl')}
            </p>
          )}
        </section>

        {/* CV used */}
        <section className="bg-surface border-border flex flex-col gap-3 rounded-xl border p-4">
          <h3 className="text-label-s text-text-weaker uppercase tracking-wider">
            {t('roadmap.sourcesModal.cvUsed')}
          </h3>
          {cv ? (
            <>
              <p className="text-body-s text-text-weaker">
                {t('roadmap.sourcesModal.cvSnapshotNote')}
              </p>
              {cv.desired_job && (
                <p className="text-body-l-strong text-text">{cv.desired_job}</p>
              )}
              {cv.resume && (
                <p className="text-body-m text-text-weak">{cv.resume}</p>
              )}
              {cv.technical_skills.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {cv.technical_skills.map((skill) => (
                    <span
                      key={skill}
                      className="bg-accent-weak text-accent text-body-s rounded-full px-3 py-1"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              )}
              {languages.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {languages.map((l, i) => (
                    <span
                      key={`${languageLabel(l)}-${i}`}
                      className="border-border bg-background text-text-weak text-body-s rounded-full border px-3 py-1"
                    >
                      {languageLabel(l)}
                    </span>
                  ))}
                </div>
              )}
              {experiences.length > 0 && (
                <details className="text-text">
                  {/* A stop for useModalFocus, which does not know `summary`. */}
                  <summary
                    tabIndex={0}
                    className="text-body-s-strong text-text-weak hover:text-text marker:text-text-weakest w-fit transition-colors"
                  >
                    {t('roadmap.sourcesModal.experiences', {
                      count: experiences.length,
                    })}
                  </summary>
                  <ul className="mt-2 flex flex-col gap-2">
                    {experiences.map((e, i) => (
                      <li
                        key={`${experienceLabel(e)}-${i}`}
                        className="text-body-s text-text-weaker"
                      >
                        <span className="text-text">{experienceLabel(e)}</span>
                        {e.duration ? ` · ${e.duration}` : ''}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {education.length > 0 && (
                <details className="text-text">
                  {/* A stop for useModalFocus, which does not know `summary`. */}
                  <summary
                    tabIndex={0}
                    className="text-body-s-strong text-text-weak hover:text-text marker:text-text-weakest w-fit transition-colors"
                  >
                    {t('roadmap.sourcesModal.education', {
                      count: education.length,
                    })}
                  </summary>
                  <ul className="mt-2 flex flex-col gap-2">
                    {education.map((e, i) => (
                      <li
                        key={`${educationLabel(e)}-${i}`}
                        className="text-body-s text-text-weaker"
                      >
                        <span className="text-text">{educationLabel(e)}</span>
                        {e.duration ? ` · ${e.duration}` : ''}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          ) : (
            <p className="text-body-s text-text-weaker">
              {t('roadmap.sourcesModal.noCv')}
            </p>
          )}
        </section>
      </div>
    </div>,
    document.body,
  );
}
