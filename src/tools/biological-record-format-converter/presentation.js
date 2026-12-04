const DECLARED_INPUTS = new Set(['auto', 'genbank', 'ddbj', 'embl', 'genpept', 'uniprot', 'gff3-fasta', 'gtf-fasta', 'bed-fasta']);

// Describe the existing execution; these values are never fed back into parsing.
export function describeConverterRun(options, outputFormat, result) {
  const structured = Boolean(options.workflowSequenceRecords);
  const inputFormat = options.inputFormat || 'auto';
  const formats = [...new Set(result.records.map(record => record.format).filter(Boolean))];
  const molecules = [...new Set(result.records.map(record => record.molecule).filter(Boolean))];
  return {
    optionsUsed: {
      inputFormat: structured ? 'workflow-sequence-records' : inputFormat,
      outputFormat,
      parsedInputFormats: formats.length ? formats : structured ? ['workflow records'] : [],
      moleculeTypes: molecules,
      ...(structured ? { inputKind: 'structured sidecar' }
        : !DECLARED_INPUTS.has(inputFormat) ? { inputDetection: 'flatfile-only' } : {})
    },
    optionsUsedIsComplete: true,
    processedUnitLabel: result.records.length && result.records.every(record => record.molecule === 'protein')
      ? 'residue'
      : result.records.length && result.records.every(record => ['DNA', 'RNA'].includes(record.molecule))
        ? 'base' : 'sequence character'
  };
}

export function converterObservationWarnings(outputFormat, result, output) {
  const warnings = [];
  if (!result.records.length) {
    warnings.push('No supported records were recognized. Check the source text and Input format; paired annotations also require matching FASTA.');
  } else if (['whole-fasta', 'cds-fasta', 'protein-fasta'].includes(outputFormat) && !output) {
    warnings.push('The selected output is empty. Source records were recognized; inspect the summary and output choice before using this result.');
  }
  return warnings;
}
