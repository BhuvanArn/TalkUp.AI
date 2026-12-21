import { TaliActionStatus, TaliActionType } from "@entities/taliAction.entity";

import type { ActionDto } from "../dto/action.dto";

const quote = (value: unknown): string => `"${String(value ?? "")}"`;

/** What the action changes, in English, from its receipt's labels. */
const whatItDoes = (action: ActionDto): string => {
  const p = action.labelParams;
  switch (action.type) {
    case TaliActionType.APPLICATION_RENAME:
      return `rename the application ${quote(p.from)} to ${quote(p.to)}`;
    case TaliActionType.APPLICATION_SET_STATUS:
      return `change the status of the application ${quote(p.name)} from ${p.from} to ${p.to}`;
    case TaliActionType.APPLICATION_SET_INTERVIEW_DAY:
      return p.day
        ? `set the interview day of the application ${quote(p.name)} to ${p.day}`
        : `clear the interview day of the application ${quote(p.name)}`;
    case TaliActionType.NOTE_CREATE:
      return p.name
        ? `create the note ${quote(p.title)} on the application ${quote(p.name)}`
        : `create the note ${quote(p.title)}`;
    case TaliActionType.NOTE_APPEND:
      return `add text at the end of the note ${quote(p.title)}`;
    case TaliActionType.AGENDA_CREATE_EVENT:
      return `add the event ${quote(p.title)} to the agenda`;
    case TaliActionType.AGENDA_MOVE_EVENT:
      return `move the agenda event ${quote(p.title)}`;
  }
};

/**
 * What the model is told of a write it asked for: done, or waiting for the
 * user. It must never present a pending change as made.
 */
export const describeTaliAction = (action: ActionDto): string => {
  const what = whatItDoes(action);
  if (action.status === TaliActionStatus.PENDING) {
    return (
      `Not done yet: you proposed to ${what}. It waits for the user to press ` +
      "Confirm under your reply, within 24 hours. Tell them it needs their " +
      "confirmation; never say it is done."
    );
  }
  return (
    `Done: you asked to ${what}, and it is made. The user sees it under ` +
    "your reply and can undo it there for 24 hours."
  );
};
