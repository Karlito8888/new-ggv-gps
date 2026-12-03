/**
 * Paint and layout of the app's own layers, shared by both renderers (maplibre-gl on web,
 * @maplibre/maplibre-react-native on mobile). Plain objects, no maplibre import.
 */

/**
 * The route in sign green (`--ggv-color-cta`, mobile `theme.cta`) on a white casing. Maplibre
 * paint takes literals, so the hex is copied here. Green against the basemap: 5.1:1 on land and
 * buildings (#ccc), 4.8:1 on urban green (#9cd3b4), 8.2:1 on white streets; the white arrows on
 * it 8.2:1. Every value clears WCAG 2.2 SC 1.4.11 (3:1), which Google blue (#4285f4) did not.
 */
const ROUTE_COLOR = "#1f5a2e";

export const ROUTE_OUTLINE_LAYOUT = { "line-cap": "round", "line-join": "round" } as const;
export const ROUTE_OUTLINE_PAINT = { "line-color": "#ffffff", "line-width": 8 } as const;

export const ROUTE_LINE_LAYOUT = { "line-cap": "round", "line-join": "round" } as const;
export const ROUTE_LINE_PAINT = { "line-color": ROUTE_COLOR, "line-width": 5 } as const;

export const ROUTE_ARROW_LAYOUT = {
  "symbol-placement": "line",
  "symbol-spacing": 100,
  "icon-image": "route-arrow",
  "icon-size": 0.6,
  "icon-allow-overlap": true,
  "icon-rotation-alignment": "map",
} as const;

export const ARRIVAL_ZONE_PAINT = {
  // 15m radius — convert meters to pixels using zoom-dependent expression
  // At latitude ~14.35°, 1px at zoom 20 ≈ 0.15m, so 15m ≈ 100px at z20
  "circle-radius": ["interpolate", ["exponential", 2], ["zoom"], 15, 6, 17, 25, 19, 63, 20, 100],
  "circle-color": "rgba(31, 90, 46, 0.15)",
  "circle-stroke-color": ROUTE_COLOR,
  "circle-stroke-width": 1,
  "circle-pitch-alignment": "map",
} as const;

// Not `as const`: maplibre's layout types want mutable expression tuples, and both renderers
// spread this object straight into a symbol layer.
export const BLOCK_LABEL_LAYOUT = {
  "text-field": ["get", "name"] as ["get", string],
  "text-size": 14,
  "text-anchor": "center" as const,
  "text-font": ["Noto Sans Regular"],
};
export const BLOCK_LABEL_PAINT = {
  "text-color": "#333",
  "text-halo-color": "#fff",
  "text-halo-width": 1,
} as const;
