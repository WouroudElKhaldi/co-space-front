import type maplibregl from "maplibre-gl";

type Maplibre = typeof maplibregl;

let loading: Promise<Maplibre> | null = null;

// A thin slice at the bottom of the screen does not count yet.
const SEEN = 0.15;

/** Resolves when a real part of the box is on screen. A hidden box waits until it is shown. */
const near = (box: Element) =>
  new Promise<void>((done) => {
    const watch = new IntersectionObserver(
      (seen) => {
        if (!seen.some((e) => e.intersectionRatio >= SEEN)) return;
        watch.disconnect();
        done();
      },
      { threshold: SEEN },
    );
    watch.observe(box);
  });

/** The map library and its tiles are heavy, so they are only downloaded when this map is seen. */
export async function loadMap(box: Element | null): Promise<Maplibre> {
  if (box) await near(box);
  loading ??= import("maplibre-gl").then((m) => {
    const lib = m.default;
    // Arabic names on the map need this plugin; it loads only when the first Arabic label shows.
    lib.setRTLTextPlugin("https://unpkg.com/@mapbox/mapbox-gl-rtl-text@0.3.0/dist/mapbox-gl-rtl-text.js", true);
    return lib;
  });
  return loading;
}

/** Free map styles from OpenFreeMap, no key needed. */
export const mapStyle = (theme: "light" | "dark") => `https://tiles.openfreemap.org/styles/${theme === "dark" ? "dark" : "bright"}`;
