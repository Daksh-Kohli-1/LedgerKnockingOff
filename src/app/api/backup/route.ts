import { isAuthed } from "@/lib/auth";
import { readStateRaw } from "@/lib/store";
import { fail, fileResponse, unauthorized } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Downloads all saved data (carry-forward + batch list) as one JSON file. */
export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  try {
    const raw = await readStateRaw();
    if (!raw) return fail("Nothing saved yet - there is nothing to back up.", 404);
    return fileResponse(raw, `knockoff-backup-${new Date().toISOString().slice(0, 10)}.json`, "application/json");
  } catch (e) {
    return fail(e);
  }
}
