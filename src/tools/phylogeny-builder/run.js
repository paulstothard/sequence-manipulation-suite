import { materializeAlignmentTreeViewers } from "../../core/alignment-tree-viewer.js";
import {
  buildNeighborJoiningTreeAsync, makeMultipleAlignmentDistanceRows,
  makeMultipleAlignmentFasta, makeMultipleAlignmentReport, makeMultipleAlignmentTreeSvg
} from "../../core/multiple-sequence-alignment.js";
import {
  PHYLOGENY_STREAM_FORMATS, normalizePhylogenyOptions, alignPhylogenyInput,
  makePhylogenySummaryReport, phylogenyDistanceTableColumns
} from "../../core/phylogeny-builder.js";
import { exportDelimitedTable } from "../../core/table.js";
import { makeTableStream, makeTextStream, makeToolResult } from "../../core/workflow.js";
import { TREE_DOCUMENT_MEDIA_TYPE } from "../../core/tree-document-stream.js";

const filenames = {
  treeDocument: "alignment-tree.json", fastTree: "fasttree-tree.json", plot: "phylogeny-tree.svg",
  tree: "phylogeny-tree-report.txt", distanceTable: "phylogeny-distance-table.tsv",
  alignedFasta: "phylogeny-aligned-sequences.fasta", alignmentReport: "phylogeny-alignment-report.txt",
  newick: "phylogeny-tree.nwk"
};

export async function runPhylogenyBuilder(input, rawOptions = {}, context = {}) {
  context.reportProgress?.({ phase: "parsing-input", progress: 0.05 });
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();
  const options = normalizePhylogenyOptions(rawOptions);
  const selected = Object.keys(PHYLOGENY_STREAM_FORMATS).find(id => PHYLOGENY_STREAM_FORMATS[id] === options.outputFormat);
  const requested = new Set([selected, ...options.requestedPhylogenyOutputs]);
  const prepared = await alignPhylogenyInput(input, options, context);
  const { requestedAlignmentOutputs, materializeAlignmentRows, ...effectiveOptions } = prepared.options;
  const optionsUsed = {
    ...effectiveOptions, sequenceType: options.sequenceType, outputFormat: options.outputFormat,
    alignmentEngine: prepared.alignment?.engine ?? options.alignmentEngine
  };
  const warnings = [...prepared.warnings];
  const base = {
    warnings, notes: prepared.notes, optionsUsed,
    processedUnitLabel: options.sequenceType === "protein"
      ? (prepared.records.some(record => record.sequence.includes("*")) ? "character" : "residue") : "base",
    recordsProcessed: prepared.records.length, basesProcessed: prepared.totalSymbols,
    charactersRemoved: prepared.charactersRemoved
  };
  if (!prepared.alignment) return makeToolResult({ ...base, output: "" });

  let treeData, distanceRows;
  const streams = {};
  if ([...requested].some(id => ["treeDocument", "newick", "plot", "tree"].includes(id))) {
    context.throwIfCancelled?.();
    treeData = { newick: await buildNeighborJoiningTreeAsync(prepared.alignment, { warnings }, context) };
    optionsUsed.treeMethod = "neighbor-joining";
    streams.newick = makeTextStream(treeData.newick, "text/x-newick");
  }
  const getTree = () => treeData;
  const getDistances = () => distanceRows ??= makeMultipleAlignmentDistanceRows(prepared.alignment);
  const primaryViewer = await materializeAlignmentTreeViewers(prepared, "Phylogeny Builder", context, {
    selected, requested, newick: treeData?.newick, streams, optionsUsed, warnings
  });
  const materializers = {
    newick: () => makeTextStream(getTree().newick, "text/x-newick"),
    plot: () => makeTextStream(makeMultipleAlignmentTreeSvg(prepared.alignment, getTree().newick), "image/svg+xml"),
    tree: () => makeTextStream(makePhylogenySummaryReport(prepared, { ...getTree(), distanceRows: getDistances() })),
    distanceTable: () => makeTableStream(phylogenyDistanceTableColumns, getDistances(), "phylogeny-distance-table"),
    alignedFasta: () => makeTextStream(makeMultipleAlignmentFasta(prepared.alignment, options.lineWidth), "text/x-fasta", { format: "fasta", alphabet: options.sequenceType }),
    alignmentReport: () => makeTextStream(makeMultipleAlignmentReport(prepared))
  };
  for (const id of requested) {
    context.throwIfCancelled?.();
    await context.yieldIfNeeded?.();
    if (!streams[id]) streams[id] = await materializers[id]();
  }
  const primary = streams[selected];
  const output = primary.kind === "table"
    ? exportDelimitedTable(primary.columns.map(column => ({ ...column, label: column.id })), primary.rows)
    : primaryViewer ? primary.items[0].text : primary.text;
  const mediaType = primary.kind === "table" ? "text/tab-separated-values"
    : primaryViewer ? TREE_DOCUMENT_MEDIA_TYPE : primary.mediaType;
  context.reportProgress?.({ phase: "finished", progress: 1 });
  return makeToolResult({
    ...base, output, streams, sequenceSearch: primary.sequenceSearch,
    download: { filename: filenames[selected], mimeType: `${mediaType};charset=utf-8` },
    visual: primaryViewer ? primaryViewer.visual : selected === "plot" ? { svg: output } : undefined
  });
}
