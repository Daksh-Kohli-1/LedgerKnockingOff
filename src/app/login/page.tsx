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
      <form className="lg-card" onSubmit={submit}>
        <div className="lg-logo" aria-hidden>
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 12l5 5L20 6" />
          </svg>
        </div>
        <h1>Knock-Off Generator</h1>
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
      </form>
    </div>
  );
}

const CSS = `
body{margin:0}
.lg-root{min-height:100vh;display:grid;place-items:center;padding:24px;font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;
  --bg:#f3f5fb;--card:#fff;--text:#142038;--muted:#5b6882;--border:rgba(20,32,56,.14);--input:#fff;
  background:radial-gradient(900px 500px at 10% -10%,rgba(37,99,235,.2),transparent 60%),radial-gradient(800px 500px at 100% 0%,rgba(6,182,212,.18),transparent 60%),var(--bg);color:var(--text)}
@media (prefers-color-scheme:dark){.lg-root{--bg:#0b0f1d;--card:#161c30;--text:#e9edf8;--muted:#9aa6c4;--border:rgba(255,255,255,.12);--input:#10162a;color-scheme:dark}}
.lg-card{width:100%;max-width:380px;display:flex;flex-direction:column;gap:14px;padding:32px 28px;border-radius:22px;background:var(--card);border:1px solid var(--border);
  box-shadow:0 20px 60px rgba(20,32,56,.18);animation:lg-rise .6s cubic-bezier(.2,.8,.2,1) both}
.lg-logo{width:56px;height:56px;border-radius:16px;display:grid;place-items:center;color:#fff;background:linear-gradient(120deg,#2563eb,#06b6d4);box-shadow:0 8px 24px rgba(37,99,235,.4)}
.lg-card h1{margin:6px 0 0;font-size:24px;font-weight:800;letter-spacing:-.02em}
.lg-card p{margin:0 0 4px;color:var(--muted);font-size:14px}
.lg-card input{padding:13px 14px;border-radius:12px;border:1px solid var(--border);background:var(--input);color:var(--text);font:inherit;font-size:16px;outline:none;letter-spacing:.08em;transition:border-color .2s,box-shadow .2s}
.lg-card input:focus{border-color:#2563eb;box-shadow:0 0 0 4px rgba(37,99,235,.22)}
.lg-card button{padding:13px;border:0;border-radius:12px;color:#fff;font:700 15px inherit;font-family:inherit;cursor:pointer;background:linear-gradient(120deg,#2563eb,#06b6d4);box-shadow:0 8px 20px rgba(37,99,235,.35);transition:transform .15s,box-shadow .2s}
.lg-card button:hover:not(:disabled){transform:translateY(-2px)}
.lg-card button:disabled{opacity:.55;cursor:not-allowed}
.lg-err{padding:10px 12px;border-radius:10px;font-size:13.5px;color:#c0262d;background:rgba(192,38,45,.1);border:1px solid rgba(192,38,45,.35);animation:lg-shake .4s}
@keyframes lg-rise{from{opacity:0;transform:translateY(20px)}to{opacity:1;transform:none}}
@keyframes lg-shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}
`;
