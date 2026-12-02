import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";

const SIZES = [180, 192, 512];

export function generateStaticParams() {
  return SIZES.map((size) => ({ size: String(size) }));
}

/** App icon: white "P" on blue, the familiar parking sign. ?maskable=1 adds safe-zone padding. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ size: string }> }) {
  const { size } = await ctx.params;
  const s = SIZES.includes(Number(size)) ? Number(size) : 192;
  const maskable = req.nextUrl.searchParams.get("maskable") === "1";
  return new ImageResponse(
    (
      <div style={{ width: s, height: s, display: "flex", alignItems: "center", justifyContent: "center", background: maskable ? "#1d4ed8" : "transparent" }}>
        <div
          style={{
            width: maskable ? s * 0.7 : s,
            height: maskable ? s * 0.7 : s,
            borderRadius: maskable ? 0 : s * 0.22,
            background: "#1d4ed8",
            color: "#ffffff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: (maskable ? s * 0.7 : s) * 0.68,
            fontWeight: 700,
            fontFamily: "sans-serif",
          }}
        >
          P
        </div>
      </div>
    ),
    { width: s, height: s },
  );
}
