import { gffGtfFeatureColumns } from '../../core/gff-gtf-feature-extractor.js';
import { exportDelimitedTable } from '../../core/table.js';

export const gffGtfPresentationColumns = gffGtfFeatureColumns;

// Match the shared visible-table TSV contract while keeping display labels in
// the declared table stream for the UI and workbook export.
export function formatGffGtfPresentationTable(rows) {
  return exportDelimitedTable(
    gffGtfPresentationColumns.map(column => ({ ...column, label: column.id })),
    rows
  );
}
