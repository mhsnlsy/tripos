// TripOS design tokens, shared by web and mobile.
// Neutral surfaces, ink for primary actions, one signal colour (pin) for places and focus.
export interface Palette {
  background: string; surface: string; surfaceMuted: string; surfaceSunken: string;
  text: string; textMuted: string; textFaint: string; border: string; borderStrong: string;
  ink: string; onInk: string;
  accent: string; onAccent: string; accentSoft: string;
  positive: string; positiveSoft: string; caution: string; cautionSoft: string; negative: string; negativeSoft: string;
}
export const themes: Record<"light" | "dark", Palette> = {
  light: {
    background: "#F6F6F4", surface: "#FFFFFF", surfaceMuted: "#EFEFEC", surfaceSunken: "#E9E9E5",
    text: "#141416", textMuted: "#62626A", textFaint: "#9A9AA1", border: "#E4E4E0", borderStrong: "#D3D3CE",
    ink: "#141416", onInk: "#FFFFFF",
    accent: "#F0531C", onAccent: "#FFFFFF", accentSoft: "#FDE9E0",
    positive: "#1D7A4C", positiveSoft: "#E2F2E8", caution: "#9A6400", cautionSoft: "#FBF0D9", negative: "#C0331E", negativeSoft: "#FBE6E2",
  },
  dark: {
    background: "#0D0D0E", surface: "#161618", surfaceMuted: "#1F1F22", surfaceSunken: "#0A0A0B",
    text: "#EDEDEF", textMuted: "#9C9CA4", textFaint: "#6A6A72", border: "#3A2A36", borderStrong: "#4A3644",
    ink: "#EDEDEF", onInk: "#0D0D0E",
    accent: "#FF6A3A", onAccent: "#140702", accentSoft: "#3A1A0F",
    positive: "#5CC98E", positiveSoft: "#12281C", caution: "#E5B55A", cautionSoft: "#2B2210", negative: "#FF8A78", negativeSoft: "#311613",
  },
};
/** Soft colour transitions for the apps (CSS linear-gradient strings), so surfaces and actions are not flat fills. */
export interface Gradients { screen: string; sheet: string; surface: string; surfacePressed: string; accent: string; accentSoft: string; hero: string }
export const gradients: Record<"light" | "dark", Gradients> = {
  light: {
    screen: "linear-gradient(180deg, #FFD3B8 0%, #FBDDEB 24%, #F8EEF2 42%, #F6F6F4 62%)",
    sheet: "linear-gradient(180deg, #FFE0CC 0%, #FBE4EF 30%, #F6F6F4 70%)",
    surface: "linear-gradient(135deg, #FFFFFF 0%, #FFF0E6 60%, #FCE6F0 100%)",
    surfacePressed: "linear-gradient(135deg, #FBE3D4 0%, #F6DCE8 100%)",
    accent: "linear-gradient(120deg, #FF8A3D 0%, #F0531C 45%, #E23C74 100%)",
    accentSoft: "linear-gradient(135deg, #FFDCC7 0%, #F9D2E3 100%)",
    hero: "linear-gradient(135deg, #FFB37A 0%, #F0531C 40%, #C2338F 100%)",
  },
  dark: {
    screen: "linear-gradient(180deg, #5A2232 0%, #3A1838 22%, #1A1222 46%, #0D0D0E 72%)",
    sheet: "linear-gradient(180deg, #4A1E2E 0%, #2A1832 35%, #121114 75%)",
    surface: "linear-gradient(135deg, #34252F 0%, #261D2C 50%, #1A1720 100%)",
    surfacePressed: "linear-gradient(135deg, #46303C 0%, #332638 100%)",
    accent: "linear-gradient(120deg, #FF9A4D 0%, #FF6A3A 45%, #F04A7E 100%)",
    accentSoft: "linear-gradient(135deg, rgba(255,122,61,0.42) 0%, rgba(240,74,126,0.32) 100%)",
    hero: "linear-gradient(135deg, #FF9A4D 0%, #FF5A3A 40%, #B23A9E 100%)",
  },
};
export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 } as const;
export const radius = { sm: 6, md: 10, lg: 14, full: 999 } as const;
export const type = {
  display: { size: 30, line: 36 }, title: { size: 20, line: 26 },
  body: { size: 15, line: 22 }, label: { size: 13, line: 18 }, caption: { size: 12, line: 16 },
} as const;
export const elevation = {
  none: { y: 0, blur: 0, opacity: 0 },
  raised: { y: 1, blur: 3, opacity: 0.06 },
} as const;
