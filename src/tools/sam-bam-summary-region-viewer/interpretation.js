import { SAM_REGION_MAP_LANES, SAM_REPORT_REFERENCE_LIMIT } from '../../core/sam-bam-summary.js';

export function samSummaryRunNotes(wanted, indexedBam = false) {
  const notes = [
    'Counts describe alignment records, including secondary, supplementary, duplicate and QC-failed records. No FLAG or MAPQ filter is applied; overlapping mates and supplementary alignments contribute separately.',
    'SAM coordinates and region endpoints are 1-based inclusive. FLAG 4 defines unmapped status.'
  ];
  if (['report','coverage','regionSvg'].some(id => wanted.has(id))) notes.push(
    'Aligned-base depth counts CIGAR M, = and X positions. Insertions, soft/hard clips, deletions D and reference skips N do not contribute depth.',
    indexedBam
      ? 'Coverage denominators use the requested indexed interval; counts describe only records overlapping that interval.'
      : 'Whole-SAM coverage uses each @SQ reference length when declared, including zero-depth positions. Without that length, the reported denominator is the observed aligned span; the scope and bounds accompany each row.'
  );
  if (['report','references'].some(id => wanted.has(id))) notes.push('Mean MAPQ excludes unavailable value 255; the available-MAPQ count supplies its denominator. FLAG percentages use all alignment records and can overlap across flags.');
  if (wanted.has('report')) notes.push(`Report reference and coverage sections show at most ${SAM_REPORT_REFERENCE_LIMIT} references in input order and state omitted counts. The coverage statistics table contains all reference rows.`);
  if (wanted.has('flags')) notes.push('Each FLAG percentage uses all alignment records; flag categories overlap and do not sum to 100%. Empty denominators remain blank.');
  if (['alignments','viewer'].some(id => wanted.has(id))) notes.push(
    'Read length describes stored SEQ or CIGAR query-consuming M/I/S/=/X bases; hard clips H are absent from stored sequence. Reverse-strand SEQ is already stored in alignment orientation.',
    'MAPQ 255 and missing SEQ are unavailable evidence. A missing CIGAR has zero inferred reference extent and only a known position anchor. RG links read groups/sample names; other optional SAM tags are not exported as table columns.'
  );
  if (wanted.has('viewer')) notes.push('Read-base matches compare unambiguous A/C/G/T with the supplied reference. SEQ = is resolved only when reference bases are available. D deletion and N skipped-reference details remain distinct; absent reference bases use hidden placeholders and cannot establish mismatches.');
  if (wanted.has('regionSvg')) notes.push(`The region map draws alignment reference spans, including D/N gaps, in at most ${SAM_REGION_MAP_LANES} overlapping lanes. Omitted glyph counts are disclosed; depth retains all scanned aligned positions.`);
  return notes;
}
