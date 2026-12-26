import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** The brand symbol as the home-screen icon. */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#12294A", position: "relative" }}>
        <div style={{ position: "absolute", left: 40, top: 40, width: 66, height: 66, borderRadius: 66, border: "17px solid #FFFFFF" }} />
        <div style={{ position: "absolute", left: 74, top: 74, width: 66, height: 66, borderRadius: 66, border: "17px solid #9CC2EE" }} />
      </div>
    ),
    size,
  );
}
