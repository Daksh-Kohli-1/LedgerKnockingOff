import { NextResponse } from "next/server";
import { XLSX_TYPE } from "./store";

export const unauthorized = () => NextResponse.json({ error: "Not logged in." }, { status: 401 });

export const fail = (e: unknown, status = 500) =>
  NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status });

export function fileResponse(buf: Buffer, name: string, type: string = XLSX_TYPE): Response {
  const ascii = name.replace(/[^\w.() -]/g, "_");
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
