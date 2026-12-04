// Diagnostics preserve the archived content; they never invent missing bases.
export function diagnoseDnaArchiveRecords(input, parsed, records) {
  const warnings = [];
  const skipped = parsed.records.length - records.length;
  if (skipped) warnings.push(`Skipped ${skipped} ${skipped === 1 ? "record" : "records"} recognized as protein archives.`);
  const headers = [...String(input ?? "").matchAll(/^(?:\uFEFF?LOCUS[ \t]+|ID[ \t]{2,})([^\r\n]*)/gm)];
  const lengths = headers.map(([, header]) => {
    const match = /\b(\d+)[ \t]+BP\b/i.exec(header);
    return match && Number.isSafeInteger(Number(match[1])) ? Number(match[1]) : null;
  });
  if (headers.length && headers.length !== parsed.records.length) {
    warnings.push(`Found ${headers.length} archive headers but parsed ${parsed.records.length} records. Check unrecognized or incomplete source records.`);
  }
  for (const record of records) {
    const prefix = `Source record ${record.sourceRecordNumber} (${record.accession})`;
    const invalid = record.sequence.replace(/[ACGTURYSWKMBDHVN]/gi, "").length;
    if (invalid) warnings.push(`${prefix}: sequence contains ${invalid} characters outside the DNA/RNA ambiguity alphabet. The archived letters are retained; check the source.`);
    if (headers.length === parsed.records.length) {
      const declared = lengths[record.sourceRecordNumber - 1];
      if (declared !== null && declared !== record.sequence.length) {
        warnings.push(`${prefix}: header declares ${declared} bases but the parsed sequence contains ${record.sequence.length}. Check that the archive is complete.`);
      }
    }
  }
  return warnings;
}
