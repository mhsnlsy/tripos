import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Linking, Modal, Pressable, View, useColorScheme, type StyleProp, type ViewStyle } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { radius, themes } from "@tripos/design-system";
import { mapsPlaceUrl } from "../lib/format";
import { IconButton, InScroll, T, usePalette } from "./ui";

export interface MapPlace { id: string; name: string; address?: string | null; latitude: number | null; longitude: number | null }

// Map provider adapter: MapLibre GL JS with OpenFreeMap tiles, the same as the website.
// It runs in a WebView so the app needs no native map SDK. Swap the style URLs to change providers.
const MAPLIBRE = "https://unpkg.com/maplibre-gl@5.24.2/dist";
// One light style for both themes. In dark theme the map is turned dark with a filter on its canvas, which keeps
// streets and labels readable (the dark style was nearly black on phones) and keeps the pins' colours close.
const STYLE = "https://tiles.openfreemap.org/styles/positron";

function html(dark: boolean, popups: boolean) {
  const c = themes[dark ? "dark" : "light"];
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="${MAPLIBRE}/maplibre-gl.css">
<style>html,body,#m{margin:0;height:100%;background:${c.surfaceMuted}}
.maplibregl-popup-content{font:13px/1.35 system-ui,sans-serif;border-radius:10px;padding:10px 12px;background:${c.surface};color:${c.text}}
.maplibregl-popup-tip{border-top-color:${c.surface}!important;border-bottom-color:${c.surface}!important}
.p strong{display:block;font-weight:600}.p span{display:block;color:${c.textMuted};margin-top:2px}
.p a{display:block;margin-top:6px;color:${c.accent};text-decoration:none;font-weight:500}
#note{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:${c.textMuted};font:14px system-ui}
${dark ? ".maplibregl-canvas{filter:invert(1) hue-rotate(180deg) brightness(.9) contrast(.9)}" : ""}
.maplibregl-ctrl-attrib{background:${c.surface}cc!important;color:${c.textMuted};font:10px system-ui}
.maplibregl-ctrl-attrib a{color:${c.textMuted}}.maplibregl-ctrl-attrib-button{filter:${dark ? "invert(1)" : "none"}}</style></head>
<body><div id="m"></div><div id="note" hidden></div><div id="dbg" style="position:absolute;left:0;top:0;width:1px;height:1px;overflow:hidden;opacity:0.01;pointer-events:none">mapdbg</div>
<script src="${MAPLIBRE}/maplibre-gl.js"></script>
<script>
const post=(m)=>window.ReactNativeWebView.postMessage(JSON.stringify(m));
let map,data={places:[],numbered:false},ready=false,popup,sel=null;
function esc(s){return String(s??"").replace(/[&<>"]/g,(x)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[x]))}
function show(d){
  data=d; if(!ready) return;
  const pts=d.places.filter(p=>p.latitude!==null&&p.longitude!==null);
  const f=pts.map((p,i)=>({type:"Feature",geometry:{type:"Point",coordinates:[p.longitude,p.latitude]},properties:{id:p.id,n:String(i+1)}}));
  map.getSource("places").setData({type:"FeatureCollection",features:f});
  map.getSource("route").setData({type:"Feature",properties:{},geometry:{type:"LineString",coordinates:d.numbered&&pts.length>1?pts.map(p=>[p.longitude,p.latitude]):[]}});
  map.setLayoutProperty("numbers","visibility",d.numbered?"visible":"none");
  paintSel();
  if(pts.length===1) map.jumpTo({center:[pts[0].longitude,pts[0].latitude],zoom:14});
  else if(pts.length>1){const b=new maplibregl.LngLatBounds();pts.forEach(p=>b.extend([p.longitude,p.latitude]));map.fitBounds(b,{padding:50,maxZoom:15,duration:0});}
}
function paintSel(){
  const r=data.numbered?11:8;
  map.setPaintProperty("points","circle-radius",["case",["==",["get","id"],sel||""],r+5,r]);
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
  sel=id; paintSel();
  map.easeTo({center:[p.longitude,p.latitude],zoom:Math.max(map.getZoom(),14),duration:500}); if(${popups}) card(id);
}
window.tripos={show,focus};
try{
  map=new maplibregl.Map({container:"m",style:"${STYLE}",center:[20,30],zoom:1.2,attributionControl:false});
  map.addControl(new maplibregl.AttributionControl({compact:true}),"top-right");
  map.on("load",()=>{
    map.addSource("route",{type:"geojson",data:{type:"Feature",properties:{},geometry:{type:"LineString",coordinates:[]}}});
    map.addLayer({id:"route",type:"line",source:"route",layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":"${c.accent}","line-width":2.5,"line-opacity":0.75,"line-dasharray":[0.5,2]}});
    map.addSource("places",{type:"geojson",data:{type:"FeatureCollection",features:[]}});
    map.addLayer({id:"points",type:"circle",source:"places",paint:{"circle-color":"${c.accent}","circle-radius":8,"circle-stroke-width":2.5,"circle-stroke-color":"${c.surface}"}});
    map.addLayer({id:"numbers",type:"symbol",source:"places",layout:{"text-field":["get","n"],"text-font":["Noto Sans Bold"],"text-size":11,"text-allow-overlap":true},paint:{"text-color":"${c.onAccent}"}});
    map.on("click","points",(e)=>{const id=e.features&&e.features[0]&&e.features[0].properties.id;if(id){sel=id;paintSel();if(${popups})card(id);post({type:"select",id})}});
    ready=true; show(data); post({type:"ready"});
  });
  map.on("error",(e)=>post({type:"error",message:String(e&&e.error&&e.error.message||e)}));
  // A tiny, invisible line that the emulator test reads to see whether touches reach the map and move it.
  const k={ts:0,tm:0,pc:0,dr:0,mv:0,mts:0,mtm:0,tgt:"",can:"",pcAt:-1,ms:0};
  const say=()=>{const c=document.querySelector(".maplibregl-canvas-container");document.getElementById("dbg").textContent="mapdbg "+JSON.stringify(k)+" ta="+(c?getComputedStyle(c).touchAction:"-")+" dp="+map.dragPan.isEnabled()};
  document.addEventListener("touchstart",(e)=>{k.ts++;const t=e.target;k.tgt=(t.tagName||"")+"."+String(t.className||"").slice(0,40)+" ta="+getComputedStyle(t).touchAction;say()},{passive:true,capture:true});
  document.addEventListener("touchmove",(e)=>{k.tm++;if(k.tm===1)k.can=String(e.cancelable);if(k.tm===5)k.can+=","+e.cancelable;say()},{passive:true,capture:true});
  document.addEventListener("pointercancel",()=>{k.pc++;if(k.pcAt<0)k.pcAt=k.tm;say()},{passive:true,capture:true});
  map.on("touchstart",()=>{k.mts++;say()});
  map.on("touchmove",()=>{k.mtm++;say()});
  map.on("movestart",()=>{k.ms++;say()});
  map.on("dragstart",()=>{k.dr++;say()});
  map.on("moveend",(e)=>{if(e.originalEvent){k.mv++;say()}});
}catch(e){const n=document.getElementById("note");n.hidden=false;n.textContent="Harita bu cihazda gösterilemiyor.";post({type:"error",message:String(e)})}
</script></body></html>`;
}

/**
 * Places on a map. `numbered` draws stop numbers and the walking order (trip days).
 * `focus` flies to one place and opens its card; `onSelect` reports a tap on a pin.
 */
export function PlaceMap({ places, numbered, focus, onSelect, height = 300, style, popups = true }: {
  places: MapPlace[]; numbered?: boolean; focus?: string | null; onSelect?: (id: string) => void; height?: number | "100%"; style?: StyleProp<ViewStyle>;
  /** Off where cards beside the map already show the chosen place, so it isn't shown twice. */
  popups?: boolean;
}) {
  const c = usePalette();
  const dark = useColorScheme() === "dark";
  const web = useRef<WebView>(null);
  const [ready, setReady] = useState(false);
  const source = useMemo(() => ({ html: html(dark, popups), baseUrl: "https://tripos.muhsinulusoy.dev/" }), [dark, popups]);
  // Inside a scrolling page the map is a preview: a drag scrolls the page, a tap opens the map full screen to move around in.
  const preview = useContext(InScroll);
  const [full, setFull] = useState(false);
  const inset = useSafeAreaInsets();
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
      <View style={{ flex: 1 }} pointerEvents={preview ? "none" : "auto"}>
      <WebView ref={web} source={source} originWhitelist={["https://*"]} onMessage={onMessage} javaScriptEnabled domStorageEnabled
        setSupportMultipleWindows={false} overScrollMode="never" nestedScrollEnabled
        onShouldStartLoadWithRequest={(r) => {
          // The map page itself loads; any link in it (map credits) opens in the browser instead.
          if (r.url === source.baseUrl || r.url === "about:blank" || r.url.startsWith("data:")) return true;
          if (r.url.startsWith("https://")) void Linking.openURL(r.url);
          return false;
        }}
        style={{ backgroundColor: "transparent" }} />
      </View>
      {preview && !!located.length && (
        <Pressable accessibilityRole="button" accessibilityLabel="Haritayı tam ekran aç" onPress={() => setFull(true)} style={{ position: "absolute", inset: 0 }}>
          <View style={{ position: "absolute", right: 10, bottom: 10, flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>
            <Feather name="maximize-2" size={13} color={c.text} />
            <T size="label" weight="medium">Haritayı aç</T>
          </View>
        </Pressable>
      )}
      {full && (
        <Modal animationType="slide" onRequestClose={() => setFull(false)} statusBarTranslucent>
          <InScroll.Provider value={false}>
            <View style={{ flex: 1, backgroundColor: c.background, paddingTop: inset.top }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", paddingHorizontal: 12, paddingVertical: 6 }}>
                <IconButton icon="x" label="Haritayı kapat" onPress={() => setFull(false)} />
              </View>
              <PlaceMap places={places} numbered={numbered} focus={focus} onSelect={onSelect} height="100%" style={{ flex: 1, borderRadius: 0, borderWidth: 0 }} />
            </View>
          </InScroll.Provider>
        </Modal>
      )}
      {!located.length && (
        <View pointerEvents="none" style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center" }}>
          <T size="label" tone="muted">Haritada gösterilecek bir şey yok.</T>
        </View>
      )}
    </View>
  );
}
