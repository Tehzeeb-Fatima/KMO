import { ImageResponse } from "next/og";
import { getSharedScore, rankFor } from "./share-data";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "KMO Bazaar Dash score";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSharedScore(id);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(180deg,#5B2A86,#3d1a5c)",
          color: "#fff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ fontSize: 40, fontWeight: 800, color: "#F7941D", letterSpacing: 2 }}>KMO BAZAAR DASH</div>
        <div style={{ fontSize: 56, fontWeight: 800, marginTop: 24 }}>
          {s ? `${s.first_name} scored` : "Can you beat the bazaar?"}
        </div>
        {s ? <div style={{ fontSize: 200, fontWeight: 900, lineHeight: 1, color: "#FFB347" }}>{s.score}</div> : null}
        {s ? <div style={{ fontSize: 44, fontWeight: 700 }}>{rankFor(s.score)}</div> : null}
        <div style={{ fontSize: 34, marginTop: 30, color: "#FFE6CC" }}>
          Beat it and win up to 17% off · karachimartonline.com/game
        </div>
      </div>
    ),
    size,
  );
}
