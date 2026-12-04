export function proteinArchiveViewerRecordId(index) {
  return `protein-archive-record-${index + 1}`;
}

// Preserve parsed archive facts without inferring new annotations or locations.
export function attachProteinArchiveProvenance(viewer, records, warnings = [], selection = {}) {
  const metadata = records.map((record, index) => ({
    proteinRecordNumber: index + 1,
    format: record.format,
    accession: record.accession,
    title: record.title,
    organism: record.organism,
    sequenceAvailable: Boolean(record.sequence),
    sequenceCharacters: record.sequence.length
  }));
  const byId = new Map(metadata.map((record, index) => [proteinArchiveViewerRecordId(index), record]));
  return {
    ...viewer,
    records: viewer.records.map(record => ({ ...record, archivalMetadata: byId.get(record.id) })),
    archivalProvenance: { kind: "parsed-protein-archives", records: metadata, warnings: [...warnings], selection: { ...selection } }
  };
}
