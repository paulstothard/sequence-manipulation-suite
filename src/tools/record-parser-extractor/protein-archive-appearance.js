// Categorical Tol Bright, also offered by Genome Loom. These slots are assigned
// from all renderable types in the source, so changing filters cannot recolor a type.
const typeColors = ["#4477aa", "#ccbb44", "#228833", "#aa3377", "#66ccee", "#ee6677", "#bbbbbb"];
const neutralColor = "#64748b";
export const proteinArchiveDistinctColorCount = typeColors.length + 1;

function proteinArchiveType(feature) {
  return String(feature.feature).trim().toUpperCase();
}

function hasDrawableLocation(feature) {
  return feature.parsedLocation.supported && feature.parsedLocation.start && feature.parsedLocation.end;
}

export function firstProteinArchiveLabel(feature) {
  return feature.qualifiers?.region_name?.[0] || feature.qualifiers?.note?.[0] || feature.product || "";
}

export function makeProteinArchiveAppearance(records) {
  const types = [...new Set(records.flatMap((record) => record.sequence
    ? record.features.filter(hasDrawableLocation).map(proteinArchiveType)
    : []))].sort();
  const typesToEntries = new Map(types.map((type, index) => [
    type,
    { className: `protein-type-${index + 1}`, color: typeColors[index] ?? neutralColor }
  ]));
  const styles = {
    other: { label: "Other", fill: neutralColor, stroke: "#3d4c61", legend: false },
    ...Object.fromEntries([...typesToEntries].map(([type, entry]) => [
      entry.className, { label: type, fill: entry.color, stroke: "#3d4c61" }
    ]))
  };
  return {
    styles,
    distinctTypes: types.length,
    feature(feature) {
      const type = proteinArchiveType(feature);
      return typesToEntries.get(type) ?? { className: "other", color: neutralColor };
    },
    type: proteinArchiveType
  };
}
