"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { CustomerSummary, OutRow } from "@/lib/types";

/* ───────────────────────────── types ───────────────────────────── */
interface ApiResult {
  rows: OutRow[];
  summary: CustomerSummary[];
  warnings: string[];
  committed: boolean;
  batchId: string | null;
  fileName: string;
  downloadUrl: string;
}
interface SavedState {
  customers: { customerNo: string; customerName: string; openDebit: number; openCredit: number; debitItems: number; creditItems: number }[];
  batches: { id: string; label: string; fileName: string; createdAt: string; rowsProcessed: number; skippedDuplicates: number }[];
}

/* ───────────────────────────── helpers ───────────────────────────── */
const fmt = (n: number | null) =>
  n === null || n === undefined ? "" : n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fd = (s: string | null) => (s ? s.split("-").reverse().join("-") : "");
const isSalesReturnType = (t: string) => /sales?\s*return/i.test(t || "");

/** smooth count-up for the KPI tiles */
function useCountUp(target: number, ms = 800) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now();
    const f = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      const val = f + (target - f) * e;
      from.current = val;
      setV(val);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}
function Num({ v }: { v: number }) {
  return <>{fmt(useCountUp(v))}</>;
}

const CheckMark = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 12.5l5 5L20 6.5" />
  </svg>
);

/* ───────────────────────────── page ───────────────────────────── */
export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [res, setRes] = useState<ApiResult | null>(null);
  const [saved, setSaved] = useState<SavedState | null>(null);
  const [cust, setCust] = useState("ALL");
  const [srOnly, setSrOnly] = useState(false);
  const [warnOpen, setWarnOpen] = useState(false);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const loadSaved = useCallback(async () => {
    const r = await fetch("/api/state", { cache: "no-store" });
    if (r.status === 401) { window.location.href = "/login"; return; }
    if (r.ok) setSaved(await r.json());
  }, []);
  useEffect(() => { loadSaved(); }, [loadSaved]);

  async function run(commit: boolean) {
    if (!file) return;
    setBusy(true); setErr(""); setMsg(""); setCust("ALL"); setWarnOpen(false);
    if (!commit) setRes(null);
    try {
      const f = new FormData();
      f.append("file", file);
      f.append("commit", String(commit));
      f.append("label", label);
      const r = await fetch("/api/knockoff", { method: "POST", body: f });
      if (r.status === 401) { window.location.href = "/login"; return; }
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Failed");
      setRes(j);
      if (commit) { setMsg("Unadjusted balances saved. They will be used as opening balance for the next upload."); await loadSaved(); }
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function undo() {
    if (!confirm("Undo the most recent saved batch? Carry-forward goes back to the previous state.")) return;
    const r = await fetch("/api/batches/undo", { method: "POST" });
    const j = await r.json();
    if (!r.ok) setErr(j.error); else { setMsg(`Undone: ${j.undone}`); setRes(null); await loadSaved(); }
  }

  async function clearAll() {
    if (!confirm("Delete ALL saved data (opening balances / carry-forward, saved batches and their Excel files)? This cannot be undone.")) return;
    setBusy(true); setErr(""); setMsg("");
    try {
      const r = await fetch("/api/clear", { method: "POST" });
      if (!r.ok) throw new Error((await r.json()).error || "Failed to clear");
      setRes(null); setFile(null); setCust("ALL");
      if (input.current) input.current.value = "";
      setMsg("All saved data cleared. You are starting from scratch.");
      await loadSaved();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  function download() {
    if (!res) return;
    const a = document.createElement("a");
    a.href = res.downloadUrl; a.download = res.fileName; a.click();
  }

  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    window.location.href = "/login";
  }

  const LIMIT = 500;
  const filtered = useMemo(
    () =>
      res
        ? res.rows.filter(
            (r) =>
              (cust === "ALL" || r.customerNo === cust) &&
              (!srOnly || !!r.saleReturnRef || isSalesReturnType(r.creditDocType))
          )
        : [],
    [res, cust, srOnly]
  );
  const shown = useMemo(() => filtered.slice(0, LIMIT), [filtered]);
  const hasOpening = (saved?.customers.length ?? 0) > 0;

  const totals = useMemo(() => {
    const t = { debit: 0, credit: 0, knocked: 0, udebit: 0, ucredit: 0, sr: 0 };
    if (!res) return t;
    for (const s of res.summary) {
      t.debit += s.totalDebit; t.credit += s.totalCredit; t.knocked += s.knockedOff;
      t.udebit += s.unadjustedDebit; t.ucredit += s.unadjustedCredit;
    }
    t.sr = res.rows.filter((r) => !!r.saleReturnRef && r.knockOff != null).length;
    return t;
  }, [res]);

  const warnShown = res ? (res.warnings.length <= 3 || warnOpen ? res.warnings : []) : [];

  return (
    <div className="ko-root">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />

      {/* ── header ── */}
      <header className="ko-hd">
        <div className="ko-hd-in">
          <div className="ko-brand">
            {/* <div className="ko-mark" aria-hidden><CheckMark /></div> */}
            <div>
              <h1>Ledger Knock-Off </h1>
            </div>
          </div>
          <button className="ko-ghost" onClick={logout}>Log out</button>
        </div>
        <div className="ko-trim" />
      </header>

      <div className="ko-wrap" role="main">
        {/* ── saved balances ── */}
        <section className="ko-card" style={{ animationDelay: "40ms" }}>
          <h2 className="ko-h2">Unadjusted balances saved in application <span>(opening balance for the next upload)</span></h2>
          {hasOpening ? (
            <div className="ko-tw" style={{ maxHeight: 220 }}>
              <table>
                <thead><tr><th>Customer No.</th><th>Name</th><th>Unadjusted debit</th><th>Debit items</th><th>Unadjusted credit</th><th>Credit items</th></tr></thead>
                <tbody>
                  {saved!.customers.map((c, i) => (
                    <tr key={c.customerNo} style={{ ["--i" as string]: Math.min(i, 30) } as CSSProperties}>
                      <td>{c.customerNo}</td><td>{c.customerName}</td>
                      <td className="n">{fmt(c.openDebit)}</td><td className="n">{c.debitItems}</td>
                      <td className="n">{fmt(c.openCredit)}</td><td className="n">{c.creditItems}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="ko-muted">Nothing saved yet — the first upload starts from its own Opening Balance rows (or zero).</div>
          )}
          {saved && saved.batches.length > 0 && (
            <>
              <h2 className="ko-h2" style={{ marginTop: 22 }}>Saved batches</h2>
              <div className="ko-tw" style={{ maxHeight: 180 }}>
                <table>
                  <thead><tr><th>#</th><th>Label</th><th>File</th><th>Saved on</th><th>Lines</th><th>Skipped dup.</th><th>Knock-off Excel</th></tr></thead>
                  <tbody>
                    {saved.batches.map((b, i) => (
                      <tr key={b.id} style={{ ["--i" as string]: Math.min(i, 30) } as CSSProperties}>
                        <td>{i + 1}</td><td>{b.label}</td><td>{b.fileName}</td>
                        <td>{new Date(b.createdAt).toLocaleString("en-IN")}</td>
                        <td className="n">{b.rowsProcessed}</td><td className="n">{b.skippedDuplicates}</td>
                        <td><a className="ko-link" href={`/api/batches/${b.id}`}>Download</a></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="ko-row"><button className="ko-btn alt" onClick={undo}>↶ Undo last saved batch</button></div>
            </>
          )}
          <div className="ko-row">
            <a className="ko-btn alt" href="/api/backup">⬇ Download backup of saved data</a>
            <button className="ko-btn danger" disabled={busy || !saved || (saved.batches.length === 0 && saved.customers.length === 0)} onClick={clearAll}>
              Clear all saved data (reset)
            </button>
          </div>
        </section>

        {/* ── upload ── */}
        <section className="ko-card" style={{ animationDelay: "110ms" }}>
          {busy && <div className="ko-bar" />}
          <div
            className={"ko-drop" + (drag ? " on" : "") + (file ? " has" : "")}
            onClick={() => input.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) { setFile(f); setRes(null); } }}
          >
            <div className="ico" aria-hidden>
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
              </svg>
            </div>
            {file ? <b>{file.name}</b> : <b>Click or drop an .xlsx file here</b>}
            <small>
              The sheet that has the required columns (including “Sale return invoice reference”) is read as raw data. Rows with Document Type
              “Opening Balance” are used as opening balance (earliest month per party).
            </small>
            <input ref={input} type="file" accept=".xlsx" hidden onChange={(e) => { setFile(e.target.files?.[0] ?? null); setRes(null); }} />
          </div>
          <div className="ko-row">
            <input className="ko-txt" placeholder="Batch label, e.g. Oct 2026 (optional)" value={label} onChange={(e) => setLabel(e.target.value)} />
            <button className="ko-btn" disabled={!file || busy} onClick={() => run(false)}>
              {busy && <span className="ko-spin" />}{busy ? "Processing…" : "1. Generate (preview)"}
            </button>
            {res && <button className="ko-btn alt" onClick={download}>⬇ Download Excel</button>}
            {res && !res.committed && (
              <button className="ko-btn" disabled={busy} onClick={() => run(true)}>2. Save unadjusted balances to application</button>
            )}
          </div>
          {hasOpening && <div className="ko-muted" style={{ marginTop: 12 }}>Saved opening balance above will be included in this run.</div>}
          {err && <div className="ko-msg err">{err}</div>}
          {msg && <div className="ko-msg ok">{msg}</div>}
          {res && res.warnings.length > 0 && (
            <div className="ko-msg warn">
              {res.warnings.length > 3 && (
                <button className="ko-warnbtn" onClick={() => setWarnOpen(!warnOpen)}>
                  {res.warnings.length} warnings — {warnOpen ? "hide" : "show"}
                </button>
              )}
              {warnShown.map((w, i) => <div key={i}>{w}</div>)}
            </div>
          )}
        </section>

        {res && (
          <>
            {/* ── KPI tiles ── */}
            <div className="ko-kpis">
              {[
                ["Total debit", totals.debit],
                ["Total credit", totals.credit],
                ["Knocked off", totals.knocked],
                ["Unadjusted debit", totals.udebit],
                ["Unadjusted credit", totals.ucredit],
              ].map(([l, v], i) => (
                <div className="ko-kpi" key={l as string} style={{ animationDelay: i * 60 + "ms" }}>
                  <small>{l as string}</small>
                  <strong><Num v={v as number} /></strong>
                </div>
              ))}
              <div className="ko-kpi" style={{ animationDelay: "300ms" }}>
                <small>Sales-return knock-offs by invoice</small>
                <strong>{totals.sr}</strong>
              </div>
            </div>

            {/* ── summary ── */}
            <section className="ko-card" style={{ animationDelay: "100ms" }}>
              <h2 className="ko-h2">Summary by party</h2>
              <div className="ko-tw" style={{ maxHeight: 260 }}>
                <table>
                  <thead><tr>
                    <th>Customer No.</th><th>Name</th><th>Opening Debit</th><th>Opening Credit</th><th>Total Debit</th><th>Total Credit</th>
                    <th>Knocked Off</th><th>Unadjusted Debit</th><th>Unadjusted Credit</th>
                  </tr></thead>
                  <tbody>
                    {res.summary.map((s, i) => (
                      <tr key={s.customerNo} style={{ ["--i" as string]: Math.min(i, 30) } as CSSProperties}>
                        <td>{s.customerNo}</td><td>{s.customerName}</td>
                        <td className="n">{fmt(s.openingDebit)}</td><td className="n">{fmt(s.openingCredit)}</td>
                        <td className="n">{fmt(s.totalDebit)}</td><td className="n">{fmt(s.totalCredit)}</td>
                        <td className="n">{fmt(s.knockedOff)}</td><td className="n">{fmt(s.unadjustedDebit)}</td>
                        <td className="n">{fmt(s.unadjustedCredit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* ── output ── */}
            <section className="ko-card" style={{ animationDelay: "160ms" }}>
              <h2 className="ko-h2">
                Knock-off output <span>({filtered.length} rows{filtered.length > LIMIT ? `, showing first ${LIMIT} - pick a party or download the Excel for all` : ""})</span>
              </h2>
              <div className="ko-row" style={{ marginTop: 0, marginBottom: 14 }}>
                <label className="ko-lbl">Party</label>
                <select className="ko-sel" value={cust} onChange={(e) => setCust(e.target.value)}>
                  <option value="ALL">All parties</option>
                  {res.summary.map((s) => (
                    <option key={s.customerNo} value={s.customerNo}>{s.customerNo} – {s.customerName}</option>
                  ))}
                </select>
                <label className="ko-check">
                  <input type="checkbox" checked={srOnly} onChange={(e) => setSrOnly(e.target.checked)} />
                  <span>Sales returns only</span>
                </label>
                <button className="ko-btn alt" onClick={download}>⬇ Download Excel</button>
              </div>
              <div className="ko-tw">
                <table>
                  <thead><tr>
                    <th>Company Code</th><th>Region</th>
                    <th>Cust. No.</th><th>Customer Name</th><th>Posting Date (Dr)</th><th>Doc No.</th><th>Doc Type</th><th>Base Line</th>
                    <th>Product</th><th>Remark 2</th><th>Remark</th><th>Terms</th><th>Overdue date</th><th>Debit Amount</th><th>Unadjusted Debit</th>
                    <th>Posting Date (Cr)</th><th>Doc No.</th><th>Doc Type</th><th>Ref. Date</th><th>Base Line</th>
                    <th>Sale return invoice reference</th>
                    <th>Credit Amount</th><th>Knock off Amt</th><th>Unadjusted Credit</th><th>Source</th>
                  </tr></thead>
                  <tbody>
                    {shown.map((r, i) => (
                      <tr
                        key={i}
                        className={(i === 0 || shown[i - 1].customerNo !== r.customerNo ? "first" : "") + (r.isTotal ? " tot" : "")}
                        style={{ ["--i" as string]: Math.min(i, 30) } as CSSProperties}
                      >
                        <td>{r.companyCode}</td><td>{r.region}</td>
                        <td>{r.customerNo}</td><td>{r.customerName}</td><td>{fd(r.debitPostingDate)}</td>
                        <td>{r.debitDocNo}</td><td>{r.debitDocType}</td><td>{fd(r.debitBaseLine)}</td>
                        <td>{r.product}</td><td>{r.remark2}</td><td>{r.remark}</td><td>{r.paymentTerms}</td><td>{fd(r.overdueDate)}</td>
                        <td className="n">{fmt(r.debitAmount)}</td>
                        <td className="cf">{r.debitFlag}</td>
                        <td>{fd(r.creditPostingDate)}</td><td>{r.creditDocNo}</td><td>{r.creditDocType}</td>
                        <td>{fd(r.creditRefDate)}</td><td>{fd(r.creditBaseLine)}</td>
                        <td className={r.isTotal ? "yl" : ""}>{r.isTotal ? "Total" : r.saleReturnRef ? <span className="ko-pill">{r.saleReturnRef}</span> : null}</td>
                        <td className={"n" + (r.isTotal ? " yl" : "")}>{fmt(r.creditAmount)}</td>
                        <td className={"n" + (r.isTotal ? " yl" : "")}>{fmt(r.knockOff)}</td>
                        <td className="ua">{r.creditFlag}</td>
                        <td>{r.source}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
      <footer className="ko-ft"><div className="ko-trim" /></footer>
    </div>
  );
}

/* ───────────────────────────── styles ───────────────────────────── */
const CSS = `
body{margin:0}
.ko-root,.ko-root *{box-sizing:border-box}
.ko-root{
  --ink:#1b1d20;--ink2:#2a2d32;--graphite:#3b4047;--muted:#6a6f76;--line:#dcd9d3;--paper:#ecebe7;--card:#fff;
  --oak:#c8a06c;--oak-d:#8a6038;--cream:#f6ecdb;--bad:#9c3a32;--good:#2d6a48;--warn:#7e5a12;
  --wood:url("data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='900' height='260'%3E%3Cfilter id='g' x='0' y='0' width='100%' height='100%'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.0035 0.22' numOctaves='5' seed='11' stitchTiles='stitch'/%3E%3CfeColorMatrix type='matrix' values='0 0 0 0 0.1  0 0 0 0 0.055  0 0 0 0 0.02  1.9 0 0 0 -0.72'/%3E%3C/filter%3E%3Crect width='900' height='260' filter='url(%23g)'/%3E%3C/svg%3E"),url("data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='900' height='260'%3E%3Cfilter id='g' x='0' y='0' width='100%' height='100%'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.003 0.34' numOctaves='5' seed='23' stitchTiles='stitch'/%3E%3CfeColorMatrix type='matrix' values='0 0 0 0 0.96  0 0 0 0 0.76  0 0 0 0 0.52  -1.7 0 0 0 0.60'/%3E%3C/filter%3E%3Crect width='900' height='260' filter='url(%23g)'/%3E%3C/svg%3E"),linear-gradient(180deg,#8f6740 0%,#6b4527 52%,#51351e 100%);
  color-scheme:light;min-height:100vh;color:var(--ink);
  font-family:Inter,"Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif;
  background:radial-gradient(1200px 500px at 50% -120px,#f7f6f3,transparent 70%),var(--paper);
}

/* ---- wood trim ---- */
.ko-trim{height:9px;background:var(--wood);box-shadow:inset 0 1px 0 rgba(255,255,255,.28),inset 0 -2px 0 rgba(0,0,0,.4)}
.ko-ft{margin-top:40px}

/* ---- header ---- */
.ko-hd{background:linear-gradient(180deg,#2a2d32 0%,#17191c 100%);color:#e8e6e1;box-shadow:0 4px 18px rgba(0,0,0,.25);animation:ko-fade .6s ease both}
.ko-hd-in{max-width:1560px;margin:0 auto;padding:28px 28px 26px;display:flex;justify-content:space-between;align-items:flex-start;gap:20px;flex-wrap:wrap}
.ko-brand{display:flex;gap:18px;align-items:flex-start;flex:1 1 560px;min-width:0}
.ko-mark{flex:none;width:56px;height:56px;border-radius:12px;display:grid;place-items:center;color:var(--cream);background:var(--wood);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.3),inset 0 -3px 0 rgba(0,0,0,.35),0 6px 16px rgba(0,0,0,.45)}
.ko-mark svg{filter:drop-shadow(0 1px 0 rgba(0,0,0,.5))}
.ko-root h1{margin:2px 0 0;font:600 30px/1.15 Georgia,"Times New Roman",ui-serif,serif;letter-spacing:.01em;color:#fff}
.ko-sub{margin:10px 0 0;color:#aaaeb4;font-size:13.5px;line-height:1.6;max-width:920px}
.ko-sub b{color:#e8e6e1;font-weight:600}
.ko-ghost{padding:9px 18px;border-radius:8px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.06);color:#e8e6e1;font-weight:600;font-size:13px;font-family:inherit;cursor:pointer;
  transition:background .2s,border-color .2s,transform .15s}
.ko-ghost:hover{background:rgba(255,255,255,.13);border-color:var(--oak);transform:translateY(-1px)}

/* ---- layout ---- */
.ko-wrap{max-width:1560px;margin:0 auto;padding:26px 28px 0}
.ko-card{position:relative;overflow:hidden;margin-top:20px;padding:22px 24px;border-radius:12px;background:var(--card);border:1px solid var(--line);
  box-shadow:0 1px 2px rgba(30,25,20,.06),0 10px 28px rgba(30,25,20,.06);animation:ko-rise .55s cubic-bezier(.2,.8,.2,1) both}
.ko-h2{display:flex;align-items:center;gap:10px;margin:0 0 14px;font-size:16px;font-weight:700;color:var(--ink)}
.ko-h2::before{content:"";flex:none;width:5px;height:18px;border-radius:2px;background:var(--wood);box-shadow:inset 0 1px 0 rgba(255,255,255,.3)}
.ko-h2 span{font-weight:500;font-size:13.5px;color:var(--muted)}
.ko-muted{color:var(--muted);font-size:14px}
.ko-row{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:16px}
.ko-link{color:var(--oak-d);font-weight:700;text-decoration:none}
.ko-link:hover{text-decoration:underline}

/* ---- KPI tiles ---- */
.ko-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:14px;margin-top:20px}
.ko-kpi{position:relative;overflow:hidden;padding:16px 18px 14px 22px;border-radius:12px;background:var(--card);border:1px solid var(--line);
  box-shadow:0 1px 2px rgba(30,25,20,.06);animation:ko-rise .55s cubic-bezier(.2,.8,.2,1) both;transition:transform .2s,box-shadow .2s}
.ko-kpi::before{content:"";position:absolute;left:0;top:0;bottom:0;width:6px;background:var(--wood)}
.ko-kpi:hover{transform:translateY(-3px);box-shadow:0 12px 26px rgba(30,25,20,.12)}
.ko-kpi small{display:block;color:var(--muted);font-size:11.5px;font-weight:600;text-transform:uppercase;letter-spacing:.07em}
.ko-kpi strong{display:block;margin-top:6px;font-size:22px;font-weight:700;color:var(--ink);font-variant-numeric:tabular-nums}

/* ---- tables ---- */
.ko-tw{overflow:auto;max-height:560px;border:1px solid var(--line);border-radius:10px;background:#fff}
.ko-root table{border-collapse:separate;border-spacing:0;width:100%;font-size:12.5px;color:var(--ink)}
.ko-root th{position:sticky;top:0;z-index:2;padding:11px 12px;text-align:center;white-space:nowrap;font-weight:600;font-size:12px;letter-spacing:.02em;
  color:#f1efea;background:linear-gradient(180deg,#32363c,#23262a);border:0;border-bottom:3px solid var(--oak-d)}
.ko-root td{padding:8px 12px;white-space:nowrap;border:0;border-bottom:1px solid #ebe8e3;background:transparent;color:var(--ink)}
.ko-root tbody tr{animation:ko-row .4s ease both;animation-delay:calc(var(--i,0)*14ms);transition:background .15s}
.ko-root tbody tr:nth-child(even){background:#faf9f7}
.ko-root tbody tr:hover{background:#f3ece1}
.ko-root tr.first td{border-top:2px solid var(--graphite)}
.ko-root td.n{text-align:right;font-variant-numeric:tabular-nums}
.ko-root td.cf{color:var(--bad);font-weight:700}
.ko-root td.ua{color:var(--warn);font-weight:700}
.ko-root tr.tot td{font-weight:800}
.ko-root td.yl{background:#ffe600;color:#1a1400;text-align:center}
.ko-root td.yl.n{text-align:right}
.ko-pill{display:inline-block;padding:2px 10px;border-radius:999px;font-weight:700;font-size:12px;color:#4a2f19;background:#f1e5d1;border:1px solid #cfae80}

/* ---- upload ---- */
.ko-drop{display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center;padding:30px 20px;cursor:pointer;border-radius:12px;
  border:2px dashed #bdb8ae;background:#faf9f7;transition:border-color .2s,background .2s,box-shadow .2s,transform .2s}
.ko-drop:hover,.ko-drop.on{border-color:var(--oak-d);background:#f6f0e6;box-shadow:0 0 0 4px rgba(138,96,56,.14)}
.ko-drop.has{border-style:solid;border-color:var(--graphite)}
.ko-drop .ico{width:52px;height:52px;border-radius:50%;display:grid;place-items:center;color:var(--cream);background:var(--wood);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.3),inset 0 -2px 0 rgba(0,0,0,.35),0 4px 10px rgba(0,0,0,.25);animation:ko-bob 3s ease-in-out infinite}
.ko-drop b{font-size:15px}
.ko-drop small{max-width:780px;color:var(--muted);line-height:1.55}

/* ---- inputs & buttons ---- */
.ko-lbl{font-size:13px;font-weight:600;color:var(--muted)}
.ko-txt,.ko-sel{padding:10px 13px;min-width:280px;border-radius:8px;border:1px solid #cdc9c1;background:#fff;color:var(--ink);font:inherit;font-size:14px;outline:none;transition:border-color .2s,box-shadow .2s}
.ko-sel{min-width:230px}
.ko-txt:focus,.ko-sel:focus{border-color:var(--oak-d);box-shadow:0 0 0 3px rgba(138,96,56,.22)}
.ko-check{display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:600;cursor:pointer;user-select:none}
.ko-check input{accent-color:var(--oak-d);width:16px;height:16px}
.ko-btn{display:inline-block;position:relative;border:0;border-radius:8px;padding:10px 18px;font-weight:600;font-size:14px;line-height:1.2;font-family:inherit;cursor:pointer;text-decoration:none;
  color:var(--cream);text-shadow:0 1px 0 rgba(0,0,0,.5);background:var(--wood);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.3),inset 0 -2px 0 rgba(0,0,0,.38),0 2px 6px rgba(0,0,0,.28);transition:transform .15s,box-shadow .2s,filter .2s}
.ko-btn:hover:not(:disabled){transform:translateY(-2px);filter:brightness(1.08);box-shadow:inset 0 1px 0 rgba(255,255,255,.3),inset 0 -2px 0 rgba(0,0,0,.38),0 8px 16px rgba(0,0,0,.3)}
.ko-btn:active:not(:disabled){transform:translateY(0)}
.ko-btn:disabled{opacity:.5;cursor:not-allowed}
.ko-btn.alt{background:#fff;color:var(--ink);text-shadow:none;border:1px solid #c9c5bd;box-shadow:0 1px 2px rgba(0,0,0,.06)}
.ko-btn.alt:hover:not(:disabled){background:#f3f1ed;border-color:var(--graphite);filter:none;box-shadow:0 4px 10px rgba(0,0,0,.1)}
.ko-btn.danger{background:#fff;color:var(--bad);text-shadow:none;border:1px solid #d9aaa5;box-shadow:none}
.ko-btn.danger:hover:not(:disabled){background:#fbefed;filter:none;box-shadow:none}
.ko-spin{display:inline-block;width:13px;height:13px;margin-right:9px;vertical-align:-2px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:ko-rot .7s linear infinite}
.ko-bar{position:absolute;left:0;top:0;right:0;height:3px;overflow:hidden}
.ko-bar::after{content:"";position:absolute;top:0;bottom:0;width:36%;background:var(--wood);animation:ko-slide 1.1s ease-in-out infinite}

/* ---- messages ---- */
.ko-msg{margin-top:14px;padding:12px 15px;border-radius:8px;font-size:13.5px;line-height:1.55;border:1px solid;animation:ko-slide-in .35s cubic-bezier(.2,.8,.2,1) both}
.ko-msg.err{color:#8f2f27;background:#f9ecea;border-color:#e3b9b4}
.ko-msg.ok{color:#27583c;background:#edf5f0;border-color:#b7d5c3}
.ko-msg.warn{color:var(--warn);background:#fbf3e2;border-color:#e6cf9f;max-height:260px;overflow:auto}
.ko-warnbtn{border:0;background:transparent;color:inherit;font-weight:700;font-size:13.5px;font-family:inherit;cursor:pointer;padding:0 0 6px;text-decoration:underline}

/* ---- motion ---- */
@keyframes ko-fade{from{opacity:0}to{opacity:1}}
@keyframes ko-rise{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
@keyframes ko-row{from{opacity:0;transform:translateX(-6px)}to{opacity:1;transform:none}}
@keyframes ko-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
@keyframes ko-rot{to{transform:rotate(360deg)}}
@keyframes ko-slide{0%{left:-40%}100%{left:100%}}
@keyframes ko-slide-in{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
@media (max-width:700px){.ko-wrap{padding:18px 14px 0}.ko-card{padding:18px 16px}.ko-hd-in{padding:22px 16px}.ko-txt,.ko-sel{min-width:100%}}
@media (prefers-reduced-motion:reduce){
  .ko-root *,.ko-root *::before,.ko-root *::after{animation-duration:.001ms !important;animation-iteration-count:1 !important;transition-duration:.001ms !important}
}
`;