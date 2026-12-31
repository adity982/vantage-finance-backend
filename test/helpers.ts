import { vi } from "vitest";

/**
 * In-memory stand-in for the Prisma client. Each test sets the return values
 * it needs; nothing here touches a real database.
 */
export const prismaMock = {
  user: {
    findUnique: vi.fn(),
    create: vi.fn(),
  },
  financeRecord: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    aggregate: vi.fn(),
    groupBy: vi.fn(),
  },
};

export const users = {
  admin: { id: "u-admin", email: "admin@vantage.test", role: "ADMIN", status: "ACTIVE" },
  analyst: { id: "u-analyst", email: "analyst@vantage.test", role: "ANALYST", status: "ACTIVE" },
  viewer: { id: "u-viewer", email: "viewer@vantage.test", role: "VIEWER", status: "ACTIVE" },
} as const;

/** Makes authenticate() find these users by id. */
export function seedUsers(...list: Array<{ id: string; email: string; role: string; status: string }>) {
  prismaMock.user.findUnique.mockImplementation(async ({ where }: { where: { id?: string; email?: string } }) => {
    return list.find((u) => (where.id ? u.id === where.id : u.email === where.email)) ?? null;
  });
}
