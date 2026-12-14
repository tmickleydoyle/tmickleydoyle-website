import { tIcon } from "@/lib/icon";

// The icon iPhones and iPads use on the home screen. iOS rounds the corners
// itself, so this one fills the whole square.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return tIcon(180, false);
}
