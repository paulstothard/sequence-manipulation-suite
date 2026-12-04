export const DNA_ARCHIVE_DEFAULTS = Object.freeze({
  inputFormat: "auto", outputFormat: "features-tsv", featureFilter: "", strandFilter: "all",
  coordinateStart: "", coordinateEnd: "", qualifierName: "", qualifierValue: "", featureText: "",
  contextFlankLength: 30
});

const formats = new Set(["auto", "genbank", "ddbj", "embl", "gff3-fasta", "gtf-fasta", "bed-fasta"]);
export function normalizeDnaArchiveOptions(options = {}) {
  const result = { ...DNA_ARCHIVE_DEFAULTS, ...options };
  if (result.contextFlankLength == null || String(result.contextFlankLength).trim() === "") {
    result.contextFlankLength = DNA_ARCHIVE_DEFAULTS.contextFlankLength;
  }
  result.inputFormat = result.inputFormat || DNA_ARCHIVE_DEFAULTS.inputFormat;
  if (!formats.has(result.inputFormat)) throw new Error("Choose a supported DNA archive input format or Auto detect.");
  result.featureFilter = [...new Set(String(result.featureFilter ?? "").split(",").map(value => value.trim().toLowerCase()).filter(Boolean))].join(", ");
  result.strandFilter = ["+", "-"].includes(result.strandFilter) ? result.strandFilter : "all";
  result.qualifierName = String(result.qualifierName ?? "").trim();
  result.qualifierValue = String(result.qualifierValue ?? "").trim().toLowerCase();
  result.featureText = String(result.featureText ?? "").trim().toLowerCase();
  return result;
}

export function applyDnaArchiveDefaults(options) {
  return options.map(option => ({
    ...option,
    ...(Object.hasOwn(DNA_ARCHIVE_DEFAULTS, option.id) ? { defaultValue: DNA_ARCHIVE_DEFAULTS[option.id] } : {}),
    ...(option.options ? { options: applyDnaArchiveDefaults(option.options) } : {})
  }));
}
