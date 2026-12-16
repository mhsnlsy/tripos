import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/inter";
import "./globals.css";
import { themes, space, radius, type Palette } from "@tripos/design-system";
import { Nav } from "../components/nav";

export const metadata: Metadata = { title: "TripOS", description: "Your entire trip. One intelligent system." };

const vars = (p: Palette) => Object.entries(p).map(([k, v]) => `--${k}:${v};`).join("");
const scale = (prefix: string, o: Record<string, number>) => Object.entries(o).map(([k, v]) => `--${prefix}-${k}:${v}px;`).join("");
const tokens = `:root{${vars(themes.light)}${scale("space", space)}${scale("radius", radius)}}@media (prefers-color-scheme:dark){:root{${vars(themes.dark)}}}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <style>{tokens}</style>
        <div className="shell">
          <Nav />
          <main>{children}</main>
        </div>
      </body>
    </html>
  );
}
