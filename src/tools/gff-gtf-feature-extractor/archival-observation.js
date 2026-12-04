// Count lines in already-produced text; never feed this back into the producer.
export const GFF_GTF_ARCHIVE_COUNT_BASIS =
  "Row counts do not establish row identity or metadata preservation. The normalized count includes nine-field data lines before any FASTA section.";

export function observeGffGtfArchiveCounts(featureTableRows, normalizedText) {
  let normalizedGff3Rows = 0;
  for (const match of String(normalizedText ?? "").matchAll(/[^\r\n]+/gu)) {
    const rawLine = match[0];
    const line = rawLine.trim();
    if (line === "##FASTA") break;
    if (!line || line.startsWith("#")) continue;
    let tabs = 0;
    for (const char of rawLine) if (char === "\t") tabs++;
    if (tabs === 8) normalizedGff3Rows++;
  }
  const rowWord = count => count === 1 ? "row" : "rows";
  const warnings = normalizedGff3Rows < featureTableRows ? [
    `Feature table contains ${featureTableRows.toLocaleString()} parsed ${rowWord(featureTableRows)}, but normalized GFF3 contains ${normalizedGff3Rows.toLocaleString()} data ${rowWord(normalizedGff3Rows)}. Normalized output can omit source records or metadata; retain the original annotation and FASTA files for an exact archive.`
  ] : [];
  return { featureTableRows, normalizedGff3Rows, warnings };
}
