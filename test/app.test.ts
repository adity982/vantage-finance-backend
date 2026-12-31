import { describe, it, expect } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import app from "../src/app";
import { signToken } from "../src/utils/jwt";
import { prismaMock, seedUsers, users } from "./helpers";

const tokenFor = (u: { id: string; email: string; role: string }) =>
  signToken({ userId: u.id, email: u.email, role: u.role as never });

describe("health and fallbacks", () => {
  it("reports healthy", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("healthy");
  });

  it("returns a JSON 404 for unknown routes", async () => {
    const res = await request(app).get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Route not found", code: 404 });
  });

  it("answers malformed JSON with 400, not 500", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send('{"email": "a@b.com",');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe(400);
  });
});

describe("authentication", () => {
  it("rejects a missing Authorization header", async () => {
    const res = await request(app).get("/api/records");
    expect(res.status).toBe(401);
  });

  it("rejects a token signed with another secret", async () => {
    const forged = jwt.sign({ userId: users.admin.id, email: users.admin.email, role: "ADMIN" }, "fallback-secret");
    const res = await request(app).get("/api/records").set("Authorization", `Bearer ${forged}`);
    expect(res.status).toBe(401);
  });

  it("rejects an unsigned (alg: none) token", async () => {
    const unsigned = jwt.sign({ userId: users.admin.id, role: "ADMIN" }, "", { algorithm: "none" });
    const res = await request(app).get("/api/records").set("Authorization", `Bearer ${unsigned}`);
    expect(res.status).toBe(401);
  });

  it("rejects a valid token once the account is deactivated", async () => {
    seedUsers({ ...users.admin, status: "INACTIVE" });
    const res = await request(app).get("/api/records").set("Authorization", `Bearer ${tokenFor(users.admin)}`);
    expect(res.status).toBe(401);
  });

  it("rejects a valid token for a deleted user", async () => {
    seedUsers();
    const res = await request(app).get("/api/records").set("Authorization", `Bearer ${tokenFor(users.admin)}`);
    expect(res.status).toBe(401);
  });

  it("uses the current role, not the role baked into the token", async () => {
    // Token says ADMIN, but the account has since been downgraded to VIEWER.
    seedUsers({ ...users.admin, role: "VIEWER" });
    const res = await request(app)
      .post("/api/records")
      .set("Authorization", `Bearer ${tokenFor(users.admin)}`)
      .send({ amount: 10, type: "INCOME", category: "Salary", date: "2026-03-01T00:00:00.000Z" });
    expect(res.status).toBe(403);
    expect(prismaMock.financeRecord.create).not.toHaveBeenCalled();
  });
});

describe("role-based access", () => {
  it("lets a viewer read records", async () => {
    seedUsers(users.viewer);
    prismaMock.financeRecord.findMany.mockResolvedValue([]);
    const res = await request(app).get("/api/records").set("Authorization", `Bearer ${tokenFor(users.viewer)}`);
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(0);
  });

  it("keeps viewers out of the dashboard", async () => {
    seedUsers(users.viewer);
    const res = await request(app).get("/api/dashboard/summary").set("Authorization", `Bearer ${tokenFor(users.viewer)}`);
    expect(res.status).toBe(403);
  });

  it("lets analysts read the dashboard", async () => {
    seedUsers(users.analyst);
    prismaMock.financeRecord.aggregate
      .mockResolvedValueOnce({ _sum: { amount: 1500 } })
      .mockResolvedValueOnce({ _sum: { amount: 400.5 } });
    const res = await request(app).get("/api/dashboard/summary").set("Authorization", `Bearer ${tokenFor(users.analyst)}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ totalIncome: 1500, totalExpense: 400.5, netBalance: 1099.5 });
  });

  it("keeps analysts from creating records", async () => {
    seedUsers(users.analyst);
    const res = await request(app)
      .post("/api/records")
      .set("Authorization", `Bearer ${tokenFor(users.analyst)}`)
      .send({ amount: 10, type: "INCOME", category: "Salary", date: "2026-03-01T00:00:00.000Z" });
    expect(res.status).toBe(403);
  });
});

describe("record validation", () => {
  const asAdmin = () => {
    seedUsers(users.admin);
    return `Bearer ${tokenFor(users.admin)}`;
  };

  it("rejects an unparseable date filter with 400", async () => {
    const res = await request(app).get("/api/records?startDate=not-a-date").set("Authorization", asAdmin());
    expect(res.status).toBe(400);
    expect(prismaMock.financeRecord.findMany).not.toHaveBeenCalled();
  });

  it("rejects a reversed date range", async () => {
    const res = await request(app)
      .get("/api/records?startDate=2026-05-01&endDate=2026-04-01")
      .set("Authorization", asAdmin());
    expect(res.status).toBe(400);
  });

  it("rejects an unknown type filter instead of silently ignoring it", async () => {
    const res = await request(app).get("/api/records?type=REFUND").set("Authorization", asAdmin());
    expect(res.status).toBe(400);
  });

  it("passes valid filters through to the query", async () => {
    prismaMock.financeRecord.findMany.mockResolvedValue([]);
    const res = await request(app)
      .get("/api/records?startDate=2026-04-01&endDate=2026-04-30&type=EXPENSE&category=Rent")
      .set("Authorization", asAdmin());
    expect(res.status).toBe(200);
    const where = prismaMock.financeRecord.findMany.mock.calls[0][0].where;
    expect(where.type).toBe("EXPENSE");
    expect(where.category).toEqual({ equals: "Rent", mode: "insensitive" });
    expect(where.date.gte).toEqual(new Date("2026-04-01"));
    expect(where.date.lte).toEqual(new Date("2026-04-30"));
  });

  it.each([
    [{ amount: -5 }, "negative"],
    [{ amount: 10.005 }, "three decimals"],
    [{ amount: 10_000_000_000 }, "too large for DECIMAL(12,2)"],
    [{ date: "yesterday" }, "non-ISO date"],
  ])("rejects a record with %o (%s) with 422", async (override) => {
    const res = await request(app)
      .post("/api/records")
      .set("Authorization", asAdmin())
      .send({ amount: 10, type: "INCOME", category: "Salary", date: "2026-03-01T00:00:00.000Z", ...override });
    expect(res.status).toBe(422);
    expect(prismaMock.financeRecord.create).not.toHaveBeenCalled();
  });

  it("creates a valid record as the authenticated admin", async () => {
    prismaMock.financeRecord.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: "r1", ...data }));
    const res = await request(app)
      .post("/api/records")
      .set("Authorization", asAdmin())
      .send({ amount: 1234.5, type: "INCOME", category: "Salary", date: "2026-03-01T00:00:00.000Z" });
    expect(res.status).toBe(201);
    expect(prismaMock.financeRecord.create.mock.calls[0][0].data.createdById).toBe(users.admin.id);
  });

  it("maps a record deleted mid-request to 404", async () => {
    const { Prisma } = await import("@prisma/client");
    prismaMock.financeRecord.findUnique.mockResolvedValue({ id: "r1" });
    prismaMock.financeRecord.delete.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("gone", { code: "P2025", clientVersion: "test" })
    );
    const res = await request(app).delete("/api/records/r1").set("Authorization", asAdmin());
    expect(res.status).toBe(404);
  });
});

describe("user creation", () => {
  it("maps a duplicate email race to 409", async () => {
    const { Prisma } = await import("@prisma/client");
    seedUsers(users.admin);
    prismaMock.user.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002", clientVersion: "test" })
    );
    const res = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${tokenFor(users.admin)}`)
      .send({ email: "new@vantage.test", password: "secret123", name: "New", role: "VIEWER" });
    expect(res.status).toBe(409);
  });

  it("accepts an email with surrounding spaces and stores it lowercased", async () => {
    seedUsers(users.admin);
    prismaMock.user.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ id: "u2", ...data }));
    const res = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${tokenFor(users.admin)}`)
      .send({ email: "  New.User@Vantage.Test ", password: "secret123", name: "New", role: "VIEWER" });
    expect(res.status).toBe(201);
    expect(prismaMock.user.create.mock.calls[0][0].data.email).toBe("new.user@vantage.test");
  });
});
