// Check framing before a flatfile parser can consume the next header as sequence.
export function inspectDnaArchiveSource(input) {
  let openRecord = "";
  const markers = /^(?:\uFEFF?(?:LOCUS[ \t]+|ID[ \t]{2,})(\S+)|\/\/[ \t]*(?=\r?$))/gm;
  for (const [marker, identifier] of String(input ?? "").matchAll(markers)) {
    if (identifier) {
      if (openRecord) {
        throw new Error(`Missing // separator after DNA archive record ${openRecord}, before ${identifier}. Restore the record separator and run again.`);
      }
      openRecord = identifier.replace(/;$/, "");
    } else {
      openRecord = "";
    }
  }
  return openRecord
    ? [`${openRecord}: the final archive record is missing its // terminator. Check that the pasted or uploaded record is complete.`]
    : [];
}
