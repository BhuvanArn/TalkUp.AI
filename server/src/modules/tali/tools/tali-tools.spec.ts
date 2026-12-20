import {
  isTaliToolName,
  parseToolArguments,
  TALI_TOOL_LABEL_KEYS,
  TALI_TOOLS,
  TaliToolName,
  validateToolArgs,
} from "./tali-tools";

const APP = "019AC5A6-ADA7-7A96-9A38-0000000000A1";
const app = APP.toLowerCase();

describe("Tali tools", () => {
  it("offers every tool once, as a function with an object schema and a label", () => {
    const names = TALI_TOOLS.map((tool) => tool.function.name);

    expect(names.sort()).toEqual(Object.values(TaliToolName).sort());
    for (const tool of TALI_TOOLS) {
      expect(tool.type).toBe("function");
      expect(tool.function.description.length).toBeGreaterThan(10);
      expect(tool.function.parameters).toMatchObject({ type: "object" });
      expect(TALI_TOOL_LABEL_KEYS[tool.function.name as TaliToolName]).toMatch(
        /^tali\.tool\./,
      );
    }
  });

  it("leaves formats, enums and bounds to the server, so Groq never refuses a call", () => {
    for (const tool of TALI_TOOLS) {
      const { parameters } = tool.function;
      expect(parameters).not.toHaveProperty("additionalProperties");
      const properties = (parameters.properties ?? {}) as Record<
        string,
        Record<string, unknown>
      >;
      for (const property of Object.values(properties)) {
        // Every argument is optional for Groq, and `null` means "not given".
        expect(property.type).toEqual(expect.arrayContaining(["null"]));
        for (const key of ["format", "enum", "minimum", "maximum"]) {
          expect(property).not.toHaveProperty(key);
        }
      }
    }
  });

  it("names the statuses and the unfiltered search in list_applications", () => {
    const list = TALI_TOOLS.find(
      (tool) => tool.function.name === TaliToolName.LIST_APPLICATIONS,
    )!;
    const status = (
      list.function.parameters.properties as Record<
        string,
        { description: string }
      >
    ).status;

    expect(status.description).toContain("sent, interview, accepted, rejected");
    expect(list.function.description).toMatch(/without a status/);
  });

  it("knows its tools by name, and nothing else", () => {
    expect(isTaliToolName("get_note")).toBe(true);
    expect(isTaliToolName("delete_account")).toBe(false);
  });

  describe("parseToolArguments", () => {
    it.each([
      ["no arguments", undefined, {}],
      ["empty arguments", "  ", {}],
      ["an object", '{"noteId":"x"}', { noteId: "x" }],
      ["broken JSON", '{"noteId":', null],
      ["an array", "[1]", null],
      ["a string", '"x"', null],
      ["null", "null", null],
    ])("reads %s", (_label, raw, expected) => {
      expect(parseToolArguments(raw)).toEqual(expected);
    });
  });

  describe("validateToolArgs", () => {
    it.each([
      [TaliToolName.LIST_APPLICATIONS, {}, {}],
      [
        TaliToolName.LIST_APPLICATIONS,
        { status: "interview" },
        { status: "interview" },
      ],
      [TaliToolName.LIST_APPLICATIONS, { status: null }, {}],
      [TaliToolName.LIST_APPLICATIONS, { status: " " }, {}],
      [
        TaliToolName.GET_SIMULATION_DEBRIEF,
        { applicationId: APP, interviewId: "" },
        { applicationId: app },
      ],
      [TaliToolName.LIST_APPLICATIONS, { status: "hired" }, null],
      [
        TaliToolName.GET_APPLICATION,
        { applicationId: APP },
        { applicationId: app },
      ],
      [TaliToolName.GET_APPLICATION, {}, null],
      [TaliToolName.GET_APPLICATION, { applicationId: "42" }, null],
      [TaliToolName.GET_APPLICATION, { applicationId: 42 }, null],
      // Fields a tool does not take are ignored.
      [TaliToolName.GET_PROFILE_CV, { userId: "someone-else" }, {}],
      [TaliToolName.LIST_NOTES, {}, {}],
      [TaliToolName.LIST_NOTES, { applicationId: APP }, { applicationId: app }],
      [TaliToolName.LIST_NOTES, { applicationId: "../" }, null],
      [TaliToolName.GET_NOTE, { noteId: APP }, { noteId: app }],
      [TaliToolName.GET_NOTE, { applicationId: APP }, null],
      [TaliToolName.LIST_AGENDA, {}, {}],
      [TaliToolName.LIST_AGENDA, { days: 7 }, { days: 7 }],
      [TaliToolName.LIST_AGENDA, { days: "14" }, { days: 14 }],
      [TaliToolName.LIST_AGENDA, { days: 60 }, { days: 60 }],
      [TaliToolName.LIST_AGENDA, { days: 0 }, null],
      [TaliToolName.LIST_AGENDA, { days: 61 }, null],
      [TaliToolName.LIST_AGENDA, { days: 2.5 }, null],
      [TaliToolName.LIST_AGENDA, { days: "soon" }, null],
      [
        TaliToolName.GET_SIMULATION_DEBRIEF,
        { applicationId: APP },
        { applicationId: app },
      ],
      [
        TaliToolName.GET_SIMULATION_DEBRIEF,
        { interviewId: APP },
        { interviewId: app },
      ],
      [TaliToolName.GET_SIMULATION_DEBRIEF, {}, null],
      [
        TaliToolName.GET_SIMULATION_DEBRIEF,
        { applicationId: APP, interviewId: APP },
        null,
      ],
      [TaliToolName.GET_SIMULATION_DEBRIEF, { interviewId: "x" }, null],
    ])("%s with %j gives %j", (name, raw, expected) => {
      expect(validateToolArgs(name, raw)).toEqual(expected);
    });

    it("refuses a tool it does not know", () => {
      expect(validateToolArgs("drop_tables" as TaliToolName, {})).toBeNull();
    });
  });
});
