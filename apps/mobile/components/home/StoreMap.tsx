import { router } from "expo-router";
import { useMemo } from "react";
import { ActivityIndicator, View } from "react-native";
import { WebView } from "react-native-webview";
import { ErrorNote, T, useColors } from "../ui";
import { useStores } from "./StoresPage";

/**
 * Map view for Home > Stores: a dark OpenStreetMap (Leaflet in a web view, so no new native code) with a pin
 * at each store's city. Tapping a pin shows the store; tapping that opens its profile. City-level only.
 */
export function StoreMap() {
  const c = useColors();
  const { stores, loading, err } = useStores("default", true);
  const pins = stores.filter((s) => s.pin);
  const html = useMemo(() => {
    const data = pins.map((s) => ({ h: s.owner.handle, n: s.name, l: s.location ?? "", live: !!s.liveStreamId, img: /^https:\/\//.test(s.logoUrl ?? s.owner.avatarUrl ?? "") ? (s.logoUrl ?? s.owner.avatarUrl) : null, lat: s.pin!.lat, lng: s.pin!.lng }));
    // Store text goes in with textContent (never as HTML), and the JSON is escaped so it can't close the script tag.
    const json = JSON.stringify(data).replace(/</g, "\\u003c");
    return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
html,body,#m{margin:0;height:100%;background:${c.paper}}
.pin{width:40px;height:40px;border-radius:50%;border:3px solid ${c.brandLight};background:${c.brand} center/cover no-repeat;box-shadow:0 2px 8px rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;color:#fff;font:800 15px -apple-system,sans-serif}
.pin.live{border-color:${c.live}}
.leaflet-popup-content-wrapper,.leaflet-popup-tip{background:${c.card};color:${c.ink}}
.pop{font:14px -apple-system,sans-serif;min-width:140px}.pop b{display:block;font-size:16px}.pop span{color:${c.muted}}.pop a{display:block;margin-top:8px;color:${c.brandLight};font-weight:700;text-decoration:none}
.leaflet-control-attribution{background:rgba(3,6,10,.7)!important;color:${c.muted}}.leaflet-control-attribution a{color:${c.muted}}
</style></head><body><div id="m"></div><script>
var stores=${json};
var map=L.map('m',{zoomControl:false,attributionControl:true}).setView([39.5,-98.35],4);
L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',{maxZoom:18,attribution:'&copy; OpenStreetMap &copy; CARTO'}).addTo(map);
var b=[];
stores.forEach(function(s,i){
  var el=document.createElement('div');el.className='pin'+(s.live?' live':'');
  if(s.img){el.style.backgroundImage='url("'+encodeURI(s.img)+'")';}else{el.textContent=(s.n||'?').charAt(0).toUpperCase();}
  // Stores in the same city fan out a little so every pin can be tapped.
  var j=stores.slice(0,i).filter(function(o){return o.lat===s.lat&&o.lng===s.lng}).length;
  var ll=[s.lat+j*0.012,s.lng+j*0.016];
  var m=L.marker(ll,{icon:L.divIcon({html:el.outerHTML,className:'',iconSize:[40,40],iconAnchor:[20,20]})}).addTo(map);
  var p=document.createElement('div');p.className='pop';
  var t=document.createElement('b');t.textContent=s.n;p.appendChild(t);
  var l=document.createElement('span');l.textContent=(s.live?'Live now · ':'')+s.l;p.appendChild(l);
  var a=document.createElement('a');a.href='#';a.textContent='Visit store \\u203A';
  a.onclick=function(e){e.preventDefault();window.ReactNativeWebView.postMessage(s.h)};p.appendChild(a);
  m.bindPopup(p);b.push(ll);
});
if(b.length)map.fitBounds(b,{padding:[50,50],maxZoom:10});
</script></body></html>`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(pins.map((p) => [p.sellerId, p.pin, p.liveStreamId]))]);

  if (loading && !stores.length) return <ActivityIndicator color={c.brand} style={{ marginTop: 40 }} />;
  return (
    <View style={{ flex: 1 }}>
      <WebView
        originWhitelist={["*"]}
        source={{ html }}
        style={{ flex: 1, backgroundColor: c.paper }}
        onMessage={(e) => /^[a-z0-9_]{1,30}$/.test(e.nativeEvent.data) && router.push(`/u/${e.nativeEvent.data}`)}
        onShouldStartLoadWithRequest={(r) => r.url === "about:blank" || r.url.startsWith("data:") || r.navigationType !== "click"}
        setSupportMultipleWindows={false}
      />
      <View pointerEvents="none" style={{ position: "absolute", top: 10, left: 12, right: 12, alignItems: "center", gap: 6 }}>
        <ErrorNote error={err} />
        <View style={{ backgroundColor: "rgba(11,19,28,0.92)", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
          <T size={13} weight="700">{pins.length ? `${pins.length} ${pins.length === 1 ? "store" : "stores"} on the map` : "No store locations yet"}{stores.length > pins.length ? ` · ${stores.length - pins.length} without a location yet` : ""}</T>
        </View>
      </View>
    </View>
  );
}
