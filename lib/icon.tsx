import { ImageResponse } from "next/og";

// The site's icon: a rounded box in the terminal's green with a dark T. The T
// is two plain rectangles rather than a letter from a font, so it stays crisp
// at the 16 pixels of a browser tab.
export function tIcon(size: number, rounded: boolean) {
  const unit = size / 8;
  return new ImageResponse(
    (
      <div
        style={{
          width: size,
          height: size,
          display: "flex",
          position: "relative",
          background: "#7db46c",
          borderRadius: rounded ? size * 0.22 : 0,
        }}
      >
        <div style={{ position: "absolute", left: unit * 2, top: unit * 2, width: unit * 4, height: unit, background: "#0c0c0c" }} />
        <div style={{ position: "absolute", left: unit * 3.5, top: unit * 2, width: unit, height: unit * 4, background: "#0c0c0c" }} />
      </div>
    ),
    { width: size, height: size }
  );
}
