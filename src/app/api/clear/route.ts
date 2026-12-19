import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { clearAll } from "@/lib/store";
import { fail, unauthorized } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Wipes every saved carry-forward / batch. */
export async function POST(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  try {
    await clearAll();
    return NextResponse.json({ cleared: true });
  } catch (e) {
    return fail(e);
  }
}
