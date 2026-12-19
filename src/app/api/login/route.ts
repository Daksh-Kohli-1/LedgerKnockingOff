import { NextResponse } from "next/server";
import crypto from "crypto";
import { createSession, SESSION_COOKIE, SESSION_MAX_AGE } from "@/lib/auth";

export const runtime = "nodejs";

const same = (a: string, b: string) =>
  crypto.timingSafeEqual(crypto.createHash("sha256").update(a).digest(), crypto.createHash("sha256").update(b).digest());

export async function POST(req: Request) {
  const expected = process.env.APP_PASSWORD;
  if (!expected) return NextResponse.json({ error: "Server is not configured (APP_PASSWORD is missing)." }, { status: 500 });

  let pw = "";
  try {
    pw = String((await req.json()).password ?? "");
  } catch {}

  if (!same(pw, expected)) {
    await new Promise((r) => setTimeout(r, 1200)); // slows down guessing
    return NextResponse.json({ error: "Wrong password." }, { status: 401 });
  }

  let token: string;
  try {
    token = await createSession();
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  return res;
}
