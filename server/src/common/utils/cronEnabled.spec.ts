import { isCronEnabled } from "./cronEnabled";

describe("isCronEnabled", () => {
  const ENV_VAR = "TEST_CRON_ENABLED";
  const origRailway = process.env.RAILWAY_ENVIRONMENT_NAME;

  beforeEach(() => {
    delete process.env[ENV_VAR];
    delete process.env.RAILWAY_ENVIRONMENT_NAME;
  });

  afterEach(() => {
    delete process.env[ENV_VAR];
    if (origRailway === undefined) delete process.env.RAILWAY_ENVIRONMENT_NAME;
    else process.env.RAILWAY_ENVIRONMENT_NAME = origRailway;
  });

  it("is on by default", () => {
    expect(isCronEnabled(ENV_VAR)).toBe(true);
  });

  it("stays on in a named Railway environment", () => {
    process.env.RAILWAY_ENVIRONMENT_NAME = "staging";
    expect(isCronEnabled(ENV_VAR)).toBe(true);
    process.env.RAILWAY_ENVIRONMENT_NAME = "production";
    expect(isCronEnabled(ENV_VAR)).toBe(true);
  });

  it("is off in a Railway PR preview", () => {
    process.env.RAILWAY_ENVIRONMENT_NAME = "TalkUp.AI-pr-196";
    expect(isCronEnabled(ENV_VAR)).toBe(false);
  });

  it("lets the env var win either way, ignoring case and spaces", () => {
    process.env.RAILWAY_ENVIRONMENT_NAME = "TalkUp.AI-pr-196";
    process.env[ENV_VAR] = " TRUE ";
    expect(isCronEnabled(ENV_VAR)).toBe(true);

    process.env.RAILWAY_ENVIRONMENT_NAME = "staging";
    process.env[ENV_VAR] = "false";
    expect(isCronEnabled(ENV_VAR)).toBe(false);
  });

  it("ignores a value that is neither true nor false", () => {
    process.env[ENV_VAR] = "yes";
    expect(isCronEnabled(ENV_VAR)).toBe(true);
  });

  it("reads only the env var it is given", () => {
    process.env.OTHER_CRON_ENABLED = "false";
    expect(isCronEnabled(ENV_VAR)).toBe(true);
    delete process.env.OTHER_CRON_ENABLED;
  });
});
