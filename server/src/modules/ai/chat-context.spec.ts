import type { RoadmapExtraction } from "@common/utils/groqExtraction";

import {
  formatSimulationContext,
  formatAgendaContext,
  formatNotesContext,
  roadmapLines,
  truncateContext,
  MAX_CHAT_CONTEXT_CHARS,
} from "./chat-context";

describe("chat-context formatters", () => {
  describe("neutral wording", () => {
    it("describes the data, not a page someone is looking at", () => {
      const blocks = [
        formatSimulationContext({}, {}, []),
        formatSimulationContext(null, {}, []),
        formatSimulationContext({ job_title: "SRE" }, {}, []),
        formatAgendaContext([], "Europe/Paris"),
        formatAgendaContext(
          [{ title: "E", start_at: null } as any],
          "Europe/Paris",
        ),
        formatNotesContext([], "all"),
        formatNotesContext([{ title: "N", content: "" }], "note"),
        formatNotesContext([{ title: "N" }], "application"),
        formatNotesContext([{ title: "N" }], "all"),
      ];
      for (const block of blocks) {
        expect(block).not.toMatch(/the user|viewing|reviewing|reading/i);
      }
      expect(blocks[0]).toContain("untitled");
      expect(blocks[2]).toContain("for the application: SRE");
      expect(blocks[4]).toContain("unknown time");
      expect(blocks[6]).toContain("It has no content yet.");
    });
  });

  describe("roadmapLines", () => {
    it("lists the score, summary, topics and talking points", () => {
      const out = roadmapLines({
        match_score: 72,
        summary: "Solid fit",
        topics: [
          {
            title: "Kubernetes",
            priority: "HIGH",
            rationale: "core gap",
            gap: true,
          },
        ],
        talking_points: [{ mission: "on-call", angle: "ran pager duty" }],
      }).join("\n");
      expect(out).toContain("72/100");
      expect(out).toContain("Solid fit");
      expect(out).toContain("Kubernetes");
      expect(out).toContain("[gap]");
      expect(out).toContain("on-call");
    });

    it("says which topics the candidate marked ready", () => {
      const topic = {
        priority: "HIGH",
        rationale: "asked",
        gap: true,
      } as const;
      const lines = roadmapLines({
        match_score: 40,
        summary: "",
        topics: [
          { ...topic, title: "Kubernetes", ready: true },
          { ...topic, title: "Kafka", ready: false },
          {
            ...topic,
            title: "SQL",
            practice: {
              interview_id: "i1",
              date: "2026-06-14T10:00:00Z",
              verdict: "to_improve",
              quote: "q",
              feedback: "Give a figure.",
            },
          },
        ],
        talking_points: [],
      });
      expect(lines).toContain(
        "- HIGH [gap] — Kubernetes [the candidate marked it ready]: asked",
      );
      expect(lines).toContain("- HIGH [gap] — Kafka: asked");
      expect(lines).toContain(
        "- HIGH [gap] — SQL [last simulation: to work on — Give a figure.]: asked",
      );
    });

    it("leaves out hidden talking points and flags the ready ones", () => {
      const out = roadmapLines({
        match_score: 72,
        summary: "",
        topics: [],
        talking_points: [
          { mission: "on-call", angle: "pager", hidden: true },
          { mission: "pipeline", angle: "ci", understood: true },
        ],
      }).join("\n");
      expect(out).not.toContain("on-call");
      expect(out).toContain("pipeline [the candidate marked it ready]: ci");
    });

    it("drops the heading when every talking point is hidden", () => {
      const out = roadmapLines({
        match_score: 72,
        summary: "",
        topics: [],
        talking_points: [{ mission: "on-call", angle: "pager", hidden: true }],
      }).join("\n");
      expect(out).not.toContain("Talking points");
    });

    it("tolerates a roadmap without topics or talking points", () => {
      expect(
        roadmapLines({ match_score: 40 } as unknown as RoadmapExtraction),
      ).toEqual(["Match score: 40/100."]);
    });
  });

  describe("truncateContext", () => {
    it("cuts at the given length", () => {
      expect(truncateContext("abcdef", 3)).toBe("abc\n…(truncated)");
      expect(truncateContext("abc", 3)).toBe("abc");
    });
  });

  describe("formatSimulationContext", () => {
    it("labels turns by speaker and surfaces the score", () => {
      const out = formatSimulationContext(
        { company_name: "Datadog", job_title: "SRE" },
        { status: "COMPLETED", score: 80, feedback: "Good pacing" },
        [
          { who_stated: "ai", content: "Tell me about a failure." },
          { who_stated: "user", content: "We had an outage…" },
        ],
        75,
      );
      expect(out).toContain("Recruiter: Tell me about a failure.");
      expect(out).toContain("Candidate: We had an outage");
      expect(out).toContain("80/100");
      expect(out).toContain("75/100");
    });

    it("keeps every line of a short interview, in order", () => {
      const turns = Array.from({ length: 30 }, (_, index) => ({
        who_stated: index % 2 === 0 ? "ai" : "user",
        content: `line ${index}`,
      }));

      const out = formatSimulationContext(null, {}, turns);

      expect(out).toContain("Recruiter: line 0\n");
      expect(out).toContain("Candidate: line 29");
      expect(out).not.toContain("Only the last");
    });

    it("drops the oldest whole lines past the budget and says so", () => {
      // 99-character lines cost 100 with their newline. The room left under
      // "Interview simulation." (21) is 6000 - 21 - 200 = 5779: 57 lines.
      const turns = Array.from({ length: 80 }, (_, index) => ({
        who_stated: index % 2 === 0 ? "ai" : "user",
        content: `${String(index).padStart(2, "0")} ${"x".repeat(85)}`,
      }));

      const out = formatSimulationContext(null, {}, turns);
      const transcript = out.split("\n").slice(3);

      expect(out).toContain("(Only the last 57 of 80 lines are shown.)");
      expect(transcript).toHaveLength(57);
      expect(transcript[0]).toBe(`Candidate: 23 ${"x".repeat(85)}`);
      expect(transcript[56]).toBe(`Candidate: 79 ${"x".repeat(85)}`);
      expect(out.length).toBeLessThanOrEqual(MAX_CHAT_CONTEXT_CHARS);
    });

    it("keeps the end of the interview under a long title and feedback", () => {
      const turns = Array.from({ length: 60 }, (_, index) => ({
        who_stated: index % 2 === 0 ? "ai" : "user",
        content: `line ${index} ${"x".repeat(200)}`,
      }));

      const out = formatSimulationContext(
        { company_name: "Datadog", job_title: "S".repeat(3000) },
        { score: 80, feedback: "f".repeat(500) },
        turns,
      );

      expect(out.length).toBeLessThanOrEqual(MAX_CHAT_CONTEXT_CHARS);
      expect(out).toMatch(/Candidate: line 59 x+$/);
      expect(out).toMatch(/Only the last \d+ of 60 lines are shown/);
    });

    it("keeps the end of a single line longer than the budget", () => {
      const long = `${"a".repeat(MAX_CHAT_CONTEXT_CHARS)}END`;

      const out = formatSimulationContext(null, {}, [
        { who_stated: "ai", content: "Your last words?" },
        { who_stated: "user", content: long },
      ]);

      expect(out).toMatch(/Candidate: …a+END$/);
      expect(out).toContain("(Only the last 1 of 2 lines are shown.)");
      // The line and its newline fill the 5779 characters left exactly.
      expect(out.split("\n").at(-1)).toHaveLength(5778);
      expect(out).not.toContain("truncated");
    });

    it("skips empty lines and writes no transcript without any", () => {
      const out = formatSimulationContext(null, {}, [
        { who_stated: "ai", content: "  " },
        { who_stated: "user", content: null },
      ]);

      expect(out).not.toContain("Transcript");
    });
  });

  describe("formatAgendaContext", () => {
    it("lists upcoming events", () => {
      const out = formatAgendaContext(
        [
          {
            title: "Datadog interview",
            start_at: new Date("2026-08-01T09:00:00.000Z"),
            location: "Zoom",
          } as any,
        ],
        "Europe/Paris",
      );
      expect(out).toContain("Datadog interview");
      expect(out).toContain("Zoom");
    });

    it("writes each time in the user's time zone, with the zone and offset", () => {
      const event = {
        title: "Qonto",
        start_at: new Date("2026-12-16T09:00:00.000Z"),
      } as any;

      expect(formatAgendaContext([event], "Europe/Paris")).toContain(
        "- Wed 16 Dec 2026, 10:00 (Europe/Paris, GMT+1): Qonto",
      );
      expect(formatAgendaContext([event], "America/New_York")).toContain(
        "- Wed 16 Dec 2026, 04:00 (America/New_York, GMT-5): Qonto",
      );
    });

    it("states clearly when the agenda is empty", () => {
      expect(formatAgendaContext([], "Europe/Paris")).toMatch(
        /no upcoming events/i,
      );
    });
  });

  describe("formatNotesContext", () => {
    it("strips HTML from note previews", () => {
      const out = formatNotesContext(
        [{ title: "Prep", content: "<p>Ask about <b>on-call</b></p>" }],
        "application",
      );
      expect(out).toContain("Prep");
      expect(out).toContain("Ask about on-call");
      expect(out).not.toContain("<p>");
    });

    it("distinguishes the empty message by scope", () => {
      expect(formatNotesContext([], "application")).toMatch(
        /no notes for this application/i,
      );
      expect(formatNotesContext([], "all")).toMatch(/no notes yet/i);
      expect(formatNotesContext([], "note")).toMatch(/note is empty/i);
    });

    it("grounds a single open note on its full body, not a preview", () => {
      const body = "z".repeat(600);
      const out = formatNotesContext(
        [{ title: "Datadog prep", content: `<p>${body}</p>` }],
        "note",
      );

      expect(out).toContain("Datadog prep");
      // The list scope truncates each note at 200 chars; the open note must not.
      expect(out).toContain(body);
      expect(out).not.toContain("<p>");
    });
  });

  describe("truncation", () => {
    it("caps a block that overruns the default max length and marks it truncated", () => {
      const out = truncateContext("y".repeat(MAX_CHAT_CONTEXT_CHARS + 500));

      expect(out.length).toBeLessThanOrEqual(MAX_CHAT_CONTEXT_CHARS + 20);
      expect(out).toContain("…(truncated)");
    });

    it("leaves a block under the cap untouched", () => {
      const out = formatNotesContext([{ title: "N", content: "short" }], "all");

      expect(out).not.toContain("…(truncated)");
    });
  });
});
