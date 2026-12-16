export interface Palette {
  background: string; surface: string; surfaceMuted: string;
  text: string; textMuted: string; border: string;
  accent: string; onAccent: string;
}
export const themes: Record<"light" | "dark", Palette> = {
  light: { background: "#F6F2EA", surface: "#FFFDF9", surfaceMuted: "#ECE5D8", text: "#1D1B17", textMuted: "#625C51", border: "#E0D8C9", accent: "#9C3F24", onAccent: "#FFFDF9" },
  dark: { background: "#141310", surface: "#1E1C18", surfaceMuted: "#2A2721", text: "#F3EEE3", textMuted: "#B4AC9D", border: "#35312A", accent: "#E58A6B", onAccent: "#1D1008" },
};
export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 } as const;
export const radius = { sm: 8, md: 14, lg: 22, full: 999 } as const;
export const type = {
  display: { size: 34, line: 40 }, title: { size: 24, line: 30 },
  body: { size: 16, line: 24 }, label: { size: 14, line: 20 }, caption: { size: 12, line: 16 },
} as const;
export const elevation = {
  none: { y: 0, blur: 0, opacity: 0 },
  raised: { y: 6, blur: 20, opacity: 0.08 },
} as const;
