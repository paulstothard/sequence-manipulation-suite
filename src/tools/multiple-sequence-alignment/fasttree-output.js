import { FASTTREE_LIMITS } from "../../core/fasttree.js";

export const fastTreeOutputChoice = {
  value: "fasttree-tree", label: "FastTree tree", showcase: "tree-viewer",
  runtime: { browserBioWasm: { required: true, tool: "fasttree" } }
};

export const fastTreeMethodNote = {
  id: "fastTreeMethod", type: "note",
  visibleWhen: { option: "outputFormat", value: "fasttree-tree" },
  text: `FastTree 2.2.0 infers an unrooted approximate maximum-likelihood tree from the completed alignment. Nucleotides use Jukes–Cantor + CAT and proteins use JTT + CAT. Coding DNA uses codon-projected nucleotides. Branch lengths are substitutions per site. SH-like local support ranges from 0 to 1. The completed alignment can contain up to ${FASTTREE_LIMITS.tips.toLocaleString("en-US")} tips, ${FASTTREE_LIMITS.columns.toLocaleString("en-US")} columns and ${FASTTREE_LIMITS.cells.toLocaleString("en-US")} cells including gaps. Price, Dehal and Arkin (2010).`
};
