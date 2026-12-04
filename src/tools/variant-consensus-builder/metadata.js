import { CONSENSUS_LIMITS, CONSENSUS_DEFAULTS } from '../../core/variant-consensus-options.js';
import { CONSENSUS_TABLE_CHARACTERS, CONSENSUS_VIEWER_MAX_RECORDS, consensusAuditColumns, consensusCoordinateColumns } from '../../core/variant-consensus-output.js';
const file=(id,label,accept)=>({id,type:'file',placement:'input',label,accept,dropLabel:`Drop ${label} here`,defaultValue:null});
export const variantConsensusMetadata={
  id:'variant-consensus-builder',name:'Variant Consensus Builder',category:'High-Throughput Sequencing',
  tags:['DNA','FASTA','VCF','coordinates','format conversion'],
  summary:'Apply a sample’s variant calls to reference FASTA to produce a consensus sequence or phased haplotypes.',
  whenToUse:'Construct a sample sequence from a VCF and matching reference, and track coordinate changes caused by substitutions and indels.',
  inputType:'Reference FASTA / FASTA.GZ plus VCF / VCF.GZ, or matching indexed bundles for a bounded region',
  outputType:'Consensus FASTA, linear DNA sequence viewer, variant audit table, coordinate map table, variant overview map, or report',
  splitInput:{separator:'##SMS3_VARIANTS##',panels:[{id:'reference',label:'Reference FASTA',dropLabel:'Drop reference FASTA records here',accept:'.fa,.fasta,.fna,.gz'},{id:'variants',label:'Variants (VCF)',dropLabel:'Drop VCF or VCF.GZ here',accept:'.vcf,.vcf.gz,.gz'}]},
  runInWorker:true,workerModule:'../tools/variant-consensus-builder/run.js',workerExport:'runVariantConsensus',
  workflow:{requestedOutputStreamsOption:'requestedOutputStreams',inputs:[{id:'input',kind:'text',mediaType:'text/plain'}],outputs:[
    {id:'primary',kind:'text',mediaType:'text/plain'},{id:'fasta',kind:'text',mediaType:'text/x-fasta',label:'Consensus FASTA'},
    {id:'sequenceRecords',kind:'sequence-records',alphabet:'dna-rna',label:'Consensus sequences'},
    {id:'viewer',kind:'viewer',viewerType:'dna-sequence-viewer',label:'Consensus sequence viewer'},
    {id:'audit',kind:'table',schema:'variant-consensus-audit',columns:consensusAuditColumns,label:'Variant audit table'},
    {id:'coordinates',kind:'table',schema:'variant-consensus-coordinates',columns:consensusCoordinateColumns,label:'Coordinate map table'},
    {id:'map',kind:'text',mediaType:'image/svg+xml',label:'Variant overview map'},
    {id:'report',kind:'text',mediaType:'text/plain',label:'Summary report'},{id:'warnings',kind:'warnings'}]},
  options:[
    {id:'consensusRefMode',type:'select',placement:'input',label:'Reference source',defaultValue:CONSENSUS_DEFAULTS.consensusRefMode,choices:[{value:'loaded',label:'Paste/upload FASTA'},{value:'indexed',label:'FASTA + FAI'},{value:'bgzf',label:'BGZF FASTA + FAI + GZI'}]},
    {id:'consensusVcfMode',type:'select',placement:'input',label:'VCF source',defaultValue:CONSENSUS_DEFAULTS.consensusVcfMode,choices:[{value:'loaded',label:'Paste/upload VCF'},{value:'indexed',label:'Indexed VCF + TBI/CSI'}]},
    file('consensusRefFile','Reference FASTA','.fa,.fasta,.fna,.fa.gz,.fasta.gz,.gz,.bgz'),file('consensusFaiFile','Matching FAI','.fai'),file('consensusGziFile','Matching GZI','.gzi'),
    file('consensusVcfFile','VCF / VCF.GZ','.vcf,.vcf.gz,.gz,.bgz'),file('consensusVcfIndex','Matching TBI or CSI','.tbi,.csi'),
    {type:'group',label:'Sample and region',options:[
      {id:'sample',type:'text',label:'Sample',defaultValue:CONSENSUS_DEFAULTS.sample,help:'Select one sample from the VCF header. A single-sample file can be selected automatically. Samples are never combined; haploid and diploid calls are supported.'},
      {id:'chromosome',type:'text',label:'Reference / chromosome',defaultValue:CONSENSUS_DEFAULTS.chromosome,help:'Exact FASTA ID and VCF CHROM name. Leave blank for all loaded reference records. Required for indexed input.'},
      {id:'regionStart',type:'text',label:'Start position',defaultValue:CONSENSUS_DEFAULTS.regionStart,help:'1-based inclusive. Blank starts at position 1. Set a reference name when restricting the region.'},
      {id:'regionEnd',type:'text',label:'End position',defaultValue:CONSENSUS_DEFAULTS.regionEnd,help:'1-based inclusive. Blank ends at the loaded reference length. Indexed input requires an explicit end. Enabled reference limits apply to the requested span. Edits crossing a region boundary stop with guidance.'}
    ]},
    {type:'group',label:'Sequence interpretation',options:[
      {id:'sequenceMode',type:'select',label:'Sequence to build',defaultValue:CONSENSUS_DEFAULTS.sequenceMode,choices:[{value:'consensus',label:'Single consensus (IUPAC)'},{value:'haplotype1',label:'Phased haplotype 1'},{value:'haplotype2',label:'Phased haplotype 2'},{value:'both',label:'Both phased haplotypes'}],help:'Haploid calls select one allele. For diploid calls, a consensus uses ambiguity codes for heterozygous SNPs and stops at heterozygous indels. Phased outputs follow GT allele order (0|1 versus 1|0), including indels. Unphased heterozygotes stop phased output. Haplotype numbers do not imply parental origin. Both emits one sequence in haploid regions; ploidy transitions require separate region runs.'},
      {id:'phasePolicy',type:'radio',label:'Phase blocks',defaultValue:CONSENSUS_DEFAULTS.phasePolicy,visibleWhen:{option:'sequenceMode',value:['haplotype1','haplotype2','both']},choices:[{value:'continuous',label:'Require one connected phase block'},{value:'blocks',label:'Export separate phase blocks'}],help:'Different PS values do not establish chromosome-wide phase. Separate blocks export each block’s first-to-last heterozygous REF span and omit flanking/inter-block sequence. Interleaved blocks stop. Phased GT without PS uses the VCF implicit phase-set convention.'},
      {id:'missingPolicy',type:'select',label:'Missing genotypes',defaultValue:CONSENSUS_DEFAULTS.missingPolicy,choices:[{value:'error',label:'Stop and report missing calls'},{value:'mask',label:'Mask the reference span with N'},{value:'reference',label:'Retain reference bases with a warning'}],help:'Includes partially missing calls such as 0/. . Masking preserves the REF span length and cannot reconstruct an unknown insertion or deletion. Positions absent from a variants-only VCF keep reference bases, without establishing coverage.'},
      {id:'filterPolicy',type:'select',label:'VCF FILTER',defaultValue:CONSENSUS_DEFAULTS.filterPolicy,choices:[{value:'pass-or-unfiltered',label:'PASS and unfiltered (.)'},{value:'pass',label:'PASS only'},{value:'all',label:'All records'}],help:'Skipped calls retain reference sequence and appear in the audit. FILTER=. means filters were not applied, not that quality passed. This tool uses existing GT calls; it does not call variants from depths or likelihoods.'},
      {id:'unsupportedPolicy',type:'radio',label:'Unsupported selected alleles',defaultValue:CONSENSUS_DEFAULTS.unsupportedPolicy,choices:[{value:'error',label:'Stop with an explanation'},{value:'skip',label:'Skip and retain reference'}],help:'Symbolic structural alleles, breakends and spanning-deletion * alleles cannot be applied. Skipping is reported. Supported sequence alleles must still match REF and be nonconflicting.'}
    ]},
    {type:'group',label:'Output',options:[{id:'outputFormat',type:'select',label:'Output format',defaultValue:CONSENSUS_DEFAULTS.outputFormat,choices:[{ showcase: false,value:'fasta',label:'Consensus FASTA'},{ showcase: "linear-dna-viewer",value:'viewer',label:'Linear DNA sequence viewer'},{ showcase: false,value:'audit',label:'Variant audit table',resultView:{kind:'table',streamId:'audit'}},{ showcase: false,value:'coordinates',label:'Coordinate map table',resultView:{kind:'table',streamId:'coordinates'}},{ showcase: "variant-overview-map",value:'map',label:'Variant overview map'},{ showcase: false,value:'report',label:'Summary report'}],help:'The linear viewer shows the constructed consensus/haplotype sequence and places variant sites on its output coordinates, including indels. FASTA exports the selected sequence interpretation. Audit positions are 1-based VCF coordinates. Coordinate-map intervals are 0-based, end-exclusive: an insertion has an empty reference interval and a deletion an empty output interval. The overview map shows smaller call sets on reference coordinates; it is not an alignment.'}]},
    {type:'group',label:'Limits',id:'advancedLimits',collapsible:true,collapsed:true,options:[
      {id:'maxVariants',type:'number',label:'Variants in selected scope',defaultValue:CONSENSUS_DEFAULTS.maxVariants,min:1,max:CONSENSUS_LIMITS.variants,step:1},
      {id:'maxInputCharacters',type:'limit-value',label:'Loaded FASTA or VCF input',value:`${CONSENSUS_LIMITS.characters.toLocaleString('en-US')} characters (paste) or decoded UTF-8 bytes (upload) per source`,detail:'Upload size is measured after decompression.'},
      {id:'maxReferenceBases',type:'limit-value',label:'Loaded reference or indexed region',value:`${CONSENSUS_LIMITS.bases.toLocaleString('en-US')} bases`},
      {id:'maxOutputBases',type:'limit-value',label:'Constructed consensus',value:`${CONSENSUS_LIMITS.outputBases.toLocaleString('en-US')} bases`},
      {id:'maxSamplesAndContigs',type:'limit-value',label:'VCF samples / reference contigs',value:`${CONSENSUS_LIMITS.samples.toLocaleString('en-US')} / ${CONSENSUS_LIMITS.contigs.toLocaleString('en-US')}`},
      {id:'maxIdentifierLength',type:'limit-value',label:'Sample or contig ID',value:`${CONSENSUS_LIMITS.idLength} characters`},
      {id:'maxPhaseBlocks',type:'limit-value',label:'Phase blocks per contig',value:CONSENSUS_LIMITS.phaseBlocks},
      {id:'maxOutputRecords',type:'limit-value',label:'Output sequences',value:CONSENSUS_LIMITS.outputRecords},
      {id:'maxTableCharacters',type:'limit-value',label:'Audit / coordinate table',value:`${CONSENSUS_TABLE_CHARACTERS.toLocaleString('en-US')} output characters`},
      {id:'consensusViewerLimit',type:'limit-value',label:'Linear viewer',value:`${CONSENSUS_VIEWER_MAX_RECORDS} output sequences`},
      {id:'consensusMapLimit',type:'limit-value',label:'Static overview map',value:'12 output sequences and 240 audit rows'},
      {type:'note',text:'Enabled processing limits and fixed output limits stop the selected run when exceeded. No consensus sequence is silently truncated. Use a narrower region or another output format when an output-specific bound is reached.'}
    ]},
    {id:'methodNote',type:'note',text:'Uses existing sample GT calls and GT/PS phasing. Reference IDs and REF alleles must match. The example contains simulated calls. No phase inference, structural-variant reconstruction or variant calling is performed.'},
    {id:'citationNote',type:'note',text:'References:\n\nGenotypes and phase sets: VCF specification.\n\nReference calculations: BCFtools consensus documentation.'}
  ]
};
