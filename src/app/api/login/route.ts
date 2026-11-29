import { NextResponse } from "next/server";

export async function POST(req: Request) {
  const { code } = await req.json().catch(() => ({ code: "" }));
  if (!process.env.ENSEMBLE_ACCESS_CODE || code !== process.env.ENSEMBLE_ACCESS_CODE) {
    return NextResponse.json({ error: "Wrong access code" }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set("ensemble_access", code, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return res;
}
