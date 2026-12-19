/**
 * Single-password login. No users, no sign-up.
 * The password itself is NOT in the code: it is read from the APP_PASSWORD setting (see /api/login).
 * A successful login sets a signed cookie (HMAC with SESSION_SECRET) that is valid for 7 days.
 * Uses Web Crypto only, so it runs both in middleware (Edge) and in API routes (Node).
 */
export const SESSION_COOKIE = "ko_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // seconds

const enc = new TextEncoder();

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET is missing or too short (use at least 16 characters).");
  return s;
}

async function hmac(data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function createSession(): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE;
  return `${exp}.${await hmac("v1." + exp)}`;
}

export async function verifySession(token?: string | null): Promise<boolean> {
  try {
    if (!token) return false;
    const [expS, sig] = token.split(".");
    const exp = Number(expS);
    if (!exp || !sig || exp < Date.now() / 1000) return false;
    return safeEqual(sig, await hmac("v1." + exp));
  } catch {
    return false;
  }
}

export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

/** Second line of defence inside every API route (the middleware is the first). */
export async function isAuthed(req: Request): Promise<boolean> {
  return verifySession(readCookie(req.headers.get("cookie"), SESSION_COOKIE));
}
