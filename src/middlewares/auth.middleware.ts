import { Request, Response, NextFunction } from "express";
import { Status } from "@prisma/client";
import { verifyToken } from "../utils/jwt";
import { ApiError } from "../utils/apiError";
import { prisma } from "../utils/prisma";
import { AuthenticatedRequest } from "../types";

/**
 * Authentication middleware.
 * Extracts and verifies the JWT from the Authorization header, then loads the
 * user so that a deactivated account or a changed role takes effect at once
 * instead of when the token expires. The current role from the database is
 * attached to `req.user` for downstream RBAC checks.
 */
export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw ApiError.unauthorized("Missing or malformed authorization header");
    }

    const token = authHeader.slice("Bearer ".length).trim();

    if (!token) {
      throw ApiError.unauthorized("Token not provided");
    }

    const decoded = verifyToken(token);

    if (!decoded) {
      throw ApiError.unauthorized("Invalid or expired token");
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { id: true, email: true, role: true, status: true },
    });

    if (!user || user.status !== Status.ACTIVE) {
      throw ApiError.unauthorized("Account is inactive or no longer exists");
    }

    (req as AuthenticatedRequest).user = {
      userId: user.id,
      email: user.email,
      role: user.role,
    };
    next();
  } catch (error) {
    next(error);
  }
}
