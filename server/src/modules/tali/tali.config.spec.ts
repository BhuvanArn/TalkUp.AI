import { isTaliCronEnabled } from "./tali.config";

describe("isTaliCronEnabled", () => {
  const origEnabled = process.env.TALI_CRON_ENABLED;
  const origRailway = process.env.RAILWAY_ENVIRONMENT_NAME;

  const restore = (name: string, value: string | undefined) => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  };

  beforeEach(() => {
    delete process.env.TALI_CRON_ENABLED;
    delete process.env.RAILWAY_ENVIRONMENT_NAME;
  });

  afterEach(() => {
    restore("TALI_CRON_ENABLED", origEnabled);
    restore("RAILWAY_ENVIRONMENT_NAME", origRailway);
  });

  it("is on by default", () => {
    expect(isTaliCronEnabled()).toBe(true);
  });

  it("is off in a Railway PR preview", () => {
    process.env.RAILWAY_ENVIRONMENT_NAME = "talkup-pr-244";
    expect(isTaliCronEnabled()).toBe(false);
  });

  it("stays on in a named Railway environment", () => {
    process.env.RAILWAY_ENVIRONMENT_NAME = "production";
    expect(isTaliCronEnabled()).toBe(true);
  });

  it("lets TALI_CRON_ENABLED win either way", () => {
    process.env.RAILWAY_ENVIRONMENT_NAME = "talkup-pr-244";
    process.env.TALI_CRON_ENABLED = " TRUE ";
    expect(isTaliCronEnabled()).toBe(true);

    process.env.RAILWAY_ENVIRONMENT_NAME = "production";
    process.env.TALI_CRON_ENABLED = "false";
    expect(isTaliCronEnabled()).toBe(false);
  });
});
