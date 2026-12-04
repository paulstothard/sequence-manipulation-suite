import { flatfileFeatureColumns, flatfileRecordsToFeatureRows } from "../../core/flatfile-records.js";
import { exportDelimitedTable } from "../../core/table.js";

export const proteinArchiveFeatureColumns = [...flatfileFeatureColumns.flatMap((column) => {
  if (column.id === "feature") return [column, { id: "annotation", label: "Annotation" }];
  if (column.id === "start" || column.id === "end") return [{ ...column, type: "number" }];
  if (column.id === "protein_id") return [
    column,
    { id: "annotation_id", label: "Annotation ID" },
    { id: "evidence", label: "Evidence" }
  ];
  return [column];
}),
  { id: "qualifiers", label: "All qualifiers (JSON)" },
  { id: "record_title", label: "Record title" },
  { id: "organism", label: "Organism" },
  { id: "protein_record_number", label: "Protein record", type: "number" },
  { id: "record_length", label: "Record residues", type: "number" }
];

const exportColumns = proteinArchiveFeatureColumns.map((column) => ({ ...column, label: column.id }));

export function makeProteinArchiveFeatureRows(records) {
  const rows = flatfileRecordsToFeatureRows(records);
  let index = 0;
  for (const [recordIndex, record] of records.entries()) {
    for (const feature of record.features) {
      const qualifiers = feature.qualifiers ?? {};
      const row = rows[index++];
      row.annotation = [...(qualifiers.region_name ?? []), ...(qualifiers.note ?? [])].join("\n") || row.product;
      row.annotation_id = (qualifiers.id ?? []).join("\n");
      row.evidence = (qualifiers.evidence ?? []).join("\n");
      row.qualifiers = JSON.stringify(qualifiers);
      row.record_title = record.title ?? "";
      row.organism = record.organism ?? "";
      row.protein_record_number = recordIndex + 1;
      row.record_length = record.sequence.length;
      row.strand = "";
      if (!row.translation_length) row.translation_length = "";
    }
  }
  return rows;
}

export function proteinArchiveFeatureRowsToTsv(rows) {
  return exportDelimitedTable(exportColumns, rows, "\t");
}
