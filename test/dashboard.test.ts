import { describe, it, expect } from "vitest";
import { getTrends } from "../src/services/dashboard.service";
import { prismaMock } from "./helpers";

describe("getTrends", () => {
  it("buckets by UTC month whatever the server time zone", async () => {
    const original = process.env.TZ;
    process.env.TZ = "Asia/Kolkata"; // UTC+05:30 would push 20:00Z on Mar 31 into April
    try {
      prismaMock.financeRecord.findMany.mockResolvedValue([
        { amount: 100, type: "INCOME", date: new Date("2026-03-31T20:00:00.000Z") },
        { amount: 40.1, type: "EXPENSE", date: new Date("2026-03-15T10:00:00.000Z") },
        { amount: 25, type: "EXPENSE", date: new Date("2026-04-01T00:30:00.000Z") },
      ]);
      const trends = await getTrends();
      expect(trends).toEqual([
        { month: "2026-03", income: 100, expense: 40.1, net: 59.9 },
        { month: "2026-04", income: 0, expense: 25, net: -25 },
      ]);
    } finally {
      process.env.TZ = original;
    }
  });
});
