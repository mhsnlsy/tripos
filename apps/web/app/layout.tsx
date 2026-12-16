import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/inter";
import "./globals.css";
import { themes, space, radius, type Palette } from "@tripos/design-system";
import { Nav } from "../components/nav";
import { Providers } from "../components/providers";

export const metadata: Metadata = { title: "TripOS", description: "Your entire trip. One intelligent system.", manifest: "/manifest.webmanifest", icons: { icon: "/icon-192.png", apple: "/icon-192.png" } };
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#F6F2EA" }, { media: "(prefers-color-scheme: dark)", color: "#141310" }] };

const vars = (p: Palette) => Object.entries(p).map(([k, v]) => `--${k}:${v};`).join("");
const scale = (prefix: string, o: Record<string, number>) => Object.entries(o).map(([k, v]) => `--${prefix}-${k}:${v}px;`).join("");
const tokens = `:root{${vars(themes.light)}${scale("space", space)}${scale("radius", radius)}}@media (prefers-color-scheme:dark){:root{${vars(themes.dark)}}}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <style>{tokens}</style>
        <Providers>
          <div className="shell">
            <Nav />
            <main>{children}</main>
          </div>
        </Providers>
      </body>
    </html>
  );
}
