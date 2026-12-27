/** Crockford base32, as used by ULIDs (and by the server's storage/ids.py). */
const ENCODING = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** A new ULID: 48-bit millisecond time + 80 random bits, 26 characters, sortable by time. */
export function newId(now = Date.now(), random = crypto.getRandomValues(new Uint8Array(10))): string {
  let time = "";
  for (let t = now, i = 0; i < 10; i++, t = Math.floor(t / 32)) time = ENCODING[t % 32] + time;
  let out = "";
  let value = 0;
  let bits = 0;
  for (const byte of random) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += ENCODING[(value >>> bits) & 31];
    }
    value &= (1 << bits) - 1;
  }
  return time + out;
}

/** Current time as the schemas' `timestamp` (ISO 8601, UTC). */
export function nowTimestamp(): string {
  return new Date().toISOString();
}
