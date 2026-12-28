import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { deleteBatch, loadState, readBatchFile } from "@/lib/store";
import { fail, fileResponse, unauthorized } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Download the knock-off Excel of a saved batch (named after the input file). */
export async function GET(req: Request, { params }: Context) {
  if (!(await isAuthed(req))) return unauthorized();
  try {
    const { id } = await params;
    const buf = await readBatchFile(id);
    if (!buf) return NextResponse.json({ error: "Batch file not found." }, { status: 404 });
    const batch = (await loadState()).batches.find((b) => b.id === id);
    const name = batch ? batch.fileName.replace(/\.xlsx$/i, "") + "_knockoff.xlsx" : `knockoff_${id}.xlsx`;
    return fileResponse(buf, name);
  } catch (e) {
    return fail(e);
  }
}

/** Delete a saved batch. Refused (409) if any of its customers is in a later batch. */
export async function DELETE(req: Request, { params }: Context) {
  if (!(await isAuthed(req))) return unauthorized();
  try {
    const { id } = await params;
    const r = await deleteBatch(id);
    if (r.status === "not_found") return NextResponse.json({ error: "Batch not found." }, { status: 404 });
    if (r.status === "blocked")
      return NextResponse.json(
        { error: `"${r.batch.label}" cannot be deleted: ${r.blockers.length} of its customer(s) are also in later batches. Delete those first.` },
        { status: 409 }
      );
    return NextResponse.json({ deleted: r.batch.label });
  } catch (e) {
    return fail(e);
  }
}