"use client";
import { useState } from "react";
import type { FormEvent } from "react";

export default function Login() {
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!pw || busy) return;
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: pw }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Login failed");
      window.location.href = "/";
    } catch (e: any) {
      setErr(e.message);
      setPw("");
      setBusy(false);
    }
  }

  return (
    <div className="lg-root">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      {/* <div className="lg-floor" aria-hidden /> */}
      <form className="lg-card" onSubmit={submit}>
       
        <div className="lg-body">
      
          <h1>Ledger Knock-Off</h1>
          <p>Enter the password to continue.</p>
          <input
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            autoFocus
            placeholder="Password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
          />
          <button type="submit" disabled={busy || !pw}>
            {busy ? "Checking…" : "Enter"}
          </button>
          {err && <div className="lg-err">{err}</div>}
        </div>
      </form>
    </div>
  );
}

const CSS = `
body{margin:0}
.lg-root,.lg-root *{box-sizing:border-box}
.lg-root{
  --wood:url("data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='900' height='260'%3E%3Cfilter id='g' x='0' y='0' width='100%' height='100%'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.0035 0.22' numOctaves='5' seed='11' stitchTiles='stitch'/%3E%3CfeColorMatrix type='matrix' values='0 0 0 0 0.1  0 0 0 0 0.055  0 0 0 0 0.02  1.9 0 0 0 -0.72'/%3E%3C/filter%3E%3Crect width='900' height='260' filter='url(%23g)'/%3E%3C/svg%3E"),url("data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='900' height='260'%3E%3Cfilter id='g' x='0' y='0' width='100%' height='100%'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.003 0.34' numOctaves='5' seed='23' stitchTiles='stitch'/%3E%3CfeColorMatrix type='matrix' values='0 0 0 0 0.96  0 0 0 0 0.76  0 0 0 0 0.52  -1.7 0 0 0 0.60'/%3E%3C/filter%3E%3Crect width='900' height='260' filter='url(%23g)'/%3E%3C/svg%3E"),linear-gradient(180deg,#8f6740 0%,#6b4527 52%,#51351e 100%);
  color-scheme:light;position:relative;min-height:100vh;display:grid;place-items:center;padding:24px;overflow:hidden;
  font-family:Inter,"Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif;color:#1b1d20;
  background:radial-gradient(900px 520px at 50% 28%,#3a3e45 0%,#202327 55%,#131517 100%);
}
.lg-floor{position:absolute;left:0;right:0;bottom:0;height:22vh;min-height:120px;background:var(--wood);
  box-shadow:inset 0 3px 0 rgba(255,255,255,.18),inset 0 18px 30px rgba(0,0,0,.45)}
.lg-floor::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(90deg,rgba(0,0,0,.38) 0 2px,transparent 2px 190px)}
.lg-card{position:relative;z-index:1;width:100%;max-width:390px;border-radius:14px;overflow:hidden;background:#f5f4f1;border:1px solid #d6d2ca;
  box-shadow:0 30px 70px rgba(0,0,0,.55),0 2px 0 rgba(255,255,255,.4) inset;animation:lg-rise .6s cubic-bezier(.2,.8,.2,1) both}
.lg-trim{height:10px;background:var(--wood);box-shadow:inset 0 1px 0 rgba(255,255,255,.28),inset 0 -2px 0 rgba(0,0,0,.4)}
.lg-body{display:flex;flex-direction:column;gap:14px;padding:30px 30px 32px}
.lg-mark{width:58px;height:58px;border-radius:12px;display:grid;place-items:center;color:#f6ecdb;background:var(--wood);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.3),inset 0 -3px 0 rgba(0,0,0,.35),0 6px 14px rgba(0,0,0,.35)}
.lg-mark svg{filter:drop-shadow(0 1px 0 rgba(0,0,0,.5))}
.lg-body h1{margin:6px 0 0;font:600 26px/1.15 Georgia,"Times New Roman",ui-serif,serif;color:#1b1d20}
.lg-body p{margin:0 0 4px;color:#6a6f76;font-size:14px}
.lg-body input{padding:13px 14px;border-radius:8px;border:1px solid #c9c5bd;background:#fff;color:#1b1d20;font:inherit;font-size:16px;outline:none;letter-spacing:.08em;transition:border-color .2s,box-shadow .2s}
.lg-body input:focus{border-color:#8a6038;box-shadow:0 0 0 3px rgba(138,96,56,.25)}
.lg-body button{padding:13px;border:0;border-radius:8px;color:#f6ecdb;text-shadow:0 1px 0 rgba(0,0,0,.5);font-weight:600;font-size:15px;font-family:inherit;cursor:pointer;background:var(--wood);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.3),inset 0 -2px 0 rgba(0,0,0,.38),0 2px 6px rgba(0,0,0,.3);transition:transform .15s,filter .2s}
.lg-body button:hover:not(:disabled){transform:translateY(-2px);filter:brightness(1.08)}
.lg-body button:disabled{opacity:.55;cursor:not-allowed}
.lg-err{padding:10px 12px;border-radius:8px;font-size:13.5px;color:#8f2f27;background:#f9ecea;border:1px solid #e3b9b4;animation:lg-shake .4s}
@keyframes lg-rise{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
@keyframes lg-shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}
@media (prefers-reduced-motion:reduce){.lg-card,.lg-err{animation:none}}
`;