import { Controller, Get, INestApplication, Post } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import * as request from "supertest";

import { configureCors } from "./cors";

@Controller("probe")
class ProbeController {
  static posts = 0;

  @Get()
  get() {
    return { ok: true };
  }

  @Post()
  post() {
    ProbeController.posts += 1;
    return { ok: true };
  }
}

const STAGING =
  "https://talk-up-ai-dev-git-staging-talkups-projects-b87b95a0.vercel.app";
const EVIL = "https://evil.example.com";

describe("configureCors", () => {
  let app: INestApplication;

  const start = async (env: NodeJS.ProcessEnv) => {
    const module = await Test.createTestingModule({
      controllers: [ProbeController],
    }).compile();
    app = module.createNestApplication();
    configureCors(app, env);
    await app.init();
    return request(app.getHttpServer());
  };

  beforeEach(() => {
    ProbeController.posts = 0;
  });

  afterEach(async () => {
    await app.close();
  });

  it("answers a refused preflight without a 500 and without CORS headers", async () => {
    const res = await (await start({}))
      .options("/probe")
      .set("Origin", EVIL)
      .set("Access-Control-Request-Method", "POST");

    expect(res.status).toBeLessThan(500);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    expect(res.headers["access-control-allow-credentials"]).toBeUndefined();
    expect(res.headers.vary).toMatch(/Origin/);
  });

  it("answers a malformed origin without a 500", async () => {
    const res = await (await start({})).get("/probe").set("Origin", "null");

    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("refuses an unsafe request from a refused origin before the handler", async () => {
    const res = await (await start({})).post("/probe").set("Origin", EVIL);

    expect(res.status).toBe(403);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    expect(ProbeController.posts).toBe(0);
  });

  it("lets a GET from a refused origin through, without CORS headers", async () => {
    const res = await (await start({})).get("/probe").set("Origin", EVIL);

    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    expect(res.headers.vary).toMatch(/Origin/);
  });

  it("allows a team Vercel preview when opted in, with credentials", async () => {
    const http = await start({ CORS_ALLOW_VERCEL_PREVIEWS: "true" });

    const preflight = await http
      .options("/probe")
      .set("Origin", STAGING)
      .set("Access-Control-Request-Method", "POST");
    expect(preflight.status).toBe(204);
    expect(preflight.headers["access-control-allow-origin"]).toBe(STAGING);
    expect(preflight.headers["access-control-allow-credentials"]).toBe("true");

    const post = await http.post("/probe").set("Origin", STAGING);
    expect(post.status).toBe(201);
    expect(post.headers["access-control-allow-origin"]).toBe(STAGING);
    expect(ProbeController.posts).toBe(1);
  });

  it("refuses a team Vercel preview when not opted in", async () => {
    const res = await (await start({})).post("/probe").set("Origin", STAGING);

    expect(res.status).toBe(403);
    expect(ProbeController.posts).toBe(0);
  });

  it("lets requests without an Origin header through", async () => {
    const res = await (await start({})).post("/probe");

    expect(res.status).toBe(201);
    expect(ProbeController.posts).toBe(1);
  });

  it("uses the CORS_METHODS and header overrides", async () => {
    const res = await (
      await start({
        CORS_ORIGIN: EVIL,
        CORS_METHODS: "GET,POST",
        CORS_ALLOWED_HEADERS: "Content-Type",
        CORS_EXPOSED_HEADERS: "X-Total",
      })
    )
      .options("/probe")
      .set("Origin", EVIL)
      .set("Access-Control-Request-Method", "POST");

    expect(res.headers["access-control-allow-origin"]).toBe(EVIL);
    expect(res.headers["access-control-allow-methods"]).toBe("GET,POST");
    expect(res.headers["access-control-allow-headers"]).toBe("Content-Type");
  });
});
