/**
 * The app opens on the map two people share, and shows only what serves it. Trips, "İki saatim var", "Cuma önerisi" and
 * "Kim önermişti" are hidden, not removed: their pages, data and server side are untouched. false brings the old Home,
 * the Geziler tab and all of them back.
 */
export const simpleHome: boolean = true;
/** What the first tab is called, for Back links that lead to it. */
export const homeName = simpleHome ? "Ortak harita" : "Ana sayfa";
