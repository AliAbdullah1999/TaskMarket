import { ImageResponse } from "next/og";
import { APP_NAME } from "@/lib/constants";

export const alt = `${APP_NAME}: Skills first. Connect directly.`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The card shown when a link to the site is shared. Light, with the symbol, name and tagline. */
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#F3F6FB", padding: 80, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <div style={{ width: 88, height: 88, borderRadius: 16, background: "#12294A", display: "flex", position: "relative" }}>
            <div style={{ position: "absolute", left: 20, top: 20, width: 32, height: 32, borderRadius: 32, border: "8px solid #FFFFFF" }} />
            <div style={{ position: "absolute", left: 36, top: 36, width: 32, height: 32, borderRadius: 32, border: "8px solid #9CC2EE" }} />
          </div>
          <div style={{ fontSize: 44, fontWeight: 700, color: "#1F2A3A" }}>{APP_NAME}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 76, fontWeight: 700, color: "#1F2A3A", lineHeight: 1.1 }}>Skills first.</div>
          <div style={{ fontSize: 76, fontWeight: 700, color: "#1D5FB4", lineHeight: 1.1 }}>Connect directly.</div>
          <div style={{ marginTop: 28, fontSize: 30, color: "#617080" }}>Find skilled workers and professionals across Pakistan.</div>
        </div>
      </div>
    ),
    size,
  );
}
