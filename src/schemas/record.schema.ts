import { z } from "zod";
import { RecordType } from "@prisma/client";

/**
 * Schema for POST /api/records request body.
 * Validates financial record creation data.
 */
/**
 * Amounts are stored as DECIMAL(12, 2): at most 10 digits before the point
 * and 2 after. Anything else would fail in the database with a 500.
 */
const MAX_AMOUNT = 9_999_999_999.99;
const hasAtMostTwoDecimals = (value: number) =>
  Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;

const amountSchema = z
  .number({ required_error: "Amount is required", invalid_type_error: "Amount must be a number" })
  .positive("Amount must be a positive number")
  .max(MAX_AMOUNT, "Amount must not exceed 9,999,999,999.99")
  .refine(hasAtMostTwoDecimals, "Amount must have at most 2 decimal places");

export const createRecordSchema = z.object({
  amount: amountSchema,
  type: z.nativeEnum(RecordType, {
    required_error: "Type is required",
    invalid_type_error: "Type must be INCOME or EXPENSE",
  }),
  category: z
    .string({ required_error: "Category is required" })
    .min(1, "Category cannot be empty")
    .max(50, "Category must not exceed 50 characters")
    .trim(),
  date: z
    .string({ required_error: "Date is required" })
    .datetime("Date must be a valid ISO 8601 datetime string"),
  notes: z
    .string()
    .max(500, "Notes must not exceed 500 characters")
    .trim()
    .default(""),
});

/**
 * Schema for PATCH /api/records/:id request body.
 * All fields are optional to allow partial updates.
 */
export const updateRecordSchema = z.object({
  amount: amountSchema.optional(),
  type: z
    .nativeEnum(RecordType, {
      invalid_type_error: "Type must be INCOME or EXPENSE",
    })
    .optional(),
  category: z
    .string()
    .min(1, "Category cannot be empty")
    .max(50, "Category must not exceed 50 characters")
    .trim()
    .optional(),
  date: z
    .string()
    .datetime("Date must be a valid ISO 8601 datetime string")
    .optional(),
  notes: z
    .string()
    .max(500, "Notes must not exceed 500 characters")
    .trim()
    .optional(),
});

export type CreateRecordInput = z.infer<typeof createRecordSchema>;
export type UpdateRecordInput = z.infer<typeof updateRecordSchema>;

/**
 * Schema for GET /api/records query parameters.
 * Rejects unparseable dates and unknown types with 400 instead of letting
 * an Invalid Date reach Prisma and surface as a 500.
 */
const isoDate = (label: string) =>
  z
    .string()
    .refine((value) => !Number.isNaN(Date.parse(value)), `${label} must be a valid date`)
    .transform((value) => new Date(value));

export const recordQuerySchema = z
  .object({
    startDate: isoDate("startDate").optional(),
    endDate: isoDate("endDate").optional(),
    category: z.string().trim().min(1).max(50).optional(),
    type: z
      .nativeEnum(RecordType, { invalid_type_error: "type must be INCOME or EXPENSE" })
      .optional(),
  })
  .refine(
    (query) => !query.startDate || !query.endDate || query.startDate <= query.endDate,
    { message: "startDate must be on or before endDate", path: ["startDate"] }
  );

export type RecordQuery = z.infer<typeof recordQuerySchema>;
