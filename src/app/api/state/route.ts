import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { deleteBlockers, loadState } from "@/lib/store";
import { fail, unauthorized } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  try {
    const st = await loadState();
    const sum = (a: { debit: number; credit: number }[], k: "debit" | "credit") =>
      Math.round(a.reduce((s, x) => s + Math.round(x[k] * 100), 0)) / 100;
    const customers = Object.values(st.customers)
      .filter((c) => c.debits.length || c.credits.length)
      .map((c) => ({
        customerNo: c.customerNo,
        customerName: c.customerName,
        openDebit: sum(c.debits, "debit"),
        openCredit: sum(c.credits, "credit"),
        debitItems: c.debits.length,
        creditItems: c.credits.length,
      }));
    const batches = st.batches.map(({ summary, customers: _, ...b }) => {
      const blockers = deleteBlockers(st, b.id);
      return { ...b, blockedCount: blockers.length, blockedBy: blockers.slice(0, 5) };
    });
    return NextResponse.json({ customers, batches });
  } catch (e) {
    return fail(e);
  }
}