import { Icon } from '@/components/atoms/icon';
import { useLocale } from '@/hooks/i18n/useLocale';
import { useDismiss } from '@/hooks/ui/useDismiss';
import { heldBy, itemOf, keyOf, sameItem } from '@/services/tali/context';
import { useTaliContextSources } from '@/services/tali/hooks';
import {
  SOURCE_ICONS,
  sourceCompany,
  taliSourceKind,
} from '@/services/tali/labels';
import type { TaliContextItem, TaliContextSource } from '@/services/tali/types';
import { isDayAhead } from '@/utils/date-input';
import { normalizeText } from '@/utils/normalizeText';
import { Link } from '@tanstack/react-router';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

/** The filter field shows from this many rows. */
const FILTER_FROM = 8;

interface Group {
  key: string;
  /** Company of the application; absent for the profile */
  company?: string;
  interviewAt?: string | null;
  rows: TaliContextSource[];
}

/**
 * The CV under « Votre profil », then each application's rows, in order. An
 * application a later page repeats (§16, lot 4) stays one group, where it was
 * first.
 */
const toGroups = (items: TaliContextSource[]): Group[] => {
  const groups: Group[] = [];
  for (const item of items) {
    const key = item.applicationId ?? (item.kind === 'cv' ? 'profile' : '');
    let group = groups.find((g) => g.key === key);
    if (!group) {
      group = item.applicationId
        ? {
            key,
            company: sourceCompany(item),
            interviewAt: item.group?.interviewAt,
            rows: [],
          }
        : { key, rows: [] };
      groups.push(group);
    }
    group.rows.push(item);
  }
  return groups;
};

interface TaliAddMenuProps {
  /** Id of the menu, named by « + » */
  id: string;
  /** What « Tali lit » holds, as sent */
  selected: TaliContextItem[];
  /** How many elements Tali reads at most */
  max: number;
  /** Adds (`on`) or removes a row from « Tali lit » */
  onToggle: (source: TaliContextSource, on: boolean) => void;
  /**
   * Closes the menu. `trigger`: focus back to « + » (Escape); `field`: to the
   * message field (Tab); `none`: a click elsewhere keeps its focus.
   */
  onClose: (focus: 'trigger' | 'field' | 'none') => void;
  /** « + »: a press on it is not a click outside */
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  /**
   * « Importer un fichier », last (lot 5): opens the file picker. `full`:
   * three files wait already, the row is dimmed and says why.
   */
  upload?: { full: boolean; onPick: () => void };
}

/**
 * TaliAddMenu
 *
 * « Ajouter » (piste A of `tali-ajouter`): the documents Tali can read, in a
 * menu above the field card, opened by « + ». The CV under « Votre profil »,
 * then each application under its company, the nearest interview first, with
 * its date in the heading. Rows are checkable and the menu stays open: Escape
 * closes it and gives the focus back to « + », Tab closes it and goes on to
 * the field. Arrows, Home and End move; Enter or Space adds or removes; a
 * letter goes to the filter, shown from 8 rows. The server sends 20 rows at
 * a time: « Afficher plus » at the bottom loads the next page. The filter
 * searches what is loaded, so « Afficher plus » stays while it is used, and
 * a filter that finds nothing says so while more can be loaded.
 *
 * At the limit of « Tali lit », the reason is said on top and the other rows
 * are dimmed. On the page of an application already in « Tali lit », its
 * offer says « Déjà dans la candidature ». A row the page already sends is
 * checked, a simulation too when the page names it by its application, and
 * unchecking it removes it, its chip in « Tali lit » with it.
 *
 * « Importer un fichier » closes the menu, below a rule, with the formats and
 * the size (piste A of `tali-pieces-jointes`); it stays in view while the
 * documents scroll.
 */
export const TaliAddMenu = ({
  id,
  selected,
  max,
  onToggle,
  onClose,
  triggerRef,
  upload,
}: TaliAddMenuProps) => {
  const { t } = useTranslation(['app', 'common']);
  const { intlLocale } = useLocale();
  const sources = useTaliContextSources({ enabled: true });
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const filterRef = useRef<HTMLInputElement>(null);
  const filterId = useId();
  // After « Afficher plus », the first new row takes the focus.
  const focusAfterMore = useRef<number | null>(null);

  const items = sources.data ?? [];
  const full = selected.length >= max;
  const withFilter = items.length >= FILTER_FROM;

  const isOn = (s: TaliContextSource) => !!heldBy(selected, s);
  const inApplication = (s: TaliContextSource) =>
    s.kind === 'offer' &&
    !!s.applicationId &&
    selected.some((i) =>
      sameItem(i, { kind: 'application', id: s.applicationId }),
    );

  // An interview date is a day: its weekday, never the hour it is stored at.
  const dateOf = (iso: string, withWeekday = false) =>
    new Intl.DateTimeFormat(intlLocale, {
      ...(withWeekday ? { weekday: 'short' } : {}),
      day: 'numeric',
      month: 'short',
    }).format(new Date(iso));

  const kindOf = (s: TaliContextSource) => taliSourceKind(s.labelKey, s.kind);
  const titleOf = (s: TaliContextSource) => t(`chat.sources.kind.${kindOf(s)}`);
  const metaOf = (s: TaliContextSource): string | undefined => {
    switch (kindOf(s)) {
      case 'cv':
        return t('chat.sources.meta.cv', { date: dateOf(s.updatedAt) });
      case 'application':
        return t('chat.sources.meta.application');
      case 'offer': {
        const job = s.labelParams?.job ?? s.group?.jobTitle;
        return job ? String(job) : undefined;
      }
      case 'notes': {
        const count = Number(s.labelParams?.count);
        return Number.isFinite(count) && count > 0
          ? t('chat.sources.meta.notes', { count })
          : undefined;
      }
      case 'simulation': {
        const date = s.labelParams?.date;
        return typeof date === 'string' && !Number.isNaN(Date.parse(date))
          ? t('chat.sources.meta.simulation', { date: dateOf(date) })
          : undefined;
      }
      default:
        return undefined;
    }
  };
  const upcoming = (iso?: string | null) =>
    !!iso && isDayAhead(iso, new Date());

  // The filter keeps a whole application when its company or job matches,
  // otherwise its rows whose name matches.
  const q = normalizeText(query.trim());
  const groups = toGroups(items)
    .map((g) => {
      if (!q) return g;
      const head = [g.company, g.rows[0]?.group?.jobTitle]
        .filter(Boolean)
        .join(' ');
      if (g.company && normalizeText(head).includes(q)) return g;
      return {
        ...g,
        rows: g.rows.filter((r) =>
          normalizeText(`${titleOf(r)} ${metaOf(r) ?? ''}`).includes(q),
        ),
      };
    })
    .filter((g) => g.rows.length);
  const shownRows = groups.reduce((n, g) => n + g.rows.length, 0);
  // Roving tab stop: the row last focused, else the first one, so the list
  // can be reached and scrolled from the keyboard.
  const rowKey = (s: TaliContextSource) => keyOf(itemOf(s));
  const [focused, setFocused] = useState<string | null>(null);
  const visibleKeys = groups.flatMap((g) => g.rows.map(rowKey));
  const current =
    focused &&
    (visibleKeys.includes(focused) ||
      focused === 'more' ||
      focused === 'import')
      ? focused
      : (visibleKeys[0] ?? 'import');
  const hasApplications = items.some((i) => i.applicationId);

  const navItems = () =>
    Array.from(
      rootRef.current?.querySelectorAll<HTMLElement>('[data-nav]') ?? [],
    );
  const focusAt = (index: number) => {
    const list = navItems();
    if (!list.length) return;
    list[Math.max(0, Math.min(index, list.length - 1))].focus();
  };

  // Open: the first row takes the focus, once the rows are loaded (not
  // « Importer un fichier », there before them); until then the menu itself
  // has it, so Escape and Tab still work.
  const placed = useRef(false);
  useLayoutEffect(() => {
    if (placed.current) return;
    const active = document.activeElement;
    if (!rootRef.current?.contains(active) || active === rootRef.current) {
      if (!sources.isPending && navItems().length) {
        focusAt(0);
        placed.current = true;
      } else {
        rootRef.current?.focus({ preventScroll: true });
      }
    } else {
      placed.current = true;
    }
  });

  // « Afficher plus » loaded: focus the first new row.
  useEffect(() => {
    const at = focusAfterMore.current;
    if (at === null || sources.isFetchingNextPage) return;
    focusAfterMore.current = null;
    const rows = rootRef.current?.querySelectorAll<HTMLElement>(
      '[role="menuitemcheckbox"]',
    );
    rows?.[Math.min(at, rows.length - 1)]?.focus();
  }, [items.length, sources.isFetchingNextPage]);

  // A press outside the menu and its « + » closes it, focus left where it
  // went. Only the press: Escape is handled by the menu's own keys below,
  // which stop it there so the panel around stays open; `useDismiss` listens
  // on the document, where that Escape never arrives, and an Escape from
  // elsewhere belongs to the panel.
  useDismiss(
    rootRef,
    true,
    (cause) => {
      if (cause === 'outside') onClose('none');
    },
    { ignore: [triggerRef] },
  );

  const toggle = (s: TaliContextSource) => {
    const on = isOn(s);
    if (!on && (full || inApplication(s))) return;
    onToggle(s, !on);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // Escape belongs to the menu here, not to the panel around it.
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (e.target === filterRef.current && query) {
        setQuery('');
        return;
      }
      onClose('trigger');
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      onClose(e.shiftKey ? 'trigger' : 'field');
      return;
    }
    const list = navItems();
    const inFilter = e.target === filterRef.current;
    const index = list.indexOf(e.target as HTMLElement);
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        focusAt(inFilter || index === -1 ? 0 : (index + 1) % list.length);
        return;
      case 'ArrowUp':
        e.preventDefault();
        if (inFilter) return;
        if (index <= 0 && filterRef.current) filterRef.current.focus();
        else focusAt(index <= 0 ? list.length - 1 : index - 1);
        return;
      case 'Home':
        if (inFilter) return;
        e.preventDefault();
        focusAt(0);
        return;
      case 'End':
        if (inFilter) return;
        e.preventDefault();
        focusAt(list.length - 1);
        return;
      default:
    }
    // A letter typed on a row goes to the filter.
    if (
      !inFilter &&
      withFilter &&
      e.key.length === 1 &&
      e.key !== ' ' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      e.preventDefault();
      setQuery((v) => v + e.key);
      filterRef.current?.focus();
    }
  };

  // The picker opens on the press itself (browsers want a user gesture), then
  // the menu closes. Focus goes to the field, where it stays when the picker
  // is cancelled.
  const pick = () => {
    if (!upload || upload.full) return;
    upload.onPick();
    onClose('field');
  };

  const more = () => {
    if (sources.isFetchingNextPage) return;
    focusAfterMore.current = shownRows;
    void sources.fetchNextPage();
  };

  // Rows: 40 px, 48 px on a phone.
  const rowClass =
    'flex w-full min-h-10 max-sm:min-h-12 cursor-pointer items-center gap-2.5 rounded-button px-2 py-1 text-left outline-none hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent aria-disabled:cursor-default aria-disabled:hover:bg-transparent';
  const note = 'flex gap-2 p-2 text-body-s text-text-weaker';
  const skeleton = (n: number) =>
    Array.from({ length: n }, (_, i) => (
      <div key={i} className="flex min-h-10 items-center gap-2.5 px-2 py-1">
        <span className="h-4.5 w-4.5 rounded-sm bg-surface-raised" />
        <span className="flex flex-1 flex-col gap-1.5">
          <span
            className="h-2.5 rounded-sm bg-surface-raised"
            style={{ width: `${[46, 62, 38, 54][i % 4]}%` }}
          />
          <span
            className="h-2.5 rounded-sm bg-surface-raised"
            style={{ width: `${[30, 44, 26, 36][i % 4]}%` }}
          />
        </span>
      </div>
    ));

  const row = (s: TaliContextSource) => {
    const on = isOn(s);
    const already = !on && inApplication(s);
    const dimmed = !on && (full || already);
    const meta = metaOf(s);
    return (
      <button
        key={rowKey(s)}
        type="button"
        role="menuitemcheckbox"
        aria-checked={on}
        aria-disabled={dimmed || undefined}
        data-nav=""
        tabIndex={rowKey(s) === current ? 0 : -1}
        onClick={() => toggle(s)}
        onFocus={() => setFocused(rowKey(s))}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggle(s);
          }
        }}
        className={rowClass}
      >
        <Icon
          icon={SOURCE_ICONS[kindOf(s)]}
          size="sm"
          color="inherit"
          className={`h-4.5 w-4.5 shrink-0 ${dimmed ? 'text-text-disabled' : 'text-icon'}`}
        />
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span
            className={`text-body-m [overflow-wrap:anywhere] ${dimmed ? 'text-text-disabled' : 'text-text'}`}
          >
            {titleOf(s)}
          </span>
          {meta && (
            <span
              className={`mt-px text-body-s ${dimmed ? 'text-text-disabled' : 'text-text-weaker'}`}
            >
              {meta}
            </span>
          )}
        </span>
        {already && (
          <span className="shrink-0 text-body-s text-text-weaker">
            {t('chat.sources.inApplication')}
          </span>
        )}
        {on && (
          <Icon
            icon="check"
            size="sm"
            color="inherit"
            className="shrink-0 text-text-link"
          />
        )}
      </button>
    );
  };

  let body: React.ReactNode;
  if (sources.isPending) {
    body = (
      <div
        aria-busy="true"
        aria-label={t('chat.sources.loading')}
        role="status"
      >
        {skeleton(4)}
      </div>
    );
  } else if (sources.isError && !items.length) {
    body = (
      <div className="flex items-center gap-2.5 px-2 py-1">
        <Icon
          icon="warning"
          size="sm"
          color="inherit"
          className="h-4.5 w-4.5 shrink-0 text-error"
        />
        <span role="alert" className="flex-1 text-body-s text-text-weaker">
          {t('chat.sources.error')}
        </span>
        <button
          type="button"
          data-nav=""
          onClick={() => void sources.refetch()}
          className="focus-ring min-h-6 shrink-0 cursor-pointer rounded-button text-body-s font-semibold text-text-link hover:underline"
        >
          {t('common:actions.retry')}
        </button>
      </div>
    );
  } else if (!items.length) {
    body = (
      <div className="flex flex-col gap-1.5 px-2 pt-3 pb-2">
        <p className="font-display text-body-l font-semibold text-text">
          {t('chat.sources.empty.title')}
        </p>
        <p className="text-body-s text-text-weaker">
          {t('chat.sources.empty.body')}
        </p>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          <Link
            to="/cv-analysis"
            data-nav=""
            onClick={() => onClose('none')}
            className="focus-ring inline-flex min-h-6 items-center rounded-button text-body-s font-semibold text-text-link hover:underline"
          >
            {t('chat.sources.empty.cv')}
          </Link>
          <Link
            to="/applications"
            data-nav=""
            onClick={() => onClose('none')}
            className="focus-ring inline-flex min-h-6 items-center rounded-button text-body-s font-semibold text-text-link hover:underline"
          >
            {t('chat.sources.empty.application')}
          </Link>
        </div>
      </div>
    );
  } else {
    body = (
      <>
        {q && !shownRows && (
          <p className={note}>
            {t(
              sources.hasNextPage
                ? 'chat.sources.noMatchLoaded'
                : 'chat.sources.noMatch',
              { query },
            )}
          </p>
        )}
        <div role="menu" aria-label={t('chat.sources.menu')}>
          {groups.map((g) => {
            const name =
              g.company ??
              t(
                g.key === 'profile'
                  ? 'chat.sources.profile'
                  : 'chat.sources.untitled',
              );
            const when =
              g.key !== 'profile' && upcoming(g.interviewAt)
                ? t('chat.sources.interview', {
                    date: dateOf(g.interviewAt as string, true),
                  })
                : undefined;
            const heading = when ? `${name}, ${when}` : name;
            return (
              <div key={g.key} role="group" aria-label={heading}>
                <p
                  aria-hidden="true"
                  className="flex flex-wrap items-baseline gap-x-1.5 px-2 pt-2.5 pb-0.5 text-body-s text-text-weaker"
                >
                  <b className="font-semibold text-text-weak">{name}</b>
                  {when && <span>{when}</span>}
                </p>
                {g.rows.map(row)}
              </div>
            );
          })}
          {/* Also while filtering: loading more extends what is searched. */}
          {sources.hasNextPage && !sources.isFetchNextPageError && (
            <button
              type="button"
              role="menuitem"
              data-nav=""
              tabIndex={current === 'more' ? 0 : -1}
              aria-busy={sources.isFetchingNextPage || undefined}
              onClick={more}
              onFocus={() => setFocused('more')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  more();
                }
              }}
              className={`${rowClass} mt-1 justify-center font-display text-body-m font-medium text-text-link`}
            >
              {t('chat.sources.more')}
            </button>
          )}
        </div>
        {sources.isFetchingNextPage && (
          <div aria-hidden="true">{skeleton(2)}</div>
        )}
        {sources.isFetchNextPageError && (
          <div className="flex items-center gap-2.5 px-2 py-1">
            <Icon
              icon="warning"
              size="sm"
              color="inherit"
              className="h-4.5 w-4.5 shrink-0 text-error"
            />
            <span role="alert" className="flex-1 text-body-s text-text-weaker">
              {t('chat.sources.moreError')}
            </span>
            <button
              type="button"
              data-nav=""
              onClick={more}
              className="focus-ring min-h-6 shrink-0 cursor-pointer rounded-button text-body-s font-semibold text-text-link hover:underline"
            >
              {t('common:actions.retry')}
            </button>
          </div>
        )}
        {!hasApplications && !q && (
          <>
            <hr className="my-1.5 border-0 border-t border-border" />
            <p className={note}>
              <Icon
                icon="info"
                size="sm"
                color="inherit"
                className="mt-px shrink-0"
              />
              <span>{t('chat.sources.cvOnly')}</span>
            </p>
          </>
        )}
      </>
    );
  }

  return (
    // The menu's keys: Escape and Tab close it, arrows move between its
    // rows; each row keeps Enter and Space.
    // A 12 px ring in the panel's colour masks what lies just outside the
    // menu's edge: without it, the top border of a welcome suggestion half
    // under the menu showed as a stray line above it (at 390 px).
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- keyboard handling for the rows inside, which are buttons.
    <div
      id={id}
      ref={rootRef}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className="absolute inset-x-4 bottom-full z-10 mb-2 flex max-h-[min(452px,calc(100dvh-14rem))] flex-col rounded-card border border-border-strong bg-background p-1.5 shadow-lg ring-12 ring-surface-sidebar outline-none"
    >
      {withFilter && (
        <div className="mx-0.5 mt-0.5 mb-1.5 flex h-9 shrink-0 items-center gap-2 rounded-button border border-border-input bg-background px-2.5 focus-within:border-accent focus-within:ring-1 focus-within:ring-accent max-sm:h-11">
          <Icon
            icon="search"
            size="sm"
            color="inherit"
            className="shrink-0 text-icon"
          />
          <label htmlFor={filterId} className="sr-only">
            {t('chat.sources.filter.label')}
          </label>
          <input
            ref={filterRef}
            id={filterId}
            type="text"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('chat.sources.filter.placeholder')}
            className="min-w-0 flex-1 bg-transparent text-body-m text-text outline-none placeholder:text-text-weakest max-sm:text-body-l"
          />
        </div>
      )}
      {full && items.length > 0 && (
        <p
          role="status"
          className={`${note} mb-1 shrink-0 rounded-button bg-surface-raised text-text-weak`}
        >
          <Icon
            icon="info"
            size="sm"
            color="inherit"
            className="mt-px shrink-0"
          />
          <span>{t('chat.sources.limit', { max })}</span>
        </p>
      )}
      <div className="min-h-0 overflow-y-auto">{body}</div>
      {upload && (
        <>
          <hr className="mx-1 my-1.5 shrink-0 border-0 border-t border-border" />
          <button
            type="button"
            data-nav=""
            tabIndex={current === 'import' ? 0 : -1}
            aria-disabled={upload.full || undefined}
            onClick={pick}
            onFocus={() => setFocused('import')}
            className={`${rowClass} shrink-0`}
          >
            <Icon
              icon="upload-file"
              size="sm"
              color="inherit"
              className={`h-4.5 w-4.5 shrink-0 ${upload.full ? 'text-text-disabled' : 'text-icon'}`}
            />
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
              <span
                className={`text-body-m ${upload.full ? 'text-text-disabled' : 'text-text'}`}
              >
                {t('chat.attach.import')}
              </span>
              {/* The reason stays readable while the row is dimmed. */}
              <span className="mt-px text-body-s text-text-weaker">
                {t(
                  upload.full
                    ? 'chat.attach.importFull'
                    : 'chat.attach.importMeta',
                )}
              </span>
            </span>
          </button>
        </>
      )}
    </div>
  );
};
