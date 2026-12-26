import {
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { randomBytes } from "crypto";
import { MoreThanOrEqual, Not, Repository } from "typeorm";

import { ApplicationStatus } from "@common/enums/ApplicationStatus";
import type { Language } from "@common/i18n/language";

import { agenda_event } from "@entities/agenda.entity";
import { agenda_feed } from "@entities/agendaFeed.entity";
import { application } from "@entities/application.entity";

import { resolveTaliTimeZone, taliDayKey } from "@src/modules/tali/tali-time";

import { buildCalendar, CalendarItem } from "./calendar-ics";
import { AgendaFeedDto } from "./dto/agendaFeed.dto";

/** How far back the feed goes; every event to come is in it. */
const PAST_DAYS = 90;

/** 32 random bytes in base64url. */
const TOKEN_PATTERN = /^[\w-]{43}$/;

const WORDS: Record<
  Language,
  { interview: (name: string) => string; prepare: (url: string) => string }
> = {
  fr: {
    interview: (name) => (name ? `Entretien · ${name}` : "Entretien"),
    prepare: (url) => `Préparer cet entretien sur TalkUp\u00a0: ${url}`,
  },
  en: {
    interview: (name) => (name ? `Interview · ${name}` : "Interview"),
    prepare: (url) => `Prepare for this interview on TalkUp: ${url}`,
  },
};

/** The private link that lets other calendars follow a user's agenda. */
@Injectable()
export class AgendaFeedService {
  private readonly logger = new Logger(AgendaFeedService.name);

  constructor(
    @InjectRepository(agenda_feed)
    private readonly feeds: Repository<agenda_feed>,
    @InjectRepository(agenda_event)
    private readonly events: Repository<agenda_event>,
    @InjectRepository(application)
    private readonly applications: Repository<application>,
  ) {}

  async get(userId: string): Promise<AgendaFeedDto | null> {
    const feed = await this.guarded(() =>
      this.feeds.findOne({ where: { user_id: userId } }),
    );
    return feed && { token: feed.token, last_read_at: feed.last_read_at };
  }

  /**
   * Creates the link, or gives the one that exists: a page that does not know
   * of it yet must not cut off who follows it. `replace` makes a new one, and
   * the previous one stops working.
   */
  async create(
    userId: string,
    language: Language,
    { timeZone, replace }: { timeZone?: string; replace?: boolean } = {},
  ): Promise<AgendaFeedDto> {
    const existing = replace ? null : await this.get(userId);
    if (existing) return existing;

    const token = randomBytes(32).toString("base64url");
    await this.guarded(() =>
      this.feeds.upsert(
        {
          user_id: userId,
          token,
          time_zone: resolveTaliTimeZone(timeZone),
          language,
          last_read_at: null,
        },
        ["user_id"],
      ),
    );
    return { token, last_read_at: null };
  }

  async remove(userId: string): Promise<void> {
    await this.guarded(() => this.feeds.delete({ user_id: userId }));
  }

  /** The iCalendar file behind a link. An unknown link is a 404. */
  async read(token: string, now = new Date()): Promise<string> {
    const feed = TOKEN_PATTERN.test(token)
      ? await this.guarded(() => this.feeds.findOne({ where: { token } }))
      : null;
    if (!feed) throw new NotFoundException("Calendar not found.");

    const since = new Date(now.getTime() - PAST_DAYS * 24 * 60 * 60 * 1000);
    const [events, applications] = await this.guarded(() =>
      Promise.all([
        this.events.find({
          where: { user_id: feed.user_id, start_at: MoreThanOrEqual(since) },
          order: { start_at: "ASC" },
        }),
        this.applications.find({
          // Neither the offer nor the CV: both are large, and stay private.
          select: [
            "application_id",
            "company_name",
            "job_title",
            "custom_name",
            "interview_at",
            "updated_at",
          ],
          where: {
            user_id: feed.user_id,
            interview_at: MoreThanOrEqual(since),
            status: Not(ApplicationStatus.REJECTED),
          },
          order: { interview_at: "ASC" },
        }),
      ]),
    );

    await this.markRead(feed, now);

    return buildCalendar("TalkUp", [
      ...events.map((event) => eventItem(event, feed.time_zone)),
      ...applications.map((row) => interviewItem(row, feed)),
    ]);
  }

  /**
   * A failed query carries its parameters, the token among them, and Nest logs
   * an unhandled error whole: only its message goes to the log.
   */
  private async guarded<T>(query: () => Promise<T>): Promise<T> {
    try {
      return await query();
    } catch (error) {
      this.logger.error(`Calendar feed query failed: ${error.message}`);
      throw new InternalServerErrorException(
        "Internal server error while reading or changing the calendar link.",
      );
    }
  }

  /** A read that cannot be noted is still served. */
  private async markRead(feed: agenda_feed, now: Date): Promise<void> {
    try {
      // The token too: the link may have been replaced since it was read.
      await this.feeds.update(
        { user_id: feed.user_id, token: feed.token },
        { last_read_at: now },
      );
    } catch (error) {
      this.logger.warn(
        `Could not note the read of a calendar feed (${(error as Error)?.name}).`,
      );
    }
  }
}

/** The shortest day of the year, when the clocks go forward. */
const SHORTEST_DAY_MS = 23 * 60 * 60 * 1000;

/** The description stays out: whoever has the link can read the feed. */
const eventItem = (event: agenda_event, timeZone: string): CalendarItem => {
  const { start_at: start, end_at: end } = event;
  const item = {
    uid: `event-${event.event_id}@talkup`,
    title: event.title,
    location: event.location,
    updatedAt: event.updated_at,
  };
  // An event marked all day, then given hours, may keep the mark: the agenda
  // shows its hours, so does the feed.
  const hasHours = end && end.getTime() - start.getTime() < SHORTEST_DAY_MS;
  if (!event.all_day || hasHours) return { ...item, start, end };

  const zone = event.timezone ? resolveTaliTimeZone(event.timezone) : timeZone;
  // A day that ends at midnight ends before the next one.
  const last = end && end > start ? new Date(end.getTime() - 1) : start;
  return {
    ...item,
    start: taliDayKey(start, zone),
    end: taliDayKey(last, zone),
  };
};

/** Only the day of an interview is known, saved as an hour of it (noon). */
const interviewItem = (row: application, feed: agenda_feed): CalendarItem => {
  const words = WORDS[feed.language as Language] ?? WORDS.en;
  const base = (process.env.FRONTEND_URL ?? "").replace(/\/$/, "");
  return {
    uid: `interview-${row.application_id}@talkup`,
    title: words.interview(
      row.custom_name || row.company_name || row.job_title || "",
    ),
    start: taliDayKey(row.interview_at as Date, feed.time_zone),
    description: base
      ? words.prepare(`${base}/applications/${row.application_id}`)
      : null,
    updatedAt: row.updated_at,
  };
};
