"use client";
import { useEffect, useRef } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import type { GeoJSONSource, Map as MlMap } from "maplibre-gl";
import type { Place } from "../lib/api";

// Map provider adapter: swap the style URL (or this component) to change providers.
const STYLE = "https://tiles.openfreemap.org/styles/positron";

export function PlaceMap({ places, tall }: { places: Place[]; tall?: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const key = JSON.stringify(places.map((p) => [p.id, p.latitude, p.longitude]));
  useEffect(() => {
    let map: MlMap | null = null, gone = false;
    void import("maplibre-gl").then((ml) => {
      if (gone || !el.current) return;
      const located = places.filter((p) => p.latitude !== null && p.longitude !== null);
      try {
        map = new ml.Map({ container: el.current, style: STYLE, center: [20, 30], zoom: 1.2, attributionControl: { compact: true } });
      } catch {
        el.current.textContent = "The map can’t be shown in this browser.";
        return;
      }
      const m = map;
      m.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
      if (located.length === 1) m.jumpTo({ center: [located[0]!.longitude!, located[0]!.latitude!], zoom: 13 });
      else if (located.length > 1) {
        const b = new ml.LngLatBounds();
        located.forEach((p) => b.extend([p.longitude!, p.latitude!]));
        m.fitBounds(b, { padding: 56, maxZoom: 14, duration: 0 });
      }
      m.on("load", () => {
        m.addSource("places", {
          type: "geojson", cluster: true, clusterRadius: 44,
          data: { type: "FeatureCollection", features: located.map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: [p.longitude!, p.latitude!] }, properties: { name: p.name, address: p.address ?? "" } })) },
        });
        m.addLayer({ id: "clusters", type: "circle", source: "places", filter: ["has", "point_count"], paint: { "circle-color": "#9C3F24", "circle-radius": 18, "circle-stroke-width": 3, "circle-stroke-color": "#FFFDF9" } });
        m.addLayer({ id: "cluster-count", type: "symbol", source: "places", filter: ["has", "point_count"], layout: { "text-field": "{point_count_abbreviated}", "text-font": ["Noto Sans Regular"], "text-size": 13 }, paint: { "text-color": "#FFFDF9" } });
        m.addLayer({ id: "points", type: "circle", source: "places", filter: ["!", ["has", "point_count"]], paint: { "circle-color": "#9C3F24", "circle-radius": 9, "circle-stroke-width": 3, "circle-stroke-color": "#FFFDF9" } });
        m.on("click", "clusters", (e) => {
          const f = e.features?.[0];
          if (!f || f.geometry.type !== "Point") return;
          const center = f.geometry.coordinates as [number, number];
          void (m.getSource("places") as GeoJSONSource).getClusterExpansionZoom(f.properties.cluster_id).then((zoom) => m.easeTo({ center, zoom }));
        });
        m.on("click", "points", (e) => {
          const f = e.features?.[0];
          if (!f || f.geometry.type !== "Point") return;
          const box = document.createElement("div");
          box.className = "popup";
          const b = document.createElement("strong"); b.textContent = String(f.properties.name);
          const s = document.createElement("span"); s.textContent = String(f.properties.address);
          box.append(b, s);
          new ml.Popup({ offset: 14 }).setLngLat(f.geometry.coordinates as [number, number]).setDOMContent(box).addTo(m);
        });
      });
    });
    return () => { gone = true; map?.remove(); };
  }, [key]); // eslint-disable-line
  return <div ref={el} className={tall ? "map tall" : "map"} />;
}
