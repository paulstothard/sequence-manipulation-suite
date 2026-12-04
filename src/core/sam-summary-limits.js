export const SAM_HARD_LIMITS = Object.freeze({
  decodedBytes: 100 * 1024 * 1024,
  fileBytes: 100 * 1024 * 1024,
  lineCharacters: 3 * 1024 * 1024,
  lines: 1_000_000,
  alignments: 200_000,
  references: 10_000,
  cigarOperationsPerRecord: 100_000,
  cigarOperations: 2_000_000,
  coverageEvents: 1_000_000
});
export class SamResourceLimitError extends Error {
  constructor(label, limit) {
    super(`${label} exceeds the fixed SAM/BAM limit of ${limit.toLocaleString('en-US')}. Use a smaller SAM source or an indexed BAM region.`);
    this.name = 'SamResourceLimitError';
  }
}
export function checkSamFileSize(file) {
  if (file?.size > SAM_HARD_LIMITS.fileBytes) throw new SamResourceLimitError('Source file bytes', SAM_HARD_LIMITS.fileBytes);
}
export function checkSamCancelled(context = {}) {
  context.throwIfCancelled?.();
  if (context.signal?.aborted) throw new DOMException('SAM analysis cancelled.', 'AbortError');
}
export function checkSamTextSize(text) {
  if (text.length > SAM_HARD_LIMITS.decodedBytes || new TextEncoder().encode(text).byteLength > SAM_HARD_LIMITS.decodedBytes) throw new SamResourceLimitError('Decoded SAM bytes', SAM_HARD_LIMITS.decodedBytes);
}
// Keep complete UTF-16 code points when accounting UTF-8 across arbitrary chunks.
export async function* guardedSamChunks(chunks, context = {}) {
  let bytes = 0, pending = '';
  for await (const raw of chunks) {
    checkSamCancelled(context);
    const text = pending + String(raw ?? '');
    pending = '';
    for (let start = 0; start < text.length;) {
      let end = Math.min(text.length, start + 65536);
      if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1]) && /[\uDC00-\uDFFF]/.test(text[end])) end++;
      let chunk = text.slice(start, end);
      start = end;
      if (start === text.length && /[\uD800-\uDBFF]$/.test(chunk)) { pending = chunk.slice(-1); chunk = chunk.slice(0, -1); }
      bytes += new TextEncoder().encode(chunk).byteLength;
      if (bytes > SAM_HARD_LIMITS.decodedBytes) throw new SamResourceLimitError('Decoded SAM bytes', SAM_HARD_LIMITS.decodedBytes);
      if (chunk) yield chunk;
    }
  }
  if (pending) {
    bytes += 3;
    if (bytes > SAM_HARD_LIMITS.decodedBytes) throw new SamResourceLimitError('Decoded SAM bytes', SAM_HARD_LIMITS.decodedBytes);
    yield pending;
  }
}

export function makeSamLimitOptions() {
  const value = (id, label, value, help) => ({id, type:'limit-value', label, value, help});
  return [
    value('samSourceBytes','SAM text file / BAM index file',`${SAM_HARD_LIMITS.fileBytes / 1048576} MiB each`,'Indexed BAM data is read by region; this file-size ceiling applies to SAM/SAM.GZ and the BAM index.'),
    value('samDecodedBytes','Decoded SAM text',`${SAM_HARD_LIMITS.decodedBytes / 1048576} MiB`,'Applies to pasted, decompressed and returned indexed-region SAM.'),
    value('samRecords','Alignment records scanned',SAM_HARD_LIMITS.alignments,'A larger indexed query is rejected before native SAM output is constructed.'),
    value('samLines','SAM input lines',SAM_HARD_LIMITS.lines,'Includes headers and blank lines.'),
    value('samReferences','Reference sequences',SAM_HARD_LIMITS.references,'Counts declared and inferred references.'),
    value('samLineCharacters','Characters per SAM line',SAM_HARD_LIMITS.lineCharacters,'Bounds individual alignment and header lines.'),
    value('samCigarOperations','CIGAR operations',`${SAM_HARD_LIMITS.cigarOperationsPerRecord.toLocaleString('en-US')} per record; ${SAM_HARD_LIMITS.cigarOperations.toLocaleString('en-US')} total`,'Bounds alignment operation parsing.'),
    value('samCoverageEvents','Distinct coverage block boundaries',SAM_HARD_LIMITS.coverageEvents,'Applies when coverage statistics or a coverage map are requested.')
  ];
}
