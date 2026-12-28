"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import ThemeToggle from "./ThemeToggle";
import type { CustomerSummary, OutRow } from "@/lib/types";

interface ApiResult {
  rows: OutRow[];
  summary: CustomerSummary[];
  warnings: string[];
  committed: boolean;
  fileName: string;
  downloadUrl: string;
}
type Customer = { customerNo: string; customerName: string; openDebit: number; openCredit: number; debitItems: number; creditItems: number };
type Batch = {
  id: string; label: string; fileName: string; createdAt: string; rowsProcessed: number; skippedDuplicates: number;
  blockedCount: number; blockedBy: { customerNo: string; customerName: string; batchLabels: string[] }[];
};
interface SavedState { customers: Customer[]; batches: Batch[] }

const fmt = (n?: number | null) =>
  n === null || n === undefined ? "" : n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fd = (s?: string | null) => (s ? s.split("-").reverse().join("-") : "");

/* ───────── lazy table: renders 50 rows, adds more as you scroll ───────── */
type Col<T> = { h: string; v: (r: T) => ReactNode; n?: boolean; c?: (r: T) => string };
const STEP = 50;

function LazyTable<T>({ cols, rows, rowClass, height = 560 }: { cols: Col<T>[]; rows: T[]; rowClass?: (r: T, prev?: T) => string; height?: number }) {
  const [count, setCount] = useState(STEP);
  const box = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { setCount(STEP); if (box.current) box.current.scrollTop = 0; }, [rows]);
  useEffect(() => {
    if (!end.current || count >= rows.length) return;
    const io = new IntersectionObserver(
      ([e]) => { if (e.isIntersecting) setCount((c) => c + STEP); },
      { root: box.current, rootMargin: "200px" }
    );
    io.observe(end.current);
    return () => io.disconnect();
  }, [count, rows]);

  if (!rows.length) return <p className="muted">Nothing to show.</p>;
  return (
    <div className="tw" ref={box} style={{ maxHeight: height }}>
      <table>
        <thead><tr>{cols.map((c, i) => <th key={i} className={c.n ? "n" : ""}>{c.h}</th>)}</tr></thead>
        <tbody>
          {rows.slice(0, count).map((r, i) => (
            <tr key={i} className={rowClass?.(r, rows[i - 1])}>
              {cols.map((c, j) => <td key={j} className={(c.n ? "n " : "") + (c.c?.(r) ?? "")}>{c.v(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {count < rows.length && <div ref={end} className="more">Loading more…</div>}
    </div>
  );
}

/* ───────── columns ───────── */
const summaryCols: Col<CustomerSummary>[] = [
  { h: "Customer No.", v: (s) => s.customerNo },
  { h: "Name", v: (s) => s.customerName },
  { h: "Opening Debit", v: (s) => fmt(s.openingDebit), n: true },
  { h: "Opening Credit", v: (s) => fmt(s.openingCredit), n: true },
  { h: "Total Debit", v: (s) => fmt(s.totalDebit), n: true },
  { h: "Total Credit", v: (s) => fmt(s.totalCredit), n: true },
  { h: "Knocked Off", v: (s) => fmt(s.knockedOff), n: true },
  { h: "Unadjusted Debit", v: (s) => fmt(s.unadjustedDebit), n: true },
  { h: "Unadjusted Credit", v: (s) => fmt(s.unadjustedCredit), n: true },
];

const outCols: Col<OutRow>[] = [
  { h: "Company Code", v: (r) => r.companyCode },
  { h: "Region", v: (r) => r.region },
  { h: "Cust. No.", v: (r) => r.customerNo },
  { h: "Customer Name", v: (r) => r.customerName },
  { h: "Posting Date (Dr)", v: (r) => fd(r.debitPostingDate) },
  { h: "Debit Doc", v: (r) => r.debitDocNo },
  { h: "Doc Type", v: (r) => r.debitDocType },
  { h: "Base Line", v: (r) => fd(r.debitBaseLine) },
  { h: "Product", v: (r) => r.product },
  { h: "Remark 2", v: (r) => r.remark2 },
  { h: "Remark", v: (r) => r.remark },
  { h: "Terms", v: (r) => r.paymentTerms },
  { h: "Overdue date", v: (r) => fd(r.overdueDate) },
  { h: "Debit Amount", v: (r) => fmt(r.debitAmount), n: true },
  { h: "Unadjusted Debit", v: (r) => r.debitFlag && <span className="tag bad">Unadjusted</span> },
  { h: "Posting Date (Cr)", v: (r) => fd(r.creditPostingDate) },
  { h: "Credit Doc", v: (r) => r.creditDocNo },
  { h: "Doc Type", v: (r) => r.creditDocType },
  { h: "Ref. Date", v: (r) => fd(r.creditRefDate) },
  { h: "Base Line", v: (r) => fd(r.creditBaseLine) },
  { h: "Sale return invoice reference", v: (r) => (r.isTotal ? "Total" : r.saleReturnRef), c: (r) => (r.isTotal ? "yl" : "") },
  { h: "Credit Amount", v: (r) => fmt(r.creditAmount), n: true, c: (r) => (r.isTotal ? "yl" : "") },
  { h: "Knock off Amt", v: (r) => fmt(r.knockOff), n: true, c: (r) => (r.isTotal ? "yl" : "") },
  { h: "Unadjusted Credit", v: (r) => r.creditFlag && <span className="tag warnc">Unadjusted</span> },
  { h: "Source", v: (r) => r.source },
];

const balanceCols: Col<Customer>[] = [
  { h: "Customer No.", v: (c) => c.customerNo },
  { h: "Name", v: (c) => c.customerName },
  { h: "Unadjusted debit", v: (c) => fmt(c.openDebit), n: true },
  { h: "Debit items", v: (c) => c.debitItems, n: true },
  { h: "Unadjusted credit", v: (c) => fmt(c.openCredit), n: true },
  { h: "Credit items", v: (c) => c.creditItems, n: true },
];

/* ───────── page ───────── */
export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [res, setRes] = useState<ApiResult | null>(null);
  const [saved, setSaved] = useState<SavedState | null>(null);
  const [cust, setCust] = useState("ALL");
  const [srOnly, setSrOnly] = useState(false);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const loadSaved = useCallback(async () => {
    const r = await fetch("/api/state", { cache: "no-store" });
    if (r.status === 401) { window.location.href = "/login"; return; }
    if (r.ok) setSaved(await r.json());
    else setNote({ type: "err", text: (await r.json()).error || "Could not load saved data." });
  }, []);
  useEffect(() => { loadSaved(); }, [loadSaved]);

  /** one place for every API call: busy flag, errors, login redirect */
  async function call(url: string, init: RequestInit) {
    setBusy(true); setNote(null);
    try {
      const r = await fetch(url, init);
      if (r.status === 401) { window.location.href = "/login"; return null; }
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Failed");
      return j;
    } catch (e: any) {
      setNote({ type: "err", text: e.message });
      return null;
    } finally {
      setBusy(false);
    }
  }

  function pick(f: File | null) { setFile(f); setRes(null); }

  async function run(commit: boolean) {
    if (!file) return;
    const f = new FormData();
    f.append("file", file);
    f.append("commit", String(commit));
    f.append("label", label);
    const j = await call("/api/knockoff", { method: "POST", body: f });
    if (!j) return;
    setRes(j); setCust("ALL");
    if (commit) { setNote({ type: "ok", text: "Saved. Unadjusted balances will open the next upload." }); await loadSaved(); }
  }

  async function change(url: string, method: string, ask: string, done: (j: any) => string) {
    if (!confirm(ask)) return;
    const j = await call(url, { method });
    if (j) { setRes(null); setCust("ALL"); setNote({ type: "ok", text: done(j) }); }
    await loadSaved();
  }

  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    window.location.href = "/login";
  }

  const lines = useMemo(
    () => (res?.rows ?? []).filter((r) =>
      (cust === "ALL" || r.customerNo === cust) &&
      (!srOnly || !!r.saleReturnRef || /sales?\s*return/i.test(r.creditDocType || ""))),
    [res, cust, srOnly]
  );
  const total = (k: Exclude<keyof CustomerSummary, "customerNo" | "customerName">) => res?.summary.reduce((s, x) => s + x[k], 0) ?? 0;
  const hasOpening = (saved?.customers.length ?? 0) > 0;
  const download = res && <a className="btn alt" href={res.downloadUrl} download={res.fileName}>⬇ Download Excel</a>;

  const batchCols: Col<Batch>[] = [
    { h: "#", v: (b) => (saved?.batches.indexOf(b) ?? 0) + 1 },
    { h: "Label", v: (b) => b.label },
    { h: "File", v: (b) => b.fileName },
    { h: "Saved on", v: (b) => new Date(b.createdAt).toLocaleString("en-IN") },
    { h: "Lines", v: (b) => b.rowsProcessed, n: true },
    { h: "Skipped dup.", v: (b) => b.skippedDuplicates, n: true },
    { h: "Knock-off Excel", v: (b) => <a href={`/api/batches/${b.id}`}>Download</a> },
    {
      h: "Delete",
      v: (b) =>
        b.blockedCount ? (
          <span className="tag" title={b.blockedBy.map((x) => `${x.customerNo} ${x.customerName}: ${x.batchLabels.join(", ")}`).join("\n")}>
            Locked · {b.blockedCount} customer(s) in later batches
          </span>
        ) : (
          <button className="danger small" disabled={busy}
            onClick={() => change(`/api/batches/${b.id}`, "DELETE", `Delete "${b.label}" and its saved balances?`, (j) => `Deleted: ${j.deleted}`)}>
            Delete
          </button>
        ),
    },
  ];

  return (
    <main>
      <header>
        <h1>Ledger Knock-Off</h1>
        <div className="row tight">
          <ThemeToggle />
          <button className="alt" onClick={logout}>Log out</button>
        </div>
      </header>

      <section className="card">
        <h2>Unadjusted balances saved in application <span className="muted">(opening balance for the next upload)</span></h2>
        {hasOpening ? (
          <LazyTable cols={balanceCols} rows={saved!.customers} height={220} />
        ) : (
          <div className="muted">Nothing saved yet — the first upload starts from its own Opening Balance rows (or zero).</div>
        )}
        {saved && saved.batches.length > 0 && (
          <>
            <h2 className="gap">Saved batches</h2>
            <LazyTable cols={batchCols} rows={saved.batches} height={180} />
            <div className="row">
              <button className="alt" disabled={busy}
                onClick={() => change("/api/batches/undo", "POST", "Undo the most recent saved batch?", (j) => `Undone: ${j.undone}`)}>
                ↶ Undo last saved batch
              </button>
            </div>
          </>
        )}
        <div className="row">
          <a className="btn alt" href="/api/backup">⬇ Download backup of saved data</a>
          <button className="danger" disabled={busy || !saved || (!saved.batches.length && !saved.customers.length)}
            onClick={() => change("/api/clear", "POST", "Delete ALL saved data? This cannot be undone.", () => "All saved data cleared.")}>
            Clear all saved data (reset)
          </button>
        </div>
      </section>

      <section className="card">
        <div
          className={"drop" + (drag ? " on" : "")}
          onClick={() => input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) pick(f); }}
        >
          <b>{file ? file.name : "Click or drop an .xlsx file here"}</b>
          <small className="muted">
            The sheet that has the required columns (including “Sale return invoice reference”) is read as raw data. Rows with Document Type
            “Opening Balance” are used as opening balance (earliest month per party).
          </small>
          <input ref={input} type="file" accept=".xlsx" hidden onChange={(e) => pick(e.target.files?.[0] ?? null)} />
        </div>
        <div className="row">
          <input className="txt" placeholder="Batch label, e.g. Oct 2026 (optional)" value={label} onChange={(e) => setLabel(e.target.value)} />
          <button disabled={!file || busy} onClick={() => run(false)}>{busy ? "Processing…" : "1. Generate (preview)"}</button>
          {download}
          {res && !res.committed && <button disabled={busy} onClick={() => run(true)}>2. Save unadjusted balances to application</button>}
        </div>
        {hasOpening && <div className="muted row">Saved opening balance above will be included in this run.</div>}
        {note && <div className={note.type}>{note.text}</div>}
        {res && res.warnings.length > 0 && (
          <details className="warn" key={res.downloadUrl} open={res.warnings.length <= 3}>
            <summary>{res.warnings.length} warning(s)</summary>
            {res.warnings.slice(0, 200).map((w, i) => <div key={i}>{w}</div>)}
            {res.warnings.length > 200 && <div>…and {res.warnings.length - 200} more.</div>}
          </details>
        )}
      </section>

      {res && (
        <>
          <div className="kpis">
            {([["Total debit", "totalDebit"], ["Total credit", "totalCredit"], ["Knocked off", "knockedOff"],
              ["Unadjusted debit", "unadjustedDebit"], ["Unadjusted credit", "unadjustedCredit"]] as const).map(([l, k]) => (
              <div key={k}><small>{l}</small><strong>{fmt(total(k))}</strong></div>
            ))}
            <div><small>Sales-return knock-offs by invoice</small><strong>{res.rows.filter((r) => !!r.saleReturnRef && r.knockOff != null).length}</strong></div>
          </div>

          <section className="card">
            <h2>Summary by party</h2>
            <LazyTable cols={summaryCols} rows={res.summary} height={260} />
          </section>

          <section className="card">
            <h2>Knock-off output <span className="muted">({lines.length} rows)</span></h2>
            <div className="row top">
              <label className="muted">Party</label>
              <select value={cust} onChange={(e) => setCust(e.target.value)}>
                <option value="ALL">All parties</option>
                {res.summary.map((s) => <option key={s.customerNo} value={s.customerNo}>{s.customerNo} – {s.customerName}</option>)}
              </select>
              <label><input type="checkbox" checked={srOnly} onChange={(e) => setSrOnly(e.target.checked)} /> Sales returns only</label>
              {download}
            </div>
            <LazyTable cols={outCols} rows={lines}
              rowClass={(r, p) => (p?.customerNo !== r.customerNo ? "first " : "") + (r.isTotal ? "tot" : "")} />
          </section>
        </>
      )}
    </main>
  );
}