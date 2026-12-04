// ExcelJS 4.4.0 writes literal CR into shared-string XML. XML readers normalize
// those characters to LF. Encode CR as a character reference in this workbook's
// string part so cell values survive reopening. Keep this adapter covered when
// upgrading the pinned ExcelJS writer; no global library state is changed.
export async function writeXlsxPreservingText(workbook) {
  const writer = workbook.xlsx;
  const original = writer.addSharedStrings;
  if (typeof original !== "function") throw new Error("The Excel export writer does not support lossless text serialization.");
  const owned = Object.hasOwn(writer, "addSharedStrings");
  writer.addSharedStrings = function(zip, model) {
    return original.call(this, {
      append(xml, options) {
        return zip.append(xml.replaceAll("\r", "&#13;"), options);
      }
    }, model);
  };
  try {
    return await writer.writeBuffer({ useSharedStrings: true });
  } finally {
    if (owned) writer.addSharedStrings = original;
    else delete writer.addSharedStrings;
  }
}
