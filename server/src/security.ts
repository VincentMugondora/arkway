import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";

const BCRYPT_COST = 12;

/** A random URL-safe token. Give this to the user; store only its hash. */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

/** SHA-256 hash of a token, which is what the database stores. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/**
 * Used when no account matches a sign-in email, so a failed sign-in takes about
 * as long as a real password check and does not reveal which emails exist.
 */
export const DUMMY_PASSWORD_HASH = bcrypt.hashSync("arcway-dummy-password", BCRYPT_COST);
