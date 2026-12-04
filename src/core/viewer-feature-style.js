import { geneFeatureClass, GENE_FEATURE_STYLES } from './gene-viewer-feature-style.js';

// Paul Tol's bright qualitative set, also bundled by genome-loom. These
// colors encode category identity, not a scalar ramp. More than seven ordinary
// categories reuse colors; labels and explicit source colors remain authoritative.
export const VIEWER_CATEGORY_PALETTE = Object.freeze([
  '#4477aa', '#ee6677', '#228833', '#ccbb44', '#66ccee', '#aa3377', '#bbbbbb'
]);

const explicitColor = item => item?.color || item?.stroke || item?.fillColor;

// Use the full record, not currently visible items, so toggles cannot recolor it.
// Sorting makes assignment independent of source row and track order.
export function makeViewerCategoryColors(tracks = []) {
  const types = new Set();
  for (const track of tracks) {
    if (['digest-fragments', 'restriction-sites', 'quantitative'].includes(track.type)) continue;
    for (const item of track.items ?? []) {
      const type = getViewerItemTypeKey(item);
      if (!explicitColor(item) && !geneFeatureClass(type)) types.add(type);
    }
  }
  return new Map([...types].sort().map((type, index) =>
    [type, VIEWER_CATEGORY_PALETTE[index % VIEWER_CATEGORY_PALETTE.length]]));
}

export function getViewerItemTypeKey(item) {
  const value = item?.featureType || item?.type || item?.feature || item?.className || item?.kind || "item";
  return String(value).replace(/\s+/g, " ").trim() || "item";
}

export function getViewerFeatureTypeColor(item, fallback = '#2563eb', categoryColors) {
  const direct = explicitColor(item);
  const type = getViewerItemTypeKey(item);
  return direct || GENE_FEATURE_STYLES[geneFeatureClass(type)]?.color || categoryColors?.get(type) || VIEWER_CATEGORY_PALETTE[hashString(type) % VIEWER_CATEGORY_PALETTE.length] || fallback;
}

// Use the exact same type and explicit-color precedence as the interval renderer.
// Digest, restriction and quantitative tracks have their own track color semantics.
export function viewerFeatureLegend(tracks = [], categoryColors = makeViewerCategoryColors(tracks)) {
  const entries = new Map();
  for (const track of tracks) {
    if (['digest-fragments', 'restriction-sites', 'quantitative'].includes(track.type)) continue;
    for (const item of track.items ?? []) {
      const type = getViewerItemTypeKey(item);
      const color = getViewerFeatureTypeColor(item, '#2563eb', categoryColors);
      const modelStyle = GENE_FEATURE_STYLES[geneFeatureClass(type)];
      const style = modelStyle?.color === color ? modelStyle : { label: type, color, height: 10 };
      const key = `${style.label}\0${color}`;
      if (!entries.has(key)) entries.set(key, { ...style, types: new Set() });
      entries.get(key).types.add(type);
    }
  }
  const priority = label => label === GENE_FEATURE_STYLES.transcript.label ? 0 : label === GENE_FEATURE_STYLES.protein.label ? 1 : 2;
  return [...entries.values()].sort((a, b) => priority(a.label) - priority(b.label) || a.label.localeCompare(b.label) || a.color.localeCompare(b.color))
    .map(entry => ({ ...entry, types: [...entry.types].sort() }));
}

function hashString(value) {
  let hash = 0;
  for (const char of String(value)) {
    hash = ((hash << 5) - hash + char.charCodeAt(0)) | 0;
  }
  return Math.abs(hash);
}
