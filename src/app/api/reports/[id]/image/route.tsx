import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { monthLabel, loadReport } from "@/lib/reports";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const fonts = Promise.all([
  readFile(join(process.cwd(), "src/assets/fonts/NotoSansDevanagari-Regular.ttf")),
  readFile(join(process.cwd(), "src/assets/fonts/NotoSansDevanagari-Bold.ttf")),
]);

/**
 * Shareable PNG of a report card (1080×1350, WhatsApp friendly). Labels are Hinglish (Latin
 * script) because the image renderer does not shape Devanagari conjuncts perfectly; the HTML
 * report page shows full Hindi.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/reports/[id]/image">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 });
  const supabase = await createSupabaseServerClient();
  const report = await loadReport(supabase, id); // RLS: only the parent (sent reports) or staff
  if (!report) return new Response(null, { status: 404 });
  const [regular, bold] = await fonts;
  const m = report.metrics;
  const pct = (v: number | null) => (v === null ? "—" : `${v}%`);
  const up = m.improvement_pts !== null && m.improvement_pts >= 0;
  const bar = (label: string, value: number | null) => (
    <div style={{ display: "flex", flexDirection: "column", marginBottom: 28 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 34 }}>
        <span>{label}</span>
        <span style={{ fontWeight: 700 }}>{pct(value)}</span>
      </div>
      <div style={{ display: "flex", height: 22, borderRadius: 11, background: "#eeedf7", marginTop: 10 }}>
        <div style={{ display: "flex", width: `${value ?? 0}%`, height: 22, borderRadius: 11, background: "#5a45ee" }} />
      </div>
    </div>
  );

  return new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: "#f7f7fb", fontFamily: "Noto", color: "#10122b" }}>
        <div style={{ display: "flex", flexDirection: "column", padding: "56px 64px", background: "linear-gradient(90deg, #5a45ee, #3a2aa3)", color: "white" }}>
          <span style={{ fontSize: 30, opacity: 0.85 }}>Sarita Tuition Bureau · Report Card</span>
          <span style={{ fontSize: 64, fontWeight: 700, marginTop: 8 }}>{report.childName}</span>
          <span style={{ fontSize: 32, opacity: 0.85, marginTop: 4 }}>
            Class {report.className} · {monthLabel(report.periodStart, "en")}
          </span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", padding: "48px 64px", flex: 1 }}>
          <span style={{ fontSize: 36, fontWeight: 700 }}>Shuruaat vs Ab (Start vs Now)</span>
          <div style={{ display: "flex", alignItems: "flex-end", marginTop: 20, marginBottom: 44 }}>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 30, color: "#5b5f7a" }}>Start</span>
              <span style={{ fontSize: 96, fontWeight: 700, color: "#5b5f7a" }}>{pct(m.baseline_pct)}</span>
            </div>
            <span style={{ fontSize: 80, margin: "0 36px 18px", color: "#ff8a1f" }}>→</span>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 30, color: "#5b5f7a" }}>Now</span>
              <span style={{ fontSize: 96, fontWeight: 700, color: up ? "#12a150" : "#d92d20" }}>{pct(m.latest_pct)}</span>
            </div>
          </div>
          {bar("Hazri (Attendance)", m.attendance_pct)}
          {bar("Teacher on time", m.on_time_pct)}
          {bar("Homework", m.homework_pct)}
          <span style={{ fontSize: 30, color: "#5b5f7a", marginTop: 8 }}>
            Classes: {m.classes_held}/{m.classes_planned}
          </span>
          {report.nextPlan && (
            <div style={{ display: "flex", flexDirection: "column", marginTop: 32, padding: 28, borderRadius: 28, background: "white" }}>
              <span style={{ fontSize: 30, fontWeight: 700 }}>Agle mahine (Next month)</span>
              <span style={{ fontSize: 30, marginTop: 8 }}>{report.nextPlan.slice(0, 160)}</span>
            </div>
          )}
        </div>
      </div>
    ),
    {
      width: 1080,
      height: 1350,
      fonts: [
        { name: "Noto", data: regular, weight: 400, style: "normal" },
        { name: "Noto", data: bold, weight: 700, style: "normal" },
      ],
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": `${request.nextUrl.searchParams.get("download") ? "attachment" : "inline"}; filename="report-${report.periodStart.slice(0, 7)}.png"`,
      },
    },
  );
}
