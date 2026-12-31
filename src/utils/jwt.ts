import jwt, { SignOptions } from "jsonwebtoken";
import { JwtPayload } from "../types";

const DEV_ONLY_SECRET = "vantage-dev-only-secret-change-me";
let warnedAboutDevSecret = false;

/**
 * Returns the signing secret.
 * Production refuses to run without JWT_SECRET, because a known fallback
 * would let anyone mint an ADMIN token. Other environments fall back to a
 * clearly labelled development secret and warn once.
 */
export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret && secret.trim().length > 0) {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET must be set when NODE_ENV=production");
  }
  if (!warnedAboutDevSecret && process.env.NODE_ENV !== "test") {
    console.warn("[auth] JWT_SECRET is not set; using a development-only secret.");
    warnedAboutDevSecret = true;
  }
  return DEV_ONLY_SECRET;
}

/**
 * Signs a JWT token containing the user's id, email, and role.
 * @param payload - User data to encode in the token
 * @returns Signed JWT string
 */
export function signToken(payload: JwtPayload): string {
  const options: SignOptions = {
    algorithm: "HS256",
    expiresIn: (process.env.JWT_EXPIRES_IN || "24h") as string & SignOptions["expiresIn"],
  };
  return jwt.sign({ ...payload }, getJwtSecret(), options);
}

/**
 * Verifies and decodes a JWT token.
 * Only HS256 is accepted, so a token cannot pick its own algorithm.
 * @param token - The JWT string to verify
 * @returns Decoded payload or null if invalid
 */
export function verifyToken(token: string): JwtPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ["HS256"] });
    if (typeof decoded !== "object" || decoded === null || typeof decoded.userId !== "string") {
      return null;
    }
    return decoded as JwtPayload;
  } catch {
    return null;
  }
}
