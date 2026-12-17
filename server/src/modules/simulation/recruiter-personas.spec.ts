import {
  resolvePersona,
  VOICE_FEMALE,
  VOICE_MALE,
  VOICE_MARC,
} from "./recruiter-personas";

describe("recruiter persona voices", () => {
  it("assigns Marc the CC0 javert catalog voice", () => {
    expect(VOICE_FEMALE).toBe("estelle");
    expect(VOICE_MALE).toBe("charles");
    expect(VOICE_MARC).toBe("javert");
    expect(resolvePersona("sophie-martin").voiceId).toBe("estelle");
    expect(resolvePersona("louis-moreau").voiceId).toBe("charles");
    expect(resolvePersona("marc-bernard").voiceId).toBe("javert");
  });
});
