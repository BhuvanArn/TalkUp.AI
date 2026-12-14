import {
  estimateTokens,
  isTaliCronEnabled,
  loadTaliDailyTokenBudget,
  TALI_LOCK_TTL_SEC,
  TALI_STREAM_TIMEOUT_MS,
  TALI_STREAMING_ORPHAN_MS,
} from "./tali.config";

describe("the durations of a stream", () => {
  it("cuts a reply before its lock expires", () => {
    expect(TALI_STREAM_TIMEOUT_MS).toBe(90_000);
    expect(TALI_LOCK_TTL_SEC).toBe(120);
    expect(TALI_LOCK_TTL_SEC * 1000).toBeGreaterThan(TALI_STREAM_TIMEOUT_MS);
  });

  it("never sweeps a reply as orphaned while its lock is held", () => {
    expect(TALI_STREAMING_ORPHAN_MS).toBeGreaterThanOrEqual(
      TALI_LOCK_TTL_SEC * 1000,
    );
  });
});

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

describe("loadTaliDailyTokenBudget", () => {
  const orig = process.env.TALI_DAILY_TOKEN_BUDGET;

  afterEach(() => {
    if (orig === undefined) delete process.env.TALI_DAILY_TOKEN_BUDGET;
    else process.env.TALI_DAILY_TOKEN_BUDGET = orig;
  });

  it("defaults to 200 000 tokens", () => {
    delete process.env.TALI_DAILY_TOKEN_BUDGET;
    expect(loadTaliDailyTokenBudget()).toBe(200_000);
  });

  it("follows TALI_DAILY_TOKEN_BUDGET", () => {
    process.env.TALI_DAILY_TOKEN_BUDGET = "50000.9";
    expect(loadTaliDailyTokenBudget()).toBe(50_000);
  });

  it.each(["abc", "0", "-10", ""])("ignores the value %p", (value) => {
    process.env.TALI_DAILY_TOKEN_BUDGET = value;
    expect(loadTaliDailyTokenBudget()).toBe(200_000);
  });
});

describe("estimateTokens", () => {
  it("counts about four characters per token, rounded up", () => {
    expect(estimateTokens(0)).toBe(0);
    expect(estimateTokens(1)).toBe(1);
    expect(estimateTokens(8)).toBe(2);
    expect(estimateTokens(9)).toBe(3);
  });
});
