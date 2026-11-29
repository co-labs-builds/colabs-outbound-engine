"use client";

import { useState } from "react";

export default function Login() {
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
    if (r.ok) window.location.href = "/";
    else setErr("That code didn't work.");
  }
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-3 rounded-xl border border-line bg-panel p-6">
        <div className="text-[14px] font-semibold text-ink">Ensemble · Outbound Experiment Analyzer</div>
        <p className="text-[12.5px] text-dim">Enter the access code to continue.</p>
        <input type="password" value={code} onChange={(e) => setCode(e.target.value)} autoFocus className="w-full rounded-lg border border-line bg-sunk px-3 py-2 text-[13px] text-ink outline-none focus:border-accent/50" />
        {err && <div className="text-[12px] text-bad">{err}</div>}
        <button className="w-full rounded-lg bg-ink py-2 text-[13px] font-medium text-bg">Continue</button>
      </form>
    </div>
  );
}
