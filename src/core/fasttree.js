import { LIMITS, checkCancelled } from "../../packages/tree-viewer/src/core/limits.js";
import { quoteLabel } from "../../packages/tree-viewer/src/core/serialize.js";
import { requireBioWasmRuntime } from "./biowasm-runner.js";

export const FASTTREE_LIMITS = Object.freeze({ tips: LIMITS.visibleTips, columns: 10000, cells: 250000 });
export const FASTTREE_SUPPORT = "SH-like local support";

export async function inferFastTree(alignment, context = {}) {
  checkCancelled(context);
  const { titles, aligned, alphabet } = alignment;
  const columns = aligned[0]?.length ?? 0;
  if (titles.length < 2 || titles.length !== aligned.length || !columns || aligned.some(row => row.length !== columns)) {
    throw new Error("FastTree requires at least two aligned sequences of equal, nonzero length.");
  }
  if (titles.length > FASTTREE_LIMITS.tips || columns > FASTTREE_LIMITS.columns || titles.length * columns > FASTTREE_LIMITS.cells) {
    throw new Error(`FastTree alignment has ${titles.length} tips × ${columns} columns. Browser limits are ${FASTTREE_LIMITS.tips} tips, ${FASTTREE_LIMITS.columns} columns and ${FASTTREE_LIMITS.cells} aligned cells including gaps.`);
  }
  requireBioWasmRuntime("FastTree");
  const nucleotide = alphabet !== "protein";
  const inference = {
    program: "FastTree", version: "2.2.0", treeMethod: "approximate maximum likelihood",
    model: nucleotide ? "Jukes–Cantor + CAT" : "JTT + CAT", rateCategories: 20,
    alignmentAlphabet: alphabet, support: FASTTREE_SUPPORT, supportUnits: "proportion"
  };
  // Short surrogate IDs protect whitespace, punctuation and Unicode in FASTA titles.
  const fasta = aligned.map((row, i) => `>s${i}\n${row}\n`).join("");
  context.reportProgress?.({ phase: "loading-fasttree", progress: 0.86 });
  const worker = new Worker(new URL("../workers/fasttree-worker.js", import.meta.url));
  let cancel, cancellationTimer;
  try {
    const result = await new Promise((resolve, reject) => {
      cancel = () => reject(new DOMException("FastTree cancelled.", "AbortError"));
      context.signal?.addEventListener("abort", cancel, { once: true });
      worker.onerror = event => reject(new Error(event.message || "FastTree worker failed to start."));
      worker.onmessageerror = () => reject(new Error("Could not read FastTree worker output."));
      worker.onmessage = ({ data }) => {
        if (data.phase) context.reportProgress?.({ phase: data.phase, progress: 0.9 });
        else if (data.error) reject(new Error(data.error));
        else resolve(data);
      };
      // Raw tool-worker clients can send cooperative cancellation messages
      // while the child worker is inside the synchronous C call.
      if (context.isCancelled) cancellationTimer = setInterval(() => {
        if (context.isCancelled()) cancel();
      }, 50);
      if (context.signal?.aborted) cancel();
      else worker.postMessage({ fasta, nucleotide });
    });
    checkCancelled(context);
    // Only leaves in the machine-generated Newick can have these identifiers.
    // Restore them in one pass so submitted titles are never substituted again.
    const names = new Map(titles.map((title, i) => [`s${i}`, title]));
    const restored = result.newick.replace(/([(,])([^():,;]+)(?=[:),])/g, (_, delimiter, id) => {
      if (!names.has(id)) throw new Error("FastTree returned an unexpected tip identifier.");
      const label = quoteLabel(names.get(id));
      names.delete(id);
      return delimiter + label;
    });
    if (names.size) throw new Error("FastTree output is missing aligned sequences.");
    return { newick: `[&U]${restored}`, warnings: result.warnings, inference };
  } finally {
    clearInterval(cancellationTimer);
    context.signal?.removeEventListener("abort", cancel);
    worker.terminate();
  }
}
