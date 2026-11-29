import { buildNeighborJoiningTreeAsync } from "./multiple-sequence-alignment.js";
import { parseTreeDocument } from "../../packages/tree-viewer/src/core/index.js";
import { makeTreeDocumentStream, TREE_DOCUMENT_MEDIA_TYPE } from "./tree-document-stream.js";
import { makeTextStream, makeToolResult } from "./workflow.js";
import { inferFastTree } from "./fasttree.js";

export async function makeAlignmentTreeViewerResult(prepared, sourceName, context = {}, newick, method = "neighbor-joining") {
  context.throwIfCancelled?.();
  context.reportProgress?.({ phase: "building-tree", progress: 0.85 });
  const treeWarnings = [];
  let inference;
  if (method === "fasttree") {
    const result = await inferFastTree(prepared.alignment, context);
    newick = result.newick;
    inference = result.inference;
    treeWarnings.push(...result.warnings);
  } else {
    newick ??= await buildNeighborJoiningTreeAsync(prepared.alignment, { warnings: treeWarnings }, context);
  }
  const { document, diagnostics } = await parseTreeDocument(newick, {
    sourceName,
    ...(inference && { internalLabels: "support", supportNames: [inference.support], supportUnits: inference.supportUnits })
  }, context);
  document.source.branchLengthUnits = inference ? "substitutions per site" : "p-distance";
  if (inference) document.source.inference = inference;
  for (const tree of document.trees) {
    if (inference) document.presentation[tree.id].supportPrecision = 3;
    document.presentation[tree.id].layout = "unrooted";
    document.presentation[tree.id].metric = "phylogram";
    document.presentation[tree.id].labelAlignment = "at-tip";
  }
  context.throwIfCancelled?.();
  const treeDocument = makeTreeDocumentStream(document);
  context.reportProgress?.({ phase: "finished", progress: 1 });
  return makeToolResult({
    output: treeDocument.items[0].text,
    download: { filename: inference ? "fasttree-tree.json" : "alignment-tree.json", mimeType: TREE_DOCUMENT_MEDIA_TYPE },
    warnings: [...prepared.warnings, ...treeWarnings, ...diagnostics.map((item) => item.message)],
    notes: prepared.notes,
    processedUnitLabel: prepared.alignment.alphabet === "protein" ? (prepared.records.some(record => record.sequence.includes("*")) ? "character" : "residue") : "base",
    recordsProcessed: prepared.records.length,
    basesProcessed: prepared.totalSymbols,
    charactersRemoved: prepared.charactersRemoved,
    streams: { treeDocument, newick: makeTextStream(newick, "text/x-newick") },
    visual: { treeViewer: { document } },
    optionsUsed: {
      sequenceType: prepared.alignment.alphabet,
      alignmentEngine: prepared.alignment.engine,
      treeMethod: method, ...(inference && { inference })
    }
  });
}

// The two tree documents are distinct workflow outputs. Only the selected
// document supplies the live editor, even when a workflow requests both.
export async function materializeAlignmentTreeViewers(prepared, sourceName, context,
  { selected, requested, newick, streams, optionsUsed, warnings }) {
  let primaryViewer;
  for (const id of requested) {
    if (id !== "treeDocument" && id !== "fastTree") continue;
    const method = id === "fastTree" ? "fasttree" : "neighbor-joining";
    const viewer = await makeAlignmentTreeViewerResult(prepared, sourceName, context, newick, method);
    streams[id] = viewer.streams.treeDocument;
    warnings.push(...viewer.warnings.filter(warning => !warnings.includes(warning)));
    if (id === "fastTree") optionsUsed.fastTree = viewer.optionsUsed.inference;
    if (id === selected) {
      primaryViewer = viewer;
      optionsUsed.treeMethod = method;
    }
  }
  return primaryViewer;
}
