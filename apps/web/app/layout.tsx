import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./globals.css";
import { themes, space, radius, type Palette } from "@tripos/design-system";
import { CaptureProvider } from "../components/capture";
import { DemoBanner } from "../components/demo";
import { Sidebar, Tabbar, Topbar } from "../components/nav";
import { Providers } from "../components/providers";

export const metadata: Metadata = {
  title: { default: "TripOS", template: "%s · TripOS" },
  description: "Saw a place online? TripOS finds it, checks it on the map and keeps it for your trip.",
  manifest: "/manifest.webmanifest",
  icons: { icon: [{ url: "/favicon.svg", type: "image/svg+xml" }, { url: "/icon-192.png", sizes: "192x192" }], apple: "/apple-touch-icon.png" },
};
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: themes.light.background }, { media: "(prefers-color-scheme: dark)", color: themes.dark.background }] };

const vars = (p: Palette) => Object.entries(p).map(([k, v]) => `--${k}:${v};`).join("");
const scale = (prefix: string, o: Record<string, number>) => Object.entries(o).map(([k, v]) => `--${prefix}-${k}:${v}px;`).join("");
const tokens = `:root{color-scheme:light dark;${vars(themes.light)}${scale("space", space)}${scale("radius", radius)}}@media (prefers-color-scheme:dark){:root{${vars(themes.dark)}}}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <style>{tokens}</style>
        <Providers>
          <CaptureProvider>
            <div className="shell">
              <Sidebar />
              <div className="canvas">
                <Topbar />
                <DemoBanner />
                <main style={{ display: "contents" }}>{children}</main>
              </div>
              <Tabbar />
            </div>
          </CaptureProvider>
        </Providers>
      </body>
    </html>
  );
}
