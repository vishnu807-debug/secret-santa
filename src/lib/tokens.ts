import { createHash, randomBytes } from "node:crypto";

/** A long random token (256 bits) that is safe to put in a URL or cookie. */
export function newToken() {
  return randomBytes(32).toString("base64url");
}

/** We store only the SHA-256 hash of tokens, so a leaked database can't be used to log in. */
export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
