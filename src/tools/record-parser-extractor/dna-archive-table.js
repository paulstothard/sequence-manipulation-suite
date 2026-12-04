import { flatfileFeatureColumns, flatfileRecordsToFeatureRows } from "../../core/flatfile-records.js";

export const dnaArchiveFeatureColumns = [
  ...flatfileFeatureColumns,
  { id: "note", label: "Note" },
  { id: "qualifiers", label: "All qualifiers (JSON)" },
  { id: "record_title", label: "Record title" },
  { id: "organism", label: "Organism" },
  { id: "record_number", label: "Source record", type: "number" }
];

export function makeDnaArchiveFeatureRows(records) {
  return records.flatMap(record => flatfileRecordsToFeatureRows([record]).map((row, index) => ({
    ...row,
    note: Object.entries(record.features[index].qualifiers ?? {})
      .filter(([key]) => key === "note" || key === "Note")
      .flatMap(([, values]) => values)
      .join("\n"),
    qualifiers: JSON.stringify(record.features[index].qualifiers ?? {}),
    record_title: record.title ?? "",
    organism: record.organism ?? "",
    record_number: record.sourceRecordNumber
  })));
}
