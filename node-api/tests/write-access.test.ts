import { afterEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";

const app = () => createApp({ NSW: [{ postcode: "2000", name: ["Sydney"] }] });
const record = [{ postcode: "2999", name: ["Injected"] }];
const saved = { ...process.env };

afterEach(() => {
  process.env = { ...saved };
});

describe("POST /postcodes write access", () => {
  it("allows writes in local development without a key", async () => {
    delete process.env.VERCEL;
    delete process.env.SUBURBIA_WRITE_KEY;
    expect((await request(app()).post("/postcodes").send(record)).status).toBe(200);
  });

  it("disables writes on Vercel when no key is configured", async () => {
    process.env.VERCEL = "1";
    delete process.env.SUBURBIA_WRITE_KEY;
    const server = app();
    expect((await request(server).post("/postcodes").send(record)).status).toBe(403);
    expect((await request(server).get("/NSW")).body).toHaveLength(1);
  });

  it("requires the configured key", async () => {
    process.env.VERCEL = "1";
    process.env.SUBURBIA_WRITE_KEY = "a-long-random-write-key";
    const server = app();
    expect((await request(server).post("/postcodes").send(record)).status).toBe(401);
    expect(
      (await request(server).post("/postcodes").set("X-Write-Key", "wrong").send(record)).status,
    ).toBe(401);
    expect(
      (
        await request(server)
          .post("/postcodes")
          .set("X-Write-Key", "a-long-random-write-key")
          .send(record)
      ).status,
    ).toBe(200);
  });

  it("rejects oversized submissions", async () => {
    delete process.env.VERCEL;
    delete process.env.SUBURBIA_WRITE_KEY;
    const many = Array.from({ length: 501 }, (_, i) => ({
      postcode: String(1000 + i),
      name: ["x"],
    }));
    expect((await request(app()).post("/postcodes").send(many)).status).toBe(400);
    const longName = [{ postcode: "2000", name: ["x".repeat(101)] }];
    expect((await request(app()).post("/postcodes").send(longName)).status).toBe(400);
  });
});
