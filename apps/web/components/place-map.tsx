"use client";
import { useEffect, useRef } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import type { GeoJSONSource, Map as MlMap, Marker, Popup } from "maplibre-gl";
import { mapsPlaceUrl } from "../lib/format";

export interface MapPlace { id: string; name: string; address?: string | null; latitude: number | null; longitude: number | null }

// Map provider adapter: swap the style URLs (or this component) to change providers.
const STYLES = { light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/dark" };
const cssVar = (name: string, fallback: string) =>
  (typeof window === "undefined" ? "" : getComputedStyle(document.documentElement).getPropertyValue(name).trim()) || fallback;

/**
 * Saved places on a map. `numbered` draws stop numbers and the walking order as a line (trip days).
 * `pins` (light style, dimmed by CSS in dark mode, where the dark style is hard to read) numbers every place to match the list beside the map, without a line or cards, and offers "where am I".
 * `lines` draws the order of each day of a programme under the pins.
 * `focus` flies to one place and opens its card; `onSelect` reports a click on a pin.
 */
export function PlaceMap({ places, tall, numbered, pins, lines, focus, onSelect, className }: {
  places: MapPlace[]; tall?: boolean; numbered?: boolean; pins?: boolean; lines?: [number, number][][]; focus?: string | null; onSelect?: (id: string) => void; className?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const popup = useRef<Popup | null>(null);
  const markers = useRef(new Map<string, Marker>());
  const lib = useRef<typeof import("maplibre-gl") | null>(null);
  const select = useRef(onSelect);
  select.current = onSelect;
  const located = places.filter((p) => p.latitude !== null && p.longitude !== null);
  const key = JSON.stringify([numbered, pins, lines, located.map((p) => [p.id, p.latitude, p.longitude])]);

  const showCard = (id: string) => {
    const m = map.current, ml = lib.current;
    const p = located.find((x) => x.id === id);
    if (!m || !ml || !p) return;
    const box = document.createElement("div");
    box.className = "popup";
    const b = document.createElement("strong"); b.textContent = p.name;
    box.append(b);
    if (p.address) { const s = document.createElement("span"); s.textContent = p.address; box.append(s); }
    const a = document.createElement("a"); a.href = mapsPlaceUrl(p); a.target = "_blank"; a.rel = "noreferrer"; a.textContent = "Open in Google Maps ↗";
    box.append(a);
    popup.current?.remove();
    popup.current = new ml.Popup({ offset: 16, closeButton: false, maxWidth: "240px" }).setLngLat([p.longitude!, p.latitude!]).setDOMContent(box).addTo(m);
  };

  useEffect(() => {
    let gone = false;
    void import("maplibre-gl").then((ml) => {
      if (gone || !el.current) return;
      lib.current = ml;
      const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      const accent = cssVar("--accent", "#F0531C"), onAccent = cssVar("--onAccent", "#FFFFFF"), ring = cssVar("--surface", "#FFFFFF");
      let m: MlMap;
      try {
        m = new ml.Map({ container: el.current, style: dark && !pins ? STYLES.dark : STYLES.light, center: [20, 30], zoom: 1.2, attributionControl: { compact: true }, cooperativeGestures: false });
      } catch {
        el.current.innerHTML = '<div class="map-note">The map can’t be shown in this browser.</div>';
        return;
      }
      map.current = m;
      if (pins) m.addControl(new ml.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), "top-right");
      if (!pins || window.matchMedia("(hover: hover)").matches) m.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
      if (located.length === 1) m.jumpTo({ center: [located[0]!.longitude!, located[0]!.latitude!], zoom: 14 });
      else if (located.length > 1) {
        const b = new ml.LngLatBounds();
        located.forEach((p) => b.extend([p.longitude!, p.latitude!]));
        m.fitBounds(b, { padding: pins ? { top: 28, bottom: 58, left: 28, right: 44 } : 60, maxZoom: 15, duration: 0 });
      }
      if (pins) {
        located.forEach((p, i) => {
          const pin = document.createElement("button");
          pin.type = "button";
          pin.className = "pin";
          pin.textContent = String(i + 1);
          pin.setAttribute("aria-label", `${i + 1}. ${p.name}`);
          pin.addEventListener("click", (e) => { e.stopPropagation(); select.current?.(p.id); });
          markers.current.set(p.id, new ml.Marker({ element: pin }).setLngLat([p.longitude!, p.latitude!]).addTo(m));
        });
        if (lines?.length) m.on("load", () => {
          m.addSource("route", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: lines.filter((l) => l.length > 1) } } });
          m.addLayer({ id: "route", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": accent, "line-width": 2.5, "line-opacity": 0.7, "line-dasharray": [0.5, 2] } });
        });
        return;
      }
      m.on("load", () => {
        const features = located.map((p, i) => ({ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [p.longitude!, p.latitude!] }, properties: { id: p.id, n: String(i + 1) } }));
        if (numbered && located.length > 1) {
          m.addSource("route", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: located.map((p) => [p.longitude!, p.latitude!]) } } });
          m.addLayer({ id: "route", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": accent, "line-width": 2.5, "line-opacity": 0.75, "line-dasharray": [0.5, 2] } });
        }
        m.addSource("places", { type: "geojson", cluster: !numbered, clusterRadius: 40, data: { type: "FeatureCollection", features } });
        m.addLayer({ id: "clusters", type: "circle", source: "places", filter: ["has", "point_count"], paint: { "circle-color": dark ? "#EDEDEF" : "#141416", "circle-radius": ["step", ["get", "point_count"], 15, 10, 19, 50, 23], "circle-stroke-width": 3, "circle-stroke-color": ring } });
        m.addLayer({ id: "cluster-count", type: "symbol", source: "places", filter: ["has", "point_count"], layout: { "text-field": "{point_count_abbreviated}", "text-font": ["Noto Sans Bold"], "text-size": 12 }, paint: { "text-color": dark ? "#0D0D0E" : "#FFFFFF" } });
        m.addLayer({ id: "points", type: "circle", source: "places", filter: ["!", ["has", "point_count"]], paint: { "circle-color": accent, "circle-radius": numbered ? 11 : 7, "circle-stroke-width": numbered ? 2.5 : 2.5, "circle-stroke-color": ring } });
        if (numbered) m.addLayer({ id: "numbers", type: "symbol", source: "places", filter: ["!", ["has", "point_count"]], layout: { "text-field": ["get", "n"], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-allow-overlap": true }, paint: { "text-color": onAccent } });
        for (const layer of ["clusters", "points"]) {
          m.on("mouseenter", layer, () => { m.getCanvas().style.cursor = "pointer"; });
          m.on("mouseleave", layer, () => { m.getCanvas().style.cursor = ""; });
        }
        m.on("click", "clusters", (e) => {
          const f = e.features?.[0];
          if (!f || f.geometry.type !== "Point") return;
          const center = f.geometry.coordinates as [number, number];
          void (m.getSource("places") as GeoJSONSource).getClusterExpansionZoom(f.properties.cluster_id).then((zoom) => m.easeTo({ center, zoom }));
        });
        m.on("click", "points", (e) => {
          const id = e.features?.[0]?.properties.id as string | undefined;
          if (!id) return;
          showCard(id);
          select.current?.(id);
        });
      });
    });
    return () => { gone = true; popup.current?.remove(); markers.current.clear(); map.current?.remove(); map.current = null; };
  }, [key]);

  useEffect(() => {
    const m = map.current;
    const p = located.find((x) => x.id === focus);
    markers.current.forEach((marker, id) => marker.getElement().classList.toggle("on", id === focus));
    if (!m || !p) return;
    m.easeTo({ center: [p.longitude!, p.latitude!], zoom: Math.max(m.getZoom(), 15), duration: 600 });
    if (!pins) showCard(p.id);
  }, [focus]);

  return (
    <div className={["map", tall && "tall", className].filter(Boolean).join(" ")}>
      <div ref={el} style={{ position: "absolute", inset: 0 }} />
      {!located.length && <div className="map-note"><span>Nothing to show on the map yet.</span></div>}
    </div>
  );
}
