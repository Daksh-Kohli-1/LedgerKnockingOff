import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { undoLastBatch } from "@/lib/store";
import { fail, unauthorized } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Reverts the most recent saved batch (restores previous carry-forward). */
export async function POST(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  try {
    const b = await undoLastBatch();
    if (!b) return NextResponse.json({ error: "No saved batch to undo." }, { status: 404 });
    return NextResponse.json({ undone: b.label });
  } catch (e) {
    return fail(e);
  }
}
