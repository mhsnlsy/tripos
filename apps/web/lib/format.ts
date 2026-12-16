const day = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", timeZone: "UTC" });
const d = (s: string) => day.format(new Date(s + "T00:00:00Z"));
export const dateRange = (a: string | null, b: string | null) =>
  a && b ? (a === b ? d(a) : `${d(a)} – ${d(b)}`) : a ? d(a) : "Dates not set";
export const shortDate = d;
export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
export const categoryLabel: Record<string, string> = {
  restaurant: "Restaurant", cafe: "Café", bar: "Bar", hotel: "Hotel", museum: "Museum", historic: "Historic", nature: "Nature",
  neighborhood: "Neighborhood", viewpoint: "Viewpoint", beach: "Beach", attraction: "Attraction", shop: "Shop", other: "Place",
};
