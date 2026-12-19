import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { loadState, readBatchFile } from "@/lib/store";
import { fail, fileResponse, unauthorized } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Download the knock-off Excel of a saved batch (named after the input file). */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  if (!(await isAuthed(req))) return unauthorized();
  try {
    const buf = await readBatchFile(params.id);
    if (!buf) return NextResponse.json({ error: "Batch file not found." }, { status: 404 });
    const batch = (await loadState()).batches.find((b) => b.id === params.id);
    const name = batch ? batch.fileName.replace(/\.xlsx$/i, "") + "_knockoff.xlsx" : `knockoff_${params.id}.xlsx`;
    return fileResponse(buf, name);
  } catch (e) {
    return fail(e);
  }
}
