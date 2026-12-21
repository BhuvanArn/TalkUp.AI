import { TaliActionStatus, TaliActionType } from "@entities/taliAction.entity";

import { ActionDto } from "../dto/action.dto";
import { describeTaliAction } from "./tali-action-text";

const action = (
  type: TaliActionType,
  labelParams: ActionDto["labelParams"],
  status = TaliActionStatus.DONE,
): ActionDto => ({
  actionId: "a",
  messageId: "m",
  type,
  status,
  target: null,
  labelParams,
  createdAt: "2026-12-19T10:00:00.000Z",
  expiresAt: null,
});

describe("describeTaliAction", () => {
  it.each([
    [
      TaliActionType.APPLICATION_RENAME,
      { from: "Qonto", to: "Qonto · Backend Go" },
      'rename the application "Qonto" to "Qonto · Backend Go"',
    ],
    [
      TaliActionType.APPLICATION_SET_STATUS,
      { name: "Qonto", from: "sent", to: "interview" },
      'change the status of the application "Qonto" from sent to interview',
    ],
    [
      TaliActionType.APPLICATION_SET_INTERVIEW_DAY,
      { name: "Qonto", day: "2027-01-12" },
      'set the interview day of the application "Qonto" to 2027-01-12',
    ],
    [
      TaliActionType.APPLICATION_SET_INTERVIEW_DAY,
      { name: "Qonto", day: "" },
      'clear the interview day of the application "Qonto"',
    ],
    [
      TaliActionType.NOTE_CREATE,
      { title: "Questions", name: "Qonto" },
      'create the note "Questions" on the application "Qonto"',
    ],
    [
      TaliActionType.NOTE_CREATE,
      { title: "Questions" },
      'create the note "Questions"',
    ],
    [
      TaliActionType.NOTE_APPEND,
      { title: "Préparation" },
      'add text at the end of the note "Préparation"',
    ],
    [
      TaliActionType.AGENDA_CREATE_EVENT,
      { title: "Entretien" },
      'add the event "Entretien" to the agenda',
    ],
    [
      TaliActionType.AGENDA_MOVE_EVENT,
      { title: "Entretien" },
      'move the agenda event "Entretien"',
    ],
  ])("says what %s did", (type, params, what) => {
    expect(describeTaliAction(action(type, params))).toBe(
      `Done: you asked to ${what}, and it is made. The user sees it under ` +
        "your reply and can undo it there for 24 hours.",
    );
  });

  it("never lets a pending change pass for a made one", () => {
    const text = describeTaliAction(
      action(
        TaliActionType.AGENDA_CREATE_EVENT,
        { title: "Entretien" },
        TaliActionStatus.PENDING,
      ),
    );

    expect(text).toMatch(/^Not done yet: you proposed to add the event/);
    expect(text).toContain("never say it is done");
  });
});
