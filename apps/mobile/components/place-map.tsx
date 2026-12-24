import { useEffect, useMemo, useRef, useState } from "react";
import { Linking, View, useColorScheme, type StyleProp, type ViewStyle } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { radius, themes } from "@tripos/design-system";
import { mapsPlaceUrl } from "../lib/format";
import { T, usePalette } from "./ui";

export interface MapPlace { id: string; name: string; address?: string | null; latitude: number | null; longitude: number | null }

// Map provider adapter: MapLibre GL JS with OpenFreeMap tiles, the same as the website.
// It runs in a WebView so the app needs no native map SDK. Swap the style URLs to change providers.
const MAPLIBRE = "https://unpkg.com/maplibre-gl@5.24.2/dist";
const STYLES = { light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/dark" };

function html(dark: boolean) {
  const c = themes[dark ? "dark" : "light"];
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="${MAPLIBRE}/maplibre-gl.css">
<style>html,body,#m{margin:0;height:100%;background:${c.surfaceMuted}}
.maplibregl-popup-content{font:13px/1.35 system-ui,sans-serif;border-radius:10px;padding:10px 12px;background:${c.surface};color:${c.text}}
.maplibregl-popup-tip{border-top-color:${c.surface}!important;border-bottom-color:${c.surface}!important}
.p strong{display:block;font-weight:600}.p span{display:block;color:${c.textMuted};margin-top:2px}
.p a{display:block;margin-top:6px;color:${c.accent};text-decoration:none;font-weight:500}
#note{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:${c.textMuted};font:14px system-ui}</style></head>
<body><div id="m"></div><div id="note" hidden></div>
<script src="${MAPLIBRE}/maplibre-gl.js"></script>
<script>
const post=(m)=>window.ReactNativeWebView.postMessage(JSON.stringify(m));
let map,data={places:[],numbered:false},ready=false,popup;
function esc(s){return String(s??"").replace(/[&<>"]/g,(x)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[x]))}
function show(d){
  data=d; if(!ready) return;
  const pts=d.places.filter(p=>p.latitude!==null&&p.longitude!==null);
  const f=pts.map((p,i)=>({type:"Feature",geometry:{type:"Point",coordinates:[p.longitude,p.latitude]},properties:{id:p.id,n:String(i+1)}}));
  map.getSource("places").setData({type:"FeatureCollection",features:f});
  map.getSource("route").setData({type:"Feature",properties:{},geometry:{type:"LineString",coordinates:d.numbered&&pts.length>1?pts.map(p=>[p.longitude,p.latitude]):[]}});
  map.setLayoutProperty("numbers","visibility",d.numbered?"visible":"none");
  map.setPaintProperty("points","circle-radius",d.numbered?11:8);
  if(pts.length===1) map.jumpTo({center:[pts[0].longitude,pts[0].latitude],zoom:14});
  else if(pts.length>1){const b=new maplibregl.LngLatBounds();pts.forEach(p=>b.extend([p.longitude,p.latitude]));map.fitBounds(b,{padding:50,maxZoom:15,duration:0});}
}
function card(id){
  const p=data.places.find(x=>x.id===id); if(!p||p.latitude===null) return;
  popup&&popup.remove();
  popup=new maplibregl.Popup({offset:14,closeButton:false,maxWidth:"240px"}).setLngLat([p.longitude,p.latitude])
    .setHTML('<div class="p"><strong>'+esc(p.name)+'</strong>'+(p.address?'<span>'+esc(p.address)+'</span>':'')+'<a href="#" id="gm">Google Haritalar’da aç ↗</a></div>').addTo(map);
  document.getElementById("gm").onclick=(e)=>{e.preventDefault();post({type:"open",id})};
}
function focus(id){
  const p=data.places.find(x=>x.id===id); if(!ready||!p||p.latitude===null) return;
  map.easeTo({center:[p.longitude,p.latitude],zoom:Math.max(map.getZoom(),15),duration:500}); card(id);
}
window.tripos={show,focus};
try{
  map=new maplibregl.Map({container:"m",style:"${dark ? STYLES.dark : STYLES.light}",center:[20,30],zoom:1.2,attributionControl:{compact:true}});
  map.on("load",()=>{
    map.addSource("route",{type:"geojson",data:{type:"Feature",properties:{},geometry:{type:"LineString",coordinates:[]}}});
    map.addLayer({id:"route",type:"line",source:"route",layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":"${c.accent}","line-width":2.5,"line-opacity":0.75,"line-dasharray":[0.5,2]}});
    map.addSource("places",{type:"geojson",data:{type:"FeatureCollection",features:[]}});
    map.addLayer({id:"points",type:"circle",source:"places",paint:{"circle-color":"${c.accent}","circle-radius":8,"circle-stroke-width":2.5,"circle-stroke-color":"${c.surface}"}});
    map.addLayer({id:"numbers",type:"symbol",source:"places",layout:{"text-field":["get","n"],"text-font":["Noto Sans Bold"],"text-size":11,"text-allow-overlap":true},paint:{"text-color":"${c.onAccent}"}});
    map.on("click","points",(e)=>{const id=e.features&&e.features[0]&&e.features[0].properties.id;if(id){card(id);post({type:"select",id})}});
    ready=true; show(data); post({type:"ready"});
  });
  // If the dark map style can't be loaded, show the light one rather than an empty map.
  let fellBack=false;
  const fallback=()=>{if(${dark}&&!ready&&!fellBack){fellBack=true;map.setStyle("${STYLES.light}")}};
  map.on("error",(e)=>{post({type:"error",message:String(e&&e.error&&e.error.message||e)});fallback()});
  setTimeout(fallback,8000);
}catch(e){const n=document.getElementById("note");n.hidden=false;n.textContent="Harita bu cihazda gösterilemiyor.";post({type:"error",message:String(e)})}
</script></body></html>`;
}

/**
 * Places on a map. `numbered` draws stop numbers and the walking order (trip days).
 * `focus` flies to one place and opens its card; `onSelect` reports a tap on a pin.
 */
export function PlaceMap({ places, numbered, focus, onSelect, height = 300, style }: {
  places: MapPlace[]; numbered?: boolean; focus?: string | null; onSelect?: (id: string) => void; height?: number | "100%"; style?: StyleProp<ViewStyle>;
}) {
  const c = usePalette();
  const dark = useColorScheme() === "dark";
  const web = useRef<WebView>(null);
  const [ready, setReady] = useState(false);
  const source = useMemo(() => ({ html: html(dark), baseUrl: "https://tripos.muhsinulusoy.dev/" }), [dark]);
  const located = places.filter((p) => p.latitude !== null && p.longitude !== null);
  const payload = JSON.stringify({ places: located.map(({ id, name, address, latitude, longitude }) => ({ id, name, address: address ?? null, latitude, longitude })), numbered: !!numbered });

  useEffect(() => { if (ready) web.current?.injectJavaScript(`window.tripos.show(${payload});true;`); }, [ready, payload]);
  useEffect(() => { if (ready && focus) web.current?.injectJavaScript(`window.tripos.focus(${JSON.stringify(focus)});true;`); }, [ready, focus]);

  const onMessage = (e: WebViewMessageEvent) => {
    let m: { type: string; id?: string };
    try { m = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (m.type === "ready") setReady(true);
    if (m.type === "select" && m.id) onSelect?.(m.id);
    if (m.type === "open" && m.id) { const p = located.find((x) => x.id === m.id); if (p) void Linking.openURL(mapsPlaceUrl(p)); }
  };

  return (
    <View style={[{ height, borderRadius: radius.lg, overflow: "hidden", borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceMuted }, style]}
      accessibilityLabel={`${located.length} yerli harita`}>
      <WebView ref={web} source={source} originWhitelist={["https://*"]} onMessage={onMessage} javaScriptEnabled domStorageEnabled
        setSupportMultipleWindows={false} overScrollMode="never" nestedScrollEnabled
        onShouldStartLoadWithRequest={(r) => {
          // The map page itself loads; any link in it (map credits) opens in the browser instead.
          if (r.url === source.baseUrl || r.url === "about:blank" || r.url.startsWith("data:")) return true;
          if (r.url.startsWith("https://")) void Linking.openURL(r.url);
          return false;
        }}
        style={{ backgroundColor: "transparent" }} />
      {!located.length && (
        <View pointerEvents="none" style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center" }}>
          <T size="label" tone="muted">Haritada gösterilecek bir şey yok.</T>
        </View>
      )}
    </View>
  );
}
