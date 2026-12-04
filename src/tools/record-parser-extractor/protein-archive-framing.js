// Archive headers must start a new record, never become text in the preceding sequence.
// Record feature-line counts independently so an unrecognized source location
// cannot disappear without a diagnostic. Do not try to interpret its coordinates.
function inspectProteinSequenceSections(input) {
  const warnings = [];
  const source = String(input ?? "").replace(/\r\n?/g, "\n");
  for (const record of source.split(/\n\/\/[ \t]*(?=\n|$)/)) {
    const header = /^(?:\uFEFF?ID[ \t]{2,}|\uFEFF?LOCUS[ \t]+)(\S+)([^\n]*)/m.exec(record);
    if (!header || !(/\bAA\b/i.test(header[2]) || /\b(?:Reviewed|Unreviewed);/.test(header[2]))) continue;
    const body = /^(?:SQ|ORIGIN)[^\n]*\n([\s\S]*)/m.exec(record)?.[1];
    if (body === undefined) continue;
    if (/[^A-Za-z*0-9\s]/u.test(body)) {
      throw new Error(`Protein archive record ${header[1]} contains unsupported symbols in its sequence section. Correct the file before using residue coordinates.`);
    }
    const observed = body.replace(/[^A-Za-z*]/g, "").length;
    const sequenceHeader = /^SQ[^\n]*/m.exec(record)?.[0];
    const declarations = [["archive header", header[2]], ...(sequenceHeader ? [["sequence header", sequenceHeader]] : [])];
    for (const [label, text] of declarations) {
      const declared = /(?:^|[ \t])(\S+)[ \t]+AA\b/i.exec(text);
      const expected = declared && /^\d+$/.test(declared[1]) ? Number(declared[1]) : NaN;
      if (!Number.isSafeInteger(expected)) {
        warnings.push(`${header[1]}: ${label} has an invalid declared residue count. Check that the count is a non-negative whole decimal integer.`);
      } else if (expected !== observed) {
        warnings.push(`${header[1]}: ${label} declares ${expected} residues but the sequence section contains ${observed}. Check that the archive is complete.`);
      }
    }
  }
  return warnings;
}

export function inspectProteinArchiveSource(input) {
  const markers = /^(?:\uFEFF?(ID[ \t]{2,}|LOCUS[ \t]+)(\S+)([^\r\n]*)|(\/\/[ \t]*)(?=\r?$)|(FT[ \t]{3}[ \t]{0,15}\S))/gm;
  let openRecord = "";
  let inUniProt = false;
  let uniProtFeatureLines = 0;
  let uniProtHeaderCount = 0;
  for (const [, header, identifier, headerTail, separator] of String(input ?? "").matchAll(markers)) {
    if (identifier) {
      if (openRecord) {
        throw new Error(`Missing // separator after protein archive record ${openRecord}, before ${identifier}. Restore the record separator and run again.`);
      }
      openRecord = identifier;
      inUniProt = header.startsWith("ID") && /\b\d+[ \t]+AA\.?[ \t]*$/i.test(headerTail);
      if (inUniProt) uniProtHeaderCount += 1;
    } else if (separator) {
      openRecord = "";
      inUniProt = false;
    } else if (inUniProt) {
      uniProtFeatureLines += 1;
    }
  }
  return {
    uniProtFeatureLines,
    uniProtHeaderCount,
    warnings: [
      ...(openRecord ? [`${openRecord}: the final archive record is missing its // terminator. Check that the pasted or uploaded record is complete.`] : []),
      ...inspectProteinSequenceSections(input)
    ]
  };
}
