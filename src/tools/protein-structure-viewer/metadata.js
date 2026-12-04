import {
  proteinStructureAssemblyColumns,
  proteinStructureAtomColumns,
  proteinStructureMissingResidueColumns,
  proteinStructureResidueColumns
} from "../../core/protein-structure.js";

export const proteinStructureViewerMetadata = {
  id: "protein-structure-viewer",
  name: "Protein Structure Viewer",
  category: "Viewers & Figures",
  tags: ["protein", "coordinates", "map"],
  summary: "Open protein structures from a PDB ID or a PDB/mmCIF file, with model, assembly, and chain selection.",
  inputType: "PDB identifier or protein structure file (PDB or mmCIF)",
  fileInput: { dropLabel: "Drop PDB or mmCIF protein structure here", accept: ".pdb,.cif,.mmcif,.txt" },
  externalProcessingNote: "By identifier sends the PDB ID to RCSB PDB to retrieve a public structure. Uploaded structures and structure viewing are processed locally in your browser.",
  outputType: "Protein structure viewer, summary report, residue table, or atom table",
  runInWorker: true,
  workerModule: "../tools/protein-structure-viewer/run.js",
  workerExport: "runProteinStructureViewer",
  workflow: {
    requestedOutputStreamsOption: "requestedOutputStreams",
    inputs: [{ id: "input", kind: "text", mediaType: "text/plain" }],
    outputs: [
      { id: "primary", kind: "text", mediaType: "text/plain" },
      { id: "viewer", kind: "viewer", viewerType: "protein-structure-viewer" },
      { id: "report", kind: "text", mediaType: "text/plain" },
      { id: "residues", outputFormat: "residue-tsv", kind: "table", schema: "protein-structure-residues", columns: proteinStructureResidueColumns },
      { id: "missingResidues", kind: "table", schema: "protein-structure-missing-residues", columns: proteinStructureMissingResidueColumns },
      { id: "biologicalAssemblies", kind: "table", schema: "protein-structure-biological-assemblies", columns: proteinStructureAssemblyColumns },
      { id: "atoms", outputFormat: "atom-tsv", kind: "table", schema: "protein-structure-atoms", columns: proteinStructureAtomColumns },
      { id: "warnings", kind: "warnings" }
    ]
  },
  options: [
    {
      type: "group",
      label: "Structure selection",
      options: [
        {
          id: "format",
          type: "select",
          label: "Input format",
          help: "mmCIF support covers common PDBx atom-site coordinate loops. Unusual multiline metadata may be summarized incompletely; retain the source file for those fields.",
          defaultValue: "auto",
          choices: [
            { value: "auto", label: "Auto-detect PDB or mmCIF" },
            { value: "pdb", label: "PDB" },
            { value: "mmcif", label: "mmCIF" }
          ]
        },
        {
          id: "modelSelection",
          type: "select",
          label: "Structure model",
          defaultValue: "first",
          choices: [
            { value: "first", label: "First model" },
            { value: "all", label: "All models" }
          ],
          help: "For NMR or other multi-model structures, show the first model, all models, or a specific model number detected from the file."
        },
        {
          id: "biologicalAssembly",
          type: "select",
          label: "Assembly to display",
          defaultValue: "asymmetric",
          choices: [
            { value: "asymmetric", label: "Asymmetric unit" }
          ],
          help: "Use the coordinate file as supplied, or choose a biological assembly detected from PDB REMARK 350 or mmCIF assembly metadata."
        },
        {
          id: "chainSelection",
          type: "text",
          label: "Chains",
          defaultValue: "all",
          placeholder: "all or A,B",
          suggestionsFrom: "protein-structure-chains",
          help: "Use all to render every chain in the selected model, or enter one or more chain IDs separated by commas."
        },
        {
          id: "altLocationPolicy",
          type: "select",
          label: "Alternate locations",
          defaultValue: "preferred",
          choices: [
            { value: "preferred", label: "Preferred conformer" },
            { value: "highest-occupancy", label: "Highest occupancy" },
            { value: "first", label: "First listed" },
            { value: "all", label: "All locations" }
          ],
          help: "Controls how alternate atom locations are handled. Preferred conformer keeps blank atom sites when present, otherwise the highest-occupancy alternate location."
        },
      ]
    },
    {
      type: "group",
      label: "Output format",
      options: [
        {
          id: "outputFormat",
          type: "radio",
          label: "Output format",
          defaultValue: "interactive-viewer",
          choices: [
            { showcase: "protein-structure-viewer", value: "interactive-viewer", label: "Protein structure viewer" },
            { showcase: false, value: "report", label: "Summary report" },
            { showcase: false, value: "residue-tsv", label: "Residue table" },
            { showcase: false, value: "atom-tsv", label: "Atom table" }
          ]
        }
      ]
    },
    {
      type: "group",
      id: "advancedLimits",
      label: "Limits",
      collapsible: true,
      collapsed: true,
      options: [
        { type: "limit-value", label: "Structure retrieval", value: "25 MiB", detail: "Larger RCSB PDB responses are refused. The interactive atom limit applies after model, chain, and assembly selection." },
        {
          id: "maxViewerAtoms",
          type: "number",
          label: "Interactive atom limit",
          defaultValue: 75000,
          min: 1000,
          max: 500000,
          step: 1000,
          help: "If the selected model, chains, and assembly exceed this many atoms, SMS3 returns the report instead of opening the 3D viewer."
        }
      ]
    }
  ]
};
