import { tIcon } from "@/lib/icon";

// The browser tab icon. 64 pixels, so it is still sharp on high-density screens.
export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default function Icon() {
  return tIcon(64, true);
}
