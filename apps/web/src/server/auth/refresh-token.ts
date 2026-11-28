/** Refresh tokens are opaque provider values, so validate bounds rather than a guessed format or minimum entropy length. */
export function isBoundedRefreshToken(value: unknown): value is string {
  return typeof value === "string" && value.length >= 1 && value.length <= 4096;
}
