import { vi, beforeEach } from "vitest";
import { prismaMock } from "./helpers";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret";

vi.mock("../src/utils/prisma", () => ({ prisma: prismaMock }));

beforeEach(() => {
  vi.clearAllMocks();
});
