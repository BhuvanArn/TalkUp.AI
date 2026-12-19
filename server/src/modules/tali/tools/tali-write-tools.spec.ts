import { ApplicationStatus } from "@common/enums/ApplicationStatus";

import { TaliActionType } from "@entities/taliAction.entity";

import { TALI_TOOLS } from "./tali-tools";
import {
  isTaliWriteToolName,
  TALI_WRITE_TOOLS,
  taliTextToNoteHtml,
  TaliWriteToolName,
  validateWriteArgs,
} from "./tali-write-tools";

const APP = "019ac5a6-ada7-7a96-9a38-0000000000a1";
const NOTE = "019ac5a6-ada7-7a96-9a38-0000000000b1";
const EVENT = "019ac5a6-ada7-7a96-9a38-0000000000e1";

describe("Tali write tools", () => {
  it("offers one tool per write, none named like a read", () => {
    const names = TALI_WRITE_TOOLS.map((tool) => tool.function.name);
    const reads = TALI_TOOLS.map((tool) => tool.function.name);

    expect(names.sort()).toEqual(Object.values(TaliWriteToolName).sort());
    expect(names.filter((name) => reads.includes(name))).toEqual([]);
    for (const tool of TALI_WRITE_TOOLS) {
      expect(tool.function.parameters).toMatchObject({ type: "object" });
    }
  });

  it("lets every optional argument be null in its schema, as Groq checks them", () => {
    for (const tool of TALI_WRITE_TOOLS) {
      const properties = tool.function.parameters.properties as Record<
        string,
        { type: string[] }
      >;
      for (const property of Object.values(properties)) {
        expect(property.type).toContain("null");
      }
    }
  });

  it("tells a write tool from anything else", () => {
    expect(isTaliWriteToolName("rename_application")).toBe(true);
    expect(isTaliWriteToolName("get_application")).toBe(false);
    expect(isTaliWriteToolName("delete_application")).toBe(false);
  });

  describe("validateWriteArgs", () => {
    const validate = validateWriteArgs;

    it("renames with a trimmed one-line name, or clears it", () => {
      expect(
        validate(TaliWriteToolName.RENAME_APPLICATION, {
          applicationId: APP.toUpperCase(),
          name: "  Qonto ·\n Backend Go ",
        }),
      ).toEqual({
        type: TaliActionType.APPLICATION_RENAME,
        applicationId: APP,
        name: "Qonto · Backend Go",
      });
      expect(
        validate(TaliWriteToolName.RENAME_APPLICATION, {
          applicationId: APP,
          name: " ",
        }),
      ).toEqual({
        type: TaliActionType.APPLICATION_RENAME,
        applicationId: APP,
        name: null,
      });
    });

    it("refuses a rename or an interview day whose value is null or missing, instead of clearing it", () => {
      for (const value of [null, undefined]) {
        expect(
          validate(TaliWriteToolName.RENAME_APPLICATION, {
            applicationId: APP,
            name: value,
          }),
        ).toBeNull();
        expect(
          validate(TaliWriteToolName.SET_INTERVIEW_DAY, {
            applicationId: APP,
            day: value,
          }),
        ).toBeNull();
      }
    });

    it("refuses a rename without a valid id or with a name too long", () => {
      expect(
        validate(TaliWriteToolName.RENAME_APPLICATION, {
          applicationId: "Qonto",
          name: "x",
        }),
      ).toBeNull();
      expect(
        validate(TaliWriteToolName.RENAME_APPLICATION, {
          applicationId: APP,
          name: "a".repeat(121),
        }),
      ).toBeNull();
      expect(
        validate(TaliWriteToolName.RENAME_APPLICATION, {
          applicationId: APP,
          name: 42,
        }),
      ).toBeNull();
    });

    it("takes a status of the list only", () => {
      expect(
        validate(TaliWriteToolName.SET_APPLICATION_STATUS, {
          applicationId: APP,
          status: "interview",
        }),
      ).toEqual({
        type: TaliActionType.APPLICATION_SET_STATUS,
        applicationId: APP,
        status: ApplicationStatus.INTERVIEW,
      });
      expect(
        validate(TaliWriteToolName.SET_APPLICATION_STATUS, {
          applicationId: APP,
          status: "en cours",
        }),
      ).toBeNull();
    });

    it("takes an interview day without a time, or an empty string to clear it", () => {
      expect(
        validate(TaliWriteToolName.SET_INTERVIEW_DAY, {
          applicationId: APP,
          day: "2027-01-12",
        }),
      ).toMatchObject({
        type: TaliActionType.APPLICATION_SET_INTERVIEW_DAY,
        day: { year: 2027, month: 1, day: 12, hasTime: false },
      });
      expect(
        validate(TaliWriteToolName.SET_INTERVIEW_DAY, {
          applicationId: APP,
          day: "",
        }),
      ).toMatchObject({ day: null });
      expect(
        validate(TaliWriteToolName.SET_INTERVIEW_DAY, {
          applicationId: APP,
          day: "2027-01-12 14:00",
        }),
      ).toBeNull();
      expect(
        validate(TaliWriteToolName.SET_INTERVIEW_DAY, {
          applicationId: APP,
          day: "2027-02-30",
        }),
      ).toBeNull();
      expect(
        validate(TaliWriteToolName.SET_INTERVIEW_DAY, { day: "2027-01-12" }),
      ).toBeNull();
    });

    it("creates a note with a title and a text, on an application or not", () => {
      expect(
        validate(TaliWriteToolName.CREATE_NOTE, {
          title: "Questions Qonto",
          text: "- Pourquoi Go ?\r\n- L'équipe ?",
          applicationId: null,
        }),
      ).toEqual({
        type: TaliActionType.NOTE_CREATE,
        title: "Questions Qonto",
        text: "- Pourquoi Go ?\n- L'équipe ?",
      });
      expect(
        validate(TaliWriteToolName.CREATE_NOTE, {
          title: "Questions",
          text: "Texte",
          applicationId: APP,
        }),
      ).toMatchObject({ applicationId: APP });
      expect(
        validate(TaliWriteToolName.CREATE_NOTE, {
          title: "Questions",
          text: "Texte",
          applicationId: "nope",
        }),
      ).toBeNull();
      expect(
        validate(TaliWriteToolName.CREATE_NOTE, { title: "", text: "Texte" }),
      ).toBeNull();
      expect(
        validate(TaliWriteToolName.CREATE_NOTE, {
          title: "T",
          text: "a".repeat(8001),
        }),
      ).toBeNull();
    });

    it("appends a text to a note", () => {
      expect(
        validate(TaliWriteToolName.APPEND_TO_NOTE, {
          noteId: NOTE,
          text: " Encore ",
        }),
      ).toEqual({
        type: TaliActionType.NOTE_APPEND,
        noteId: NOTE,
        text: "Encore",
      });
      expect(
        validate(TaliWriteToolName.APPEND_TO_NOTE, { noteId: NOTE, text: " " }),
      ).toBeNull();
    });

    it("proposes an event with a start, a length and a place", () => {
      expect(
        validate(TaliWriteToolName.ADD_AGENDA_EVENT, {
          title: "Entretien Qonto",
          start: "2027-01-12 14:00",
          durationMinutes: "45",
          location: "Paris",
        }),
      ).toEqual({
        type: TaliActionType.AGENDA_CREATE_EVENT,
        title: "Entretien Qonto",
        start: {
          year: 2027,
          month: 1,
          day: 12,
          hour: 14,
          minute: 0,
          hasTime: true,
        },
        durationMinutes: 45,
        location: "Paris",
      });
      expect(
        validate(TaliWriteToolName.ADD_AGENDA_EVENT, {
          title: "Entretien",
          start: "2027-01-12",
          durationMinutes: null,
        }),
      ).toMatchObject({ start: { hasTime: false } });
    });

    it("refuses an event with a bad start, length or place", () => {
      const base = { title: "Entretien", start: "2027-01-12 14:00" };
      expect(
        validate(TaliWriteToolName.ADD_AGENDA_EVENT, {
          ...base,
          start: "12/01/2027",
        }),
      ).toBeNull();
      expect(
        validate(TaliWriteToolName.ADD_AGENDA_EVENT, {
          ...base,
          start: "2027-01-12 24:00",
        }),
      ).toBeNull();
      expect(
        validate(TaliWriteToolName.ADD_AGENDA_EVENT, {
          ...base,
          durationMinutes: 2,
        }),
      ).toBeNull();
      expect(
        validate(TaliWriteToolName.ADD_AGENDA_EVENT, {
          ...base,
          durationMinutes: 1441,
        }),
      ).toBeNull();
      expect(
        validate(TaliWriteToolName.ADD_AGENDA_EVENT, {
          ...base,
          location: 7,
        }),
      ).toBeNull();
    });

    it("proposes to move an event, keeping its length unless told", () => {
      expect(
        validate(TaliWriteToolName.MOVE_AGENDA_EVENT, {
          eventId: EVENT,
          start: "2027-01-13 09:30",
        }),
      ).toEqual({
        type: TaliActionType.AGENDA_MOVE_EVENT,
        eventId: EVENT,
        start: {
          year: 2027,
          month: 1,
          day: 13,
          hour: 9,
          minute: 30,
          hasTime: true,
        },
      });
      expect(
        validate(TaliWriteToolName.MOVE_AGENDA_EVENT, {
          eventId: EVENT,
          start: "2027-01-13 09:30",
          durationMinutes: 30,
        }),
      ).toMatchObject({ durationMinutes: 30 });
      expect(
        validate(TaliWriteToolName.MOVE_AGENDA_EVENT, {
          eventId: "x",
          start: "2027-01-13 09:30",
        }),
      ).toBeNull();
    });

    it("refuses an unknown tool", () => {
      expect(validate("drop_table" as TaliWriteToolName, {})).toBeNull();
    });
  });

  describe("taliTextToNoteHtml", () => {
    it("escapes every character, so the model cannot write markup", () => {
      expect(taliTextToNoteHtml('<script>alert("x")</script> & co')).toBe(
        "<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; co</p>",
      );
    });

    it("makes paragraphs, line breaks and lists", () => {
      expect(
        taliTextToNoteHtml(
          "Avant l'entretien\nrelire l'offre\n\n- Pourquoi Go ?\n* L'équipe ?\n\n\n",
        ),
      ).toBe(
        "<p>Avant l'entretien<br>relire l'offre</p>" +
          "<ul><li><p>Pourquoi Go ?</p></li><li><p>L'équipe ?</p></li></ul>",
      );
    });
  });
});
