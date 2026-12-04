import { readTextFile } from './compressed-text-reader.js';
import { parseFaiIndex } from './indexed-genomics/indexed-fasta-reader.js';
import { runBcftoolsIndexedRegion, runSamtoolsFaidx, BCFTOOLS_VERSION, SAMTOOLS_VERSION } from './indexed-genomics/biowasm-hts.js';
import { parseConsensusFasta, parseConsensusVcf } from './variant-consensus.js';
import {consensusSettings,CONSENSUS_DEFAULTS} from './variant-consensus-options.js';
export const CONSENSUS_SEPARATOR = '##SMS3_VARIANTS##';
export async function loadConsensusInput(input, options = {}, context = {}) {
  const s=consensusSettings(options);
  const vcfMode=options.consensusVcfMode??CONSENSUS_DEFAULTS.consensusVcfMode, refMode=options.consensusRefMode??CONSENSUS_DEFAULTS.consensusRefMode;
  if(!['loaded','indexed'].includes(vcfMode)||!['loaded','indexed','bgzf'].includes(refMode)) throw new Error('Invalid reference or VCF source mode.');
  const pastedReference=refMode==='loaded'&&!options.consensusRefFile, pastedVariants=vcfMode==='loaded'&&!options.consensusVcfFile;
  const parts=pastedReference||pastedVariants?String(input??'').split(new RegExp(`^${CONSENSUS_SEPARATOR}$`,'m')):['',''];
  if(parts.length>2) throw new Error('Input has more than one VCF separator.');
  let [fasta='',vcf='']=parts;
  const provenance={
    referenceSource:refMode==='loaded'?(pastedReference?'loaded-text':'loaded-file'):refMode==='bgzf'?'indexed-bgzf-fasta':'indexed-fasta',
    variantsSource:vcfMode==='loaded'?(pastedVariants?'loaded-text':'loaded-file'):'indexed-vcf',
    ...(!pastedReference&&options.consensusRefFile?{referenceFile:options.consensusRefFile.name||'local reference'}:{}),
    ...(refMode!=='loaded'&&options.consensusFaiFile?{referenceIndexFile:options.consensusFaiFile.name||'local FAI'}:{}),
    ...(refMode==='bgzf'&&options.consensusGziFile?{referenceGziFile:options.consensusGziFile.name||'local GZI'}:{}),
    ...(!pastedVariants&&options.consensusVcfFile?{variantsFile:options.consensusVcfFile.name||'local VCF'}:{}),
    ...(vcfMode==='indexed'&&options.consensusVcfIndex?{variantsIndexFile:options.consensusVcfIndex.name||'local VCF index'}:{}),
    method:'SMS3 strict sample GT/PS consensus',
    ...(refMode!=='loaded'?{referenceReader:`SAMtools ${SAMTOOLS_VERSION}`} : {}),
    ...(vcfMode==='indexed'?{variantsReader:`BCFtools ${BCFTOOLS_VERSION}`} : {})
  };
  const read=file=>readTextFile(file,{maxDecodedBytes:s.maxInputCharacters,signal:context.signal});
  const warnings=[], notes=[];
  if(vcfMode==='indexed'||refMode!=='loaded') {
    if(!s.chromosome||s.end===null) throw new Error('Indexed input requires a reference / chromosome and explicit start and end positions.');
    if(s.end-s.start+1>s.maxReferenceBases) throw new Error(`Indexed region exceeds ${s.maxReferenceBases.toLocaleString('en-US')} reference bases.`);
  }
  if(vcfMode==='loaded') {
    if(options.consensusVcfFile) vcf=await read(options.consensusVcfFile);
  } else {
    if(!options.consensusVcfFile||!options.consensusVcfIndex) throw new Error('Choose BGZF VCF.GZ and its matching TBI or CSI index.');
    const result=await runBcftoolsIndexedRegion({vcfFile:options.consensusVcfFile,indexFile:options.consensusVcfIndex,region:`${s.chromosome}:${s.start}-${s.end}`},context);
    vcf=result.headerText.trimEnd()+'\n'+result.dataText;
    notes.push(`Indexed variants read with BCFtools ${BCFTOOLS_VERSION} via local BioWasm.`);
  }
  const parsed=await parseConsensusVcf(vcf,s,context);
  let references;
  if(refMode==='loaded') {
    if(options.consensusRefFile) fasta=await read(options.consensusRefFile);
    references=await parseConsensusFasta(fasta,context,s);
  } else {
    if(!options.consensusRefFile||!options.consensusFaiFile) throw new Error('Choose reference FASTA and its matching FAI index.');
    if(refMode==='bgzf'&&!options.consensusGziFile) throw new Error('BGZF reference requires matching FAI and GZI indexes.');
    if(refMode==='indexed'&&/\.(gz|bgz)$/i.test(options.consensusRefFile.name??'')) throw new Error('Compressed indexed FASTA requires BGZF mode and a GZI index; ordinary gzip belongs in Paste/upload FASTA.');
    const faiText=await read(options.consensusFaiFile), fai=parseFaiIndex(faiText);
    if(fai.warnings.length) throw new Error(fai.warnings.join(' '));
    const ref=fai.records.get(s.chromosome);
    if(!ref||s.end>ref.length) throw new Error('Requested reference region is absent from or outside the FAI index.');
    // Include complete overlapping REF spans, including anchors before the requested interval.
    let lo=s.start, hi=s.end;
    for(const r of parsed.records) {lo=Math.min(lo,r.pos);hi=Math.max(hi,r.pos+r.ref.length-1);}
    if(hi>ref.length||hi-lo+1>s.maxReferenceBases) throw new Error(`Expanded REF-validation span is outside the reference or exceeds ${s.maxReferenceBases.toLocaleString('en-US')} bases.`);
    const text=await runSamtoolsFaidx({fastaFile:options.consensusRefFile,faiText,gziFile:refMode==='bgzf'?options.consensusGziFile:null,isBgzip:refMode==='bgzf',regions:[`${s.chromosome}:${lo}-${hi}`]},context);
    // faidx appends coordinates to its generated header. The public ID ceiling
    // was checked on the original chromosome; allow only that extra suffix here.
    const rangeId=`${s.chromosome}:${lo}-${hi}`;
    const extracted=await parseConsensusFasta(text,context,{...s,maxIdentifierLength:s.maxIdentifierLength+rangeId.length-s.chromosome.length});
    if(extracted.size!==1||!extracted.has(rangeId)) throw new Error('Indexed reference did not return the requested region identity.');
    const sequence=[...extracted.values()][0].sequence;
    if(sequence.length!==hi-lo+1) throw new Error('Indexed reference length differs from the requested span. Check the FASTA/index pairing.');
    references=new Map([[s.chromosome,{id:s.chromosome,start:lo,sequence}]]);
    notes.push(`Indexed reference read with SAMtools ${SAMTOOLS_VERSION} via local BioWasm.`);
  }
  return {references,parsed,settings:s,warnings,notes,provenance};
}
