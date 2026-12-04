import { hasStructureCoordinates } from './record-validation.js';
import { identifier, parseRegion, required, sources, url, validateSelection } from './catalog.js';
import { pdbId, uniprotId } from './get.js';
import { formatFastaRecord, parseSequenceInput } from '../fasta.js';

export const MAX_HANDOFF_CHARS = 1_000_000;
// SMS3's conservative link-size ceiling; larger inputs retain the manual handoff.
export const MAX_INTERPRO_URL_CHARS = 8_000;
export const MAX_CLUSTALO_URL_CHARS = 8_000;
export function validatedSequences(value, { alphabet = 'auto', multiple = false, minRecords = 2, maxRecords = 1000, max = MAX_HANDOFF_CHARS } = {}) {
  const input = required(value, 'sequence data', max);
  const records = parseSequenceInput(input);
  if ((!multiple && records.length !== 1) || (multiple && records.length < minRecords)) throw new Error(multiple ? `Enter at least ${minRecords === 2 ? 'two' : minRecords} FASTA records.` : 'Enter exactly one sequence.');
  if (records.length > maxRecords) throw new Error(`Use at most ${maxRecords.toLocaleString('en-US')} records per handoff.`);
  if (multiple && records.length > 1 && records.some(r => !r.hadHeader)) throw new Error('Give each sequence a FASTA header.');
  for (const record of records) {
    record.sequence = record.sequence.toUpperCase();
    if (!record.sequence || !/^[ACDEFGHIKLMNPQRSTVWYBXZOU*]+$/.test(record.sequence)) throw new Error('Sequences must contain amino-acid or IUPAC nucleotide letters. Remove gaps, numbers, and other symbols first.');
    if (alphabet === 'dna' && !/^[ACGTURYSWKMBDHVN]+$/.test(record.sequence)) throw new Error('This action requires a nucleotide sequence.');
  }
  return records;
}
const fasta = records => records.map(r => formatFastaRecord(r.title, r.sequence)).join('\n');
function manual(service, target, input, filename, instructions) {
  return { service, method: 'manual', url: target, input, filename, instructions, actionLabel: `Open ${sources[service]}` };
}
export function buildHandoff(options = {}) {
  const task = options.task ?? 'similar', service = options.source ?? 'blast';
  validateSelection('send', task, service);
  const input = String(options.input ?? '').trim();
  let plan;
  if (task === 'similar') {
    const records = validatedSequences(input);
    const isDna = /^[ACGTURYSWKMBDHVN]+$/.test(records[0].sequence);
    const program = options.program && options.program !== 'auto' ? options.program : isDna ? 'blastn' : 'blastp';
    if (!['blastn', 'blastp', 'blastx', 'tblastn', 'tblastx'].includes(program)) throw new Error('Choose a supported BLAST search type.');
    if (['blastn', 'blastx', 'tblastx'].includes(program) && !isDna) throw new Error(`${program.toUpperCase()} requires nucleotide input.`);
    plan = { method: 'POST', url: 'https://blast.ncbi.nlm.nih.gov/Blast.cgi', fields: { PAGE_TYPE: 'BlastSearch', PROGRAM: program, QUERY: fasta(records) }, instructions: `Opens a prefilled ${program.toUpperCase()} form. Review the database and submit the search at NCBI.` };
  } else if (task === 'primers') {
    const primer = (value, label) => {
      const sequence = required(value, label, 200).replace(/\s/g, '').toUpperCase();
      if (!/^[ACGT]+$/.test(sequence)) throw new Error(`${label} must contain only A, C, G, and T.`);
      return sequence;
    };
    const template = String(options.template ?? '').trim();
    if (template) {
      if (/^[A-Za-z]{1,6}_?\d+(?:\.\d+)?$/.test(template)) identifier(template);
      else validatedSequences(template, { alphabet: 'dna', max: 50000 });
    }
    plan = { method: 'POST', url: 'https://www.ncbi.nlm.nih.gov/tools/primer-blast/index.cgi', fields: { PRIMER_LEFT_INPUT: primer(options.forward, 'Forward primer'), PRIMER_RIGHT_INPUT: primer(options.reverse, 'Reverse primer'), INPUT_SEQUENCE: template }, instructions: 'Opens the Primer-BLAST form with both primers and optional template. Review specificity settings at NCBI.' };
  } else if (task === 'region') {
    const r = parseRegion(options.region);
    const region = `${r.chrom}:${r.start}-${r.end}`;
    if (service === 'ucsc') plan = { url: url('https://genome.ucsc.edu/cgi-bin/hgTracks', { db: identifier(options.assembly, 'assembly'), position: region }) };
    if (service === 'ensembl') plan = { url: url(`https://www.ensembl.org/${identifier(options.species, 'species')}/Location/View`, { r: region }) };
    if (service === 'gdv') plan = { url: url('https://www.ncbi.nlm.nih.gov/gdv/browser/', { id: identifier(options.assembly, 'assembly'), context: 'genome', chr: r.chrom, from: r.start, to: r.end }) };
  } else if (task === 'genome') {
    const mode = options.inputMode ?? 'fasta';
    if (mode === 'accession') return manual(service, 'https://proksee.ca/projects/new', identifier(input), 'accession.txt', 'Copy the accession, open Proksee, and paste it into the Genome accession field.');
    if (mode === 'genbank') {
      required(input, 'a GenBank or EMBL record', MAX_HANDOFF_CHARS);
      if (!/^(?:LOCUS|ID)\s/m.test(input) || !/^\/\//m.test(input)) throw new Error('Enter a complete GenBank or EMBL record.');
      return manual(service, 'https://proksee.ca/projects/new', input, /^LOCUS\s/m.test(input) ? 'genome.gb' : 'genome.embl', 'Download the prepared annotated file, open Proksee, and upload it under Genome. This preserves the original annotations.');
    }
    if (mode !== 'fasta') throw new Error('Choose a supported genome input type.');
    const records = parseSequenceInput(required(input, 'genome sequence', MAX_HANDOFF_CHARS));
    if (records.length > 1000) throw new Error('Use at most 1,000 contigs.');
    const names = new Set();
    const contigs = records.map((r, index) => {
      if (!/^[ACGTURYSWKMBDHVN]+$/i.test(r.sequence)) throw new Error('Genome contigs must contain IUPAC nucleotide letters.');
      let name = r.title || `contig_${index + 1}`;
      if (names.has(name)) name = `${name}_${index + 1}`;
      names.add(name);
      return { name, seq: r.sequence.toUpperCase().replaceAll('U', 'T') };
    });
    if (contigs.reduce((sum, r) => sum + r.seq.length, 0) < 1000) throw new Error('Proksee genome input requires at least 1,000 bases.');
    const map = { cgview: { version: '1.6.0', name: contigs[0].name, sequence: { contigs }, tracks: [{ name: 'GC Content', dataType: 'plot', dataMethod: 'sequence', dataKeys: 'gc-content' }, { name: 'GC Skew', dataType: 'plot', dataMethod: 'sequence', dataKeys: 'gc-skew' }] } };
    plan = { method: 'api', url: 'https://proksee.ca/api/v1/projects.json', body: { origin: 'sms3', data: JSON.stringify(map) }, input: JSON.stringify(map, null, 2), filename: 'genome.cgview.json', instructions: 'Sends the genome sequence to Proksee and creates a map. Anyone with the resulting project link can access it.', actionLabel: 'Send to Proksee' };
  } else if (task === 'protein') {
    if (service === 'interpro' && options.inputMode === 'accession') plan = { url: `https://www.ebi.ac.uk/interpro/protein/UniProt/${uniprotId(input)}/` };
    else {
      const data = fasta(validatedSequences(input, { alphabet: 'protein', ...(service === 'interpro' ? { multiple: true, minRecords: 1, maxRecords: 100 } : {}) }));
      if (service === 'interpro') {
        // InterPro consumes an encoded FASTA path segment, then clears it from
        // the address bar. Verified against the live form on 2026-10-12:
        // https://github.com/ProteinsWebTeam/interpro7-client/blob/master/src/components/IPScan/Search/index.tsx
        const target = 'https://www.ebi.ac.uk/interpro/search/sequence/';
        const prefilled = `${target}${encodeURIComponent(data)}/`;
        if (prefilled.length > MAX_INTERPRO_URL_CHARS) {
          return { ...manual(service, target, data, 'protein.fasta', 'This FASTA input is too long to prefill using a link. Copy or download the prepared FASTA, open InterPro, and paste or upload it into the sequence search form. Submit the analysis there.'), actionLabel: 'Open InterPro to paste' };
        }
        plan = { url: prefilled, input: data, filename: 'protein.fasta', instructions: 'Opens InterPro with your sequences filled in. Review the options and submit the analysis there.' };
      } else {
        return manual(service, 'https://www.ebi.ac.uk/Tools/hmmer/search/phmmer', data, 'protein.fasta', `Copy the prepared FASTA, open ${sources[service]}, and paste it into the sequence search form. Submit the analysis there.`);
      }
    }
  } else if (task === 'align') {
    const requestedType = options.sequenceType ?? 'auto';
    if (!['auto', 'protein', 'dna', 'rna'].includes(requestedType)) throw new Error('Choose a supported sequence type.');
    const records = validatedSequences(input, { multiple: true, minRecords: 3, alphabet: ['dna', 'rna'].includes(requestedType) ? 'dna' : 'auto' });
    const isNucleotide = records.every(record => /^[ACGTURYSWKMBDHVN]+$/.test(record.sequence));
    const isRna = records.some(record => record.sequence.includes('U')) && records.every(record => !record.sequence.includes('T'));
    const stype = requestedType === 'auto' ? isNucleotide ? isRna ? 'rna' : 'dna' : 'protein' : requestedType;
    // EBI's FASTA input must not have empty lines between records.
    const data = records.map(record => formatFastaRecord(record.title, record.sequence)).join('');
    // Job Dispatcher's MSA form consumes wflSequence and stype. Live form and
    // client checked on 2026-10-12; see docs/external-resources.md for evidence.
    const target = 'https://www.ebi.ac.uk/jdispatcher/msa/clustalo';
    const prefilled = url(target, { stype, wflSequence: data });
    if (prefilled.length > MAX_CLUSTALO_URL_CHARS) {
      return { ...manual(service, url(target, { stype }), data, 'sequences.fasta', 'This FASTA input is too long to prefill using a link. Copy or download the prepared FASTA, open Clustal Omega, and paste or upload it. Review the sequence type and submit the alignment there.'), actionLabel: 'Open Clustal Omega to paste' };
    }
    plan = { url: prefilled, input: data, filename: 'sequences.fasta', instructions: 'Open Clustal Omega and check the sequence box. If it is empty, use Copy data in SMS3 and paste the FASTA into Clustal Omega. Review the sequence type and options before submitting the alignment.' };
  } else if (task === 'structure') {
    if (service === 'rcsb') plan = { url: `https://www.rcsb.org/structure/${pdbId(input)}` };
    if (service === 'alphafold') plan = { url: `https://alphafold.ebi.ac.uk/entry/${uniprotId(input)}` };
    if (service === 'foldseek') {
      required(input, 'a structure record', MAX_HANDOFF_CHARS);
      const format = /^data_\S+/im.test(input) ? 'cif' : 'pdb';
      if (!hasStructureCoordinates(input, format)) throw new Error('Supply a PDB or mmCIF structure containing atom coordinates.');
      return manual(service, 'https://search.foldseek.com/search', input, `structure.${format}`, 'Download the prepared structure, open Foldseek, and upload it to start a structure search.');
    }
  } else if (task === 'variant') {
    const query = required(input, 'a variant identifier or query', 500);
    if (service === 'dbsnp') {
      if (!/^rs\d+$/i.test(query)) throw new Error('Enter an rsID such as rs429358.');
      plan = { url: `https://www.ncbi.nlm.nih.gov/snp/${query.slice(2)}` };
    }
    if (service === 'clinvar') plan = { url: url('https://www.ncbi.nlm.nih.gov/clinvar/', { term: query }) };
    if (service === 'gnomad') {
      if (!/^(?:[1-9]|1\d|2[0-2]|X|Y|MT)-[1-9]\d*-[ACGT]+-[ACGT]+$/i.test(query)) throw new Error('Use chromosome-position-ref-alt, for example 17-7674220-C-T (GRCh38).');
      plan = { url: url(`https://gnomad.broadinstitute.org/variant/${query}`, { dataset: identifier(options.dataset || 'gnomad_r4', 'dataset') }) };
    }
    if (service === 'ensembl') plan = { url: url(`https://www.ensembl.org/${identifier(options.species, 'species')}/Variation/Explore`, { v: query }) };
    if (service === 'ucsc') plan = { url: url('https://genome.ucsc.edu/cgi-bin/hgTracks', { db: identifier(options.assembly, 'assembly'), position: query }) };
    if (service === 'gdv') plan = { url: url('https://www.ncbi.nlm.nih.gov/gdv/browser/', { id: identifier(options.assembly, 'assembly'), context: 'genome', q: query }) };
  }
  return { service, method: 'GET', actionLabel: `Open in ${sources[service]}`, instructions: 'Opens the external service with the supplied identifier or coordinates.', ...plan };
}
