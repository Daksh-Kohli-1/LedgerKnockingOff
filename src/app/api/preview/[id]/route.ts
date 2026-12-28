import { isAuthed } from "@/lib/auth";
import { readPreview } from "@/lib/store";
import { fail, fileResponse, unauthorized } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Download of a generated-but-not-yet-saved knock-off file (kept for 24 hours). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await isAuthed(req))) return unauthorized();
  try {
    const buf = await readPreview(id);
    if (!buf) return fail("This preview has expired. Generate it again.", 404);
    const name = new URL(req.url).searchParams.get("name") || "knock off.xlsx";
    return fileResponse(buf, name);
  } catch (e) {
    return fail(e);
  }
}
