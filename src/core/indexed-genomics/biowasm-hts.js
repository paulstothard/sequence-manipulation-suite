import { SAM_HARD_LIMITS, SamResourceLimitError, checkSamTextSize, checkSamFileSize } from "../sam-summary-limits.js";
import { checkVcfExtractorLimit } from "../vcf-extractor-limits.js";
import { canRunBioWasm, createBioWasmCli } from "../biowasm-runner.js";

export const SAMTOOLS_VERSION = "1.21";
export const BCFTOOLS_VERSION = "1.10";

let samtoolsCliPromise = null;
let bcftoolsCliPromise = null;
let runCounter = 0;

function nextRunId(prefix) {
  runCounter += 1;
  return `${prefix}_${Date.now()}_${runCounter}`;
}

function fileNameLower(file) {
  return String(file?.name ?? "").toLowerCase();
}

function indexedVcfBaseName(file, runId) {
  const name = fileNameLower(file);
  if (name.endsWith(".bcf")) {
    return `${runId}.bcf`;
  }
  return `${runId}.vcf.gz`;
}

export function canRunBioWasmHtsTools() {
  return canRunBioWasm();
}

export async function getBioWasmSamtoolsCli() {
  if (!samtoolsCliPromise) {
    samtoolsCliPromise = createBioWasmCli({
      tool: "samtools",
      program: "samtools",
      version: SAMTOOLS_VERSION,
      assetPath: "../vendor/biowasm/samtools/1.21"
    });
  }
  return samtoolsCliPromise;
}

export async function getBioWasmBcftoolsCli() {
  if (!bcftoolsCliPromise) {
    bcftoolsCliPromise = createBioWasmCli({
      tool: "bcftools",
      program: "bcftools",
      version: BCFTOOLS_VERSION,
      assetPath: "../vendor/biowasm/bcftools/1.10"
    });
  }
  return bcftoolsCliPromise;
}

let samtoolsQueue = Promise.resolve();
function checkSamtoolsCancelled(context) {
  context.throwIfCancelled?.();
  if (context.signal?.aborted) throw new DOMException("SAMtools query cancelled.", "AbortError");
}

// BAM queries and FASTA queries share one SAMtools filesystem. Serialize the
// whole mount/exec/cleanup lifetime so one job cannot remove another's sources.
async function withSamtoolsInputs(mounts, context, operation) {
  const previous = samtoolsQueue;
  let release;
  samtoolsQueue = new Promise(resolve => { release = resolve; });
  await previous;
  try {
    checkSamtoolsCancelled(context);
    const cli = await getBioWasmSamtoolsCli();
    try {
      const paths = await cli.mount(mounts);
      checkSamtoolsCancelled(context);
      return await operation(cli, paths);
    } finally {
      for (const {name} of mounts) {
        const path = `/shared/data/${name}`;
        if (await cli.ls(path)) await cli.fs.unlink(path);
      }
      cli.files = [];
      await cli.mount([]);
    }
  } finally { release(); }
}

function makeMountItem(name, data) {
  return { name, data };
}

function assertCleanRegionString(region) {
  if (!region || /\s/.test(region)) {
    throw new Error(`Invalid region for indexed query: ${region || "(empty)"}`);
  }
  return region;
}

function htsError(stderr, toolName) {
  const message = String(stderr ?? "").trim();
  if (!message) {
    return "";
  }
  if (/error|failed|fail to|could not|not found|no such file|truncated|corrupt|invalid/i.test(message)) {
    return `${toolName} reported an error: ${message}`;
  }
  return "";
}

export async function runSamtoolsFaidx({ fastaFile, faiText, gziFile, isBgzip, regions }, context = {}) {
  if (!canRunBioWasmHtsTools()) {
    throw new Error("BioWasm SAMtools requires browser Worker execution.");
  }
  if (!fastaFile?.slice) {
    throw new Error("SAMtools faidx requires a FASTA file.");
  }
  if (!faiText) {
    throw new Error("SAMtools faidx requires a matching FAI index.");
  }
  if (isBgzip && !gziFile?.slice) {
    throw new Error("SAMtools faidx requires a matching GZI index for BGZF FASTA.");
  }

  const runId = nextRunId("sms3_faidx");
  const fastaName = isBgzip ? `${runId}.fa.gz` : `${runId}.fa`;
  const mounts = [
    makeMountItem(fastaName, fastaFile),
    makeMountItem(`${fastaName}.fai`, new Blob([faiText], { type: "text/plain" }))
  ];
  if (isBgzip) {
    mounts.push(makeMountItem(`${fastaName}.gzi`, gziFile));
  }

  context.reportProgress?.({ phase: "mounting-biowasm-fasta", progress: 0.18 });
  const requestedRegions = regions.map(assertCleanRegionString);
  return withSamtoolsInputs(mounts, context, async (cli, [fastaPath]) => {
    context.reportProgress?.({ phase: "running-samtools-faidx", progress: 0.45 });
    checkSamtoolsCancelled(context);
    const result = await cli.exec("samtools", ["faidx", fastaPath, ...requestedRegions]);
    checkSamtoolsCancelled(context);
    const error = htsError(result?.stderr, "samtools faidx");
    if (error) throw new Error(error);
    return String(result?.stdout ?? "");
  });
}

function indexedBamBaseName(file, runId) {
  const name = fileNameLower(file);
  if (name.endsWith(".cram")) {
    return `${runId}.cram`;
  }
  if (name.endsWith(".sam")) {
    return `${runId}.sam`;
  }
  return `${runId}.bam`;
}

export async function runSamtoolsIndexedBamRegion({ bamFile, indexFile, region }, context = {}) {
  if (!canRunBioWasmHtsTools()) throw new Error("BioWasm SAMtools requires browser Worker execution.");
  if (!bamFile?.slice || !indexFile?.slice) throw new Error("SAMtools indexed BAM region queries require a BAM file and matching BAI or CSI index.");
  checkSamFileSize(indexFile);
  const requestedRegion = assertCleanRegionString(region);
  const runId = nextRunId("sms3_bam");
  const bamName = indexedBamBaseName(bamFile, runId);
  const indexName = `${bamName}${fileNameLower(indexFile).endsWith(".csi") ? ".csi" : ".bai"}`;
  context.reportProgress?.({ phase: "mounting-biowasm-bam", progress: 0.14 });
  return withSamtoolsInputs([makeMountItem(bamName, bamFile), makeMountItem(indexName, indexFile)], context, async (cli, [bamPath]) => {
    context.reportProgress?.({ phase: "counting-alignments", progress: 0.35 });
    const countResult = await cli.exec("samtools", ["view", "-c", bamPath, requestedRegion]);
    checkSamtoolsCancelled(context);
    const countError = htsError(countResult?.stderr, "samtools view count");
    if (countError) throw new Error(countError);
    const countText = String(countResult?.stdout ?? "").trim();
    if (!/^\d+$/.test(countText)) throw new Error("samtools view did not return a valid alignment count.");
    if (Number(countText) > SAM_HARD_LIMITS.alignments) throw new SamResourceLimitError("Indexed BAM alignment count", SAM_HARD_LIMITS.alignments);
    context.reportProgress?.({ phase: "querying-biowasm-bam-region", progress: 0.5 });
    checkSamtoolsCancelled(context);
    const result = await cli.exec("samtools", ["view", "-h", bamPath, requestedRegion]);
    checkSamtoolsCancelled(context);
    const error = htsError(result?.stderr, "samtools view");
    if (error) throw new Error(error);
    const text = String(result?.stdout ?? "");
    checkSamTextSize(text);
    return text;
  });
}

let bcftoolsQueue = Promise.resolve();
function checkBcftoolsCancelled(context) {
  context.throwIfCancelled?.();
  if (context.signal?.aborted) throw new DOMException("BCFtools query cancelled.", "AbortError");
}

// Header and region requests share one native filesystem. Keep the complete
// mount/exec/cleanup lifetime together, including failure and cancellation.
async function withIndexedVcfBundle({ vcfFile, indexFile }, context, operation) {
  if (!canRunBioWasmHtsTools()) throw new Error("BioWasm BCFtools requires browser Worker execution.");
  if (!vcfFile?.slice || !indexFile?.slice) throw new Error("BCFtools indexed region queries require a VCF/BCF file and matching index.");
  const previous = bcftoolsQueue;
  let release;
  bcftoolsQueue = new Promise(resolve => { release = resolve; });
  await previous;
  try {
    checkBcftoolsCancelled(context);
    const cli = await getBioWasmBcftoolsCli();
    const runId = nextRunId("sms3_vcf");
    const vcfName = indexedVcfBaseName(vcfFile, runId);
    const indexName = `${vcfName}${fileNameLower(indexFile).endsWith(".csi") ? ".csi" : ".tbi"}`;
    const mounts = [makeMountItem(vcfName, vcfFile), makeMountItem(indexName, indexFile)];
    try {
      context.reportProgress?.({ phase: "mounting-biowasm-vcf", progress: 0.14 });
      const [vcfPath] = await cli.mount(mounts);
      checkBcftoolsCancelled(context);
      return await operation(cli, vcfPath);
    } finally {
      for (const {name} of mounts) {
        const path = `/shared/data/${name}`;
        if (await cli.ls(path)) await cli.fs.unlink(path);
      }
      cli.files = [];
      await cli.mount([]);
    }
  } finally { release(); }
}

export async function runBcftoolsViewHeader(bundle, context = {}) {
  return withIndexedVcfBundle(bundle, context, async (cli, vcfPath) => {
    context.reportProgress?.({ phase: "reading-biowasm-vcf-header", progress: 0.18 });
    checkBcftoolsCancelled(context);
    const result = await cli.exec("bcftools", ["view", "-h", vcfPath]);
    checkBcftoolsCancelled(context);
    const error = htsError(result?.stderr, "bcftools view");
    if (error) throw new Error(error);
    return String(result?.stdout ?? "");
  });
}

export async function runBcftoolsViewRegion(bundle, context = {}) {
  return withIndexedVcfBundle(bundle, context, async (cli, vcfPath) => {
    context.reportProgress?.({ phase: "querying-biowasm-vcf-region", progress: 0.45 });
    checkBcftoolsCancelled(context);
    const result = await cli.exec("bcftools", ["view", "-H", "-r", assertCleanRegionString(bundle.region), vcfPath]);
    checkBcftoolsCancelled(context);
    const error = htsError(result?.stderr, "bcftools view");
    if (error) throw new Error(error);
    return String(result?.stdout ?? "");
  });
}

export async function runBcftoolsIndexedRegion(bundle, context = {}) {
  return withIndexedVcfBundle(bundle, context, async (cli, vcfPath) => {
    context.reportProgress?.({ phase: "reading-biowasm-vcf-header", progress: 0.22 });
    checkBcftoolsCancelled(context);
    const headerResult = await cli.exec("bcftools", ["view", "-h", vcfPath]);
    checkBcftoolsCancelled(context);
    const headerError = htsError(headerResult?.stderr, "bcftools view");
    if (headerError) throw new Error(headerError);
    const headerText = String(headerResult?.stdout ?? "");
    const region = assertCleanRegionString(bundle.region);
    const limits = bundle.indexedVcfLimits;
    if (limits) {
      checkVcfExtractorLimit("Indexed VCF decoded characters", headerText.length, limits.textCharacters);
      context.reportProgress?.({ phase: "counting-indexed-vcf-records", progress: 0.35 });
      // Request only position tokens so over-limit queries cannot materialize full
      // genotype/INFO bodies before the record-count check.
      const countResult = await cli.exec("bcftools", ["query", "-f", "%POS\\n", "-r", region, vcfPath]);
      checkBcftoolsCancelled(context);
      const countError = htsError(countResult?.stderr, "bcftools query");
      if (countError) throw new Error(countError);
      let count = 0;
      const countText = String(countResult?.stdout ?? "").trimEnd();
      for (const _ of countText.matchAll(/[^\r\n]+/g)) {
        checkVcfExtractorLimit("Indexed VCF records", ++count, limits.records);
      }
    }
    context.reportProgress?.({ phase: "querying-biowasm-vcf-region", progress: 0.5 });
    checkBcftoolsCancelled(context);
    const dataResult = await cli.exec("bcftools", ["view", "-H", "-r", region, vcfPath]);
    checkBcftoolsCancelled(context);
    const dataError = htsError(dataResult?.stderr, "bcftools view");
    if (dataError) throw new Error(dataError);
    const dataText = String(dataResult?.stdout ?? "");
    if (limits) checkVcfExtractorLimit("Indexed VCF decoded characters", headerText.length + dataText.length, limits.textCharacters);
    return { headerText, dataText };
  });
}
