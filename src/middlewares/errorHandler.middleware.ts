import { Request, Response, NextFunction } from "express";
import { Prisma } from "@prisma/client";
import { ApiError } from "../utils/apiError";

type BodyParserError = Error & { type?: string; status?: number };

/**
 * Global error-handling middleware.
 * Catches all errors thrown in the request pipeline and returns
 * a standardized JSON response: { error: string, code: number }.
 *
 * Must be registered AFTER all route handlers in the Express app.
 */
export function errorHandler(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  const send = (code: number, error: string) => {
    res.status(code).json({ error, code });
  };

  if (err instanceof ApiError) {
    send(err.code, err.message);
    return;
  }

  // Errors from express.json()/urlencoded() are client errors, not crashes.
  const bodyError = err as BodyParserError;
  if (bodyError.type === "entity.parse.failed") {
    send(400, "Request body is not valid JSON");
    return;
  }
  if (bodyError.type === "entity.too.large") {
    send(413, "Request body is too large");
    return;
  }

  // Races between a check and a write surface as Prisma known errors.
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      send(409, "A resource with these unique fields already exists");
      return;
    }
    if (err.code === "P2025") {
      send(404, "Resource not found");
      return;
    }
  }

  if (process.env.NODE_ENV !== "production" && process.env.NODE_ENV !== "test") {
    console.error(`[Error] ${err.message}`);
    if (err.stack) {
      console.error(err.stack);
    }
  }

  // Unexpected errors — never leak internal details to the client
  send(500, "Internal server error");
}
