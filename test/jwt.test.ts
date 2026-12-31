import { describe, it, expect, afterEach } from "vitest";
import { getJwtSecret, signToken, verifyToken } from "../src/utils/jwt";

const saved = { secret: process.env.JWT_SECRET, env: process.env.NODE_ENV };

afterEach(() => {
  process.env.JWT_SECRET = saved.secret;
  process.env.NODE_ENV = saved.env;
});

describe("JWT secret handling", () => {
  it("refuses to run in production without JWT_SECRET", () => {
    delete process.env.JWT_SECRET;
    process.env.NODE_ENV = "production";
    expect(() => getJwtSecret()).toThrow(/JWT_SECRET/);
  });

  it("round-trips a payload with the configured secret", () => {
    const token = signToken({ userId: "u1", email: "a@b.com", role: "ADMIN" as never });
    expect(verifyToken(token)).toMatchObject({ userId: "u1", role: "ADMIN" });
  });

  it("stops trusting tokens when the secret rotates", () => {
    const token = signToken({ userId: "u1", email: "a@b.com", role: "ADMIN" as never });
    process.env.JWT_SECRET = "rotated";
    expect(verifyToken(token)).toBeNull();
  });
});
