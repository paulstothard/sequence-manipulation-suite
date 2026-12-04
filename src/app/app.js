import { listName, packItemLists } from "../core/list-overlap.js";
import { updateSamFileSourceUi } from './sam-file-source-ui.js';
import {readGraphicFile} from './graphic-input-ui.js';
import { measureImageText } from './text-table-image-ui.js';
import { layoutImage, IMAGE_EDITOR_TOOLS } from '../core/text-table-image.js';
import { workflowInputDisplayText } from "../core/workflow-input-state.js";
import { packFastaExtractByIdInput } from "../core/fasta-extract-by-id.js";
import { updateDesignFeatureOptions } from "./design-feature-options-ui.js";
import { appendHandoffActions } from './external-handoff-ui.js';
import { createExternalResourcesController } from './external-resources-ui.js';
import { createIdentifierInputController } from './identifier-input.js';
import { identifierDownloads } from '../core/identifier-retrieval.js';
import {updateResultOptionChoices} from "./result-option-choices.js";
import { renderVariantConsensusInput } from './variant-consensus-input-ui.js';
import { EDITOR_TOOLS, parseEditorDocument, readEditorDocumentFile, readEditorRecovery, createEditorSession } from './editor-session.js';
import { tools } from "../tools/registry.js";
import { createFeaturedToolCard, createFeaturedToolRotation } from "./featured-tool.js";
import { sequenceExtractorExamples } from "../examples/sequence-extractor-examples.js";
import { compareToolCategories } from "../tools/categories.js";
import { ToolWorkerClient } from "./worker-client.js";
import { describeStream } from "./workflow-stream-labels.js";
import {
  createTabbedInputWorkflowTabs,
  updateTabbedInputWorkflowTabs
} from "./tabbed-input-workflow.js";
import {
  makeAminoAcidNames,
  makeReferenceTopics
} from "./reference-page-data.js";
import { createReferencePageController } from "./reference-page-ui.js";
import { createWorkspaceViewController } from "./workspace-view-ui.js";
import { createWorkspaceInputSourceController } from "./workspace-input-source-ui.js";
import {
  getResultWorkspaceFeatureLayerDrafts,
  getResultWorkspaceSequenceDrafts,
  getResultWorkspaceSequenceLayerGroups,
  getWorkflowWorkspaceFeatureLayerDrafts,
  getWorkflowWorkspaceSequenceDrafts,
  getWorkflowWorkspaceSequenceLayerGroups
} from "./workspace-promotion.js";
import {
  listWorkspaceFeatureLayers,
  listWorkspaceSequences
} from "./workspace-storage.js";
import {
  buildOutputDescriptionText,
  sha256Hex
} from "./output-description.js";
import { renderCircularDnaViewer } from "./dna-circular-viewer-canvas.js";
import { renderDnaViewer } from "./dna-viewer-canvas.js";
import { renderProteinViewer } from "./protein-viewer-canvas.js";
import { renderGenomeFigure } from "./genome-figure-svg.js";
import { renderProteinStructureViewer } from "./protein-structure-viewer.js";
import { renderSangerTraceViewer } from "./sanger-trace-viewer.js";
import { createSangerTraceWorkspaceController } from "./sanger-trace-workspace-ui.js";
import { downloadBlob, downloadText } from "./file-download.js";
import { copyTextWithFeedback } from "./copy-feedback.js";
import { readToolInputFileText } from "./input-file-readers.js";
import { makeWarningsStream } from "../core/workflow.js";
import { STANDARD_BROWSER_FILE_BYTES } from "../core/tool-limit-options.js";
import { PROTEIN_STRUCTURE_SUGGESTION_CHAR_LIMIT } from "../core/viewer-limits.js";
import { downloadSvgAsPng, getPngFilename, serializeSvgElement } from "./svg-export.js";
import {
  alignTsv,
  getBaseMimeType,
  isDelimitedDownload,
  tableRowsToCsv,
  tableRowsToTsv
} from "./table-output-format.js";
import {
  findLiteralMatches,
  getNextSearchIndex,
  getOutputHighlightModel,
  getOutputSearchCountText
} from "./output-search.js";
import {
  getColumnPresetDefinitions,
  getHiddenColumnsForPreset,
  getTableActionScopeText,
  getTableViewData as buildTableViewData,
  getVisibleTableColumns as getVisibleColumnsForTable
} from "./table-output-view-model.js";
import {
  chooseSuggestedColumnForOption,
  getTableColumnSuggestionsFromTexts,
  optionCurrentValueMatchesSuggestion
} from "./table-column-suggestions.js";
import {
  summarizeSamReferencesFromText,
  summarizeVcfFromText
} from "./indexed-input-summaries.js";
import { createIndexedInputPanelsController } from "./indexed-input-panels-ui.js";
import { createAppLayoutController } from "./app-layout-ui.js";
import { createOutputShellController } from "./output-shell-ui.js";
import { createToolInputShellController } from "./tool-input-shell-ui.js";
import { createToolOptionsController } from "./tool-options-ui.js";
import { createTableInputPreview, getTableInputPreviewConfig } from "./table-input-preview-ui.js";
import { createWorkflowBuilderController } from "./workflow-builder-ui.js";
import {
  formatPcrPrimerDesignSummary,
  PCR_PRIMER_CONSTRAINT_DETAIL_IDS,
  PCR_PRIMER_DESIGN_PRESETS
} from "./pcr-primer-design-options-model.js";
import {
  loadMarkdownNotebookDraft,
  markdownFilenameFromLoadedFile,
  markdownFileStemFromFilename,
  normalizeMarkdownFilename,
  saveMarkdownNotebookDraft
} from "./markdown-notebook-model.js";
import { createMarkdownWorkspaceController } from "./markdown-notebook-workspace-ui.js";
import { createPrimerInputGuidance, updatePrimerInputCounts } from "./primer-input-ui.js";
import { parseFlatfileRecords } from "../core/flatfile-records.js";
import { runWorkflow, validateWorkflowDefinition } from "../core/workflow-engine.js";
import { shouldShowPointMarkersForSeries } from "../core/plot-renderer.js";
import {
  trackPlausiblePageview,
  trackPlausibleToolRun
} from "./plausible-analytics.js";
import { siteConfig } from "./site-config.js";
import { loadWorkflowPresetExample, workflowPresets } from "./workflow-presets.js";
import { summarizeProteinStructure } from "../core/protein-structure.js";
import {
  attachWorkspaceFeatureLayersToFigure,
  attachWorkspaceFeatureLayersToViewer
} from "../core/workspace-layers.js";
import { appVersion } from "../app-version.js";
import { alignmentViewerReferenceExample } from "../examples/alignment-viewer-example.js";

const state = {
  selectedTool: tools[0],
  selectedReference: "iupac-nucleotide",
  selectedGeneticCode: "1",
  selectedGeneticCodeAminoAcid: "all",
  selectedGeneticCodeCodon: "all",
  selectedWorkflow: "orf-codon-usage",
  pendingWorkflowRecipe: "",
  importedWorkflow: null,
  selectedWorkflowStepId: null,
  expandedWorkflowStepIds: new Set(),
  workflowAddStepOpen: false,
  savedWorkflows: [],
  activeSavedWorkflowId: "",
  workflowRun: null,
  workflowRunSummary: null,
  toolRun: null,
  alignmentViewerHistorySession: 0,
  workspaceLoaded: false,
  workspaceSequences: [],
  workspaceFeatureLayers: [],
  workspaceStorageStatus: "Loading workspace...",
  showcaseRenderToken: null,
  activeView: "home",
  activeTags: new Set(),
  outputSearch: {
    tool: { matches: [], currentIndex: -1, debounceTimer: null, sequenceDocument: null },
    workflow: { matches: [], currentIndex: -1, debounceTimer: null, sequenceDocument: null }
  },
  outputTable: {
    tool: { sortColumn: null, sortDirection: "asc", hiddenColumns: new Set(), columnPreset: "all" },
    workflow: { sortColumn: null, sortDirection: "asc", hiddenColumns: new Set(), columnPreset: "all" }
  },
  directInputFile: null,
  inputImport: null,
  currentToolOutputChoices: [],
  currentToolDescription: ""
};

let workflowExampleLoadRequest = 0;

const toolIdAliases = new Map([
  ["protein-stats", "sequence-stats-protein"],
  ["text-table-to-image", "text-to-image"]
]);

const sortedTools = [...tools].sort((left, right) =>
  left.metadata.name.localeCompare(right.metadata.name)
);
const visibleSortedTools = sortedTools.filter((tool) => tool.metadata.hiddenFromToolList !== true);
const rotateFeaturedTool = createFeaturedToolRotation();

const PCR_PRIMER_DESIGN_TOOL_ID = "pcr-primer-design";
const IN_SILICO_PCR_TOOL_ID = "in-silico-pcr";
const SAM_BAM_SUMMARY_REGION_VIEWER_TOOL_ID = "sam-bam-summary-region-viewer";
const VCF_EXTRACTOR_TOOL_ID = "vcf-genotype-table";
const VCF_FILTER_TOOL_ID = "vcf-filter";
const ALIGNMENT_VIEWER_TOOL_ID = "alignment-viewer";
const FASTA_REGION_EXTRACTOR_TOOL_ID = "indexed-fasta-region-extractor";
const READ_MAPPING_COVERAGE_TOOL_ID = "read-mapping-coverage";
const GFF_GTF_FEATURE_EXTRACTOR_TOOL_ID = "gff-gtf-feature-extractor";
const BIOLOGICAL_RECORD_FORMAT_CONVERTER_TOOL_ID = "biological-record-format-converter";
const ANNOTATED_DNA_RECORD_EXTRACTOR_TOOL_ID = "annotated-dna-record-extractor";
const PSEUDOMOLECULE_BUILDER_TOOL_ID = "pseudomolecule-builder";
const LINEAR_DNA_SEQUENCE_VIEWER_TOOL_ID = "dna-sequence-viewer";
const CIRCULAR_DNA_SEQUENCE_VIEWER_TOOL_ID = "circular-dna-sequence-viewer";
const GENOME_FIGURE_TOOL_ID = "genome-figure";
const CIRCULAR_GENOME_FIGURE_TOOL_ID = "circular-genome-figure";
const LINEAR_GENOME_FIGURE_TOOL_ID = "linear-genome-figure";
const SEQUENCE_EDITOR_TOOL_ID = "sequence-editor";
const SEQUENCE_EXTRACTOR_TOOL_ID = "sequence-extractor";
const PROTEIN_STRUCTURE_VIEWER_TOOL_ID = "protein-structure-viewer";
const PROTEIN_CONSERVATION_STRUCTURE_VIEWER_TOOL_ID = "protein-conservation-structure-viewer";
const SHOWCASE_REFERENCE_ID = "sms3-showcase";
const CITATION_REFERENCE_ID = "citation-guidance";
const toolWorkerClient = new ToolWorkerClient();

const elements = {
  appShell: document.querySelector(".app-shell"),
  appSuiteHomeLink: document.querySelector("#appSuiteHomeLink"),
  appHomeLink: document.querySelector("#appHomeLink"),
  toolNav: document.querySelector(".tool-nav"),
  sidebarToggle: document.querySelector("#sidebarToggle"),
  sidebarResize: document.querySelector("#sidebarResize"),
  themeToggle: document.querySelector("#themeToggle"),
  toolSearch: document.querySelector("#toolSearch"),
  toolList: document.querySelector("#toolList"),
  homeView: document.querySelector("#homeView"),
  homeLink: document.querySelector("#homeLink"),
  showcaseLink: document.querySelector("#showcaseLink"),
  homeBody: document.querySelector("#homeBody"),
  referenceList: document.querySelector("#referenceList"),
  toolView: document.querySelector("#toolView"),
  referenceView: document.querySelector("#referenceView"),
  feedbackView: document.querySelector("#feedbackView"),
  workspaceView: document.querySelector("#workspaceView"),
  workflowView: document.querySelector("#workflowView"),
  appVersion: document.querySelector("#appVersion"),
  selectedReferenceTitle: document.querySelector("#selectedReferenceTitle"),
  selectedReferenceBody: document.querySelector("#selectedReferenceBody"),
  workflowLink: document.querySelector("#workflowLink"),
  workspaceLink: document.querySelector("#workspaceLink"),
  feedbackLink: document.querySelector("#feedbackLink"),
  workspaceBody: document.querySelector("#workspaceBody"),
  feedbackTemplates: document.querySelector("#feedbackTemplates"),
  feedbackDialog: document.querySelector("#feedbackDialog"),
  feedbackDialogTitle: document.querySelector("#feedbackDialogTitle"),
  feedbackRecipient: document.querySelector("#feedbackRecipient"),
  feedbackSubject: document.querySelector("#feedbackSubject"),
  feedbackMessage: document.querySelector("#feedbackMessage"),
  feedbackDialogStatus: document.querySelector("#feedbackDialogStatus"),
  feedbackCopy: document.querySelector("#feedbackCopy"),
  feedbackOpenEmail: document.querySelector("#feedbackOpenEmail"),
  workflowRecipeTab: document.querySelector("#workflowRecipeTab"),
  workflowSavedTab: document.querySelector("#workflowSavedTab"),
  workflowRecipePanel: document.querySelector("#workflowRecipePanel"),
  workflowSavedPanel: document.querySelector("#workflowSavedPanel"),
  workflowPreset: document.querySelector("#workflowPreset"),
  workflowRecipeDescription: document.querySelector("#workflowRecipeDescription"),
  workflowLoadRecipe: document.querySelector("#workflowLoadRecipe"),
  workflowInputTitle: document.querySelector("#workflowInputTitle"),
  workflowInputActions: document.querySelector("#workflowInputActions"),
  workflowInputNote: document.querySelector("#workflowInputNote"),
  workflowLoadExample: document.querySelector("#workflowLoadExample"),
  workflowClearInput: document.querySelector("#workflowClearInput"),
  workflowInput: document.querySelector("#workflowInput"),
  workflowSummary: document.querySelector("#workflowSummary"),
  workflowSaveName: document.querySelector("#workflowSaveName"),
  workflowSaveCurrent: document.querySelector("#workflowSaveCurrent"),
  workflowSavedSelect: document.querySelector("#workflowSavedSelect"),
  workflowLoadSaved: document.querySelector("#workflowLoadSaved"),
  workflowDeleteSaved: document.querySelector("#workflowDeleteSaved"),
  workflowSavedStatus: document.querySelector("#workflowSavedStatus"),
  runWorkflow: document.querySelector("#runWorkflow"),
  cancelWorkflow: document.querySelector("#cancelWorkflow"),
  workflowJsonPanel: document.querySelector("#workflowJsonPanel"),
  workflowExportJson: document.querySelector("#workflowExportJson"),
  workflowImportJson: document.querySelector("#workflowImportJson"),
  workflowValidateJson: document.querySelector("#workflowValidateJson"),
  workflowJson: document.querySelector("#workflowJson"),
  workflowAddStepType: document.querySelector("#workflowAddStepType"),
  workflowAddToolRow: document.querySelector("#workflowAddToolRow"),
  workflowAddTool: document.querySelector("#workflowAddTool"),
  workflowAddStreamRow: document.querySelector("#workflowAddStreamRow"),
  workflowAddStream: document.querySelector("#workflowAddStream"),
  workflowAddFilterFieldRow: document.querySelector("#workflowAddFilterFieldRow"),
  workflowAddFilterField: document.querySelector("#workflowAddFilterField"),
  workflowAddFilterOperatorRow: document.querySelector("#workflowAddFilterOperatorRow"),
  workflowAddFilterOperator: document.querySelector("#workflowAddFilterOperator"),
  workflowAddFilterValueRow: document.querySelector("#workflowAddFilterValueRow"),
  workflowAddFilterValue: document.querySelector("#workflowAddFilterValue"),
  workflowAddSortFieldRow: document.querySelector("#workflowAddSortFieldRow"),
  workflowAddSortField: document.querySelector("#workflowAddSortField"),
  workflowAddSortDirectionRow: document.querySelector("#workflowAddSortDirectionRow"),
  workflowAddSortDirection: document.querySelector("#workflowAddSortDirection"),
  workflowAddTakeCountRow: document.querySelector("#workflowAddTakeCountRow"),
  workflowAddTakeCount: document.querySelector("#workflowAddTakeCount"),
  workflowAddGatherRow: document.querySelector("#workflowAddGatherRow"),
  workflowAddGatherAs: document.querySelector("#workflowAddGatherAs"),
  workflowOpenAddStep: document.querySelector("#workflowOpenAddStep"),
  workflowAddStepDraft: document.querySelector("#workflowAddStepDraft"),
  workflowCancelAddStep: document.querySelector("#workflowCancelAddStep"),
  workflowAppendStep: document.querySelector("#workflowAppendStep"),
  workflowBuilderGuidance: document.querySelector("#workflowBuilderGuidance"),
  workflowMessages: document.querySelector("#workflowMessages"),
  workflowStepInspector: document.querySelector("#workflowStepInspector"),
  workflowOutputSummary: document.querySelector("#workflowOutputSummary"),
  workflowOutput: document.querySelector("#workflowOutput"),
  workflowOutputSearch: document.querySelector("#workflowOutputSearch"),
  workflowOutputSearchMode: document.querySelector("#workflowOutputSearchMode"),
  workflowOutputSearchModeLabel: document.querySelector("#workflowOutputSearchModeLabel"),
  workflowOutputSearchPrevious: document.querySelector("#workflowOutputSearchPrevious"),
  workflowOutputSearchNext: document.querySelector("#workflowOutputSearchNext"),
  workflowOutputSearchCount: document.querySelector("#workflowOutputSearchCount"),
  workflowOutputSearchRow: document.querySelector("#workflowOutputSearchRow"),
  workflowOutputHighlight: document.querySelector("#workflowOutputHighlight"),
  workflowOutputViewTabs: document.querySelector("#workflowOutputViewTabs"),
  workflowOutputViewNote: document.querySelector("#workflowOutputViewNote"),
  workflowOutputActions: document.querySelector("#workflowOutputActions"),
  workflowTableOutput: document.querySelector("#workflowTableOutput"),
  workflowVisualOutput: document.querySelector("#workflowVisualOutput"),
  workflowTextRegions: document.querySelector("#workflowTextRegions"),
  workflowDownloadOutput: document.querySelector("#workflowDownloadOutput"),
  workflowCopyOutput: document.querySelector("#workflowCopyOutput"),
  toolCategory: document.querySelector("#toolCategory"),
  toolTitle: document.querySelector("#toolTitle"),
  toolFeedbackLink: document.querySelector("#toolFeedbackLink"),
  toolTags: document.querySelector("#toolTags"),
  toolSummary: document.querySelector("#toolSummary"),
  toolOptions: document.querySelector("#toolOptions"),
  restoreDefaults: document.querySelector("#restoreDefaults"),
  editorGrid: document.querySelector(".editor-grid"),
  editorResize: document.querySelector("#editorResize"),
  inputPanel: document.querySelector(".input-panel"),
  optionsPanel: document.querySelector(".options-panel"),
  markdownWorkspace: document.querySelector("#markdownWorkspace"),
  resultPanel: document.querySelector(".result-panel"),
  sequenceInput: document.querySelector("#sequenceInput"),
  markdownInputTools: document.querySelector("#markdownInputTools"),
  markdownInputFileName: document.querySelector("#markdownInputFileName"),
  markdownSaveDraft: document.querySelector("#markdownSaveDraft"),
  markdownLoadDraft: document.querySelector("#markdownLoadDraft"),
  markdownCopyInput: document.querySelector("#markdownCopyInput"),
  markdownDownloadInput: document.querySelector("#markdownDownloadInput"),
  markdownInputStatus: document.querySelector("#markdownInputStatus"),
  splitInputPanel: document.querySelector("#splitInputPanel"),
  fileInput: document.querySelector("#fileInput"),
  dropZone: document.querySelector("#dropZone"),
  dropZoneLabel: document.querySelector("#dropZoneLabel"),
  inputFileStatus: document.querySelector("#inputFileStatus"),
  loadExample: document.querySelector("#loadExample"),
  clearInput: document.querySelector("#clearInput"),
  runTool: document.querySelector("#runTool"),
  cancelTool: document.querySelector("#cancelTool"),
  copyOutput: document.querySelector("#copyOutput"),
  downloadOutput: document.querySelector("#downloadOutput"),
  downloadPngOutput: document.querySelector("#downloadPngOutput"),
  outputSearch: document.querySelector("#outputSearch"),
  outputSearchMode: document.querySelector("#outputSearchMode"),
  outputSearchModeLabel: document.querySelector("#outputSearchModeLabel"),
  outputSearchPrevious: document.querySelector("#outputSearchPrevious"),
  outputSearchNext: document.querySelector("#outputSearchNext"),
  outputSearchCount: document.querySelector("#outputSearchCount"),
  outputSearchRow: document.querySelector("#outputSearchRow"),
  toolOutputHighlight: document.querySelector("#toolOutputHighlight"),
  outputViewTabs: document.querySelector("#outputViewTabs"),
  outputFormatSelect: document.querySelector("#outputFormatSelect"),
  toolOutputActions: document.querySelector("#toolOutputActions"),
  messages: document.querySelector("#messages"),
  visualOutput: document.querySelector("#visualOutput"),
  toolTextRegions: document.querySelector("#toolTextRegions"),
  toolOutput: document.querySelector("#toolOutput"),
  toolOutputEmpty: document.querySelector("#toolOutputEmpty"),
  toolTableOutput: document.querySelector("#toolTableOutput")
};

let splitTableInputPreviews = [];

const sangerTraceWorkspace = createSangerTraceWorkspaceController({
  panel: elements.splitInputPanel,
  toolOptions: elements.toolOptions,
  getSelectedTool: () => state.selectedTool,
  splitInputExampleParts,
  formatExampleInputForDisplay,
  readToolInputFileText,
  tryOpenEditorDocumentFile,
  addMessage,
  updateInputActionButtons,
  clearToolOutput
});

const workspaceInputSources = createWorkspaceInputSourceController({
  elements,
  tools,
  sortedTools,
  getSelectedTool: () => state.selectedTool,
  getWorkspaceSequences: () => state.workspaceSequences,
  getWorkspaceFeatureLayers: () => state.workspaceFeatureLayers,
  toolRequiresInput,
  isTabbedInputWorkflowTool,
  isToolInputTableActive: (tool) => Boolean(getTableInputPreviewConfig(tool?.metadata, getOptions())),
  selectTool,
  applyWorkspaceSequenceToToolInput,
  syncToolOptionsForWorkspaceSequences,
  clearToolOutput,
  clearWorkflowOutput,
  retireWorkflowRun,
  onWorkflowInputChange: () => workflowBuilder.refreshWorkflowFeatureOptions()
});

const workspaceView = createWorkspaceViewController({
  body: elements.workspaceBody,
  getSequences: () => state.workspaceSequences,
  getFeatureLayers: () => state.workspaceFeatureLayers,
  setStorageStatus: (message) => {
    state.workspaceStorageStatus = message;
  },
  getCompatibleTools: workspaceInputSources.getCompatibleTools,
  openSequenceInTool: workspaceInputSources.openSequenceInTool,
  refresh: refreshWorkspaceSequences,
  pluralize
});

function createMarkdownWorkspaceField(labelText, control) {
  const label = document.createElement("label");
  label.className = "markdown-workspace-field";
  const labelSpan = document.createElement("span");
  labelSpan.textContent = labelText;
  label.append(labelSpan, control);
  return label;
}

function createMarkdownWorkspaceButton(label, className = "") {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  if (className) {
    button.className = className;
  }
  return button;
}

function isMarkdownNotebookSelected() {
  return state.selectedTool?.metadata?.id === "markdown-notebook";
}

function setHiddenMarkdownOption(id, value) {
  const control = elements.toolOptions.querySelector(`#${id}`);
  if (!control) {
    return;
  }
  if (control.type === "checkbox") {
    control.checked = Boolean(value);
  } else {
    control.value = value ?? "";
  }
}

function getMarkdownWorkspaceControl(name) {
  return markdownWorkspace.getControl(name);
}

function setMarkdownWorkspaceStatus(message) {
  markdownWorkspace.setStatus(message);
}

function readMarkdownWorkspaceState() {
  return markdownWorkspace.readState();
}

function syncHiddenMarkdownOptionsFromWorkspace() {
  const markdownState = readMarkdownWorkspaceState();
  if (!markdownState) {
    return;
  }
  setHiddenMarkdownOption("title", markdownState.title);
  setHiddenMarkdownOption("date", markdownState.date);
  setHiddenMarkdownOption("fileName", markdownFileStemFromFilename(markdownState.fileName));
  setHiddenMarkdownOption("includeFrontMatter", markdownState.includeFrontMatter);
}

function getMarkdownWorkspaceOptions() {
  return markdownWorkspace.getOptions();
}

function syncMarkdownInputFilenameFromOptions() {
  markdownWorkspace.syncInputFilenameFromOptions();
}

function syncMarkdownNotebookDefaults() {
  if (!isMarkdownNotebookSelected() || !elements.markdownInputFileName) {
    return;
  }
  markdownWorkspace.syncNotebookDefaults();
}

function setMarkdownInputStatus(message) {
  if (elements.markdownInputStatus) {
    elements.markdownInputStatus.textContent = message;
  }
}

function updateMarkdownInputUi() {
  if (!isMarkdownNotebookSelected()) {
    return;
  }
  syncMarkdownNotebookDefaults();
  syncMarkdownInputFilenameFromOptions();
  if (!elements.markdownInputTools || elements.markdownInputTools.hidden) {
    return;
  }
  elements.markdownSaveDraft.hidden = true;
  elements.markdownCopyInput.hidden = true;
  elements.markdownDownloadInput.hidden = true;
  elements.markdownLoadDraft.textContent = "Use saved draft";
  const hasSource = Boolean(elements.sequenceInput.value.trim());
  setMarkdownInputStatus(
    hasSource
      ? "Markdown source is ready. Click Run to start editing. Saved drafts stay on this computer in this browser profile; SMS3 does not upload or sync them."
      : "Choose a Markdown file, start a blank note, or load a saved draft. Click Run to start editing. Download .md from the editor when you want a regular file."
  );
}

function getMarkdownInputFilename() {
  return markdownWorkspace.getInputFilename();
}

function syncMarkdownWorkspaceFromSource(message = "Loaded Markdown source.") {
  if (!isMarkdownNotebookSelected()) {
    return;
  }
  markdownWorkspace.syncFromSource(message);
}

function renderMarkdownWorkspace(previousState = null) {
  markdownWorkspace.render(previousState);
}

const markdownWorkspace = createMarkdownWorkspaceController({
  container: elements.markdownWorkspace,
  sourceInput: elements.sequenceInput,
  toolOptions: elements.toolOptions,
  markdownInputFileName: elements.markdownInputFileName,
  createField: createMarkdownWorkspaceField,
  createButton: createMarkdownWorkspaceButton,
  readToolInputFileText,
  downloadText,
  getFallbackOptions: getOptions,
  getFileNameDefaultValue: () => flattenOptions(state.selectedTool?.metadata?.options ?? [])
    .find((option) => option.id === "fileName")?.defaultValue,
  syncHiddenOptions: syncHiddenMarkdownOptionsFromWorkspace
});

const toolOptionsUi = createToolOptionsController({
  elements,
  state,
  callbacks: {
    addMessage,
    clearToolOutput,
    updateToolOptionSuggestions
  }
});

function selectedToolLimitIsEnforced(limitId) {
  return toolOptionsUi.isLimitEnforced(limitId);
}

function selectedToolTextReadOptions(onMessage = addMessage) {
  const workbookLimitEnforced = selectedToolLimitIsEnforced("workbookImportLimit");
  return {
    onMessage,
    maxDecodedBytes: selectedToolLimitIsEnforced("decodedTextImportLimit") ? undefined : Infinity,
    workbookMaxRows: workbookLimitEnforced ? undefined : Infinity,
    workbookMaxCells: workbookLimitEnforced ? undefined : Infinity
  };
}

const workflowBuilder = createWorkflowBuilderController({
  elements,
  state,
  tools,
  workflowPresets,
  toolIdAliases,
  workspaceInputSources,
  helpers: {
    appendRuleListControl: toolOptionsUi.appendRuleListControl,
    appendValueListControl: toolOptionsUi.appendValueListControl,
    createOptionLabelContent: toolOptionsUi.createOptionLabelContent,
    flattenOptions: toolOptionsUi.flattenOptions,
    normalizeDependentOptionValues: toolOptionsUi.normalizeDependentOptionValues,
    populateDependentSelect: toolOptionsUi.populateDependentSelect,
    visibleWhenMatches: toolOptionsUi.visibleWhenMatches
  },
  callbacks: {
    addWorkflowMessage,
    clearWorkflowOutput,
    parseWorkflowJson,
    retireWorkflowRun,
    updateInputActionButtons
  }
});

const toolInputShell = createToolInputShellController({
  elements,
  state,
  workspaceInputSources,
  sangerTraceWorkspace,
  helpers: {
    appendToolOptionControl: toolOptionsUi.appendToolOptionControl,
    flattenOptions,
    getDefaultOptionValues: toolOptionsUi.getDefaultOptionValues,
    serializeRuleListControl,
    serializeValueListControl,
    getDisabledToolLimitIds: toolOptionsUi.getDisabledToolLimitIds
  },
  callbacks: {
    clearToolOutput,
    isAlignmentViewerTool,
    isFastaSourceTabbedTool,
    isFastaRegionExtractorTool,
    isMarkdownNotebookSelected,
    isProteinConservationStructureViewerTool,
    isProteinStructureViewerTool,
    isSamBamSummaryRegionViewerTool,
    isSangerTraceViewerTool,
    isTabbedInputWorkflowTool,
    isVcfTabbedInputTool,
    loadSequenceExtractorModeExample: loadSequenceExtractorModeExampleIfSafe,
    refreshSplitTableInputPreviews,
    renderSplitInputPanel,
    resetToolOutputViewer,
    setFastaRegionSourceMode,
    syncMarkdownWorkspaceFromSource,
    updateFastaSourceInputUi,
    updateFastaRegionExtractorSourceUi,
    updateAlignmentViewerInputUi,
    updateMarkdownInputUi,
    updateProteinStructureViewerUi,
    updatePrimerInputUi,
    updateSamBamInputModeUi,
    updateToolOptionSuggestions,
    updateVcfInputModeUi
  }
});

const identifierInput = createIdentifierInputController({
  elements,
  getTool: () => state.selectedTool,
  onChange() {
    const run = state.toolRun;
    if (run) {
      state.toolRun = null;
      run.abortController.abort();
      run.cancelActiveTool?.();
      setToolRunning(false);
    }
    clearToolOutput();
    updateProteinStructureViewerUi();
    updateToolOptionSuggestions();
  },
  onReady() {
    updateProteinStructureViewerUi();
    updatePcrPrimerDesignUi();
    updateToolOptionSuggestions();
  }
});

const appLayout = createAppLayoutController({ elements });

const feedbackTemplates = [
  {
    id: "tool-request",
    title: "Tool request",
    summary: "Suggest a new tool, workflow, option, example, or output format.",
    subject: "SMS3 tool request",
    body: `Tool or workflow requested:

What input should it accept?

What output should it produce?

Example sequence or use case:
`
  },
  {
    id: "bug-report",
    title: "Bug report",
    summary: "Report incorrect output, confusing warnings, browser problems, or broken examples.",
    subject: "SMS3 bug report",
    body: `Tool:

What happened?

Expected result:
`
  },
  {
    id: "teaching-feedback",
    title: "Teaching feedback",
    summary: "Share tutorial, classroom, documentation, or direct-link needs.",
    subject: "SMS3 teaching feedback",
    body: `Course or tutorial context:

Tools used:

What would make SMS3 easier to teach with?
`
  },
  {
    id: "general",
    title: "General feedback",
    summary: "Send any other SMS3 note.",
    subject: "SMS3 feedback",
    body: `Feedback:
`
  }
];

const referenceTopics = makeReferenceTopics(visibleSortedTools);
const aminoAcidNames = makeAminoAcidNames(referenceTopics);
const referencePage = createReferencePageController({
  aminoAcidNames,
  elements,
  flattenOptions,
  getDefaultOptionValues,
  referenceTopics,
  renderCircularDnaViewer,
  renderDnaViewer,
  renderGenomeFigure,
  renderProteinStructureViewer,
  renderProteinViewer,
  runTool: runAppTool,
  selectTool,
  state,
  tools
});
function renderToolList() {
  const query = elements.toolSearch.value.trim().toLowerCase();
  elements.toolList.textContent = "";
  const visibleTools = [];

  for (const tool of visibleSortedTools) {
    const searchable = [
      tool.metadata.name,
      tool.metadata.category,
      tool.metadata.summary,
      tool.metadata.inputType,
      tool.metadata.outputType,
      ...tool.metadata.tags
    ]
      .join(" ")
      .toLowerCase();

    if (query && !searchable.includes(query)) {
      continue;
    }

    if (
      state.activeTags.size > 0 &&
      !Array.from(state.activeTags).every((tag) => tool.metadata.tags.includes(tag))
    ) {
      continue;
    }

    visibleTools.push(tool);
  }

  const byCategory = new Map();
  for (const tool of visibleTools) {
    const category = tool.metadata.category || "Other Tools";
    if (!byCategory.has(category)) {
      byCategory.set(category, []);
    }
    byCategory.get(category).push(tool);
  }

  for (const [category, toolsInCategory] of [...byCategory.entries()].sort((left, right) => compareToolCategories(left[0], right[0]))) {
    const section = document.createElement("section");
    section.className = "tool-category-group";
    const heading = document.createElement("h3");
    heading.className = "tool-category-heading";
    heading.textContent = category;
    section.append(heading);
    const group = document.createElement("div");
    group.className = "tool-category-items";
    for (const tool of toolsInCategory) {
      const button = document.createElement("button");
      button.type = "button";
      const isCurrentTool = tool === state.selectedTool && state.activeView === "tool";
      button.className = isCurrentTool ? "tool-link active" : "tool-link";
      if (isCurrentTool) {
        button.setAttribute("aria-current", "page");
      }
      button.textContent = tool.metadata.name;
      button.dataset.toolId = tool.metadata.id;
      button.addEventListener("click", () => {
        selectTool(tool);
      });
      group.append(button);
    }
    section.append(group);
    elements.toolList.append(section);
  }
}

function setCurrentSidebarPage(button, current) {
  button.classList.toggle("active", current);
  if (current) button.setAttribute("aria-current", "page");
  else button.removeAttribute("aria-current");
}

function renderReferenceList() {
  elements.referenceList.textContent = "";

  for (const topic of referenceTopics) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "reference-link";
    setCurrentSidebarPage(button, topic.id === state.selectedReference && state.activeView === "reference");
    button.textContent = topic.label;
    button.addEventListener("click", () => {
      selectReference(topic.id);
    });
    elements.referenceList.append(button);
  }
}

function renderHomeView() {
  elements.homeBody.textContent = "";
  const summary = document.createElement("p");
  summary.className = "summary home-summary";
  summary.textContent = `SMS3 provides ${visibleSortedTools.length.toLocaleString()} tools for DNA/RNA and protein sequence analysis, tables, plots, scientific figures, and access to external biological resources.`;

  const start = document.createElement("p");
  start.className = "home-start";
  const showcase = document.createElement("a");
  showcase.href = `#reference=${SHOWCASE_REFERENCE_ID}`;
  showcase.textContent = "SMS3 showcase";
  start.append(
    "Browse example outputs in the ",
    showcase,
    ", or choose a tool from the sidebar to work with your own data."
  );

  const note = document.createElement("p");
  note.className = "home-note";
  const sendData = document.createElement("a");
  sendData.href = "#tool=send-data";
  sendData.textContent = "Send Data";
  note.append(
    "Analysis tools process your data locally in your browser. The ",
    sendData,
    " tool shares selected data with external services when you choose Open or Send."
  );

  const analyticsNote = document.createElement("p");
  analyticsNote.className = "home-note";
  analyticsNote.textContent =
    "The public site uses self-hosted, cookieless Plausible Analytics for aggregate usage statistics without persistent identifiers or cross-site tracking.";

  const citationNote = document.createElement("p");
  citationNote.className = "home-citation";
  const citation = document.createElement("a");
  citation.href = `#reference=${CITATION_REFERENCE_ID}`;
  citation.textContent = "citation page";
  citationNote.append("For information on citing SMS3, see the ", citation, ".");

  elements.homeBody.append(summary, start);
  const featuredTool = createFeaturedToolCard(visibleSortedTools, rotateFeaturedTool);
  if (featuredTool) elements.homeBody.append(featuredTool);
  elements.homeBody.append(note, analyticsNote, citationNote);
}

function renderActiveView() {
  if ((state.activeView !== "reference" || state.selectedReference !== SHOWCASE_REFERENCE_ID) &&
      elements.selectedReferenceBody._sms3ShowcaseCleanup) {
    elements.selectedReferenceBody._sms3ShowcaseCleanup();
    elements.selectedReferenceBody.replaceChildren();
    state.showcaseRenderToken = null;
  }
  externalResourcesController?.cancel();
  clearWorkflowHandoffs();
  elements.homeView.hidden = state.activeView !== "home";
  elements.toolView.hidden = state.activeView !== "tool";
  elements.referenceView.hidden = state.activeView !== "reference";
  elements.feedbackView.hidden = state.activeView !== "feedback";
  elements.workspaceView.hidden = state.activeView !== "workspace";
  elements.workflowView.hidden = state.activeView !== "workflow";
  setCurrentSidebarPage(elements.homeLink, state.activeView === "home");
  setCurrentSidebarPage(elements.showcaseLink, state.activeView === "reference" && state.selectedReference === SHOWCASE_REFERENCE_ID);
  setCurrentSidebarPage(elements.feedbackLink, state.activeView === "feedback");
  setCurrentSidebarPage(elements.workspaceLink, state.activeView === "workspace");
  setCurrentSidebarPage(elements.workflowLink, state.activeView === "workflow");
}

function scrollWorkspaceToTop() {
  window.scrollTo({ top: 0, left: 0, behavior: "auto" });
}

function scrollSidebarItemIntoView(item) {
  const scroller = elements.toolList.closest(".tool-nav-scroll");
  if (!scroller || !item) {
    return;
  }
  window.requestAnimationFrame(() => {
    const scrollerRect = scroller.getBoundingClientRect();
    const activeRect = item.getBoundingClientRect();
    const targetOffset =
      activeRect.top -
      scrollerRect.top -
      (scroller.clientHeight - item.offsetHeight) / 2;
    scroller.scrollTop += targetOffset;
  });
}

function scrollActiveToolIntoSidebarView() {
  scrollSidebarItemIntoView(elements.toolList.querySelector("button.tool-link.active"));
}

function scrollActiveReferenceIntoSidebarView(referenceId) {
  const activeReference = referenceId === SHOWCASE_REFERENCE_ID
    ? elements.showcaseLink
    : elements.referenceList.querySelector("button.reference-link.active");
  scrollSidebarItemIntoView(activeReference);
}

function selectHome({ updateHash = true } = {}) {
  retireWorkflowRun();
  state.activeView = "home";
  scrollWorkspaceToTop();
  renderActiveView();
  renderHomeView();
  renderToolList();
  renderReferenceList();

  if (updateHash && window.location.hash) {
    window.history.pushState(null, "", `${window.location.pathname}${window.location.search}`);
    trackPlausiblePageview();
  }
}

let editorRecoveryEpoch = 0;
function selectTool(tool, { updateHash = true, revealInToolList = false, recover = true } = {}) {
  const recoveryEpoch = ++editorRecoveryEpoch;
  retireWorkflowRun();
  elements.markdownWorkspace._sms3VisualCleanup?.();
  if (state.toolRun) {
    state.toolRun.abortController.abort();
    state.toolRun = null;
    setToolRunning(false);
  }
  state.selectedTool = tool;
  state.activeView = "tool";
  scrollWorkspaceToTop();
  renderActiveView();
  renderSelectedTool();
  renderToolList();
  if (revealInToolList) {
    scrollActiveToolIntoSidebarView();
  }
  renderReferenceList();
  clearToolInputOutput();
  loadSelectedToolExample();

  if (updateHash) {
    setRouteHash("tool", tool.metadata.id);
  }
  if (recover && EDITOR_TOOLS.includes(tool.metadata.id)) readEditorRecovery(tool.metadata.id).then(doc => {
    if (doc && recoveryEpoch === editorRecoveryEpoch && state.selectedTool === tool && state.activeView === 'tool' && !state.toolRun) return openEditorDocument(doc, {recovered:true});
  }).catch(() => {});
}

function selectReference(referenceId, { updateHash = true, revealInSidebar = false } = {}) {
  retireWorkflowRun();
  state.selectedReference = referenceId;
  state.activeView = "reference";
  scrollWorkspaceToTop();
  renderActiveView();
  renderReferenceList();
  renderToolList();
  if (revealInSidebar) {
    scrollActiveReferenceIntoSidebarView(referenceId);
  }
  renderSelectedReference();

  if (updateHash) {
    setRouteHash("reference", referenceId);
  }
}

function selectFeedback({ updateHash = true } = {}) {
  retireWorkflowRun();
  state.activeView = "feedback";
  scrollWorkspaceToTop();
  renderActiveView();
  renderToolList();
  renderReferenceList();
  renderFeedbackTemplates();

  if (updateHash) {
    setRouteHash("feedback", "general");
  }
}

let workflowDocumentSession;
function selectWorkflow(workflowId = state.selectedWorkflow, { updateHash = true, recover = true } = {}) {
  const recoveryEpoch = ++editorRecoveryEpoch;
  retireWorkflowRun();
  const alreadyOpen = Boolean(workflowDocumentSession) && workflowId === state.selectedWorkflow;
  const preset = workflowPresets.find((item) => item.id === workflowId) ?? workflowPresets[0];
  state.selectedWorkflow = preset.id;
  state.pendingWorkflowRecipe = "";
  state.selectedWorkflowStepId = null;
  state.expandedWorkflowStepIds = new Set();
  state.activeView = "workflow";
  scrollWorkspaceToTop();
  renderActiveView();
  renderToolList();
  renderReferenceList();
  renderWorkflowView();
  if (!alreadyOpen) loadWorkflowExample();

  if (updateHash) {
    setRouteHash("workflow", preset.id);
  }
  if (!workflowDocumentSession) {
    const actions = document.createElement("div");
    actions.className = "workflow-document-actions";
    elements.workflowView.querySelector(".workflow-management-toolbar").after(actions);
    workflowDocumentSession = createEditorSession({
      host: elements.workflowView, toolbar: actions, tool: "workflow", source: {}, saveInitial: false,
      read: () => {
        const workflow = structuredClone(workflowBuilder.getActiveWorkflowDefinition());
        const input = workspaceInputSources.getWorkflowInputText(workflow) ?? elements.workflowInput.value;
        const inputStep = workflow.steps.find(step => step.type === "input");
        if (inputStep) {
          inputStep.text = input;
          delete inputStep.workspaceSource;
          delete inputStep.workspaceSources;
        }
        return {workflow, input};
      },
      apply: snapshot => {
        workflowExampleLoadRequest++;
        workspaceInputSources.setWorkflowInputSourceMode("paste");
        workflowBuilder.setWorkflowDefinition(snapshot.workflow);
        elements.workflowInput.value = String(snapshot.input || "");
        renderWorkflowView();
        clearWorkflowOutput();
      }
    });
    if (recover) readEditorRecovery("workflow").then(doc => {
      if (doc && recoveryEpoch === editorRecoveryEpoch && state.activeView === "workflow") return openEditorDocument(doc, {recovered: true});
    }).catch(() => {});
  }
}

function selectWorkspace({ updateHash = true } = {}) {
  retireWorkflowRun();
  state.activeView = "workspace";
  scrollWorkspaceToTop();
  renderActiveView();
  renderToolList();
  renderReferenceList();
  renderWorkspaceView();

  if (updateHash) {
    setRouteHash("workspace", "sequences");
  }
}

function setRouteHash(key, value) {
  const hash = `#${key}=${encodeURIComponent(value)}`;
  if (window.location.hash !== hash) {
    window.history.pushState(null, "", hash);
    trackPlausiblePageview();
  }
}

function applyRouteFromHash() {
  const rawHash = window.location.hash.slice(1);
  if (!rawHash) {
    selectHome({ updateHash: false });
    return true;
  }

  const params = new URLSearchParams(rawHash);
  const toolId = params.get("tool") || (rawHash.includes("=") ? "" : rawHash);
  const referenceId = params.get("reference");
  const workflowId = params.get("workflow");
  const workspaceId = params.get("workspace");

  if (toolId) {
    const resolvedToolId = toolIdAliases.get(toolId) ?? toolId;
    const tool = sortedTools.find((item) => item.metadata.id === resolvedToolId);
    if (tool) {
      selectTool(tool, { updateHash: false, revealInToolList: true });
      return true;
    }
  }

  if (referenceId && referenceTopics.some((topic) => topic.id === referenceId)) {
    selectReference(referenceId, { updateHash: false, revealInSidebar: true });
    return true;
  }

  if (params.has("feedback")) {
    selectFeedback({ updateHash: false });
    return true;
  }

  if (workflowId || params.has("workflow")) {
    selectWorkflow(workflowId || state.selectedWorkflow, { updateHash: false });
    return true;
  }

  if (workspaceId || params.has("workspace")) {
    selectWorkspace({ updateHash: false });
    return true;
  }

  return false;
}

async function refreshWorkspaceSequences() {
  try {
    const [sequences, featureLayers] = await Promise.all([
      listWorkspaceSequences(),
      listWorkspaceFeatureLayers()
    ]);
    state.workspaceSequences = sequences;
    state.workspaceFeatureLayers = featureLayers;
    state.workspaceStorageStatus = "";
  } catch (error) {
    state.workspaceSequences = [];
    state.workspaceFeatureLayers = [];
    state.workspaceStorageStatus = error?.message || "Workspace storage is unavailable.";
  }
  state.workspaceLoaded = true;
  renderWorkspaceView();
  workspaceInputSources.renderToolSource();
  if (state.activeView === "workflow") {
    renderWorkflowView();
  }
}

function renderWorkspaceView() {
  if (!state.workspaceLoaded) {
    elements.workspaceBody.setAttribute("aria-busy", "true");
    elements.workspaceBody.textContent = state.workspaceStorageStatus;
    return;
  }
  elements.workspaceBody.removeAttribute("aria-busy");
  workspaceView.render();
}

let externalResourcesController;
let workflowHandoffController;
function renderExternalResources(toolId) {
  if (!externalResourcesController) externalResourcesController = createExternalResourcesController({
    host: document.getElementById('externalResources'),
    displayResult: displayToolResult,
    runGeneViewer: (input, options, context) => runAppTool(tools.find(tool => tool.metadata.id === 'gene-viewer'), input, options, context),
    resetOutput: () => resetToolOutputViewer('No output yet.'),
    isActive: id => state.activeView === 'tool' && state.selectedTool.metadata.id === id
  });
  externalResourcesController.render(toolId);
}

function renderSelectedTool() {
  identifierInput.render();
  const { metadata } = state.selectedTool;
  const isMarkdownNotebook = metadata.id === "markdown-notebook";
  const isExternal = metadata.externalResource === true;
  const isStandaloneWorkspace = isMarkdownNotebook;
  const markdownWorkspaceState = isMarkdownNotebook ? readMarkdownWorkspaceState() : null;
  elements.toolCategory.textContent = metadata.category;
  elements.toolTitle.textContent = metadata.name;
  elements.toolFeedbackLink.setAttribute("aria-label", `Send feedback about ${metadata.name}`);
  elements.toolSummary.textContent = metadata.summary;
  elements.runTool.textContent = getRunButtonLabel(state.selectedTool);
  elements.toolTags.textContent = "";
  const inputRequired = toolRequiresInput(state.selectedTool);
  elements.editorGrid.hidden = isStandaloneWorkspace || isExternal;
  document.getElementById('externalResources').hidden = !isExternal;
  if (isExternal) renderExternalResources(metadata.id);
  elements.resultPanel.hidden = isStandaloneWorkspace || metadata.id === 'send-data';
  elements.markdownWorkspace.hidden = !isStandaloneWorkspace;
  if (!isStandaloneWorkspace) {
    elements.markdownWorkspace.textContent = "";
  }
  elements.inputPanel.hidden = !inputRequired;
  elements.editorGrid.classList.toggle("no-input", !inputRequired);
  elements.editorGrid.classList.toggle(
    "wide-options",
    metadata.layout?.options === "wide" || metadata.optionsLayout === "wide"
  );
  elements.optionsPanel.classList.toggle("pcr-primer-design-options", metadata.id === PCR_PRIMER_DESIGN_TOOL_ID);
  elements.toolView.classList.toggle("pcr-template-workflow", [PCR_PRIMER_DESIGN_TOOL_ID, IN_SILICO_PCR_TOOL_ID].includes(metadata.id));
  elements.toolView.classList.toggle("named-input-workflow", Boolean(metadata.splitInput?.sourceLabel));
  elements.toolView.classList.toggle("sequence-source-workflow", isFastaSourceTabbedTool());
  elements.toolView.classList.toggle("structure-identifier-workflow", metadata.id === "protein-structure-viewer");
  elements.toolView.classList.toggle("primer-oligo-workflow", metadata.id === "primer-oligo-properties");
  renderSplitInputPanel(state.selectedTool);
  updateInputFileUi(state.selectedTool);
  renderToolOptions(isExternal ? [] : metadata.options ?? []);
  renderInputPlacementOptions(state.selectedTool);
  wireDependentToolOptions(isExternal ? [] : metadata.options ?? []);
  updateSamBamInputModeUi();
  updateVcfInputModeUi();
  updateAlignmentViewerInputUi();
  updateFastaSourceInputUi();
  updateFastaRegionExtractorSourceUi();
  updateBiologicalRecordFormatConverterInputUi();
  updateProteinStructureViewerUi();
  sangerTraceWorkspace.update();
  updatePcrPrimerDesignUi();
  updateMarkdownInputUi();
  if (isMarkdownNotebook) {
    renderMarkdownWorkspace(markdownWorkspaceState);
  }
  workspaceInputSources.renderToolSource();

  for (const tag of metadata.tags) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = state.activeTags.has(tag) ? "tag-chip active" : "tag-chip";
    item.setAttribute("aria-pressed", String(state.activeTags.has(tag)));
    item.textContent = tag;
    item.addEventListener("click", () => {
      if (state.activeTags.has(tag)) {
        state.activeTags.delete(tag);
      } else {
        state.activeTags.add(tag);
      }
      renderSelectedTool();
      renderToolList();
    });
    elements.toolTags.append(item);
  }
  updateInputActionButtons();
}

function getRunButtonLabel(...args) {
  return toolInputShell.getRunButtonLabel(...args);
}

function toolRequiresInput(...args) {
  return toolInputShell.toolRequiresInput(...args);
}

function getToolInputFileUi(...args) {
  return toolInputShell.getToolInputFileUi(...args);
}

function getDirectInputFileOptionId(...args) {
  return toolInputShell.getDirectInputFileOptionId(...args);
}

function getCurrentDirectInputFile(...args) {
  return toolInputShell.getCurrentDirectInputFile(...args);
}

function clearDirectInputFile(...args) {
  return toolInputShell.clearDirectInputFile(...args);
}

function setDirectInputFile(...args) {
  return toolInputShell.setDirectInputFile(...args);
}

function updateDirectInputFileStatus(...args) {
  return toolInputShell.updateDirectInputFileStatus(...args);
}

function updateInputFileUi(...args) {
  return toolInputShell.updateInputFileUi(...args);
}

function renderInputPlacementOptions(...args) {
  return toolInputShell.renderInputPlacementOptions(...args);
}

function refreshSplitTableInputPreviews(options = {}) {
  for (const preview of splitTableInputPreviews) preview.refresh(options);
}

function splitInputPanelLimit(splitInput) {
  if (splitInput?.maxPanelsLimitId && !selectedToolLimitIsEnforced(splitInput.maxPanelsLimitId)) return Infinity;
  const maxPanels = Number.parseInt(splitInput?.maxPanels, 10);
  return Number.isFinite(maxPanels) && maxPanels > 0 ? maxPanels : Infinity;
}

function updateSplitInputAddButtonVisibility() {
  const actions = elements.splitInputPanel.querySelector('.split-input-actions');
  if (!actions) return;
  const panelCount = elements.splitInputPanel.querySelectorAll('.split-input-textarea').length;
  const splitInput = state.selectedTool?.metadata?.splitInput;
  const atLimit = panelCount >= splitInputPanelLimit(splitInput);
  const removeLast = actions.querySelector("[data-remove-last-panel]");
  if (removeLast) {
    removeLast.disabled = panelCount <= splitInput.minPanels;
    actions.firstElementChild.hidden = atLimit;
  } else {
    actions.hidden = atLimit;
  }
}

function textFilePickerActionLabel(multiple) {
  return multiple ? "Choose files" : "Choose file";
}

function setTextFilePickerFieldLabel(fileInput, fieldLabel) {
  fileInput.setAttribute("aria-label", `${textFilePickerActionLabel(fileInput.multiple)} for ${fieldLabel}`);
}

function createTextFilePicker({ fieldLabel, accept, multiple = false }) {
  const fileLabel = document.createElement("label");
  fileLabel.className = "file-button";
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = accept;
  fileInput.multiple = multiple;
  const fileText = document.createElement("span");
  fileText.textContent = textFilePickerActionLabel(multiple);
  setTextFilePickerFieldLabel(fileInput, fieldLabel);
  fileLabel.append(fileInput, fileText);
  return { fileLabel, fileInput };
}

function renderSplitInputPanel(tool) {
  const splitInput = tool?.metadata?.splitInput;
  splitTableInputPreviews = [];
  elements.splitInputPanel.textContent = "";
  elements.splitInputPanel.classList.remove("sanger-trace-workspace");
  elements.splitInputPanel.classList.toggle('weighted-sequence-input', Boolean(splitInput?.panels?.some(panel => panel.relativeAmount)));
  elements.splitInputPanel.hidden = !splitInput;
  if (!splitInput) {
    return;
  }
  if (tool.metadata.id === 'variant-consensus-builder') {
    renderVariantConsensusInput({ root: elements.splitInputPanel, tool, getOptions, onChange: () => { clearToolOutput(); updateInputActionButtons(); }, onMessage: addMessage });
    return;
  }
  if (isSangerTraceViewerTool(tool)) {
    sangerTraceWorkspace.render(tool);
    return;
  }
  if (isAlignmentViewerTool(tool)) {
    renderAlignmentViewerTabbedInput(tool);
    return;
  }
  if (isBiologicalRecordTabbedInputTool(tool)) {
    renderBiologicalRecordTabbedInput(tool);
    return;
  }
  if (isReadMappingCoverageTool(tool)) {
    renderReadMappingCoverageInput(tool);
    return;
  }
  if (isInSilicoPcrTool(tool) || isPcrPrimerDesignTool(tool)) {
    renderPcrInput(tool);
    return;
  }
  const exampleParts = splitInputExampleParts(tool);
  const makePanel = (index) => {
    const definedPanel = (splitInput.panels ?? [])[index];
    const repeatPanel = splitInput.additionalPanelTemplate ?? splitInput.repeatPanel;
    if (!definedPanel && repeatPanel) {
      const parsedRepeatFromIndex = Number.parseInt(splitInput.repeatFromIndex, 10);
      const repeatFromIndex = Number.isFinite(parsedRepeatFromIndex)
        ? parsedRepeatFromIndex
        : (splitInput.panels ?? []).length;
      const repeatNumber = Math.max(1, index - repeatFromIndex + 1);
      const labelBase = repeatPanel.label ?? "Input";
      return {
        ...repeatPanel,
        id: `${repeatPanel.idPrefix ?? repeatPanel.id ?? "input"}-${repeatNumber}`,
        label: repeatPanel.numberedLabel === false ? labelBase : `${labelBase} ${repeatNumber}`
      };
    }
    const listLabel = `List ${listName(index)}`;
    return definedPanel ?? {
      id: `input-${index + 1}`,
      label: listLabel,
      dropLabel: `Drop ${listLabel} plain-text, CSV, or TSV items here`,
      accept: (splitInput.panels ?? [])[0]?.accept ?? ".txt,.csv,.tsv,.tab"
    };
  };
  const appendSection = (index, panel) => {
    const section = document.createElement("section");
    section.className = "split-input-section";
    const heading = document.createElement("div");
    heading.className = "split-input-heading";
    const title = document.createElement("h4");
    title.textContent = panel.label ?? `Input ${index + 1}`;
    const { fileLabel, fileInput } = createTextFilePicker({
      fieldLabel: title.textContent,
      accept: panel.accept ?? ".txt,.csv,.tsv,.tab",
      multiple: Boolean(panel.multipleFiles)
    });
    heading.append(title);
    const headingActions = document.createElement("div");
    headingActions.className = "split-input-heading-actions";
    headingActions.append(fileLabel);
    heading.append(headingActions);
    let amountLabel;
    if (panel.relativeAmount) {
      amountLabel = document.createElement('label');
      amountLabel.className = 'number-row split-input-amount';
      amountLabel.append(toolOptionsUi.createOptionLabelContent({
        label: 'Relative amount',
        help: 'Equal amounts make an equal mixture. Applies to each FASTA record in this fragment.'
      }));
      const amount = document.createElement('input');
      amount.type = 'number'; amount.min = '0.001'; amount.max = '1000'; amount.step = 'any'; amount.value = '1';
      amount.dataset.relativeAmount = '';
      amount.addEventListener('input', () => clearToolOutput());
      amountLabel.append(amount);
    }
    if (splitInput.allowRemove) {
      const remove = document.createElement('button');
      remove.type = 'button'; remove.className = 'secondary-button'; remove.textContent = 'Remove';
      remove.setAttribute('aria-label', 'Remove fragment');
      remove.addEventListener('click', () => {
        if (elements.splitInputPanel.querySelectorAll('.split-input-section').length === 1) {
          section.querySelector('textarea').value = '';
        } else section.remove();
        elements.splitInputPanel.querySelectorAll('.split-input-section').forEach((item, newIndex) => {
          item.querySelector('textarea').dataset.splitInputIndex = String(newIndex);
          item.querySelector('textarea').setAttribute('aria-label', makePanel(newIndex).label);
          item.querySelector('h4').textContent = makePanel(newIndex).label;
        });
        updateSplitInputAddButtonVisibility();
        clearToolOutput(); updateInputActionButtons();
      });
      headingActions.append(remove);
    }
    const description = document.createElement("p");
    description.className = "split-input-description";
    description.textContent = panel.description ?? "";
    description.hidden = !panel.description;
    const dropZone = document.createElement("div");
    dropZone.className = "drop-zone split-drop-zone";
    dropZone.textContent = panel.dropLabel ?? `Drop ${title.textContent} input here`;
    const textarea = document.createElement("textarea");
    textarea.className = "split-input-textarea";
    textarea.dataset.splitInputIndex = String(index);
    textarea.setAttribute('aria-label', panel.label ?? `Input ${index + 1}`);
    textarea.spellcheck = false;
    textarea.wrap = "off";
    textarea.value = formatExampleInputForDisplay(exampleParts[index] ?? "");
    if (panel.placeholder) {
      textarea.placeholder = panel.placeholder;
    }
    section.append(heading);
    if (amountLabel) section.append(amountLabel);
    section.append(description, dropZone, textarea);
    const tableInputPreview = panel.inputTable
      ? createTableInputPreview({
          input: textarea,
          panel: section,
          getMetadata: () => tool.metadata,
          getConfig: () => panel.inputTable,
          getOptionValues: () => getOptions(),
          getOwner: () => `${tool.metadata.id}:${panel.id ?? index}`
        })
      : null;
    if (tableInputPreview) {
      splitTableInputPreviews.push(tableInputPreview);
      tableInputPreview.refresh({ preferPreview: true });
    }
    const loadFiles = async (fileList) => {
      const files = Array.from(fileList ?? []).filter(Boolean);
      if (files.length === 0) {
        return;
      }
      if (!panel.multipleFiles && files.length > 1) {
        files.splice(1);
      }
      const standardFileLimit = selectedToolLimitIsEnforced("standardFileUploadLimit") ? STANDARD_BROWSER_FILE_BYTES : Infinity;
      const panelFileLimit = Number.isSafeInteger(panel.maxUploadBytes) && panel.maxUploadBytes > 0 ? panel.maxUploadBytes : Infinity;
      const fileLimit = Math.min(standardFileLimit, panelFileLimit);
      const oversized = files.find((file) => file.size > fileLimit);
      if (oversized) {
        addMessage(`${oversized.name}: file is larger than ${(fileLimit / 1048576).toLocaleString()} MiB.`, "warning");
        return;
      }
      const texts = [];
      for (const file of files) {
        try {
          const readerOptions = selectedToolTextReadOptions();
          const boundedOptions = panelFileLimit === Infinity ? readerOptions : { ...readerOptions,
            maxDecodedBytes: Math.min(readerOptions.maxDecodedBytes ?? Infinity, panelFileLimit) };
          texts.push(await readToolInputFileText(file, boundedOptions));
        } catch (error) {
          addMessage(`${file.name}: ${error.message || "Could not read file."}`, "warning");
          return;
        }
      }
      textarea.value = texts.join("\n");
      tableInputPreview?.refresh({ preferPreview: true });
      clearToolOutput();
      updateInputActionButtons();
      updateToolOptionSuggestions();
      updateProteinStructureViewerUi();
      addMessage(files.length === 1
        ? `Loaded ${files[0].name} (${files[0].size.toLocaleString()} bytes).`
        : `Loaded ${files.length.toLocaleString()} files into ${panel.label ?? "input"}.`);
    };
    fileInput.addEventListener("change", async () => {
      await loadFiles(fileInput.files);
      fileInput.value = "";
    });
    dropZone.addEventListener("dragover", (event) => {
      event.preventDefault();
      dropZone.classList.add("drag-over");
    });
    dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
    dropZone.addEventListener("drop", async (event) => {
      event.preventDefault();
      dropZone.classList.remove("drag-over");
      await loadFiles(event.dataTransfer.files);
    });
    textarea.addEventListener("input", () => {
      updateInputActionButtons();
      updateToolOptionSuggestions();
      updateProteinStructureViewerUi();
    });
    elements.splitInputPanel.append(section);
  };
  const sectionCount = Math.max((splitInput.panels ?? []).length, exampleParts.length);
  const canonicalIndexes = Array.from({ length: sectionCount }, (_, index) => index);
  const displayIndexes = Array.isArray(splitInput.displayOrder)
    ? [
        ...splitInput.displayOrder
          .map((panelId) => (splitInput.panels ?? []).findIndex((panel) => panel.id === panelId))
          .filter((index, position, indexes) => index >= 0 && index < sectionCount && indexes.indexOf(index) === position),
        ...canonicalIndexes.filter((index) => !splitInput.displayOrder.includes((splitInput.panels ?? [])[index]?.id))
      ]
    : canonicalIndexes;
  for (const index of displayIndexes) {
    appendSection(index, makePanel(index));
  }
  loadGffGtfFeatureExtractorModeExampleIfSafe();
  loadSequenceExtractorModeExampleIfSafe();
  if (splitInput.allowAdd) {
    const actions = document.createElement("div");
    actions.className = "split-input-actions";
    const addButton = document.createElement("button");
    addButton.type = "button";
    addButton.className = "secondary-button";
    addButton.textContent = splitInput.addLabel ?? "Add input";
    addButton.addEventListener("click", () => {
      const index = elements.splitInputPanel.querySelectorAll(".split-input-textarea").length;
      if (index >= splitInputPanelLimit(splitInput)) {
        updateSplitInputAddButtonVisibility();
        return;
      }
      appendSection(index, makePanel(index));
      if (splitInput.allowRemove || splitInput.removeLastLabel) {
        elements.splitInputPanel.querySelector(`textarea[data-split-input-index="${index}"]`).value = '';
      }
      elements.splitInputPanel.append(actions);
      clearToolOutput();
      updateInputActionButtons();
      updateSplitInputAddButtonVisibility();
    });
    actions.append(addButton);
    if (splitInput.removeLastLabel) {
      const removeLast = document.createElement("button");
      removeLast.type = "button";
      removeLast.className = "secondary-button";
      removeLast.dataset.removeLastPanel = "";
      removeLast.textContent = splitInput.removeLastLabel;
      removeLast.addEventListener("click", () => {
        const sections = elements.splitInputPanel.querySelectorAll(".split-input-section");
        if (sections.length <= splitInput.minPanels) return;
        sections[sections.length - 1].remove();
        clearToolOutput();
        updateInputActionButtons();
        updateSplitInputAddButtonVisibility();
      });
      actions.append(removeLast);
    }
    elements.splitInputPanel.append(actions);
    updateSplitInputAddButtonVisibility();
  }
}

const READ_MAPPING_READ_LAYOUT_MODES = {
  single: { label: "Single-end" },
  paired: { label: "Paired-end" }
};

const READ_MAPPING_REFERENCE_MODES = {
  sequence: {
    tabText: "Plain sequence or FASTA",
    description: "Paste one reference DNA/RNA sequence or FASTA record, or choose a small FASTA/FASTA.GZ file."
  },
  flatfile: {
    tabText: "Single annotated record",
    description: "Paste a GenBank, DDBJ, or EMBL nucleotide reference record."
  },
  "gff3-fasta": {
    tabText: "GFF3 + FASTA",
    description: "Paste GFF3 annotation rows with the matching reference FASTA."
  },
  "gtf-fasta": {
    tabText: "GTF + FASTA",
    description: "Paste GTF annotation rows with the matching reference FASTA."
  },
  "bed-fasta": {
    tabText: "BED + FASTA",
    description: "Paste BED interval rows with the matching reference FASTA."
  }
};

const ALIGNMENT_VIEWER_ALIGNMENT_MODES = {
  "sam-text": {
    tabText: "SAM / SAM.GZ",
    description: "Paste SAM text below or use a SAM/SAM.GZ file for larger local scans."
  },
  "indexed-bam": {
    tabText: "Indexed BAM + BAI/CSI",
    description: "Choose a BAM file with its matching BAI or CSI index for a bounded region query."
  }
};

const ALIGNMENT_VIEWER_VCF_MODES = {
  "paste-upload": {
    tabText: "Paste/upload VCF",
    description: "Paste VCF text below or choose a VCF/VCF.GZ file to scan for the selected region."
  },
  "indexed-vcf": {
    tabText: "Indexed VCF + TBI/CSI",
    description: "Choose a bgzip-compressed VCF.GZ file with its matching TBI or CSI index."
  }
};

const ALIGNMENT_VIEWER_REFERENCE_MODES = {
  none: {
    tabText: "No reference",
    description: "Use placeholder bases from the alignment region."
  },
  loaded: {
    tabText: "Plain sequence or FASTA",
    description: "Paste one reference sequence or FASTA record, or choose a small FASTA/FASTA.GZ file."
  },
  flatfile: {
    tabText: "Single annotated record",
    description: "Paste a GenBank, DDBJ, or EMBL nucleotide reference record."
  },
  "gff3-fasta": {
    tabText: "GFF3 + FASTA",
    description: "Paste GFF3 annotation rows with the matching reference FASTA."
  },
  "gtf-fasta": {
    tabText: "GTF + FASTA",
    description: "Paste GTF annotation rows with the matching reference FASTA."
  },
  "bed-fasta": {
    tabText: "BED + FASTA",
    description: "Paste BED interval rows with the matching reference FASTA."
  },
  indexed: {
    tabText: "FASTA + FAI",
    description: "Choose an uncompressed FASTA file and matching .fai index."
  },
  bgzf: {
    tabText: "BGZF FASTA + FAI + GZI",
    description: "Choose a BGZF-compressed FASTA with matching .fai and .gzi indexes."
  }
};

const ALIGNMENT_VIEWER_PAIRED_REFERENCE_MODES = new Set(["gff3-fasta", "gtf-fasta", "bed-fasta"]);

function renderAlignmentViewerTabbedInput(tool) {
  const splitInput = tool.metadata.splitInput;
  const exampleParts = splitInputExampleParts(tool);
  elements.splitInputPanel.hidden = false;
  elements.splitInputPanel.textContent = "";

  const wrapper = document.createElement("section");
  wrapper.id = "alignmentViewerInputPanel";
  wrapper.className = "alignment-viewer-input-panel";
  wrapper.append(
    createAlignmentViewerAlignmentCard(splitInput.panels?.[0], exampleParts[0] ?? ""),
    createAlignmentViewerVcfCard(splitInput.panels?.[1], exampleParts[1] ?? ""),
    createAlignmentViewerReferenceCard()
  );
  elements.splitInputPanel.append(wrapper);
  updateAlignmentViewerInputUi();
}

function createAlignmentViewerCard({ id, title, modes, selectedMode, ariaLabel, onSelect }) {
  const card = document.createElement("section");
  card.className = "alignment-viewer-input-card";
  card.dataset.alignmentViewerCard = id;
  const heading = document.createElement("div");
  heading.className = "alignment-viewer-input-card-heading";
  const titleElement = document.createElement("h4");
  titleElement.textContent = title;
  const tabs = createTabbedInputWorkflowTabs({
    document,
    modes,
    selectedMode,
    ariaLabel,
    onSelect
  });
  heading.append(titleElement, tabs);
  const description = document.createElement("p");
  description.className = "alignment-viewer-input-description";
  description.dataset.modeDescription = "";
  card.append(heading, description);
  return card;
}

function createAlignmentViewerPaneHeading(text) {
  const heading = document.createElement("h5");
  heading.className = "alignment-viewer-pane-heading";
  heading.textContent = text;
  return heading;
}

function createAlignmentViewerSamSummaryElement() {
  const summary = document.createElement("div");
  summary.className = "alignment-viewer-source-summary";
  summary.dataset.alignmentViewerSamSummary = "";
  return summary;
}

function createAlignmentViewerAlignmentCard(panel, exampleText) {
  const card = createAlignmentViewerCard({
    id: "alignment",
    title: "SAM alignments",
    modes: ALIGNMENT_VIEWER_ALIGNMENT_MODES,
    selectedMode: getToolOptionValue("dataSourceMode", "sam-text"),
    ariaLabel: "SAM alignment source",
    onSelect: (mode) => setAlignmentViewerMode("dataSourceMode", mode)
  });
  const samPane = document.createElement("div");
  samPane.dataset.alignmentViewerModePane = "sam-text";
  samPane.className = "alignment-viewer-input-pane";
  samPane.append(
    createAlignmentViewerPaneHeading("SAM input"),
    createAlignmentViewerFileSlot({
      id: "samInputFile",
      label: "SAM/SAM.GZ file",
      accept: ".sam,.sam.gz,.gz",
      dropLabel: "Drop SAM or SAM.GZ here"
    }),
    createAlignmentViewerSamSummaryElement(),
    createAlignmentViewerTextarea({
      panel,
      index: 0,
      value: exampleText,
      placeholder: panel?.placeholder ?? "Paste SAM text here."
    })
  );
  const bamPane = document.createElement("div");
  bamPane.dataset.alignmentViewerModePane = "indexed-bam";
  bamPane.className = "alignment-viewer-input-pane alignment-viewer-file-grid alignment-viewer-paired-file-grid";
  bamPane.append(
    createAlignmentViewerPaneHeading("Indexed BAM input"),
    createAlignmentViewerFileSlot({
      id: "indexedBamFile",
      label: "BAM file",
      accept: ".bam",
      dropLabel: "Drop BAM file here"
    }),
    createAlignmentViewerFileSlot({
      id: "bamIndexFile",
      label: "BAI or CSI index",
      accept: ".bai,.csi",
      dropLabel: "Drop matching BAI or CSI index here"
    })
  );
  card.append(samPane, bamPane);
  return card;
}

function createAlignmentViewerVcfCard(panel, exampleText) {
  const card = createAlignmentViewerCard({
    id: "vcf",
    title: "Variant overlay",
    modes: ALIGNMENT_VIEWER_VCF_MODES,
    selectedMode: getToolOptionValue("vcfSourceMode", "paste-upload"),
    ariaLabel: "Variant overlay source",
    onSelect: (mode) => setAlignmentViewerMode("vcfSourceMode", mode)
  });
  const pastePane = document.createElement("div");
  pastePane.dataset.alignmentViewerModePane = "paste-upload";
  pastePane.className = "alignment-viewer-input-pane";
  pastePane.append(
    createAlignmentViewerFileSlot({
      id: "vcfInputFile",
      label: "VCF/VCF.GZ file",
      accept: ".vcf,.vcf.gz,.gz",
      dropLabel: "Drop optional VCF or VCF.GZ here"
    }),
    createAlignmentViewerTextarea({
      panel,
      index: 1,
      value: exampleText,
      placeholder: panel?.placeholder ?? "Paste optional VCF text here."
    })
  );
  const indexedPane = document.createElement("div");
  indexedPane.dataset.alignmentViewerModePane = "indexed-vcf";
  indexedPane.className = "alignment-viewer-input-pane alignment-viewer-file-grid alignment-viewer-paired-file-grid";
  indexedPane.append(
    createAlignmentViewerFileSlot({
      id: "indexedVcfFile",
      label: "Indexed VCF.GZ file",
      accept: ".vcf.gz,.bgz,.gz",
      dropLabel: "Drop bgzip VCF.GZ here"
    }),
    createAlignmentViewerFileSlot({
      id: "indexFile",
      label: "TBI or CSI index",
      accept: ".tbi,.csi",
      dropLabel: "Drop matching TBI or CSI index here"
    })
  );
  card.append(pastePane, indexedPane);
  return card;
}

function createAlignmentViewerReferenceCard() {
  const card = createAlignmentViewerCard({
    id: "reference",
    title: "Reference genome",
    modes: ALIGNMENT_VIEWER_REFERENCE_MODES,
    selectedMode: getToolOptionValue("referenceGenomeMode", "none"),
    ariaLabel: "Reference genome source",
    onSelect: (mode) => setAlignmentViewerMode("referenceGenomeMode", mode)
  });
  const nonePane = document.createElement("p");
  nonePane.dataset.alignmentViewerModePane = "none";
  nonePane.className = "alignment-viewer-empty-pane";
  nonePane.textContent = "No reference FASTA will be used.";
  const fastaPane = document.createElement("div");
  fastaPane.dataset.alignmentViewerModePaneValues = "loaded indexed bgzf";
  fastaPane.className = "alignment-viewer-input-pane alignment-viewer-file-grid alignment-viewer-reference-fasta-pane";
  const fastaSlot = createAlignmentViewerFileSlot({
    id: "referenceGenomeFastaFile",
    label: "Reference sequence / FASTA",
    accept: ".fa,.fasta,.fna,.ffn,.txt,.fa.gz,.fasta.gz,.fna.gz,.ffn.gz,.gz,.bgz",
    dropLabel: "Drop one reference sequence or FASTA here"
  });
  fastaSlot.dataset.alignmentViewerModePaneValues = "loaded indexed bgzf";
  const faiSlot = createAlignmentViewerFileSlot({
    id: "referenceGenomeFaiFile",
    label: "Matching .fai",
    accept: ".fai",
    dropLabel: "Drop matching .fai here"
  });
  faiSlot.dataset.alignmentViewerModePaneValues = "indexed bgzf";
  const gziSlot = createAlignmentViewerFileSlot({
    id: "referenceGenomeGziFile",
    label: "Matching .gzi",
    accept: ".gzi",
    dropLabel: "Drop matching .gzi here"
  });
  gziSlot.dataset.alignmentViewerModePaneValues = "bgzf";
  const referenceText = createAlignmentViewerReferenceTextarea();
  referenceText.dataset.alignmentViewerModePaneValues = "loaded";
  fastaPane.append(fastaSlot, referenceText, faiSlot, gziSlot);
  card.append(
    nonePane,
    fastaPane,
    createAlignmentViewerReferenceTextPane({
      mode: "flatfile",
      inputKey: "flatfile",
      label: "Annotated flatfile record",
      dropLabel: "Drop GenBank, DDBJ, or EMBL nucleotide record here",
      placeholder: "Paste a GenBank, DDBJ, or EMBL nucleotide reference record here."
    }),
    createAlignmentViewerReferencePairedPane({
      mode: "gff3-fasta",
      annotationKey: "gff3-fasta-annotation",
      fastaKey: "gff3-fasta-fasta",
      annotationLabel: "GFF3 annotation rows",
      annotationDropLabel: "Drop GFF3 annotation rows here",
      annotationPlaceholder: "Paste GFF3 annotation rows here.",
      fastaLabel: "Reference FASTA",
      fastaDropLabel: "Drop matching FASTA here",
      fastaPlaceholder: "Paste the matching reference FASTA here."
    }),
    createAlignmentViewerReferencePairedPane({
      mode: "gtf-fasta",
      annotationKey: "gtf-fasta-annotation",
      fastaKey: "gtf-fasta-fasta",
      annotationLabel: "GTF annotation rows",
      annotationDropLabel: "Drop GTF annotation rows here",
      annotationPlaceholder: "Paste GTF annotation rows here.",
      fastaLabel: "Reference FASTA",
      fastaDropLabel: "Drop matching FASTA here",
      fastaPlaceholder: "Paste the matching reference FASTA here."
    }),
    createAlignmentViewerReferencePairedPane({
      mode: "bed-fasta",
      annotationKey: "bed-fasta-annotation",
      fastaKey: "bed-fasta-fasta",
      annotationLabel: "BED interval rows",
      annotationDropLabel: "Drop BED interval rows here",
      annotationPlaceholder: "Paste BED interval rows here. BED coordinates are interpreted as 0-based half-open.",
      fastaLabel: "Reference FASTA",
      fastaDropLabel: "Drop matching FASTA here",
      fastaPlaceholder: "Paste the matching reference FASTA here."
    })
  );
  return card;
}

function createAlignmentViewerFileSlot({ id, label, accept, dropLabel }) {
  const slot = document.createElement("div");
  slot.className = "alignment-viewer-file-slot";
  slot.dataset.fileSlot = id;
  const heading = document.createElement("div");
  heading.className = "alignment-viewer-file-slot-heading";
  const title = document.createElement("strong");
  title.textContent = label;
  const browse = document.createElement("label");
  browse.className = "file-button file-option-browse";
  const input = document.createElement("input");
  input.id = id;
  input.type = "file";
  input.accept = accept;
  input.setAttribute("aria-label", label);
  const browseText = document.createElement("span");
  browseText.textContent = "Choose file";
  browse.append(input, browseText);
  heading.append(title, browse);
  const dropZone = document.createElement("div");
  dropZone.className = "drop-zone alignment-viewer-file-drop-zone";
  dropZone.tabIndex = 0;
  dropZone.textContent = dropLabel;
  const status = document.createElement("div");
  status.id = `${id}Status`;
  status.className = "alignment-viewer-file-status";
  input.addEventListener("change", () => {
    if (id === "referenceGenomeFastaFile" && input.files?.length) {
      const referenceText = document.querySelector("#referenceGenomeFastaFileText");
      if (referenceText) {
        referenceText.value = "";
      }
    }
    updateAlignmentViewerFileStatuses();
    clearToolOutput();
  });
  dropZone.addEventListener("dragover", (event) => {
    event.preventDefault();
    dropZone.classList.add("drag-over");
  });
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
  dropZone.addEventListener("drop", (event) => {
    event.preventDefault();
    dropZone.classList.remove("drag-over");
    setFileOptionFiles(input, event.dataTransfer?.files, false);
  });
  dropZone.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") {
      return;
    }
    event.preventDefault();
    input.click();
  });
  slot.append(heading, dropZone, status);
  return slot;
}

function createAlignmentViewerReferenceTextPane({ mode, inputKey, label, dropLabel, placeholder }) {
  const pane = document.createElement("div");
  pane.dataset.alignmentViewerModePane = mode;
  pane.className = "alignment-viewer-input-pane";
  pane.append(createAlignmentViewerReferenceTextSection({
    inputKey,
    label,
    dropLabel,
    placeholder
  }));
  return pane;
}

function createAlignmentViewerReferencePairedPane({
  mode,
  annotationKey,
  fastaKey,
  annotationLabel,
  annotationDropLabel,
  annotationPlaceholder,
  fastaLabel,
  fastaDropLabel,
  fastaPlaceholder
}) {
  const pane = document.createElement("div");
  pane.dataset.alignmentViewerModePane = mode;
  pane.className = "alignment-viewer-input-pane bio-record-paired-input-grid";
  pane.append(
    createAlignmentViewerReferenceTextSection({
      inputKey: annotationKey,
      label: annotationLabel,
      dropLabel: annotationDropLabel,
      placeholder: annotationPlaceholder
    }),
    createAlignmentViewerReferenceTextSection({
      inputKey: fastaKey,
      label: fastaLabel,
      dropLabel: fastaDropLabel,
      placeholder: fastaPlaceholder
    })
  );
  return pane;
}

function createAlignmentViewerReferenceTextSection({ inputKey, label, dropLabel, placeholder }) {
  const section = document.createElement("section");
  section.className = "bio-record-input-section alignment-viewer-reference-text-section";
  const heading = document.createElement("div");
  heading.className = "split-input-heading";
  const title = document.createElement("h4");
  title.textContent = label;
  const fileLabel = document.createElement("label");
  fileLabel.className = "file-button";
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = ".txt,.gb,.gbk,.gbff,.genbank,.embl,.gff,.gff3,.gtf,.bed,.fa,.fasta,.fna";
  fileInput.setAttribute("aria-label", label);
  const fileText = document.createElement("span");
  fileText.textContent = "Choose file";
  fileLabel.append(fileInput, fileText);
  heading.append(title, fileLabel);

  const dropZone = document.createElement("div");
  dropZone.className = "drop-zone split-drop-zone";
  dropZone.textContent = dropLabel;
  const textarea = document.createElement("textarea");
  textarea.className = "split-input-textarea alignment-viewer-reference-textarea";
  textarea.dataset.alignmentViewerReferenceInput = inputKey;
  textarea.spellcheck = false;
  textarea.wrap = "off";
  textarea.placeholder = placeholder;

  const loadFile = async (file) => {
    if (!file) {
      return;
    }
    if (selectedToolLimitIsEnforced("standardFileUploadLimit") && file.size > STANDARD_BROWSER_FILE_BYTES) {
      addMessage(`${file.name}: file is larger than 25 MiB.`, "warning");
      return;
    }
    textarea.value = await readToolInputFileText(file, selectedToolTextReadOptions());
    clearToolOutput();
    updateInputActionButtons();
    updateToolOptionSuggestions();
    addMessage(`Loaded ${file.name} (${file.size.toLocaleString()} bytes).`);
  };
  fileInput.addEventListener("change", async () => {
    await loadFile(fileInput.files?.[0]);
    fileInput.value = "";
  });
  dropZone.addEventListener("dragover", (event) => {
    event.preventDefault();
    dropZone.classList.add("drag-over");
  });
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
  dropZone.addEventListener("drop", async (event) => {
    event.preventDefault();
    dropZone.classList.remove("drag-over");
    await loadFile(event.dataTransfer.files?.[0]);
  });
  textarea.addEventListener("input", () => {
    updateInputActionButtons();
    clearToolOutput();
  });

  section.append(heading, dropZone, textarea);
  return section;
}

function createAlignmentViewerReferenceTextarea() {
  const textarea = document.createElement("textarea");
  textarea.id = "referenceGenomeFastaFileText";
  textarea.name = "referenceGenomeFastaFileText";
  textarea.className = "file-option-textarea split-input-textarea alignment-viewer-reference-textarea";
  textarea.spellcheck = false;
  textarea.wrap = "off";
  textarea.rows = 8;
  textarea.value = formatExampleInputForDisplay(alignmentViewerReferenceExample);
  textarea.placeholder = "Paste reference FASTA here";
  textarea.setAttribute("aria-label", "Reference FASTA text");
  textarea.addEventListener("input", () => {
    const fileInput = document.querySelector("#referenceGenomeFastaFile");
    if (textarea.value.trim() && fileInput?.files?.length) {
      fileInput.value = "";
      updateAlignmentViewerFileStatuses();
    }
    updateInputActionButtons();
    clearToolOutput();
  });
  return textarea;
}

function createAlignmentViewerTextarea({ panel, index, value, placeholder }) {
  const textarea = document.createElement("textarea");
  textarea.className = "split-input-textarea alignment-viewer-textarea";
  textarea.dataset.splitInputIndex = String(index);
  textarea.spellcheck = false;
  textarea.wrap = "off";
  textarea.value = formatExampleInputForDisplay(value ?? "");
  textarea.placeholder = placeholder;
  textarea.setAttribute("aria-label", panel?.label ?? `Input ${index + 1}`);
  textarea.addEventListener("input", () => {
    updateInputActionButtons();
    updateToolOptionSuggestions();
    updateAlignmentViewerInputUi();
    clearToolOutput();
  });
  return textarea;
}

function setAlignmentViewerMode(optionId, mode) {
  setToolOptionValue(optionId, mode);
  dispatchToolOptionChange(optionId);
  updateAlignmentViewerInputUi();
  if (optionId === "referenceGenomeMode") {
    const panel = document.querySelector("#alignmentViewerInputPanel");
    loadAlignmentViewerReferenceModeExampleIfSafe(panel, mode);
    updateAlignmentViewerInputUi();
  }
  clearToolOutput();
}

function loadAlignmentViewerReferenceModeExampleIfSafe(panel, mode) {
  if (!panel || !ALIGNMENT_VIEWER_REFERENCE_MODES[mode]) {
    return;
  }
  const examples = makeAlignmentViewerReferenceModeExamples();
  const nextExample = examples[mode];
  if (!nextExample) {
    return;
  }
  const allReferenceInputs = [
    panel.querySelector("#referenceGenomeFastaFileText"),
    ...panel.querySelectorAll("[data-alignment-viewer-reference-input]")
  ].filter(Boolean);
  const knownReferenceExamples = Object.values(examples).flatMap((item) => [
    item.annotation ?? "",
    item.fasta ?? ""
  ]);
  if (!allReferenceInputs.every((input) => canReplaceExampleInput(input.value, knownReferenceExamples))) {
    return;
  }
  const loadedInput = panel.querySelector("#referenceGenomeFastaFileText");
  const flatfileInput = panel.querySelector('[data-alignment-viewer-reference-input="flatfile"]');
  const annotationInput = panel.querySelector(`[data-alignment-viewer-reference-input="${mode}-annotation"]`);
  const fastaInput = panel.querySelector(`[data-alignment-viewer-reference-input="${mode}-fasta"]`);
  if (mode === "loaded" && loadedInput) {
    loadedInput.value = formatExampleInputForDisplay(nextExample.annotation);
    return;
  }
  if (mode === "flatfile" && flatfileInput) {
    flatfileInput.value = formatExampleInputForDisplay(nextExample.annotation);
    return;
  }
  if (ALIGNMENT_VIEWER_PAIRED_REFERENCE_MODES.has(mode) && annotationInput && fastaInput) {
    annotationInput.value = formatExampleInputForDisplay(nextExample.annotation);
    fastaInput.value = formatExampleInputForDisplay(nextExample.fasta);
  }
}

function updateAlignmentViewerCard(card, mode, modes) {
  if (!card) {
    return;
  }
  card.dataset.alignmentViewerSelectedMode = mode;
  updateTabbedInputWorkflowTabs(card, mode);
  const description = card.querySelector("[data-mode-description]");
  if (description) {
    description.textContent = modes[mode]?.description ?? "";
  }
  card
    .querySelectorAll("[data-alignment-viewer-mode-pane], [data-alignment-viewer-mode-pane-values]")
    .forEach((pane) => {
      const values = (pane.dataset.alignmentViewerModePaneValues ?? pane.dataset.alignmentViewerModePane ?? "")
        .split(/\s+/u)
        .filter(Boolean);
      pane.hidden = !values.includes(mode);
    });
}

function updateAlignmentViewerFileStatuses() {
  const panel = document.querySelector("#alignmentViewerInputPanel");
  if (!panel) {
    return;
  }
  panel.querySelectorAll(".alignment-viewer-file-slot").forEach((slot) => {
    const input = slot.querySelector("input[type='file']");
    const status = slot.querySelector(".alignment-viewer-file-status");
    if (!input || !status) {
      return;
    }
    const file = input.files?.[0];
    status.textContent = file
      ? `${file.name || "selected file"} (${Number(file.size || 0).toLocaleString()} bytes)`
      : "No file selected";
  });
  if (getToolOptionValue("dataSourceMode", "sam-text") === "sam-text") {
    updateSamFileSourceUi({
      fileInput: panel.querySelector("#samInputFile"), textarea: panel.querySelector('[data-split-input-index="0"]'),
      feedback: panel.querySelector('[data-alignment-viewer-sam-summary]'),
      onSourceChange() { updateAlignmentViewerInputUi(); clearToolOutput(); },
      onSuggestions(names) { panel.dataset.referenceSuggestions = names.join("\n"); updateToolOptionSuggestions(); }
    });
  }
}

function formatAlignmentViewerSamSummary(summary) {
  const references = summary.references
    .map((reference) => reference.name)
    .filter(Boolean);
  const parts = [];
  if (references.length > 0) {
    const displayed = references.slice(0, 6).join(", ");
    const suffix = references.length > 6 ? `, +${references.length - 6} more` : "";
    parts.push(`Detected ${references.length} reference${references.length === 1 ? "" : "s"}: ${displayed}${suffix}.`);
  } else if (summary.alignmentLines > 0) {
    parts.push(`Detected ${summary.alignmentLines.toLocaleString()} alignment${summary.alignmentLines === 1 ? "" : "s"} with no reference names.`);
  } else {
    parts.push("No SAM alignments detected yet.");
  }
  if (summary.sortOrder) {
    parts.push(`Sort order: ${summary.sortOrder}.`);
  }
  if (summary.alignmentLines > 0) {
    parts.push(`Preview scanned ${summary.alignmentLines.toLocaleString()} alignment${summary.alignmentLines === 1 ? "" : "s"}.`);
  }
  if (summary.truncated) {
    parts.push("Preview truncated.");
  }
  return parts.join(" ");
}

function updateAlignmentViewerSamSummary(panel, summary) {
  const summaryElement = panel?.querySelector("[data-alignment-viewer-sam-summary]");
  if (!summaryElement) {
    return;
  }
  summaryElement.textContent = formatAlignmentViewerSamSummary(summary);
}

function updateAlignmentViewerInputUi() {
  if (!isAlignmentViewerTool()) {
    return;
  }
  const panel = document.querySelector("#alignmentViewerInputPanel");
  const hiddenSidebarGroups = ["alignmentSource", "variantOverlay", "referenceGenome"];
  for (const id of hiddenSidebarGroups) {
    const group = elements.toolOptions.querySelector(`[data-option-id="${id}"]`);
    if (group) {
      group.hidden = true;
    }
  }
  if (!panel) {
    return;
  }
  const alignmentMode = getToolOptionValue("dataSourceMode", "sam-text");
  const vcfMode = getToolOptionValue("vcfSourceMode", "paste-upload");
  const referenceMode = getToolOptionValue("referenceGenomeMode", "none");
  updateAlignmentViewerCard(
    panel.querySelector('[data-alignment-viewer-card="alignment"]'),
    ALIGNMENT_VIEWER_ALIGNMENT_MODES[alignmentMode] ? alignmentMode : "sam-text",
    ALIGNMENT_VIEWER_ALIGNMENT_MODES
  );
  updateAlignmentViewerCard(
    panel.querySelector('[data-alignment-viewer-card="vcf"]'),
    ALIGNMENT_VIEWER_VCF_MODES[vcfMode] ? vcfMode : "paste-upload",
    ALIGNMENT_VIEWER_VCF_MODES
  );
  updateAlignmentViewerCard(
    panel.querySelector('[data-alignment-viewer-card="reference"]'),
    ALIGNMENT_VIEWER_REFERENCE_MODES[referenceMode] ? referenceMode : "none",
    ALIGNMENT_VIEWER_REFERENCE_MODES
  );
  const samText = panel.querySelector('[data-split-input-index="0"]')?.value ?? "";
  const samSummary = summarizeSamReferencesFromText(samText);
  panel.dataset.referenceSuggestions = samSummary.references
    .map((reference) => reference.name)
    .filter(Boolean)
    .join("\n");
  updateAlignmentViewerSamSummary(panel, samSummary);
  updateAlignmentViewerFileStatuses();
  updateToolOptionSuggestions();
}

function getAlignmentViewerInputText() {
  const separator = state.selectedTool?.metadata?.splitInput?.separator ?? "##VCF";
  const panel = document.querySelector("#alignmentViewerInputPanel");
  const samFileActive = getToolOptionValue("dataSourceMode", "sam-text") === "indexed-bam" || Boolean(panel?.querySelector("#samInputFile")?.files?.length);
  const samText = samFileActive ? "" : panel?.querySelector('[data-split-input-index="0"]')?.value ?? "";
  const vcfText = getToolOptionValue("vcfSourceMode", "paste-upload") === "none"
    ? ""
    : panel?.querySelector('[data-split-input-index="1"]')?.value ?? "";
  return [samText, vcfText].join(`\n${separator}\n`);
}

function makeAlignmentViewerReferenceTextFile(text, name) {
  return {
    text,
    name,
    size: new Blob([text]).size
  };
}

function getAlignmentViewerReferenceText(inputKey) {
  return document
    .querySelector(`#alignmentViewerInputPanel [data-alignment-viewer-reference-input="${inputKey}"]`)
    ?.value ?? "";
}

function getAlignmentViewerLoadedReferenceText() {
  return document.querySelector("#alignmentViewerInputPanel #referenceGenomeFastaFileText")?.value ?? "";
}

function getAlignmentViewerSelectedMode(cardId, fallback = "") {
  return document
    .querySelector(`#alignmentViewerInputPanel [data-alignment-viewer-card="${cardId}"] [role="tab"][aria-selected="true"]`)
    ?.dataset?.inputWorkflowMode ?? fallback;
}

function getAlignmentViewerReferenceBundleText(mode) {
  if (mode === "flatfile") {
    return getAlignmentViewerReferenceText("flatfile");
  }
  if (ALIGNMENT_VIEWER_PAIRED_REFERENCE_MODES.has(mode)) {
    const annotation = getAlignmentViewerReferenceText(`${mode}-annotation`);
    const fasta = getAlignmentViewerReferenceText(`${mode}-fasta`);
    if (!annotation.trim() && !fasta.trim()) {
      return "";
    }
    return `${annotation.trim()}\n##FASTA\n${fasta.trim()}\n`;
  }
  return "";
}

function getAlignmentViewerOptions(options) {
  const mode = String(getAlignmentViewerSelectedMode(
    "reference",
    options.referenceGenomeMode ?? getToolOptionValue("referenceGenomeMode", "loaded")
  ));
  if (mode === "none") {
    return {
      ...options,
      referenceGenomeMode: mode,
      referenceGenomeFastaFile: null,
      referenceGenomeFaiFile: null,
      referenceGenomeGziFile: null
    };
  }
  if (mode === "loaded") {
    const referenceText = getAlignmentViewerLoadedReferenceText();
    return {
      ...options,
      referenceGenomeMode: mode,
      referenceGenomeFastaFile: options.referenceGenomeFastaFile?.stream || options.referenceGenomeFastaFile?.text
        ? options.referenceGenomeFastaFile
        : referenceText.trim()
          ? makeAlignmentViewerReferenceTextFile(referenceText, "alignment-viewer-reference.fasta")
          : null,
      referenceGenomeFaiFile: null,
      referenceGenomeGziFile: null
    };
  }
  if (mode !== "flatfile" && !ALIGNMENT_VIEWER_PAIRED_REFERENCE_MODES.has(mode)) {
    return ALIGNMENT_VIEWER_REFERENCE_MODES[mode]
      ? { ...options, referenceGenomeMode: mode }
      : options;
  }
  const referenceText = getAlignmentViewerReferenceBundleText(mode);
  return {
    ...options,
    referenceGenomeMode: mode,
    referenceGenomeFastaFile: referenceText.trim()
      ? makeAlignmentViewerReferenceTextFile(referenceText, `alignment-viewer-reference-${mode}.txt`)
      : null,
    referenceGenomeFaiFile: null,
    referenceGenomeGziFile: null
  };
}

function renderReadMappingCoverageInput(tool) {
  const splitInput = tool.metadata.splitInput;
  const exampleParts = splitInputExampleParts(tool);
  elements.splitInputPanel.hidden = false;
  elements.splitInputPanel.textContent = "";

  elements.splitInputPanel.append(
    createReadMappingReferenceSection(splitInput, exampleParts[0] ?? ""),
    createReadMappingReadsSection(splitInput, exampleParts[1] ?? "")
  );
  setReadMappingCoverageReferenceMode("sequence", { clearOutput: false });
  setReadMappingCoverageReadLayout("single", { clearOutput: false });
}

function createReadMappingReferenceSection(splitInput, referenceExample) {
  const section = document.createElement("section");
  section.className = "split-input-section read-mapping-reference-section";
  section.dataset.readMappingReferenceSection = "true";
  section.dataset.sequenceExample = referenceExample ?? "";
  const heading = document.createElement("div");
  heading.className = "split-input-heading";
  const title = document.createElement("h4");
  title.textContent = splitInput.panels?.[0]?.label ?? "Reference";
  heading.append(title);

  const tabs = createTabbedInputWorkflowTabs({
    document,
    modes: READ_MAPPING_REFERENCE_MODES,
    selectedMode: "sequence",
    ariaLabel: "Reference source",
    datasetKey: "referenceSource",
    onSelect: (mode) => setReadMappingCoverageReferenceMode(mode)
  });
  for (const mode of Object.keys(READ_MAPPING_REFERENCE_MODES)) {
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "readMappingReferenceSource";
    radio.value = mode;
    radio.hidden = true;
    radio.checked = mode === "sequence";
    tabs.append(radio);
  }

  const sequencePanel = document.createElement("div");
  sequencePanel.className = "read-mapping-reference-panel";
  sequencePanel.dataset.readMappingReferencePanel = "sequence";
  sequencePanel.append(createReadMappingInputSlot({
    title: "Reference sequence",
    dropLabel: splitInput.panels?.[0]?.dropLabel ?? "Drop one reference DNA/RNA sequence or FASTA records here",
    accept: splitInput.panels?.[0]?.accept ?? ".txt,.fa,.fasta,.fna,.fa.gz,.fasta.gz,.fna.gz,.gz",
    value: referenceExample,
    inputKey: "reference",
    sectionClassName: "read-mapping-reference-slot"
  }));

  const flatfilePanel = document.createElement("div");
  flatfilePanel.className = "read-mapping-reference-panel";
  flatfilePanel.dataset.readMappingReferencePanel = "flatfile";
  flatfilePanel.hidden = true;
  flatfilePanel.append(createReadMappingInputSlot({
    title: "Annotated flatfile record",
    dropLabel: "Drop GenBank, DDBJ, or EMBL nucleotide record here",
    accept: ".gb,.gbk,.genbank,.embl,.ddbj,.gz,.txt,.seq",
    value: "",
    inputKey: "reference-flatfile",
    pastePlaceholder: "Paste a GenBank, DDBJ, or EMBL nucleotide reference record here.",
    sectionClassName: "read-mapping-reference-slot"
  }));

  section.append(
    heading,
    tabs,
    sequencePanel,
    flatfilePanel,
    createReadMappingReferencePairedPanel({
      mode: "gff3-fasta",
      annotationKey: "reference-gff3-annotation",
      fastaKey: "reference-gff3-fasta",
      annotationTitle: "GFF3 annotation rows",
      annotationDropLabel: "Drop GFF3 annotation rows here",
      annotationAccept: ".gff,.gff3,.txt",
      annotationPlaceholder: "Paste GFF3 annotation rows here.",
      fastaTitle: "Reference FASTA",
      fastaDropLabel: "Drop matching reference FASTA here",
      fastaPlaceholder: "Paste the matching reference FASTA here."
    }),
    createReadMappingReferencePairedPanel({
      mode: "gtf-fasta",
      annotationKey: "reference-gtf-annotation",
      fastaKey: "reference-gtf-fasta",
      annotationTitle: "GTF annotation rows",
      annotationDropLabel: "Drop GTF annotation rows here",
      annotationAccept: ".gtf,.txt",
      annotationPlaceholder: "Paste GTF annotation rows here.",
      fastaTitle: "Reference FASTA",
      fastaDropLabel: "Drop matching reference FASTA here",
      fastaPlaceholder: "Paste the matching reference FASTA here."
    }),
    createReadMappingReferencePairedPanel({
      mode: "bed-fasta",
      annotationKey: "reference-bed-annotation",
      fastaKey: "reference-bed-fasta",
      annotationTitle: "BED interval rows",
      annotationDropLabel: "Drop BED interval rows here",
      annotationAccept: ".bed,.txt",
      annotationPlaceholder: "Paste BED interval rows here. BED coordinates are interpreted as 0-based half-open.",
      fastaTitle: "Reference FASTA",
      fastaDropLabel: "Drop matching reference FASTA here",
      fastaPlaceholder: "Paste the matching reference FASTA here."
    })
  );
  return section;
}

function createReadMappingReferencePairedPanel({
  mode,
  annotationKey,
  fastaKey,
  annotationTitle,
  annotationDropLabel,
  annotationAccept,
  annotationPlaceholder,
  fastaTitle,
  fastaDropLabel,
  fastaPlaceholder
}) {
  const panel = document.createElement("div");
  panel.className = "read-mapping-reference-panel bio-record-paired-input-grid";
  panel.dataset.readMappingReferencePanel = mode;
  panel.hidden = true;
  panel.append(
    createReadMappingInputSlot({
      title: annotationTitle,
      dropLabel: annotationDropLabel,
      accept: annotationAccept,
      value: "",
      inputKey: annotationKey,
      pastePlaceholder: annotationPlaceholder,
      sectionClassName: "read-mapping-reference-slot"
    }),
    createReadMappingInputSlot({
      title: fastaTitle,
      dropLabel: fastaDropLabel,
      accept: ".fa,.fasta,.fna,.fa.gz,.fasta.gz,.fna.gz,.gz,.txt",
      value: "",
      inputKey: fastaKey,
      pastePlaceholder: fastaPlaceholder,
      sectionClassName: "read-mapping-reference-slot"
    })
  );
  return panel;
}

function createReadMappingReadsSection(splitInput, readsExample) {
  const section = document.createElement("section");
  section.className = "split-input-section read-mapping-reads-section";
  section.dataset.readMappingReadsSection = "true";
  section.dataset.singleReadsExample = readsExample ?? "";
  const heading = document.createElement("div");
  heading.className = "split-input-heading";
  const title = document.createElement("h4");
  title.textContent = splitInput.panels?.[1]?.label ?? "Reads";
  heading.append(title);

  const tabs = createTabbedInputWorkflowTabs({
    document,
    modes: READ_MAPPING_READ_LAYOUT_MODES,
    selectedMode: "single",
    ariaLabel: "Read layout",
    datasetKey: "readLayout",
    onSelect: (mode) => setReadMappingCoverageReadLayout(mode)
  });
  for (const mode of Object.keys(READ_MAPPING_READ_LAYOUT_MODES)) {
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "readLayout";
    radio.value = mode;
    radio.hidden = true;
    radio.checked = mode === "single";
    tabs.append(radio);
  }
  const readFormatDescription = document.createElement("p");
  readFormatDescription.className = "split-input-description";
  readFormatDescription.textContent = splitInput.panels?.[1]?.description ?? "";
  readFormatDescription.hidden = !splitInput.panels?.[1]?.description;

  const singlePanel = document.createElement("div");
  singlePanel.className = "read-mapping-layout-panel";
  singlePanel.dataset.readMappingLayoutPanel = "single";
  singlePanel.append(createReadMappingInputSlot({
    title: "Single-end reads",
    dropLabel: splitInput.panels?.[1]?.dropLabel ?? "Drop FASTQ or FASTQ.GZ reads here",
    accept: splitInput.panels?.[1]?.accept ?? ".fa,.fasta,.fna,.fa.gz,.fasta.gz,.fna.gz,.fastq,.fq,.fastq.gz,.fq.gz,.gz,.txt",
    value: readsExample,
    inputKey: "reads-single",
    sectionClassName: "read-mapping-read-slot",
    textareaClassName: "split-input-textarea read-mapping-read-textarea"
  }));

  const pairedPanel = document.createElement("div");
  pairedPanel.className = "read-mapping-layout-panel paired-read-input-grid";
  pairedPanel.dataset.readMappingLayoutPanel = "paired";
  pairedPanel.hidden = true;
  pairedPanel.append(
    createReadMappingInputSlot({
      title: "Read 1 FASTQ file",
      dropLabel: "Drop R1 FASTQ here",
      accept: splitInput.panels?.[1]?.accept ?? ".fa,.fasta,.fna,.fa.gz,.fasta.gz,.fna.gz,.fastq,.fq,.fastq.gz,.fq.gz,.gz,.txt",
      value: "",
      inputKey: "reads-r1",
      fileButtonText: "Browse file",
      pastePlaceholder: "Paste R1 FASTQ reads here",
      showFileStatus: true,
      sectionClassName: "read-mapping-read-slot",
      textareaClassName: "split-input-textarea read-mapping-read-textarea"
    }),
    createReadMappingInputSlot({
      title: "Read 2 FASTQ file",
      dropLabel: "Drop R2 FASTQ here",
      accept: splitInput.panels?.[1]?.accept ?? ".fa,.fasta,.fna,.fa.gz,.fasta.gz,.fna.gz,.fastq,.fq,.fastq.gz,.fq.gz,.gz,.txt",
      value: "",
      inputKey: "reads-r2",
      fileButtonText: "Browse file",
      pastePlaceholder: "Paste R2 FASTQ reads here",
      showFileStatus: true,
      sectionClassName: "read-mapping-read-slot",
      textareaClassName: "split-input-textarea read-mapping-read-textarea"
    })
  );

  section.append(heading, tabs, readFormatDescription, singlePanel, pairedPanel);
  return section;
}

function createReadMappingInputSlot({
  panel = {},
  title,
  dropLabel,
  accept,
  value,
  inputKey,
  fileButtonText = "Choose file",
  pastePlaceholder,
  showFileStatus = false,
  sectionClassName,
  textareaClassName = "split-input-textarea"
}) {
  const section = document.createElement("section");
  section.className = sectionClassName;
  section.dataset.readMappingInputSlot = inputKey;
  const heading = document.createElement("div");
  heading.className = "split-input-heading";
  const headingTitle = document.createElement("h4");
  headingTitle.textContent = title ?? panel.label ?? "Input";
  const fileLabel = document.createElement("label");
  fileLabel.className = "file-button";
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = accept ?? panel.accept ?? ".txt,.fa,.fasta,.fna,.fastq,.fq,.gz";
  const fileText = document.createElement("span");
  fileText.textContent = fileButtonText;
  fileLabel.append(fileInput, fileText);
  heading.append(headingTitle, fileLabel);

  const description = document.createElement("p");
  description.className = "split-input-description";
  description.textContent = panel.description ?? "";
  description.hidden = !panel.description;
  const dropZone = document.createElement("div");
  dropZone.className = "drop-zone split-drop-zone";
  dropZone.textContent = dropLabel ?? panel.dropLabel ?? `Drop ${headingTitle.textContent} here`;
  const fileStatus = document.createElement("p");
  fileStatus.className = "file-option-status";
  fileStatus.textContent = "No file selected";
  fileStatus.hidden = !showFileStatus;
  const textarea = document.createElement("textarea");
  textarea.className = textareaClassName;
  textarea.dataset.readMappingInput = inputKey;
  textarea.spellcheck = false;
  textarea.wrap = "off";
  textarea.value = formatExampleInputForDisplay(value ?? "");
  textarea.placeholder = pastePlaceholder ?? panel.placeholder ?? "";

  const loadFile = async (file) => {
    if (!file) return;
    if (selectedToolLimitIsEnforced("standardFileUploadLimit") && file.size > STANDARD_BROWSER_FILE_BYTES) {
      addMessage(`${file.name}: file is larger than 25 MiB.`, "warning");
      return;
    }
    try {
      textarea.value = await readToolInputFileText(file, selectedToolTextReadOptions());
      clearToolOutput();
      updateInputActionButtons();
      updateToolOptionSuggestions();
      if (showFileStatus) {
        fileStatus.textContent = file.name;
      }
      addMessage(`Loaded ${file.name} (${file.size.toLocaleString()} bytes).`);
    } catch (error) {
      addMessage(`Could not load ${file.name}: ${error.message}`, "error");
    }
  };
  fileInput.addEventListener("change", async () => {
    await loadFile(fileInput.files?.[0]);
    fileInput.value = "";
  });
  dropZone.addEventListener("dragover", (event) => {
    event.preventDefault();
    dropZone.classList.add("drag-over");
  });
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
  dropZone.addEventListener("drop", async (event) => {
    event.preventDefault();
    dropZone.classList.remove("drag-over");
    await loadFile(event.dataTransfer.files?.[0]);
  });
  textarea.addEventListener("input", () => {
    updateInputActionButtons();
    updateToolOptionSuggestions();
  });

  section.append(heading, description, dropZone, fileStatus, textarea);
  return section;
}

function setReadMappingCoverageReadLayout(mode, { clearOutput = true } = {}) {
  const section = elements.splitInputPanel.querySelector("[data-read-mapping-reads-section]");
  if (!section) return;
  const readLayout = READ_MAPPING_READ_LAYOUT_MODES[mode] ? mode : "single";
  section.dataset.readLayout = readLayout;
  updateTabbedInputWorkflowTabs(section, readLayout, {
    datasetKey: "readLayout",
    tabSelector: ".file-source-tab"
  });
  section.querySelectorAll("input[name='readLayout']").forEach((input) => {
    input.checked = input.value === readLayout;
  });
  section.querySelectorAll("[data-read-mapping-layout-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.readMappingLayoutPanel !== readLayout;
  });
  if (clearOutput) {
    loadReadMappingReadsExampleIfSafe(section, readLayout);
  }
  if (clearOutput) {
    clearToolOutput();
    updateInputActionButtons();
    updateToolOptionSuggestions();
  }
}

function loadReadMappingReadsExampleIfSafe(section, readLayout) {
  const singleInput = section.querySelector('[data-read-mapping-input="reads-single"]');
  const r1Input = section.querySelector('[data-read-mapping-input="reads-r1"]');
  const r2Input = section.querySelector('[data-read-mapping-input="reads-r2"]');
  if (!singleInput || !r1Input || !r2Input) {
    return;
  }
  const examples = {
    single: section.dataset.singleReadsExample ?? "",
    r1: READ_MAPPING_PAIRED_READ_EXAMPLES.r1,
    r2: READ_MAPPING_PAIRED_READ_EXAMPLES.r2
  };
  const knownExamples = Object.values(examples);
  if (![singleInput, r1Input, r2Input].every((input) => canReplaceExampleInput(input.value, knownExamples))) {
    return;
  }
  if (readLayout === "paired") {
    r1Input.value = formatExampleInputForDisplay(examples.r1);
    r2Input.value = formatExampleInputForDisplay(examples.r2);
  } else {
    singleInput.value = formatExampleInputForDisplay(examples.single);
  }
}

function setReadMappingCoverageReferenceMode(mode, { clearOutput = true } = {}) {
  const section = elements.splitInputPanel.querySelector("[data-read-mapping-reference-section]");
  if (!section) return;
  const referenceMode = READ_MAPPING_REFERENCE_MODES[mode] ? mode : "sequence";
  section.dataset.referenceSource = referenceMode;
  updateTabbedInputWorkflowTabs(section, referenceMode, {
    datasetKey: "referenceSource",
    tabSelector: ".file-source-tab"
  });
  section.querySelectorAll("input[name='readMappingReferenceSource']").forEach((input) => {
    input.checked = input.value === referenceMode;
  });
  section.querySelectorAll("[data-read-mapping-reference-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.readMappingReferencePanel !== referenceMode;
  });
  if (clearOutput) {
    loadReadMappingReferenceModeExampleIfSafe(section, referenceMode);
  }
  if (clearOutput) {
    clearToolOutput();
    updateInputActionButtons();
    updateToolOptionSuggestions();
  }
}

function loadReadMappingReferenceModeExampleIfSafe(section, referenceMode) {
  const sequenceExample = section.dataset.sequenceExample ?? "";
  const examples = makeReadMappingReferenceModeExamples(sequenceExample);
  const nextExample = examples[referenceMode];
  if (!nextExample) {
    return;
  }
  const allReferenceInputs = Array.from(section.querySelectorAll("[data-read-mapping-input]"));
  const knownReferenceExamples = Object.values(examples).flatMap((item) => [
    item.annotation ?? "",
    item.fasta ?? ""
  ]);
  if (!allReferenceInputs.every((input) => canReplaceExampleInput(input.value, knownReferenceExamples))) {
    return;
  }
  if (referenceMode === "sequence") {
    const sequenceInput = section.querySelector('[data-read-mapping-input="reference"]');
    if (sequenceInput) {
      sequenceInput.value = formatExampleInputForDisplay(nextExample.annotation);
    }
    return;
  }
  if (referenceMode === "flatfile") {
    const flatfileInput = section.querySelector('[data-read-mapping-input="reference-flatfile"]');
    if (flatfileInput) {
      flatfileInput.value = formatExampleInputForDisplay(nextExample.annotation);
    }
    return;
  }
  const modePrefix = referenceMode.replace("-fasta", "");
  const annotationInput = section.querySelector(`[data-read-mapping-input="reference-${modePrefix}-annotation"]`);
  const fastaInput = section.querySelector(`[data-read-mapping-input="reference-${modePrefix}-fasta"]`);
  if (annotationInput && fastaInput) {
    annotationInput.value = formatExampleInputForDisplay(nextExample.annotation);
    fastaInput.value = formatExampleInputForDisplay(nextExample.fasta);
  }
}

function splitInputExampleParts(tool) {
  const splitInput = tool?.metadata?.splitInput;
  if (!splitInput) {
    return [];
  }
  const separator = splitInput.separator ?? "---";
  const pattern = new RegExp(`\\n${separator.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\n`);
  return String(tool.example ?? "").split(pattern);
}

const BIOLOGICAL_RECORD_SOURCE_MODES = {
  flatfile: {
    inputFormat: "auto",
    tabText: "Annotated records",
    annotationLabel: "Annotated flatfile records",
    annotationDropLabel: "Drop GenBank, DDBJ, EMBL, GenPept, or UniProt records here",
    annotationPlaceholder:
      "Paste GenBank, DDBJ, EMBL, GenPept, or UniProt records here. These flatfile formats carry sequence and annotation together.",
    showFasta: false
  },
  gff3Fasta: {
    inputFormat: "gff3-fasta",
    tabText: "GFF3 + FASTA",
    annotationLabel: "GFF3 annotation rows",
    annotationDropLabel: "Drop GFF3 annotation rows here",
    annotationPlaceholder: "Paste GFF3 annotation rows here. Put the matching reference sequence in the FASTA pane below.",
    showFasta: true
  },
  gtfFasta: {
    inputFormat: "gtf-fasta",
    tabText: "GTF + FASTA",
    annotationLabel: "GTF annotation rows",
    annotationDropLabel: "Drop GTF annotation rows here",
    annotationPlaceholder: "Paste GTF annotation rows here. Put the matching reference sequence in the FASTA pane below.",
    showFasta: true
  },
  bedFasta: {
    inputFormat: "bed-fasta",
    tabText: "BED + FASTA",
    annotationLabel: "BED interval rows",
    annotationDropLabel: "Drop BED interval rows here",
    annotationPlaceholder:
      "Paste BED interval rows here. BED coordinates are interpreted as 0-based half-open; put the matching reference sequence in the FASTA pane below.",
    showFasta: true
  }
};

const ANNOTATED_DNA_RECORD_SOURCE_MODES = {
  flatfile: {
    ...BIOLOGICAL_RECORD_SOURCE_MODES.flatfile,
    annotationDropLabel: "Drop GenBank, DDBJ, or EMBL nucleotide records here",
    annotationPlaceholder:
      "Paste GenBank, DDBJ, or EMBL nucleotide records here. These flatfile formats carry sequence and annotation together."
  },
  gff3Fasta: BIOLOGICAL_RECORD_SOURCE_MODES.gff3Fasta,
  gtfFasta: BIOLOGICAL_RECORD_SOURCE_MODES.gtfFasta,
  bedFasta: BIOLOGICAL_RECORD_SOURCE_MODES.bedFasta
};

const DNA_SEQUENCE_VIEWER_SOURCE_MODES = {
  sequence: {
    inputFormat: "sequence",
    tabText: "Plain sequence or FASTA",
    annotationLabel: "DNA/RNA sequence",
    annotationDropLabel: "Drop one plain-text DNA/RNA sequence or FASTA records here",
    annotationPlaceholder: "Paste one plain-text DNA/RNA sequence or FASTA records here.",
    showFasta: false
  },
  flatfile: ANNOTATED_DNA_RECORD_SOURCE_MODES.flatfile,
  gff3Fasta: BIOLOGICAL_RECORD_SOURCE_MODES.gff3Fasta,
  gtfFasta: BIOLOGICAL_RECORD_SOURCE_MODES.gtfFasta,
  bedFasta: BIOLOGICAL_RECORD_SOURCE_MODES.bedFasta
};

const PSEUDOMOLECULE_SOURCE_MODES = {
  ...DNA_SEQUENCE_VIEWER_SOURCE_MODES,
  sequence: {
    ...DNA_SEQUENCE_VIEWER_SOURCE_MODES.sequence,
    tabText: "Sequence / FASTA"
  }
};

const PCR_TEMPLATE_SOURCE_MODES = {
  sequence: {
    tabText: "Sequence / FASTA",
    annotationLabel: "DNA sequence / FASTA",
    annotationDropLabel: "Drop one plain-text template DNA sequence or FASTA records here",
    annotationPlaceholder: "Paste one plain-text template DNA sequence or FASTA records here.",
    annotationAccept: ".fa,.fasta,.fna,.ffn,.fa.gz,.fasta.gz,.fna.gz,.ffn.gz,.gz,.txt,.seq",
    showFasta: false
  },
  flatfile: {
    tabText: "Annotated records",
    annotationLabel: "Annotated records",
    annotationDropLabel: "Drop GenBank, DDBJ, or EMBL nucleotide records here",
    annotationPlaceholder:
      "Paste GenBank, DDBJ, or EMBL nucleotide records here. Each record supplies a PCR template.",
    annotationAccept: ".gb,.gbk,.genbank,.embl,.ddbj,.gz,.txt,.seq",
    showFasta: false
  },
  gff3Fasta: {
    tabText: "GFF3 + FASTA",
    annotationLabel: "GFF3 annotation rows",
    annotationDropLabel: "Drop GFF3 annotation rows here",
    annotationPlaceholder: "Paste GFF3 annotation rows here.",
    annotationAccept: ".gff,.gff3,.txt",
    fastaLabel: "Template FASTA sequence",
    fastaDropLabel: "Drop matching template FASTA records here",
    fastaPlaceholder: "Paste the matching template FASTA sequence here.",
    showFasta: true
  },
  gtfFasta: {
    tabText: "GTF + FASTA",
    annotationLabel: "GTF annotation rows",
    annotationDropLabel: "Drop GTF annotation rows here",
    annotationPlaceholder: "Paste GTF annotation rows here.",
    annotationAccept: ".gtf,.txt",
    fastaLabel: "Template FASTA sequence",
    fastaDropLabel: "Drop matching template FASTA records here",
    fastaPlaceholder: "Paste the matching template FASTA sequence here.",
    showFasta: true
  },
  bedFasta: {
    tabText: "BED + FASTA",
    annotationLabel: "BED interval rows",
    annotationDropLabel: "Drop BED interval rows here",
    annotationPlaceholder: "Paste BED interval rows here.",
    annotationAccept: ".bed,.txt",
    fastaLabel: "Template FASTA sequence",
    fastaDropLabel: "Drop matching template FASTA records here",
    fastaPlaceholder: "Paste the matching template FASTA sequence here.",
    showFasta: true
  }
};

const BIOLOGICAL_RECORD_MODE_EXAMPLES = {
  sequence: {
    annotation: `>plain_viewer_sequence
ACGTACGTACGTACGTACGTACGTACGTACGT`,
    fasta: ""
  },
  gff3Fasta: {
    annotation: `##gff-version 3
plasmidA\tSMS3\tgene\t30\t8\t.\t+\t.\tID=gene1;Name=wrapGene
plasmidA\tSMS3\tCDS\t5\t18\t.\t-\t.\tID=cds1;Name=demoCds;product=demo protein`,
    fasta: `>plasmidA circular plasmid
ATGAAACCCGGGTTTAAACCCGGGTTTAAACCCGGGTTT`
  },
  gtfFasta: {
    annotation: `chrDemo\tSMS3\tgene\t1\t30\t.\t+\t.\tgene_id "gene1"; gene_name "demo_gene";
chrDemo\tSMS3\ttranscript\t1\t30\t.\t+\t.\tgene_id "gene1"; transcript_id "tx1"; gene_name "demo_gene";
chrDemo\tSMS3\texon\t1\t9\t.\t+\t.\tgene_id "gene1"; transcript_id "tx1";
chrDemo\tSMS3\texon\t19\t30\t.\t+\t.\tgene_id "gene1"; transcript_id "tx1";
chrDemo\tSMS3\tCDS\t4\t9\t.\t+\t0\tgene_id "gene1"; transcript_id "tx1"; product "demo peptide";
chrDemo\tSMS3\tCDS\t19\t27\t.\t+\t0\tgene_id "gene1"; transcript_id "tx1"; product "demo peptide";`,
    fasta: `>chrDemo demo contig
ATGAAACCCGGGTTTAAACCCGGGTTTAAA`
  },
  bedFasta: {
    annotation: `# simple BED intervals
chrDemo\t0\t9\tpromoter\t0\t+
chrDemo\t12\t24\trepeat_region\t0\t-`,
    fasta: `>chrDemo demo contig
ATGAAACCCGGGTTTAAACCCGGGTTT`
  }
};

const PCR_TEMPLATE_FASTA_EXAMPLE = `>pUC19_lac_mcs_region
TTGACCATGATTACGCCAAGCTTGCATGCCTGCAGGTCGACTCTAGAGGATCCCCGGGTACCGAGCTCGAATTC
GTAATCATGGTCATAGCTGTTTCCTGTGTGAAATTGTTATCCGCTCACAATTCCACACAACATACGAGCCGGAA
GCATAAAGTGTAAAGCCTGGGGTGCCTAATGAGTGAGCTAACTCACATTAATTGCGTTGCGCTCACTGCCCGCT
TTCCAGTCGGGAAACCTGTCGTGCCAGCTGCATTAATGAATCGGCCAACGCGCGGGGAGAGGCGGTTTGCGTAT
TGGGCGCTCTTCCGCTTCCTCGCTCACTGACTCGCTGCGCTCGGTCGTTCGGCTGCGGCGAGCGGTATCAGCTC`;

const PCR_TEMPLATE_FLATFILE_EXAMPLE = `LOCUS       PUC19PCR        319 bp    DNA     linear   SYN 01-JAN-2026
DEFINITION  Synthetic pUC19 PCR template.
ACCESSION   PUC19PCR
FEATURES             Location/Qualifiers
     source          1..319
                     /organism="synthetic construct"
     misc_feature    1..20
                     /label="lac_forward_20"
     misc_feature    300..319
                     /label="lac_reverse_20"
ORIGIN
        1 ttgaccatga ttacgccaag cttgcatgcc tgcaggtcga ctctagagga tccccgggta
       61 ccgagctcga attcgtaatc atggtcatag ctgtttcctg tgtgaaattg ttatccgctc
      121 acaattccac acaacatacg agccggaagc ataaagtgta aagcctgggg tgcctaatga
      181 gtgagctaac tcacattaat tgcgttgcgc tcactgcccg ctttccagtc gggaaacctg
      241 tcgtgccagc tgcattataa tcggccaacg cgcggggaga ggcggtttgc gtattgggcg
      301 ctcttccgct tcctcgctc
//`;

const PCR_TEMPLATE_MODE_EXAMPLES = {
  sequence: {
    annotation: PCR_TEMPLATE_FASTA_EXAMPLE,
    fasta: ""
  },
  flatfile: {
    annotation: PCR_TEMPLATE_FLATFILE_EXAMPLE,
    fasta: ""
  },
  gff3Fasta: {
    annotation: `##gff-version 3
pUC19_lac_mcs_region\tSMS3\tmisc_feature\t1\t20\t.\t+\t.\tID=lac_forward_site;Name=lac_forward_20
pUC19_lac_mcs_region\tSMS3\tmisc_feature\t300\t319\t.\t-\t.\tID=lac_reverse_site;Name=lac_reverse_20`,
    fasta: PCR_TEMPLATE_FASTA_EXAMPLE
  },
  gtfFasta: {
    annotation: `pUC19_lac_mcs_region\tSMS3\tmisc_feature\t1\t20\t.\t+\t.\tgene_id "lac_forward_site"; gene_name "lac_forward_20";
pUC19_lac_mcs_region\tSMS3\tmisc_feature\t300\t319\t.\t-\t.\tgene_id "lac_reverse_site"; gene_name "lac_reverse_20";`,
    fasta: PCR_TEMPLATE_FASTA_EXAMPLE
  },
  bedFasta: {
    annotation: `pUC19_lac_mcs_region\t0\t20\tlac_forward_20\t0\t+
pUC19_lac_mcs_region\t299\t319\tlac_reverse_20\t0\t-`,
    fasta: PCR_TEMPLATE_FASTA_EXAMPLE
  }
};

const GFF_GTF_FEATURE_EXTRACTOR_MODE_EXAMPLES = {
  gtf: {
    annotation: `chr_demo\tSMS3\tgene\t7\t132\t.\t+\t.\tgene_id "geneA"; gene_name "demo_gene_A";
chr_demo\tSMS3\ttranscript\t7\t132\t.\t+\t.\tgene_id "geneA"; transcript_id "txA"; gene_name "demo_transcript_A";
chr_demo\tSMS3\texon\t7\t60\t.\t+\t.\tgene_id "geneA"; transcript_id "txA";
chr_demo\tSMS3\texon\t90\t132\t.\t+\t.\tgene_id "geneA"; transcript_id "txA";
chr_demo\tSMS3\tCDS\t13\t60\t.\t+\t0\tgene_id "geneA"; transcript_id "txA"; product "demo_peptide_A";
chr_demo\tSMS3\tCDS\t90\t125\t.\t+\t0\tgene_id "geneA"; transcript_id "txA"; product "demo_peptide_A";
chr_demo\tSMS3\tgene\t145\t198\t.\t-\t.\tgene_id "geneB"; gene_name "demo_gene_B";
chr_demo\tSMS3\ttranscript\t145\t198\t.\t-\t.\tgene_id "geneB"; transcript_id "txB"; gene_name "demo_transcript_B";
chr_demo\tSMS3\texon\t145\t198\t.\t-\t.\tgene_id "geneB"; transcript_id "txB";
chr_demo\tSMS3\tCDS\t151\t195\t.\t-\t0\tgene_id "geneB"; transcript_id "txB"; product "demo_peptide_B";`,
    fasta: `>chr_demo
TTTTTTATGGCTGCTGCTGAACTGAAACCGTTTAAACCGGCTGATGCTGCTGCTTAATTTTTTT
GGGGGGGGGGATGACCGGTACCGCTGCTGATGAAGCTGCTGCTGCTGCTGCTGCTTAATTTTTT
CCCCCCATGAAAGGTGCTGATGCTGCTGCTGCTGCTGCTGCTTAAAGGATCCGGATCCGGATCC`
  }
};

function normalizeDisplayedInputValue(value) {
  return String(value ?? "").trim();
}

function exampleTextMatchesInput(value, example) {
  const normalizedValue = normalizeDisplayedInputValue(value);
  return normalizedValue === normalizeDisplayedInputValue(example) ||
    normalizedValue === normalizeDisplayedInputValue(formatExampleInputForDisplay(example ?? ""));
}

function canReplaceExampleInput(value, examples) {
  const normalizedValue = normalizeDisplayedInputValue(value);
  return !normalizedValue || examples.some((example) => exampleTextMatchesInput(normalizedValue, example));
}

function isGffGtfFeatureExtractorTool(tool = state.selectedTool) {
  return tool?.metadata?.id === GFF_GTF_FEATURE_EXTRACTOR_TOOL_ID;
}

function getGffGtfFeatureExtractorModeExamples(tool = state.selectedTool) {
  const [gff3Annotation = "", gff3Fasta = ""] = splitInputExampleParts(tool);
  const gff3 = { annotation: gff3Annotation, fasta: gff3Fasta };
  return {
    auto: gff3,
    gff3,
    ...GFF_GTF_FEATURE_EXTRACTOR_MODE_EXAMPLES
  };
}

function loadGffGtfFeatureExtractorModeExampleIfSafe() {
  if (!isGffGtfFeatureExtractorTool()) {
    return;
  }
  const inputFormat = getToolOptionValue("inputFormat", "auto");
  const examples = getGffGtfFeatureExtractorModeExamples();
  const nextExample = examples[inputFormat];
  if (!nextExample) {
    return;
  }
  const textareas = Array.from(elements.splitInputPanel.querySelectorAll(".split-input-textarea"));
  const annotationInput = textareas.find((textarea) => textarea.dataset.splitInputIndex === "0");
  const fastaInput = textareas.find((textarea) => textarea.dataset.splitInputIndex === "1");
  if (!annotationInput || !fastaInput) {
    return;
  }
  const knownAnnotationExamples = Object.values(examples).map((item) => item.annotation ?? "");
  const knownFastaExamples = Object.values(examples).map((item) => item.fasta ?? "");
  const canReplaceAnnotation = canReplaceExampleInput(annotationInput.value, knownAnnotationExamples);
  const canReplaceFasta = canReplaceExampleInput(fastaInput.value, knownFastaExamples);
  if (!canReplaceAnnotation || !canReplaceFasta) {
    return;
  }
  annotationInput.value = formatExampleInputForDisplay(nextExample.annotation);
  fastaInput.value = formatExampleInputForDisplay(nextExample.fasta);
  updateInputActionButtons();
  updateToolOptionSuggestions();
}

function isSequenceExtractorTool(tool = state.selectedTool) {
  return tool?.metadata?.id === SEQUENCE_EXTRACTOR_TOOL_ID;
}

function loadSequenceExtractorModeExampleIfSafe({ force = false } = {}) {
  if (!isSequenceExtractorTool()) return;
  const sourceMode = document.querySelector("#biologicalRecordInputPanel")?.dataset.sourceMode ?? "flatfile";
  const inputFormat = {
    sequence: "sequence",
    flatfile: "genbank",
    gff3Fasta: "gff3-fasta",
    gtfFasta: "gtf-fasta",
    bedFasta: "bed-fasta"
  }[sourceMode] ?? "genbank";
  const nextExample = sequenceExtractorExamples[inputFormat];
  if (!nextExample) return;
  const textareas = Array.from(elements.splitInputPanel.querySelectorAll(".split-input-textarea"));
  const annotationInput = textareas.find((textarea) => textarea.dataset.splitInputIndex === "0");
  const fastaInput = textareas.find((textarea) => textarea.dataset.splitInputIndex === "1");
  const primerInput = textareas.find((textarea) => textarea.dataset.splitInputIndex === "2");
  if (!annotationInput || !fastaInput || !primerInput) return;

  const examples = Object.values(sequenceExtractorExamples);
  const matchesKnownExample = (value, knownExamples) => {
    const normalized = normalizeDisplayedInputValue(value);
    return !normalized || knownExamples.some((example) =>
      normalized === normalizeDisplayedInputValue(example) ||
      normalized === normalizeDisplayedInputValue(formatExampleInputForDisplay(example))
    );
  };
  const safeToReplace = [
    [annotationInput, examples.map((item) => item.annotation)],
    [fastaInput, examples.map((item) => item.fasta)],
    [primerInput, examples.map((item) => item.primers)]
  ].every(([textarea, knownExamples]) => matchesKnownExample(textarea.value, knownExamples));
  if (!force && !safeToReplace) return;

  annotationInput.value = formatExampleInputForDisplay(nextExample.annotation);
  fastaInput.value = formatExampleInputForDisplay(nextExample.fasta);
  primerInput.value = formatExampleInputForDisplay(nextExample.primers);
  updateInputActionButtons();
  updateToolOptionSuggestions();
}

function sequenceFromFastaText(fastaText) {
  return String(fastaText ?? "")
    .split(/\r?\n/u)
    .filter((line) => !line.startsWith(">"))
    .join("")
    .replace(/[^A-Za-z]/gu, "")
    .toUpperCase();
}

function referenceNameFromFastaText(fastaText, fallback = "reference") {
  const header = String(fastaText ?? "").split(/\r?\n/u).find((line) => line.startsWith(">")) ?? "";
  return header.replace(/^>/u, "").trim().split(/\s+/u)[0] || fallback;
}

function formatGenBankOrigin(sequence) {
  const normalized = String(sequence ?? "").toLowerCase();
  const rows = [];
  for (let index = 0; index < normalized.length; index += 60) {
    const chunk = normalized.slice(index, index + 60);
    const grouped = chunk.match(/.{1,10}/gu)?.join(" ") ?? chunk;
    rows.push(`${String(index + 1).padStart(9, " ")} ${grouped}`);
  }
  return rows.join("\n");
}

function makeFlatfileReferenceExample(fastaText, {
  locus = referenceNameFromFastaText(fastaText),
  definition = "Synthetic SMS3 reference example.",
  topology = "linear"
} = {}) {
  const sequence = sequenceFromFastaText(fastaText);
  return `LOCUS       ${locus.slice(0, 16).padEnd(16, " ")} ${String(sequence.length).padStart(11, " ")} bp    DNA     ${topology.padEnd(8, " ")} SYN 01-JAN-2026
DEFINITION  ${definition}
ACCESSION   ${locus}
FEATURES             Location/Qualifiers
     source          1..${sequence.length}
                     /organism="synthetic construct"
ORIGIN
${formatGenBankOrigin(sequence)}
//`;
}

function makeAlignmentViewerReferenceModeExamples() {
  const name = referenceNameFromFastaText(alignmentViewerReferenceExample, "NC_001422.1");
  const firstFastaRecord = alignmentViewerReferenceExample.split(/\n(?=>)/u)[0];
  return {
    loaded: {
      annotation: alignmentViewerReferenceExample,
      fasta: ""
    },
    flatfile: {
      annotation: makeFlatfileReferenceExample(firstFastaRecord, {
        locus: name,
        definition: "PhiX174 reference for the SMS3 mapped read alignment viewer example."
      }),
      fasta: ""
    },
    "gff3-fasta": {
      annotation: `##gff-version 3
${name}\tSMS3\tregion\t3920\t4130\t.\t+\t.\tID=alignment_region;Name=mapped read alignment viewer example region`,
      fasta: alignmentViewerReferenceExample
    },
    "gtf-fasta": {
      annotation: `${name}\tSMS3\tregion\t3920\t4130\t.\t+\t.\tgene_id "alignment_region"; gene_name "mapped read alignment viewer example region";`,
      fasta: alignmentViewerReferenceExample
    },
    "bed-fasta": {
      annotation: `${name}\t3919\t4130\talignment_viewer_example_region\t0\t+`,
      fasta: alignmentViewerReferenceExample
    }
  };
}

function makeReadMappingReferenceModeExamples(referenceExample) {
  const fasta = String(referenceExample ?? "").trim();
  const name = referenceNameFromFastaText(fasta, "coverage_demo_reference");
  return {
    sequence: {
      annotation: fasta,
      fasta: ""
    },
    flatfile: {
      annotation: makeFlatfileReferenceExample(fasta, {
        locus: name,
        definition: "Reference for the SMS3 read mapping coverage example."
      }),
      fasta: ""
    },
    "gff3-fasta": {
      annotation: `##gff-version 3
${name}\tSMS3\tregion\t1\t120\t.\t+\t.\tID=left_amplicon;Name=left amplicon
${name}\tSMS3\tregion\t128\t238\t.\t+\t.\tID=center_peak;Name=center peak`,
      fasta
    },
    "gtf-fasta": {
      annotation: `${name}\tSMS3\tgene\t1\t120\t.\t+\t.\tgene_id "left_amplicon"; gene_name "left amplicon";
${name}\tSMS3\texon\t128\t238\t.\t+\t.\tgene_id "center_peak"; gene_name "center peak";`,
      fasta
    },
    "bed-fasta": {
      annotation: `${name}\t0\t120\tleft_amplicon\t0\t+
${name}\t127\t238\tcenter_peak\t0\t+`,
      fasta
    }
  };
}

const READ_MAPPING_PAIRED_READ_EXAMPLES = {
  r1: `@coverage_pair_1/1
GAGTGCCGGTATTGGACATC
+
IIIIIIIIIIIIIIIIIIII
@coverage_pair_2/1
CGCTACGAGAGCGTATGTAC
+
IIIIIIIIIIIIIIIIIIII`,
  r2: `@coverage_pair_1/2
ATAGTCTGTTCTCATTCGCT
+
IIIIIIIIIIIIIIIIIIII
@coverage_pair_2/2
CTACGGTTCATTAGGTGCAC
+
IIIIIIIIIIIIIIIIIIII`
};

function isBiologicalRecordFormatConverterTool(tool = state.selectedTool) {
  return tool?.metadata?.id === BIOLOGICAL_RECORD_FORMAT_CONVERTER_TOOL_ID;
}

function isAnnotatedDnaRecordExtractorTool(tool = state.selectedTool) {
  return tool?.metadata?.id === ANNOTATED_DNA_RECORD_EXTRACTOR_TOOL_ID;
}

function isPseudomoleculeBuilderTool(tool = state.selectedTool) {
  return tool?.metadata?.id === PSEUDOMOLECULE_BUILDER_TOOL_ID;
}

function isStandaloneDnaSequenceViewerTool(tool = state.selectedTool) {
  return tool?.metadata?.id === LINEAR_DNA_SEQUENCE_VIEWER_TOOL_ID ||
    tool?.metadata?.id === CIRCULAR_DNA_SEQUENCE_VIEWER_TOOL_ID;
}

function isGenomeFigureTool(tool = state.selectedTool) {
  return tool?.metadata?.id === GENOME_FIGURE_TOOL_ID ||
    tool?.metadata?.id === CIRCULAR_GENOME_FIGURE_TOOL_ID ||
    tool?.metadata?.id === LINEAR_GENOME_FIGURE_TOOL_ID;
}

function isSequenceEditorTool(tool = state.selectedTool) {
  return tool?.metadata?.id === SEQUENCE_EDITOR_TOOL_ID;
}

function isBiologicalRecordTabbedInputTool(tool = state.selectedTool) {
  return isBiologicalRecordFormatConverterTool(tool) ||
    isAnnotatedDnaRecordExtractorTool(tool) ||
    isPseudomoleculeBuilderTool(tool) ||
    isStandaloneDnaSequenceViewerTool(tool) ||
    isGenomeFigureTool(tool) ||
    isSequenceEditorTool(tool) ||
    isSequenceExtractorTool(tool);
}

function getBiologicalRecordSourceModes(tool = state.selectedTool) {
  if (isPseudomoleculeBuilderTool(tool)) {
    return PSEUDOMOLECULE_SOURCE_MODES;
  }
  if (isStandaloneDnaSequenceViewerTool(tool) || isGenomeFigureTool(tool) || isSequenceEditorTool(tool) || isSequenceExtractorTool(tool)) {
    return DNA_SEQUENCE_VIEWER_SOURCE_MODES;
  }
  return isAnnotatedDnaRecordExtractorTool(tool) ||
    isGenomeFigureTool(tool)
    ? ANNOTATED_DNA_RECORD_SOURCE_MODES
    : BIOLOGICAL_RECORD_SOURCE_MODES;
}

function biologicalRecordSourceModeFromInputFormat(inputFormat) {
  if (inputFormat === "sequence") {
    return "sequence";
  }
  if (inputFormat === "gff3-fasta") {
    return "gff3Fasta";
  }
  if (inputFormat === "gtf-fasta") {
    return "gtfFasta";
  }
  if (inputFormat === "bed-fasta") {
    return "bedFasta";
  }
  return "flatfile";
}

function renderBiologicalRecordTabbedInput(tool) {
  const splitInput = tool.metadata.splitInput;
  const exampleParts = splitInputExampleParts(tool);
  const sourceModes = getBiologicalRecordSourceModes(tool);
  elements.splitInputPanel.hidden = false;
  elements.splitInputPanel.textContent = "";

  const wrapper = document.createElement("section");
  wrapper.className = "bio-record-input";
  wrapper.id = "biologicalRecordInputPanel";
  wrapper.dataset.flatfileExample = exampleParts[0] ?? "";
  const inputFormatOption = flattenOptions(tool.metadata.options ?? [])
    .find((option) => option.id === "inputFormat");
  if (inputFormatOption?.tabOnly === true) {
    const inputFormatControl = document.createElement("input");
    inputFormatControl.type = "hidden";
    inputFormatControl.id = "inputFormat";
    inputFormatControl.name = "inputFormat";
    inputFormatControl.value = inputFormatOption.defaultValue ?? "auto";
    wrapper.append(inputFormatControl);
  }

  const sourceCard = document.createElement("section");
  sourceCard.className = "bio-record-source-card";
  if (splitInput.sourceLabel) {
    appendInputSourceHeading(sourceCard, splitInput.sourceLabel, "biologicalRecordSourceHeading");
    sourceCard.classList.add("named-input-source-card");
  }
  const tabs = createTabbedInputWorkflowTabs({
    document,
    modes: sourceModes,
    selectedMode: biologicalRecordSourceModeFromInputFormat(getToolOptionValue("inputFormat", "auto")),
    ariaLabel: "Biological record input type",
    className: "bio-record-source-tabs",
    tabClassName: "bio-record-source-tab",
    onSelect: (mode) => {
      setBiologicalRecordSourceMode(mode, { maybeLoadExample: true });
      clearToolOutput();
      updateToolOptionSuggestions();
    }
  });

  const pairedInputGrid = document.createElement("div");
  pairedInputGrid.className = "bio-record-paired-input-grid";
  pairedInputGrid.append(
    createBiologicalRecordInputSection({
      key: "annotation",
      panel: splitInput.panels?.[0],
      index: 0,
      headingLevel: splitInput.sourceLabel ? 5 : 4,
      value: exampleParts[0] ?? ""
    }),
    createBiologicalRecordInputSection({
      key: "fasta",
      panel: splitInput.panels?.[1],
      index: 1,
      headingLevel: splitInput.sourceLabel ? 5 : 4,
      value: exampleParts[1] ?? ""
    })
  );

  sourceCard.append(tabs, pairedInputGrid);
  wrapper.append(sourceCard);
  if (isSequenceExtractorTool(tool)) {
    const primerSection = createBiologicalRecordInputSection({
      key: "primers",
      panel: splitInput.panels?.[2],
      index: 2,
      value: exampleParts[2] ?? ""
    });
    primerSection.classList.add("bio-record-primer-card");
    wrapper.append(primerSection);
  }
  elements.splitInputPanel.append(wrapper);
  setBiologicalRecordSourceMode(biologicalRecordSourceModeFromInputFormat(getToolOptionValue("inputFormat", "auto")), {
    syncOption: false
  });
}

function createBiologicalRecordInputSection({ key, panel, index, value, headingLevel = 4 }) {
  const section = document.createElement("section");
  section.className = "split-input-section bio-record-input-section";
  section.dataset.bioRecordSection = key;
  const heading = document.createElement("div");
  heading.className = "split-input-heading";
  const title = document.createElement(`h${headingLevel}`);
  title.className = "input-pane-title";
  title.id = `bio-record-${key}-heading`;
  title.textContent = panel?.label ?? `Input ${index + 1}`;
  const fileLabel = document.createElement("label");
  fileLabel.className = "file-button";
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = panel?.accept ?? ".txt";
  if (key === "annotation" && EDITOR_TOOLS.includes(state.selectedTool?.metadata.id)) {
    fileInput.accept += ",.sms3.json,.json";
  }
  fileInput.setAttribute("aria-label", panel?.label ?? `Input ${index + 1}`);
  const fileText = document.createElement("span");
  fileText.textContent = "Choose file";
  fileLabel.append(fileInput, fileText);
  heading.append(title, fileLabel);

  const dropZone = document.createElement("div");
  dropZone.className = "drop-zone split-drop-zone";
  dropZone.textContent = panel?.dropLabel ?? `Drop ${title.textContent} here`;
  const textarea = document.createElement("textarea");
  textarea.className = "split-input-textarea";
  textarea.dataset.splitInputIndex = String(index);
  textarea.spellcheck = false;
  textarea.wrap = "off";
  textarea.value = formatExampleInputForDisplay(value);
  textarea.placeholder = panel?.placeholder ?? "";
  textarea.setAttribute("aria-labelledby", title.id);

  let inputRevision = 0;
  const loadFile = async (file) => {
    if (!file) return;
    const revision = ++inputRevision;
    const previousText = textarea.value;
    const isCurrent = () => revision === inputRevision && section.isConnected && textarea.value === previousText;
    const report = (message, kind) => {
      if (isCurrent()) addMessage(message, kind);
    };
    if (key === "annotation" && await tryOpenEditorDocumentFile(file, { isCurrent })) return;
    if (!isCurrent()) return;
    if (selectedToolLimitIsEnforced("standardFileUploadLimit") && file.size > STANDARD_BROWSER_FILE_BYTES) {
      addMessage(`${file.name}: file is larger than 25 MiB.`, "warning");
      return;
    }
    try {
      const text = await readToolInputFileText(file, selectedToolTextReadOptions(report));
      if (!isCurrent()) return;
      textarea.value = text;
    } catch (error) {
      const detail = error?.message ? ` ${error.message}` : "";
      report(`${file.name}: could not read this file as text.${detail}`, "warning");
      return;
    }
    clearToolOutput();
    updateInputActionButtons();
    updateToolOptionSuggestions();
    addMessage(`Loaded ${file.name} (${file.size.toLocaleString()} bytes).`);
  };
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    await loadFile(file);
    if (fileInput.files?.[0] === file) fileInput.value = "";
  });
  dropZone.addEventListener("dragover", (event) => {
    event.preventDefault();
    dropZone.classList.add("drag-over");
  });
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
  dropZone.addEventListener("drop", async (event) => {
    event.preventDefault();
    dropZone.classList.remove("drag-over");
    await loadFile(event.dataTransfer.files?.[0]);
  });
  textarea.addEventListener("input", () => {
    inputRevision++;
    updateInputActionButtons();
    updateToolOptionSuggestions();
  });
  section.append(heading, dropZone, textarea);
  if (key === "primers") textarea.before(createPrimerInputGuidance(textarea, {
    id: "sequenceExtractorPrimerHelp", help: panel?.description ?? "", countAttribute: "data-extractor-primer-count"
  }));
  return section;
}

function setBiologicalRecordSourceMode(mode, { syncOption = true, maybeLoadExample = false } = {}) {
  const panel = document.querySelector("#biologicalRecordInputPanel");
  if (!panel) {
    return;
  }
  const sourceModes = getBiologicalRecordSourceModes();
  const sourceMode = sourceModes[mode] ? mode : "flatfile";
  const config = sourceModes[sourceMode];
  const sourceModeChanged = panel.dataset.sourceMode !== sourceMode;
  panel.dataset.sourceMode = sourceMode;

  updateTabbedInputWorkflowTabs(panel, sourceMode, { tabSelector: ".bio-record-source-tab" });
  const annotationSection = panel.querySelector('[data-bio-record-section="annotation"]');
  const annotationTitle = annotationSection?.querySelector(".input-pane-title");
  const annotationInput = annotationSection?.querySelector(".split-input-textarea");
  const annotationDrop = annotationSection?.querySelector(".split-drop-zone");
  if (annotationTitle) {
    annotationTitle.textContent = config.annotationLabel;
  }
  if (annotationInput) {
    annotationInput.placeholder = config.annotationPlaceholder;
  }
  const annotationFileInput = annotationSection?.querySelector('input[type="file"]');
  if (annotationFileInput) {
    annotationFileInput.setAttribute("aria-label", config.annotationLabel);
  }
  if (annotationDrop) {
    annotationDrop.textContent = EDITOR_TOOLS.includes(state.selectedTool?.metadata.id)
      ? config.annotationDropLabel.replace(/ here$/, " or an SMS3 document here")
      : config.annotationDropLabel;
  }
  const fastaSection = panel.querySelector('[data-bio-record-section="fasta"]');
  if (fastaSection) {
    fastaSection.hidden = !config.showFasta;
  }
  if (maybeLoadExample && sourceModeChanged) {
    loadBiologicalRecordModeExampleIfSafe(panel, sourceMode);
  }
  if (syncOption) {
    const currentInputFormat = getToolOptionValue("inputFormat", "auto");
    if (sourceMode === "flatfile") {
      if (
        currentInputFormat === "sequence" ||
        currentInputFormat === "gff3-fasta" ||
        currentInputFormat === "gtf-fasta" ||
        currentInputFormat === "bed-fasta"
      ) {
        setToolOptionValue("inputFormat", "auto");
      }
    } else {
      setToolOptionValue("inputFormat", config.inputFormat);
    }
  }
}

function applyWorkspaceSequenceToToolInput(tool, sequence, inputText) {
  if (sequence && isPcrPrimerDesignTool(tool)) {
    setPcrTemplateSourceMode("sequence", { clearOutput: false });
    const input = elements.splitInputPanel.querySelector('[data-pcr-input="template-primary"]');
    if (!input) return false;
    input.value = inputText;
    updateInputActionButtons();
    updateToolOptionSuggestions();
    return true;
  }
  if (!tool || !sequence || !isBiologicalRecordTabbedInputTool(tool)) {
    return false;
  }
  const panel = document.querySelector("#biologicalRecordInputPanel");
  const sourceModes = getBiologicalRecordSourceModes(tool);
  if (!panel || !sourceModes.sequence) {
    return false;
  }
  setBiologicalRecordSourceMode("sequence", { syncOption: true, maybeLoadExample: false });
  const annotationInput = panel.querySelector('[data-bio-record-section="annotation"] .split-input-textarea');
  const fastaInput = panel.querySelector('[data-bio-record-section="fasta"] .split-input-textarea');
  if (!annotationInput) {
    return false;
  }
  annotationInput.value = inputText;
  if (fastaInput) {
    fastaInput.value = "";
  }
  updateInputActionButtons();
  updateToolOptionSuggestions();
  return true;
}

function syncToolOptionsForWorkspaceSequences(tool, sequences = []) {
  if (tool?.metadata?.id !== "phylogeny-builder" || sequences.length === 0) {
    return;
  }
  const alphabets = new Set(sequences.map((sequence) => sequence.alphabet));
  if (alphabets.size !== 1) {
    return;
  }
  const alphabet = [...alphabets][0];
  const current = getToolOptionValue("sequenceType", "dna-rna");
  if (alphabet === "protein") {
    setToolOptionValue("sequenceType", "protein");
  } else if (current === "protein") {
    setToolOptionValue("sequenceType", "dna-rna");
  }
}

function loadBiologicalRecordModeExampleIfSafe(panel, sourceMode) {
  const annotationInput = panel.querySelector('[data-bio-record-section="annotation"] .split-input-textarea');
  const fastaInput = panel.querySelector('[data-bio-record-section="fasta"] .split-input-textarea');
  if (!annotationInput || !fastaInput) {
    return;
  }
  const examples = isSequenceExtractorTool()
    ? {
        sequence: sequenceExtractorExamples.sequence,
        flatfile: sequenceExtractorExamples.genbank,
        gff3Fasta: sequenceExtractorExamples["gff3-fasta"],
        gtfFasta: sequenceExtractorExamples["gtf-fasta"],
        bedFasta: sequenceExtractorExamples["bed-fasta"]
      }
    : {
    flatfile: {
      annotation: panel.dataset.flatfileExample ?? "",
      fasta: ""
    },
    ...BIOLOGICAL_RECORD_MODE_EXAMPLES
  };
  const nextExample = examples[sourceMode];
  if (!nextExample) {
    return;
  }
  const knownAnnotationExamples = Object.values(examples).map((item) => item.annotation ?? "");
  const knownFastaExamples = Object.values(examples).map((item) => item.fasta ?? "");
  const canReplaceAnnotation = canReplaceExampleInput(annotationInput.value, knownAnnotationExamples);
  const canReplaceFasta = canReplaceExampleInput(fastaInput.value, knownFastaExamples);
  if (!canReplaceAnnotation || !canReplaceFasta) {
    return;
  }
  annotationInput.value = formatExampleInputForDisplay(nextExample.annotation);
  fastaInput.value = formatExampleInputForDisplay(nextExample.fasta);
  const primerInput = panel.querySelector('[data-bio-record-section="primers"] .split-input-textarea');
  if (primerInput && nextExample.primers && canReplaceExampleInput(
    primerInput.value,
    Object.values(sequenceExtractorExamples).map((item) => item.primers ?? "")
  )) {
    primerInput.value = formatExampleInputForDisplay(nextExample.primers);
  }
}

function appendInputSourceHeading(container, label, id) {
  const heading = document.createElement("h4");
  heading.className = "input-source-heading";
  heading.id = id;
  heading.textContent = label;
  container.setAttribute("aria-labelledby", id);
  container.append(heading);
}

function createPcrTextPane({
  key,
  label,
  accept = ".txt,.fa,.fasta,.fna,.ffn,.gb,.gbk,.genbank,.embl,.ddbj,.gz,.seq",
  dropLabel,
  placeholder = "",
  value = "",
  splitInputIndex = null,
  inputRole = "",
  headingLevel = 5
}) {
  const section = document.createElement("section");
  section.className = "split-input-section";
  section.dataset.pcrTemplatePane = key;
  const heading = document.createElement("div");
  heading.className = "split-input-heading";
  const title = document.createElement(`h${headingLevel}`);
  title.className = "input-pane-title";
  title.id = `pcr-${key}-heading`;
  title.textContent = label;
  const { fileLabel, fileInput } = createTextFilePicker({ fieldLabel: label, accept });
  heading.append(title, fileLabel);

  const dropZone = document.createElement("div");
  dropZone.className = "drop-zone split-drop-zone";
  dropZone.textContent = dropLabel ?? `Drop ${label} here`;
  const textarea = document.createElement("textarea");
  textarea.className = "split-input-textarea";
  textarea.spellcheck = false;
  textarea.wrap = "off";
  textarea.value = formatExampleInputForDisplay(value);
  textarea.placeholder = placeholder;
  textarea.setAttribute("aria-labelledby", title.id);
  if (splitInputIndex !== null) {
    textarea.dataset.splitInputIndex = String(splitInputIndex);
  }
  if (inputRole) {
    textarea.dataset.pcrInput = inputRole;
  }

  const loadFile = async (file) => {
    if (!file) {
      return;
    }
    if (selectedToolLimitIsEnforced("standardFileUploadLimit") && file.size > STANDARD_BROWSER_FILE_BYTES) {
      addMessage(`${file.name}: file is larger than 25 MiB.`, "warning");
      return;
    }
    textarea.value = await readToolInputFileText(file, selectedToolTextReadOptions());
    clearToolOutput();
    updateInputActionButtons();
    updateToolOptionSuggestions();
    addMessage(`Loaded ${file.name} (${file.size.toLocaleString()} bytes).`);
  };
  fileInput.addEventListener("change", async () => {
    await loadFile(fileInput.files?.[0]);
    fileInput.value = "";
  });
  dropZone.addEventListener("dragover", (event) => {
    event.preventDefault();
    dropZone.classList.add("drag-over");
  });
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
  dropZone.addEventListener("drop", async (event) => {
    event.preventDefault();
    dropZone.classList.remove("drag-over");
    await loadFile(event.dataTransfer.files?.[0]);
  });
  textarea.addEventListener("input", () => {
    updateInputActionButtons();
    updateToolOptionSuggestions();
  });

  section.append(heading, dropZone, textarea);
  return section;
}

function createInSilicoPcrPrimerSection(panel, index, value) {
  const section = createPcrTextPane({
    key: "primers",
    label: panel?.label ?? "Primer sequences",
    accept: panel?.accept ?? ".fa,.fasta,.fa.gz,.fasta.gz,.gz,.txt,.seq",
    dropLabel: panel?.dropLabel ?? "Drop primer FASTA or text file here",
    value,
    splitInputIndex: index,
    inputRole: "primers",
    headingLevel: 4
  });
  section.dataset.pcrInputSection = "primers";
  const textarea = section.querySelector("textarea");
  textarea.before(createPrimerInputGuidance(textarea, {
    id: "pcrPrimerInputHelp", help: panel?.description ?? "", countAttribute: "data-pcr-primer-count"
  }));
  return section;
}

function renderPcrInput(tool) {
  const splitInput = tool?.metadata?.splitInput;
  const panels = splitInput?.panels ?? [];
  const exampleParts = splitInputExampleParts(tool);
  const primerIndex = panels.findIndex((panel) => panel.id === "primers");
  const templateIndex = panels.findIndex((panel) => panel.id === "template");
  const resolvedPrimerIndex = primerIndex >= 0 ? primerIndex : 1;
  const resolvedTemplateIndex = templateIndex >= 0 ? templateIndex : 0;
  const primerPanel = panels[resolvedPrimerIndex] ?? { id: "primers", label: "Primer sequences" };
  const templatePanel = panels[resolvedTemplateIndex] ?? { id: "template", label: "Template sequences" };

  elements.splitInputPanel.hidden = false;
  elements.splitInputPanel.textContent = "";
  elements.splitInputPanel.append(
    ...(isInSilicoPcrTool(tool) ? [createInSilicoPcrPrimerSection(primerPanel, resolvedPrimerIndex, exampleParts[resolvedPrimerIndex] ?? "")] : []),
    createPcrTemplateSection(templatePanel, resolvedTemplateIndex, exampleParts[resolvedTemplateIndex] ?? "")
  );
  setPcrTemplateSourceMode("sequence", { clearOutput: false });
}

function createPcrTemplateSection(panel, index, value) {
  const wrapper = document.createElement("section");
  wrapper.className = "bio-record-input pcr-template-input-section";
  wrapper.id = "pcrTemplateInputPanel";
  wrapper.dataset.sourceMode = "sequence";
  wrapper.dataset.pcrInputSection = "template";
  wrapper.dataset.sequenceExample = value ?? "";
  appendInputSourceHeading(wrapper, panel.label, "pcrTemplateSourceHeading");

  const tabs = createTabbedInputWorkflowTabs({
    document,
    modes: PCR_TEMPLATE_SOURCE_MODES,
    selectedMode: "sequence",
    ariaLabel: "Template input type",
    className: "bio-record-source-tabs pcr-template-source-tabs",
    tabClassName: "bio-record-source-tab",
    onSelect: (mode) => setPcrTemplateSourceMode(mode, { maybeLoadExample: true })
  });

  const sourceCard = document.createElement("section");
  sourceCard.className = "bio-record-source-card";
  const annotationPane = createPcrTextPane({
    key: "annotation",
    label: PCR_TEMPLATE_SOURCE_MODES.sequence.annotationLabel,
    accept: panel?.accept ?? PCR_TEMPLATE_SOURCE_MODES.sequence.annotationAccept,
    dropLabel: panel?.dropLabel ?? PCR_TEMPLATE_SOURCE_MODES.sequence.annotationDropLabel,
    placeholder: PCR_TEMPLATE_SOURCE_MODES.sequence.annotationPlaceholder,
    value,
    splitInputIndex: index,
    inputRole: "template-primary"
  });
  const fastaPane = createPcrTextPane({
    key: "fasta",
    label: "Template FASTA sequence",
    accept: ".fa,.fasta,.fna,.ffn,.fa.gz,.fasta.gz,.fna.gz,.ffn.gz,.gz,.txt,.seq",
    dropLabel: "Drop matching template FASTA records here",
    placeholder: "Paste the matching template FASTA sequence here.",
    value: "",
    splitInputIndex: index,
    inputRole: "template-fasta"
  });
  fastaPane.hidden = true;
  sourceCard.append(annotationPane, fastaPane);
  wrapper.append(tabs, sourceCard);
  return wrapper;
}

function setPcrTemplateSourceMode(mode, { clearOutput = true, maybeLoadExample = false } = {}) {
  const panel = document.querySelector("#pcrTemplateInputPanel");
  if (!panel) {
    return;
  }
  const sourceMode = PCR_TEMPLATE_SOURCE_MODES[mode] ? mode : "sequence";
  const config = PCR_TEMPLATE_SOURCE_MODES[sourceMode];
  panel.dataset.sourceMode = sourceMode;
  updateTabbedInputWorkflowTabs(panel, sourceMode, { tabSelector: ".bio-record-source-tab" });

  const annotationPane = panel.querySelector('[data-pcr-template-pane="annotation"]');
  const annotationTitle = annotationPane?.querySelector(".input-pane-title");
  const annotationDrop = annotationPane?.querySelector(".split-drop-zone");
  const annotationInput = annotationPane?.querySelector(".split-input-textarea");
  const annotationFileInput = annotationPane?.querySelector('input[type="file"]');
  if (annotationTitle) {
    annotationTitle.textContent = config.annotationLabel;
  }
  if (annotationDrop) {
    annotationDrop.textContent = config.annotationDropLabel;
  }
  if (annotationInput) {
    annotationInput.placeholder = config.annotationPlaceholder;
  }
  if (annotationFileInput) {
    annotationFileInput.accept = config.annotationAccept ?? ".txt";
    setTextFilePickerFieldLabel(annotationFileInput, config.annotationLabel);
  }

  const fastaPane = panel.querySelector('[data-pcr-template-pane="fasta"]');
  const fastaTitle = fastaPane?.querySelector(".input-pane-title");
  const fastaDrop = fastaPane?.querySelector(".split-drop-zone");
  const fastaInput = fastaPane?.querySelector(".split-input-textarea");
  const fastaFileInput = fastaPane?.querySelector('input[type="file"]');
  if (fastaPane) {
    fastaPane.hidden = !config.showFasta;
  }
  if (fastaTitle) {
    fastaTitle.textContent = config.fastaLabel ?? "Template FASTA sequence";
  }
  if (fastaDrop) {
    fastaDrop.textContent = config.fastaDropLabel ?? "Drop matching template FASTA records here";
  }
  if (fastaInput) {
    fastaInput.placeholder = config.fastaPlaceholder ?? "";
  }
  if (fastaFileInput) {
    setTextFilePickerFieldLabel(fastaFileInput, config.fastaLabel ?? "Template FASTA sequence");
  }
  if (maybeLoadExample) {
    loadPcrTemplateModeExampleIfSafe(panel, sourceMode);
  }
  if (clearOutput) {
    clearToolOutput();
    updateInputActionButtons();
    updateToolOptionSuggestions();
  }
}

function makePrimerDesignTemplateExamples(sequenceExample) {
  const fasta = sequenceExample.split(/\n(?=>)/u)[0];
  const name = referenceNameFromFastaText(fasta);
  const flatfile = makeFlatfileReferenceExample(fasta, { definition: "PCR design example with illustrative target annotations." })
    .replace("\nORIGIN", '\n     misc_feature    100..240\n                     /label="example_target"\n     misc_feature    complement(260..319)\n                     /label="reverse_feature"\nORIGIN');
  return {
    flatfile: { annotation: flatfile, fasta: "" },
    gff3Fasta: {
      annotation: `##gff-version 3\n${name}\tSMS3\tmisc_feature\t100\t240\t.\t+\t.\tID=example_target;Name=example_target\n${name}\tSMS3\tmisc_feature\t260\t319\t.\t-\t.\tID=reverse_feature;Name=reverse_feature`,
      fasta
    },
    gtfFasta: {
      annotation: `${name}\tSMS3\tmisc_feature\t100\t240\t.\t+\t.\tgene_id "example_target"; gene_name "example_target";\n${name}\tSMS3\tmisc_feature\t260\t319\t.\t-\t.\tgene_id "reverse_feature"; gene_name "reverse_feature";`,
      fasta
    },
    bedFasta: {
      annotation: `${name}\t99\t240\texample_target\t0\t+\n${name}\t259\t319\treverse_feature\t0\t-`,
      fasta
    }
  };
}

function loadPcrTemplateModeExampleIfSafe(panel, sourceMode) {
  const annotationInput = panel.querySelector('[data-pcr-input="template-primary"]');
  const fastaInput = panel.querySelector('[data-pcr-input="template-fasta"]');
  if (!annotationInput || !fastaInput) {
    return;
  }
  const sequenceExample = panel.dataset.sequenceExample ?? PCR_TEMPLATE_FASTA_EXAMPLE;
  const examples = {
    ...(isPcrPrimerDesignTool() ? makePrimerDesignTemplateExamples(sequenceExample) : PCR_TEMPLATE_MODE_EXAMPLES),
    sequence: {
      annotation: sequenceExample,
      fasta: ""
    }
  };
  const nextExample = examples[sourceMode];
  if (!nextExample) {
    return;
  }
  const knownPrimaryExamples = Object.values(examples).flatMap((item) => [
    item.annotation ?? "",
    item.fasta ?? ""
  ]);
  const knownFastaExamples = Object.values(examples).map((item) => item.fasta ?? "");
  const canReplacePrimary = canReplaceExampleInput(annotationInput.value, knownPrimaryExamples);
  const canReplaceFasta = canReplaceExampleInput(fastaInput.value, knownFastaExamples);
  if (!canReplacePrimary || !canReplaceFasta) {
    return;
  }
  annotationInput.value = formatExampleInputForDisplay(nextExample.annotation);
  fastaInput.value = formatExampleInputForDisplay(nextExample.fasta);
}

function getPcrTemplateInputText() {
  const remote = identifierInput.slotText(isInSilicoPcrTool() ? 'template' : 'input');
  if (remote !== null) return remote;
  const panel = document.querySelector("#pcrTemplateInputPanel");
  const mode = panel?.dataset.sourceMode ?? "sequence";
  const annotation = panel?.querySelector('[data-pcr-input="template-primary"]')?.value ?? "";
  if (!PCR_TEMPLATE_SOURCE_MODES[mode]?.showFasta) return annotation;
  const fasta = panel?.querySelector('[data-pcr-input="template-fasta"]')?.value ?? "";
  const prefix = mode === "gff3Fasta" && !/^##gff-version\s+3/m.test(annotation) ? "##gff-version 3\n" : "";
  return fasta.trim() ? `${prefix}${annotation}\n##FASTA\n${fasta}` : `${prefix}${annotation}`;
}

function getInSilicoPcrInputText() {
  const separator = state.selectedTool?.metadata?.splitInput?.separator ?? "---";
  const primers = elements.splitInputPanel.querySelector('[data-pcr-input="primers"]')?.value ?? "";
  return [getPcrTemplateInputText(), primers].join(`\n${separator}\n`);
}

function updateBiologicalRecordFormatConverterInputUi() {
  if (!isBiologicalRecordTabbedInputTool()) {
    return;
  }
  if (isSequenceExtractorTool()) {
    return;
  }
  setBiologicalRecordSourceMode(biologicalRecordSourceModeFromInputFormat(getToolOptionValue("inputFormat", "auto")), {
    syncOption: false,
    maybeLoadExample: true
  });
}

function getBiologicalRecordFormatConverterInputText() {
  const panel = document.querySelector("#biologicalRecordInputPanel");
  if (!panel) {
    return "";
  }
  const sourceMode = panel.dataset.sourceMode ?? "flatfile";
  const annotation = panel.querySelector('[data-bio-record-section="annotation"] .split-input-textarea')?.value ?? "";
  const sourceModes = getBiologicalRecordSourceModes();
  const fasta = sourceMode === "flatfile" || sourceModes[sourceMode]?.showFasta === false
    ? ""
    : (panel.querySelector('[data-bio-record-section="fasta"] .split-input-textarea')?.value ?? "");
  const separator = state.selectedTool?.metadata?.splitInput?.separator ?? "##FASTA";
  if (isSequenceExtractorTool()) {
    const primers = panel.querySelector('[data-bio-record-section="primers"] .split-input-textarea')?.value ?? "";
    return [annotation, fasta, primers].join(`\n${separator}\n`);
  }
  if (!fasta) {
    return annotation;
  }
  return [annotation, fasta].join(`\n${separator}\n`);
}

function isPcrPrimerDesignTool(tool = state.selectedTool) {
  return tool?.metadata?.id === PCR_PRIMER_DESIGN_TOOL_ID;
}

function isInSilicoPcrTool(tool = state.selectedTool) {
  return tool?.metadata?.id === IN_SILICO_PCR_TOOL_ID;
}

function isSamBamSummaryRegionViewerTool(tool = state.selectedTool) {
  return tool?.metadata?.id === SAM_BAM_SUMMARY_REGION_VIEWER_TOOL_ID;
}

function isVcfExtractorTool(tool = state.selectedTool) {
  return tool?.metadata?.id === VCF_EXTRACTOR_TOOL_ID;
}

function isVcfTabbedInputTool(tool = state.selectedTool) {
  return tool?.metadata?.id === VCF_EXTRACTOR_TOOL_ID
    || tool?.metadata?.id === VCF_FILTER_TOOL_ID;
}

function isAlignmentViewerTool(tool = state.selectedTool) {
  return tool?.metadata?.id === ALIGNMENT_VIEWER_TOOL_ID;
}

function isFastaRegionExtractorTool(tool = state.selectedTool) {
  return tool?.metadata?.id === FASTA_REGION_EXTRACTOR_TOOL_ID;
}

function isFastaSourceTabbedTool(tool = state.selectedTool) {
  if (!tool || isFastaRegionExtractorTool(tool)) {
    return false;
  }
  return flattenOptions(tool.metadata?.options ?? [])
    .some((option) => option.id === "sourceMode" && option.placement === "input");
}

function isReadMappingCoverageTool(tool = state.selectedTool) {
  return tool?.metadata?.id === READ_MAPPING_COVERAGE_TOOL_ID;
}

function isProteinStructureViewerTool(tool = state.selectedTool) {
  return tool?.metadata?.id === PROTEIN_STRUCTURE_VIEWER_TOOL_ID;
}

function isProteinConservationStructureViewerTool(tool = state.selectedTool) {
  return tool?.metadata?.id === PROTEIN_CONSERVATION_STRUCTURE_VIEWER_TOOL_ID;
}

function isSangerTraceViewerTool(tool = state.selectedTool) {
  return tool?.metadata?.splitInput?.customRenderer === "sanger-trace-workspace";
}

function isTabbedInputWorkflowTool(tool = state.selectedTool) {
  return [
    BIOLOGICAL_RECORD_FORMAT_CONVERTER_TOOL_ID,
    ANNOTATED_DNA_RECORD_EXTRACTOR_TOOL_ID,
    PSEUDOMOLECULE_BUILDER_TOOL_ID,
    LINEAR_DNA_SEQUENCE_VIEWER_TOOL_ID,
    CIRCULAR_DNA_SEQUENCE_VIEWER_TOOL_ID,
    GENOME_FIGURE_TOOL_ID,
    CIRCULAR_GENOME_FIGURE_TOOL_ID,
    LINEAR_GENOME_FIGURE_TOOL_ID,
    SEQUENCE_EDITOR_TOOL_ID,
    SAM_BAM_SUMMARY_REGION_VIEWER_TOOL_ID,
    VCF_EXTRACTOR_TOOL_ID,
    VCF_FILTER_TOOL_ID,
    ALIGNMENT_VIEWER_TOOL_ID,
    ...(isFastaSourceTabbedTool(tool) ? [tool.metadata.id] : []),
    FASTA_REGION_EXTRACTOR_TOOL_ID
  ].includes(tool?.metadata?.id);
}

const indexedInputPanels = createIndexedInputPanelsController({
  elements,
  isSamBamSummaryRegionViewerTool,
  isVcfExtractorTool,
  isVcfTabbedInputTool,
  isFastaSourceTabbedTool,
  isFastaRegionExtractorTool,
  getSelectedTool: () => state.selectedTool,
  getToolOptionValue,
  setToolOptionValue,
  dispatchToolOptionChange,
  setFileOptionFiles,
  readToolInputFileText,
  loadInputFile,
  clearToolOutput,
  updateToolOptionSuggestions,
  onFastaSourceModeChange: () => {
    if (state.selectedTool?.metadata?.id === "fasta-extract-by-id") toolOptionsUi.refreshDependentToolOptions();
  },
  maybeLoadInputModeExampleIfSafe: () => toolInputShell.maybeLoadInputModeExampleIfSafe(),
  flattenOptions,
  pluralize
});

function updateSamBamInputModeUi() {
  indexedInputPanels.updateSamBamInputModeUi();
}

function updateVcfInputModeUi() {
  indexedInputPanels.updateVcfInputModeUi();
}

function updateFastaSourceInputUi() {
  indexedInputPanels.updateFastaSourceInputUi();
}

function updateFastaRegionExtractorSourceUi() {
  indexedInputPanels.updateFastaRegionExtractorSourceUi();
}

function setFastaRegionSourceMode(mode) {
  indexedInputPanels.setFastaRegionSourceMode(mode);
}

function setToolOptionValue(optionId, value) {
  const roots = [elements.toolOptions, elements.inputPanel];
  const select = roots.map((root) => root.querySelector(`select[name="${optionId}"]`)).find(Boolean);
  if (select) {
    select.value = String(value);
    return;
  }
  const checkedRadio = roots
    .map((root) => root.querySelector(`input[name="${optionId}"][value="${value}"]`))
    .find(Boolean);
  if (checkedRadio) {
    checkedRadio.checked = true;
    return;
  }
  const control = roots
    .map((root) => root.querySelector(`#${optionId}, [name="${optionId}"]`))
    .find(Boolean);
  if (!control) {
    return;
  }
  if (control.type === "checkbox") {
    control.checked = Boolean(value);
    return;
  }
  control.value = String(value ?? "");
}

function dispatchToolOptionChange(optionId) {
  const roots = [elements.toolOptions, elements.inputPanel];
  const control = roots
    .map((root) => root.querySelector(`select[name="${optionId}"]`) ??
      root.querySelector(`input[name="${optionId}"]:checked`) ??
      root.querySelector(`#${optionId}, [name="${optionId}"]`))
    .find(Boolean);
  if (!control) {
    return false;
  }
  control.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

function getToolOptionValue(optionId, fallback = "") {
  for (const root of [elements.toolOptions, elements.inputPanel]) {
    const value = root.querySelector(`select[name="${optionId}"]`)?.value ??
      root.querySelector(`input[name="${optionId}"]:checked`)?.value ??
      root.querySelector(`#${optionId}, [name="${optionId}"]`)?.value;
    if (value != null) {
      return value;
    }
  }
  return fallback;
}

function setPcrPrimerDesignConstraintDetailsOpen(open) {
  for (const id of PCR_PRIMER_CONSTRAINT_DETAIL_IDS) {
    const details = elements.toolOptions.querySelector(`details[data-option-id="${id}"]`);
    if (details) {
      details.open = open;
    }
  }
}

function openPcrPrimerDesignConstraintDetails() {
  setPcrPrimerDesignConstraintDetailsOpen(true);
}

function closePcrPrimerDesignConstraintDetails() {
  setPcrPrimerDesignConstraintDetailsOpen(false);
}

function applyPcrPrimerDesignPreset(presetId) {
  if (presetId === "custom") {
    openPcrPrimerDesignConstraintDetails();
    return;
  }
  const preset = PCR_PRIMER_DESIGN_PRESETS[presetId];
  if (!preset) {
    return;
  }
  for (const [optionId, value] of Object.entries(preset.values)) {
    setToolOptionValue(optionId, value);
  }
  closePcrPrimerDesignConstraintDetails();
}

function getPcrPrimerDesignSummaryValues() {
  return {
    designPreset: getToolOptionValue("designPreset", "custom"),
    minProductLength: getToolOptionValue("minProductLength", "200"),
    maxProductLength: getToolOptionValue("maxProductLength", "800"),
    primerMinLength: getToolOptionValue("primerMinLength", "18"),
    primerMaxLength: getToolOptionValue("primerMaxLength", "24"),
    primerOptTm: getToolOptionValue("primerOptTm", "60"),
    primerMinGc: getToolOptionValue("primerMinGc", "40"),
    primerMaxGc: getToolOptionValue("primerMaxGc", "60"),
    targetRegion: getToolOptionValue("targetRegion", ""),
    excludedRegions: getToolOptionValue("excludedRegions", "")
  };
}

function updatePcrPrimerDesignSummary() {
  const summary = elements.toolOptions.querySelector('[data-option-id="designSummary"] [data-summary-text]');
  if (summary) {
    summary.textContent = formatPcrPrimerDesignSummary(getPcrPrimerDesignSummaryValues());
  }
}

function updatePcrPrimerDesignUi({ applyPreset = false } = {}) {
  if (!isPcrPrimerDesignTool()) {
    return;
  }
  if (applyPreset) {
    applyPcrPrimerDesignPreset(getToolOptionValue("designPreset", "custom"));
  }
  updatePcrPrimerDesignSummary();
}

function getSelectedToolInputText() {
  return identifierInput.inputText(getLocalSelectedToolInputText());
}

function getLocalSelectedToolInputText() {
  const splitInput = state.selectedTool?.metadata?.splitInput;
  if (!toolRequiresInput(state.selectedTool)) {
    return "";
  }
  const workspaceInputText = workspaceInputSources.getToolInputText(state.selectedTool);
  if (workspaceInputText !== null) {
    return workspaceInputText;
  }
  if (!splitInput) {
    if (state.selectedTool?.metadata?.id === "fasta-header-rename" &&
        ["indexed", "bgzf"].includes(getToolOptionValue("sourceMode", "loaded")) &&
        elements.inputPanel.querySelector("#fastaFile")?.files?.length &&
        elements.inputPanel.querySelector("#faiFile")?.files?.length) return "";
    if (isFastaRegionExtractorTool() && getToolOptionValue("sourceMode", "loaded") !== "loaded") return "";
    if (state.selectedTool?.metadata?.id === "fasta-to-table" &&
        (getToolOptionValue("sourceMode", "loaded") !== "loaded" || elements.inputPanel.querySelector("#loadedFastaFile")?.files?.length)) return "";
    if (isSamBamSummaryRegionViewerTool() && (getToolOptionValue("dataSourceMode", "sam-text") === "indexed-bam" || elements.inputPanel.querySelector("#samInputFile")?.files?.length)) return "";
    if (isVcfTabbedInputTool() && (getToolOptionValue("vcfSourceMode", "paste-upload") === "indexed-vcf" || elements.inputPanel.querySelector("#vcfInputFile")?.files?.length)) return "";
    return elements.sequenceInput.value;
  }
  if (isBiologicalRecordTabbedInputTool()) {
    return getBiologicalRecordFormatConverterInputText();
  }
  if (isSangerTraceViewerTool()) {
    return sangerTraceWorkspace.getInputText();
  }
  if (isAlignmentViewerTool()) {
    return getAlignmentViewerInputText();
  }
  if (isReadMappingCoverageTool()) {
    return getReadMappingCoverageInputText();
  }
  if (isInSilicoPcrTool()) {
    return getInSilicoPcrInputText();
  }
  if (isPcrPrimerDesignTool()) {
    return getPcrTemplateInputText();
  }
  const separator = splitInput.separator ?? "---";
  const parts = [...elements.splitInputPanel.querySelectorAll(".split-input-textarea")]
    .sort((left, right) => Number(left.dataset.splitInputIndex) - Number(right.dataset.splitInputIndex))
    .map((textarea) => {
      if (state.selectedTool?.metadata?.id === 'variant-consensus-builder' &&
          (textarea.hidden || textarea.closest('.split-input-section')?.querySelector('input[type=file]')?.files?.length)) return '';
      const amount = textarea.closest('.split-input-section')?.querySelector('[data-relative-amount]');
      return amount && textarea.value.trim()
        ? JSON.stringify({ format: 'sms3-weighted-sequence-v1', input: textarea.value, weight: amount.value })
        : textarea.value;
    });
  if (state.selectedTool?.metadata?.id === 'variant-consensus-builder' && parts.every(part=>!part.trim())) return '';
  if (state.selectedTool?.metadata?.id === "fasta-extract-by-id") {
    const hasActiveFile = getToolOptionValue("sourceMode", "loaded") !== "loaded" ||
      elements.inputPanel.querySelector("#loadedFastaFile")?.files?.length;
    return packFastaExtractByIdInput(hasActiveFile ? "" : parts[0] ?? "", parts[1] ?? "");
  }
  if (separator === "##FASTA" && parts.length === 2 && !parts[1].trim()) return parts[0];
  if (splitInput.itemLists) return packItemLists(parts, separator);
  return parts.join(`\n${separator}\n`);
}

function getReadMappingCoverageInputText() {
  const separator = state.selectedTool?.metadata?.splitInput?.separator ?? "---";
  const referenceMode = elements.splitInputPanel
    .querySelector('input[name="readMappingReferenceSource"]:checked')?.value ?? "sequence";
  const reference = getReadMappingCoverageReferenceInputText(referenceMode);
  const readLayout = elements.splitInputPanel.querySelector('input[name="readLayout"]:checked')?.value === "paired"
    ? "paired"
    : "single";
  const reads = readLayout === "paired"
    ? [
        elements.splitInputPanel.querySelector('[data-read-mapping-input="reads-r1"]')?.value ?? "",
        elements.splitInputPanel.querySelector('[data-read-mapping-input="reads-r2"]')?.value ?? ""
      ].join(`\n${separator}\n`)
    : elements.splitInputPanel.querySelector('[data-read-mapping-input="reads-single"]')?.value ?? "";
  return [reference, reads].join(`\n${separator}\n`);
}

function getReadMappingCoverageReferenceInputText(referenceMode) {
  const valueFor = (key) => elements.splitInputPanel.querySelector(`[data-read-mapping-input="${key}"]`)?.value ?? "";
  if (referenceMode === "flatfile") {
    return valueFor("reference-flatfile");
  }
  if (referenceMode === "gff3-fasta") {
    return [valueFor("reference-gff3-annotation"), valueFor("reference-gff3-fasta")]
      .filter((value) => value.trim().length > 0)
      .join("\n##FASTA\n");
  }
  if (referenceMode === "gtf-fasta") {
    return [valueFor("reference-gtf-annotation"), valueFor("reference-gtf-fasta")]
      .filter((value) => value.trim().length > 0)
      .join("\n##FASTA\n");
  }
  if (referenceMode === "bed-fasta") {
    return [valueFor("reference-bed-annotation"), valueFor("reference-bed-fasta")]
      .filter((value) => value.trim().length > 0)
      .join("\n##FASTA\n");
  }
  return valueFor("reference");
}

function renderToolOptions(...args) {
  const result = toolOptionsUi.renderToolOptions(...args);
  updateSplitInputAddButtonVisibility();
  return result;
}

function getSuggestionSourcesForOptions(...args) {
  return toolOptionsUi.getSuggestionSourcesForOptions(...args);
}

function shouldRenderToolOption(...args) {
  return toolOptionsUi.shouldRenderToolOption(...args);
}

function getSuggestionListId(...args) {
  return toolOptionsUi.getSuggestionListId(...args);
}

function getSplitInputTextAt(index) {
  const remote = identifierInput.splitText(index);
  if (remote !== null) return remote;
  const splitTextareas = [...elements.splitInputPanel.querySelectorAll(".split-input-textarea")]
    .filter((textarea) => !textarea.closest("[hidden]"));
  return splitTextareas[index]?.value ?? "";
}

function getProteinStructureSuggestionInput() {
  return getSplitInputTextAt(0) || getSelectedToolInputText();
}

function getProteinStructureSuggestionSummary({ useSelectedModel = false } = {}) {
  const text = getProteinStructureSuggestionInput();
  if (!text.trim() || text.length > PROTEIN_STRUCTURE_SUGGESTION_CHAR_LIMIT) {
    return null;
  }
  const format = identifierInput.overrideOptions({ format: elements.toolOptions.querySelector("#format")?.value ?? "auto" }).format;
  const altLocationPolicy = elements.toolOptions.querySelector("#altLocationPolicy")?.value ?? "preferred";
  const requestedModel = useSelectedModel
    ? (elements.toolOptions.querySelector("#modelSelection")?.value.trim() || "all")
    : "all";
  try {
    return summarizeProteinStructure(text, {
      format,
      modelSelection: requestedModel,
      chainSelection: "all",
      altLocationPolicy
    });
  } catch {
    if (!useSelectedModel) {
      return null;
    }
    try {
      return summarizeProteinStructure(text, {
        format,
        modelSelection: "all",
        chainSelection: "all",
        altLocationPolicy
      });
    } catch {
      return null;
    }
  }
}

function getProteinStructureModelSuggestions() {
  const summary = getProteinStructureSuggestionSummary({ useSelectedModel: false });
  if (!summary) {
    return [];
  }
  const models = (summary.availableModels ?? []).map((model) => String(model));
  return [...new Set(["first", "all", ...models])];
}

function getProteinStructureChainSuggestions(source) {
  const summary = getProteinStructureSuggestionSummary({ useSelectedModel: true });
  if (!summary) {
    return [];
  }
  const first = source === "protein-structure-chains-auto" ? "auto" : "all";
  return [...new Set([first, ...(summary.availableChains ?? [])])];
}

function removeProteinStructureInputSummaryPanel() {
  document.querySelector("#proteinStructureInputSummary")?.remove();
  document.querySelector("#proteinStructureChainControl")?.remove();
  elements.toolOptions
    ?.querySelector('[data-option-id="chainSelection"]')
    ?.classList.remove("protein-structure-hidden-option");
}

function removeProteinStructureInputSummaryOnly() {
  document.querySelector("#proteinStructureInputSummary")?.remove();
}

function replaceProteinStructureSelectOptions(select, choices, preferredValue) {
  if (!select) {
    return "";
  }
  const previous = preferredValue ?? select.value;
  select.textContent = "";
  for (const choice of choices) {
    const option = document.createElement("option");
    option.value = choice.value;
    option.textContent = choice.label;
    select.append(option);
  }
  const fallback = choices[0]?.value ?? "";
  select.value = choices.some((choice) => choice.value === previous) ? previous : fallback;
  return select.value;
}

function updateProteinStructureModelSelect(summary) {
  const select = elements.toolOptions.querySelector("#modelSelection");
  if (!select) {
    return;
  }
  const choices = [
    { value: "first", label: "First model" },
    { value: "all", label: "All models" },
    ...((summary?.availableModels ?? []).map((model) => ({
      value: String(model),
      label: `Model ${model}`
    })))
  ];
  replaceProteinStructureSelectOptions(select, choices, select.value || "first");
}

function updateProteinStructureAssemblySelect(summary) {
  const select = elements.toolOptions.querySelector("#biologicalAssembly");
  if (!select) {
    return;
  }
  const choices = [
    { value: "asymmetric", label: "Asymmetric unit" },
    ...((summary?.availableBiologicalAssemblies ?? []).map((assembly) => ({
      value: String(assembly),
      label: `Biological assembly ${assembly}`
    })))
  ];
  replaceProteinStructureSelectOptions(select, choices, select.value || "asymmetric");
}

function parseProteinStructureChainSelection(value) {
  const text = String(value ?? "all").trim();
  if (!text || /^all(?: chains)?$/i.test(text)) {
    return { all: true, selected: new Set() };
  }
  return {
    all: false,
    selected: new Set(text.split(/[,\s]+/).map((item) => item.trim()).filter(Boolean))
  };
}

function syncProteinStructureChainInput(panel) {
  const hiddenInput = elements.toolOptions.querySelector("#chainSelection");
  if (!hiddenInput) {
    return;
  }
  const all = panel.querySelector("#proteinStructureChainAll");
  const chainInputs = [...panel.querySelectorAll(".protein-structure-chain-option input")];
  if (all?.checked || chainInputs.length === 0) {
    hiddenInput.value = "all";
    chainInputs.forEach((input) => {
      input.checked = true;
    });
    return;
  }
  const selected = chainInputs.filter((input) => input.checked).map((input) => input.value);
  if (selected.length === 0) {
    hiddenInput.value = "all";
    if (all) {
      all.checked = true;
    }
    chainInputs.forEach((input) => {
      input.checked = true;
    });
  } else if (selected.length === chainInputs.length) {
    hiddenInput.value = "all";
    if (all) {
      all.checked = true;
    }
  } else {
    hiddenInput.value = selected.join(",");
  }
}

function handleProteinStructureChainControlChange(target) {
  const panel = target?.closest?.("#proteinStructureChainControl");
  if (!panel) {
    return false;
  }
  const allInput = panel.querySelector("#proteinStructureChainAll");
  const chainInputs = [...panel.querySelectorAll(".protein-structure-chain-option input")];
  if (target === allInput && allInput.checked) {
    chainInputs.forEach((input) => {
      input.checked = true;
    });
  } else if (target?.matches?.(".protein-structure-chain-option input")) {
    if (allInput && !target.checked) {
      allInput.checked = false;
    }
    if (allInput && chainInputs.length > 0 && chainInputs.every((input) => input.checked)) {
      allInput.checked = true;
    }
  }
  syncProteinStructureChainInput(panel);
  clearToolOutput();
  return true;
}

function queueProteinStructureChainControlUpdate(target) {
  const panel = target?.closest?.("#proteinStructureChainControl");
  if (!panel) {
    return false;
  }
  handleProteinStructureChainControlChange(target);
  updateToolOptionSuggestions();
  updateProteinStructureViewerUi();
  return true;
}

function renderProteinStructureChainControl(summary) {
  const chainRow = elements.toolOptions.querySelector('[data-option-id="chainSelection"]');
  const hiddenInput = elements.toolOptions.querySelector("#chainSelection");
  if (!chainRow || !hiddenInput) {
    return;
  }
  chainRow.classList.add("protein-structure-hidden-option");
  let panel = document.querySelector("#proteinStructureChainControl");
  if (!panel) {
    panel = document.createElement("div");
    panel.id = "proteinStructureChainControl";
    panel.className = "protein-structure-chain-control";
    chainRow.after(panel);
  }
  panel.textContent = "";
  const header = document.createElement("div");
  header.className = "protein-structure-chain-heading";
  const title = document.createElement("strong");
  title.textContent = "Chains";
  const help = document.createElement("span");
  help.textContent = summary
    ? "Select all chains or choose individual chains from the selected model."
    : "Chain choices appear after SMS3 parses the structure.";
  header.append(title, help);
  panel.append(header);

  const chains = summary?.availableChains ?? [];
  const selection = parseProteinStructureChainSelection(hiddenInput.value);
  const allLabel = document.createElement("label");
  allLabel.className = "protein-structure-chain-all";
  const allInput = document.createElement("input");
  allInput.type = "checkbox";
  allInput.id = "proteinStructureChainAll";
  allInput.checked = selection.all || chains.length === 0;
  allLabel.append(allInput, " All chains");
  panel.append(allLabel);

  const list = document.createElement("div");
  list.className = "protein-structure-chain-list";
  for (const chain of chains) {
    const label = document.createElement("label");
    label.className = "protein-structure-chain-option";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = chain;
    input.checked = selection.all || selection.selected.has(chain);
    label.append(input, ` Chain ${chain}`);
    input.addEventListener("change", () => {
      if (allInput.checked && !input.checked) {
        allInput.checked = false;
      }
      syncProteinStructureChainInput(panel);
      clearToolOutput();
    });
    list.append(label);
  }
  if (chains.length === 0) {
    const empty = document.createElement("p");
    empty.className = "protein-structure-chain-empty";
    empty.textContent = "No chains detected yet.";
    list.append(empty);
  }
  allInput.addEventListener("change", () => {
    if (allInput.checked) {
      list.querySelectorAll("input").forEach((input) => {
        input.checked = true;
      });
    }
    syncProteinStructureChainInput(panel);
    clearToolOutput();
  });
  panel.append(list);
  syncProteinStructureChainInput(panel);
}

function updateProteinStructureViewerUi() {
  const isStructureViewer = isProteinStructureViewerTool();
  const isConservationViewer = isProteinConservationStructureViewerTool();
  if (!isStructureViewer && !isConservationViewer) {
    removeProteinStructureInputSummaryPanel();
    return;
  }
  const text = getProteinStructureSuggestionInput();
  removeProteinStructureInputSummaryOnly();
  if (!text.trim()) {
    updateProteinStructureModelSelect(null);
    updateProteinStructureAssemblySelect(null);
    if (isStructureViewer) {
      renderProteinStructureChainControl(null);
    } else {
      document.querySelector("#proteinStructureChainControl")?.remove();
    }
    return;
  }
  if (text.length > PROTEIN_STRUCTURE_SUGGESTION_CHAR_LIMIT) {
    updateProteinStructureModelSelect(null);
    updateProteinStructureAssemblySelect(null);
    if (isStructureViewer) {
      renderProteinStructureChainControl(null);
    } else {
      document.querySelector("#proteinStructureChainControl")?.remove();
    }
    return;
  }
  let fullSummary = null;
  try {
    fullSummary = getProteinStructureSuggestionSummary({ useSelectedModel: false });
  } catch {
    fullSummary = null;
  }
  updateProteinStructureModelSelect(fullSummary);
  updateProteinStructureAssemblySelect(fullSummary);
  const chainSummary = getProteinStructureSuggestionSummary({ useSelectedModel: true }) ?? fullSummary;
  if (isStructureViewer) {
    renderProteinStructureChainControl(chainSummary);
  } else {
    document.querySelector("#proteinStructureChainControl")?.remove();
  }
}

function getProteinAlignmentRowSuggestions() {
  const alignmentText = getSplitInputTextAt(1);
  const text = alignmentText || getSelectedToolInputText().split(/\n---\n/).slice(1).join("\n---\n");
  const titles = [];
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (line.startsWith(">")) {
      titles.push(line.slice(1).trim());
    }
  }
  return [...new Set(["auto", ...titles.filter(Boolean)])];
}

function getVcfChromosomeSuggestions() {
  if (isVcfTabbedInputTool()) {
    const customSuggestions = elements.inputPanel
      .querySelector("#vcfInputModePanel")
      ?.dataset.contigSuggestions;
    if (customSuggestions) {
      return customSuggestions.split("\n").filter(Boolean);
    }
  }
  return summarizeVcfFromText(getSelectedToolInputText())
    .contigs
    .map((contig) => contig.id);
}

function getVcfSampleSuggestions() {
  if (!isVcfTabbedInputTool()) {
    return [];
  }
  const customSuggestions = elements.inputPanel
    .querySelector("#vcfInputModePanel")
    ?.dataset.sampleSuggestions;
  if (customSuggestions) {
    return customSuggestions.split("\n").filter(Boolean);
  }
  return summarizeVcfFromText(getSelectedToolInputText()).samples;
}

function getVcfGeneSuggestions() {
  if (!isVcfTabbedInputTool()) {
    return [];
  }
  const customSuggestions = elements.inputPanel
    .querySelector("#vcfInputModePanel")
    ?.dataset.geneSuggestions;
  if (customSuggestions) {
    return customSuggestions.split("\n").filter(Boolean);
  }
  return summarizeVcfFromText(getSelectedToolInputText()).genes ?? [];
}

function getSamBamReferenceSuggestions() {
  if (!isSamBamSummaryRegionViewerTool() && !isAlignmentViewerTool()) {
    return [];
  }
  const customSuggestions = elements.inputPanel
    .querySelector("#samBamInputModePanel, #alignmentViewerInputPanel")
    ?.dataset.referenceSuggestions;
  if (customSuggestions) {
    return customSuggestions.split("\n").filter(Boolean);
  }
  return summarizeSamReferencesFromText(getSelectedToolInputText())
    .references
    .map((reference) => reference.name);
}

function getTableInputTextsForSuggestionSource(source) {
  const splitTextareas = [...elements.splitInputPanel.querySelectorAll(".split-input-textarea")]
    .filter((textarea) => !textarea.closest("[hidden]"));
  if (splitTextareas.length > 0) {
    if (source === "table-left-columns") {
      return [splitTextareas[0]?.value ?? ""];
    }
    if (source === "table-right-columns") {
      return [splitTextareas[1]?.value ?? ""];
    }
    return splitTextareas.map((textarea) => textarea.value);
  }
  return [getSelectedToolInputText()];
}

function getTableColumnSuggestions(source = "table-columns") {
  const inputTexts = getTableInputTextsForSuggestionSource(source);
  const delimiterChoice = elements.toolOptions.querySelector("#delimiter")?.value ?? "auto";
  const hasHeader = elements.toolOptions.querySelector("#hasHeader")?.checked !== false;
  return getTableColumnSuggestionsFromTexts(inputTexts, { source, delimiterChoice, hasHeader });
}

function autofillSuggestedOptionValues(suggestionsBySource, { force = false } = {}) {
  const options = flattenOptions(state.selectedTool?.metadata?.options ?? []);
  for (const option of options) {
    const source = option.suggestionsFrom;
    if (!source || !source.startsWith("table-")) {
      continue;
    }
    const suggestions = suggestionsBySource.get(source) ?? [];
    if (suggestions.length === 0 || option.type !== "text") {
      continue;
    }
    const input = elements.toolOptions.querySelector(`#${option.id}`);
    if (!input) {
      continue;
    }
    const current = String(input.value ?? "").trim();
    const defaultValue = String(option.defaultValue ?? "").trim();
    const canAutofill =
      force ||
      current === "" ||
      input.dataset.autofilledColumn === "true" ||
      (defaultValue !== "" && current === defaultValue && !optionCurrentValueMatchesSuggestion(current, suggestions));
    if (!canAutofill) {
      continue;
    }
    const otherRoles = (option.excludeSuggestedColumnsFrom ?? [])
      .map(id => elements.toolOptions.querySelector(`#${id}`)?.value);
    const candidates = option.optionalColumn && suggestions.length === 1 ? []
      : otherRoles.length ? suggestions.filter(name => !otherRoles.includes(name)) : suggestions;
    const suggested = chooseSuggestedColumnForOption(option, candidates);
    if ((suggested || option.optionalColumn) && current !== suggested) {
      input.value = suggested;
      input.dataset.autofilledColumn = "true";
    }
  }
}

function updateToolOptionSuggestions({ autofillColumns = false, forceAutofillColumns = false } = {}) {
  if (elements.toolOptions.querySelector('select[name="targetFeature"]')) {
    updateDesignFeatureOptions(elements.toolOptions, state.selectedTool.metadata, getSelectedToolInputText());
  }
  const suggestionsBySource = new Map();
  const requestedSources = new Set(flattenOptions(state.selectedTool?.metadata?.options ?? []).map(option => option.suggestionsFrom));
  for (const source of ["table-columns", "table-numeric-columns", "table-left-columns", "table-right-columns"]) {
    const datalist = elements.toolOptions.querySelector(`#${getSuggestionListId(source)}`);
    if (!datalist && !requestedSources.has(source)) continue;
    const columns = getTableColumnSuggestions(source);
    suggestionsBySource.set(source, columns);
    if (datalist) {
      datalist.replaceChildren(...columns.map((column) => {
        const option = document.createElement("option");
        option.value = column;
        return option;
      }));
    }
  }
  if (autofillColumns) {
    autofillSuggestedOptionValues(suggestionsBySource, { force: forceAutofillColumns });
  }
  const chromosomeDatalist = elements.toolOptions.querySelector("#vcfChromosomeSuggestions");
  if (chromosomeDatalist) {
    const chromosomes = getVcfChromosomeSuggestions();
    chromosomeDatalist.replaceChildren(
      ...chromosomes.map((chromosome) => {
        const option = document.createElement("option");
        option.value = chromosome;
        return option;
      })
    );
  }
  const vcfSampleDatalist = elements.toolOptions.querySelector("#vcfSampleSuggestions");
  if (vcfSampleDatalist) {
    const samples = getVcfSampleSuggestions();
    vcfSampleDatalist.replaceChildren(
      ...samples.map((sample) => {
        const option = document.createElement("option");
        option.value = sample;
        return option;
      })
    );
  }
  const vcfGeneDatalist = elements.toolOptions.querySelector("#vcfGeneSuggestions");
  if (vcfGeneDatalist) {
    const genes = getVcfGeneSuggestions();
    vcfGeneDatalist.replaceChildren(
      ...genes.map((gene) => {
        const option = document.createElement("option");
        option.value = gene;
        return option;
      })
    );
  }
  const samBamReferenceDatalist = elements.toolOptions.querySelector("#samBamReferenceSuggestions");
  if (samBamReferenceDatalist) {
    const references = getSamBamReferenceSuggestions();
    samBamReferenceDatalist.replaceChildren(
      ...references.map((reference) => {
        const option = document.createElement("option");
        option.value = reference;
        return option;
      })
    );
  }
  for (const source of [
    "protein-structure-models",
    "protein-structure-chains",
    "protein-structure-chains-auto",
    "protein-alignment-rows"
  ]) {
    const datalist = elements.toolOptions.querySelector(`#${getSuggestionListId(source)}`);
    if (!datalist) {
      continue;
    }
    const values = source === "protein-structure-models"
      ? getProteinStructureModelSuggestions()
      : source === "protein-alignment-rows"
        ? getProteinAlignmentRowSuggestions()
        : getProteinStructureChainSuggestions(source);
    datalist.replaceChildren(
      ...values.map((value) => {
        const option = document.createElement("option");
        option.value = value;
        return option;
      })
    );
  }
}

function serializeRuleListControl(...args) {
  return toolOptionsUi.serializeRuleListControl(...args);
}

function serializeValueListControl(...args) {
  return toolOptionsUi.serializeValueListControl(...args);
}

function parseRuleListValue(...args) {
  return toolOptionsUi.parseRuleListValue(...args);
}

function parseValueListValue(...args) {
  return toolOptionsUi.parseValueListValue(...args);
}

function appendValueListRow(...args) {
  return toolOptionsUi.appendValueListRow(...args);
}

function appendValueListControl(...args) {
  return toolOptionsUi.appendValueListControl(...args);
}

function appendRuleListRow(...args) {
  return toolOptionsUi.appendRuleListRow(...args);
}

function appendRuleListControl(...args) {
  return toolOptionsUi.appendRuleListControl(...args);
}

function appendToolOptionControl(...args) {
  return toolOptionsUi.appendToolOptionControl(...args);
}

function appendOptionReferenceTable(...args) {
  return toolOptionsUi.appendOptionReferenceTable(...args);
}

function updateFileOptionStatus(...args) {
  return toolOptionsUi.updateFileOptionStatus(...args);
}

function setFileOptionFiles(...args) {
  return toolOptionsUi.setFileOptionFiles(...args);
}

function createOptionLabelContent(...args) {
  return toolOptionsUi.createOptionLabelContent(...args);
}

function positionOptionHelpPopover(...args) {
  return toolOptionsUi.positionOptionHelpPopover(...args);
}

function flattenOptions(...args) {
  return toolOptionsUi.flattenOptions(...args);
}

function flattenOptionNodes(...args) {
  return toolOptionsUi.flattenOptionNodes(...args);
}

function normalizeVisibleWhenConditions(...args) {
  return toolOptionsUi.normalizeVisibleWhenConditions(...args);
}

function visibleWhenMatches(...args) {
  return toolOptionsUi.visibleWhenMatches(...args);
}

function getVisibleWhenOptionIds(...args) {
  return toolOptionsUi.getVisibleWhenOptionIds(...args);
}

function getDefaultOptionValues(...args) {
  return toolOptionsUi.getDefaultOptionValues(...args);
}

function getOptionDefaultValue(...args) {
  return toolOptionsUi.getOptionDefaultValue(...args);
}

function getOptionControlValue(...args) {
  return toolOptionsUi.getOptionControlValue(...args);
}

function getCurrentOptionValues(...args) {
  return toolOptionsUi.getCurrentOptionValues(...args);
}

function getFilteredChoices(...args) {
  return toolOptionsUi.getFilteredChoices(...args);
}

function populateDependentSelect(...args) {
  return toolOptionsUi.populateDependentSelect(...args);
}

function normalizeDependentOptionValues(...args) {
  return toolOptionsUi.normalizeDependentOptionValues(...args);
}

function wireDependentToolOptions(...args) {
  return toolOptionsUi.wireDependentToolOptions(...args);
}

function restoreCurrentToolDefaults() {
  renderToolOptions(state.selectedTool.metadata.options ?? []);
  renderInputPlacementOptions(state.selectedTool);
  identifierInput.refresh();
  wireDependentToolOptions(state.selectedTool.metadata.options ?? []);
  updateSamBamInputModeUi();
  updateVcfInputModeUi();
  updateAlignmentViewerInputUi();
  updateFastaSourceInputUi();
  updateFastaRegionExtractorSourceUi();
  updateProteinStructureViewerUi();
  sangerTraceWorkspace.update();
  if (isReadMappingCoverageTool()) {
    setReadMappingCoverageReadLayout("single");
  }
  updatePcrPrimerDesignUi();
  updateMarkdownInputUi();
  updateToolOptionSuggestions();
  clearToolOutput();
  identifierInput.refresh();
}

function makeFeedbackDraft(template) {
  const body = `${template.body}

SMS3 version: ${elements.appVersion.textContent || "unknown"}
Current page: ${window.location.href}
Public site: ${siteConfig.publicUrl}
`;
  return { subject: template.subject, body };
}

function makeMailtoLink({ subject, body }) {
  return `mailto:${siteConfig.feedbackEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function makeToolFeedbackDraft(metadata) {
  const subject = `SMS3 tool feedback: ${metadata.name}`;
  const body = `Tool: ${metadata.name}

Feedback or issue:

Steps to reproduce (optional):

Expected result (optional):

SMS3 version: ${elements.appVersion.textContent || "unknown"}
Current page: ${window.location.href}
Public site: ${siteConfig.publicUrl}
`;
  return { subject, body };
}

function updateFeedbackMailtoLink() {
  elements.feedbackOpenEmail.href = makeMailtoLink({
    subject: elements.feedbackSubject.value,
    body: elements.feedbackMessage.value
  });
}

function openFeedbackDialog(draft, title = "Send feedback") {
  elements.feedbackDialogTitle.textContent = title;
  elements.feedbackRecipient.value = siteConfig.feedbackEmail;
  elements.feedbackSubject.value = draft.subject;
  elements.feedbackMessage.value = draft.body;
  elements.feedbackDialogStatus.textContent = "";
  updateFeedbackMailtoLink();
  if (!elements.feedbackDialog.open) {
    elements.feedbackDialog.showModal();
  }
}

async function copyPreparedFeedback() {
  const prepared = `To: ${siteConfig.feedbackEmail}\nSubject: ${elements.feedbackSubject.value}\n\n${elements.feedbackMessage.value}`;
  try {
    await copyTextWithFeedback(elements.feedbackCopy, prepared);
    elements.feedbackDialogStatus.textContent = `Copied. Send the message to ${siteConfig.feedbackEmail}.`;
  } catch {
    elements.feedbackMessage.focus();
    elements.feedbackMessage.select();
    elements.feedbackDialogStatus.textContent = `Copy the selected message and send it to ${siteConfig.feedbackEmail}.`;
  }
}

function renderFeedbackTemplates() {
  elements.feedbackTemplates.textContent = "";
  const note = document.createElement("p");
  note.className = "summary feedback-config-note";
  note.textContent =
    `Feedback is addressed to ${siteConfig.feedbackEmail}. You can open an email app or copy the prepared message. Public URL: ${siteConfig.publicUrl}. ` +
    `${siteConfig.analytics.provider} analytics is ${siteConfig.analytics.status}; ${siteConfig.analytics.note}`;
  elements.feedbackTemplates.append(note);

  for (const template of feedbackTemplates) {
    const link = document.createElement("button");
    link.type = "button";
    link.className = "feedback-template";
    link.addEventListener("click", () => {
      openFeedbackDialog(makeFeedbackDraft(template), template.title);
    });

    const title = document.createElement("strong");
    title.textContent = template.title;

    const summary = document.createElement("span");
    summary.textContent = template.summary;

    link.append(title, summary);
    elements.feedbackTemplates.append(link);
  }
}

function loadAppVersion() {
  elements.appVersion.textContent = appVersion ? `v${appVersion}` : "";
}

function renderSelectedReference() {
  referencePage.renderSelectedReference();
}

function getOptions(...args) {
  const options = toolInputShell.getOptions(...args);
  return identifierInput.overrideOptions(isAlignmentViewerTool() ? getAlignmentViewerOptions(options) : options);
}

function setAlignmentViewerRegionOptions({ reference, start, end }) {
  const values = {
    chromosome: reference,
    regionStart: start,
    regionEnd: end
  };
  for (const [id, value] of Object.entries(values)) {
    const control = elements.toolOptions.querySelector(`#${id}`);
    if (control) control.value = String(value);
  }
}

function captureAlignmentViewerViewport() {
  const output = elements.visualOutput;
  const snapshot = {
    minHeight: output.style.minHeight,
    ariaBusy: output.getAttribute("aria-busy")
  };
  output.style.minHeight = `${output.offsetHeight}px`;
  // Commit the reservation before result installation can empty the output.
  output.getBoundingClientRect();
  output.setAttribute("aria-busy", "true");
  return snapshot;
}

function restoreAlignmentViewerViewport(snapshot) {
  if (!snapshot) return;
  const output = elements.visualOutput;
  // The user may have scrolled while the worker was loading. Release only the
  // layout reservation; never return them to the position at request time.
  requestAnimationFrame(() => {
    output.style.minHeight = snapshot.minHeight;
    if (snapshot.ariaBusy === null) output.removeAttribute("aria-busy");
    else output.setAttribute("aria-busy", snapshot.ariaBusy);
  });
}

async function loadAlignmentViewerRegion(region, { onProgress } = {}) {
  if (state.toolRun) {
    throw new Error("Another tool run is already in progress.");
  }
  const tool = state.selectedTool;
  const supportedToolIds = new Set(["alignment-viewer", "sam-bam-summary-region-viewer"]);
  if (!supportedToolIds.has(tool?.metadata?.id)) {
    throw new Error("Region loading is available only for mapped read alignment viewer outputs.");
  }

  setAlignmentViewerRegionOptions(region);
  const viewportSnapshot = captureAlignmentViewerViewport();
  const abortController = new AbortController();
  state.toolRun = {
    abortController,
    cancelActiveTool: null
  };
  const runState = state.toolRun;
  const isCurrent = () => state.toolRun === runState && state.selectedTool === tool && state.activeView === "tool";
  setToolRunning(true);
  try {
    const retrieved = await identifierInput.resolve(abortController.signal);
    if (!isCurrent() || abortController.signal.aborted) throw makeRunAbortError();
    const inputText = getSelectedToolInputText();
    const options = getOptions();
    const imported = state.inputImport;
    const result = await runAppTool(tool, inputText, options, {
      signal: abortController.signal,
      onProgress: (message) => {
        const detail = describeWorkerProgress(tool, message);
        if (detail) onProgress?.(detail);
      }
    });
    if (!isCurrent()) {
      throw new Error("The selected tool changed before the region finished loading.");
    }
    if (retrieved.length) result.downloads = [...(result.downloads ?? []), ...identifierDownloads(retrieved)];
    await displayToolResult(result, inputText, options, isCurrent, abortController.signal, imported);
    return result;
  } catch (error) {
    if (!isCurrent()) throw error;
    elements.messages.textContent = "";
    if (error.name === "AbortError" || abortController.signal.aborted) {
      addMessage(`${tool.metadata.name} region load cancelled.`);
      throw new Error("Region load cancelled.");
    }
    addMessage(`Could not load region: ${error.message}`, "warning");
    throw error;
  } finally {
    if (state.toolRun === runState) {
      state.toolRun = null;
      setToolRunning(false);
      if (state.selectedTool === tool) restoreAlignmentViewerViewport(viewportSnapshot);
    }
  }
}

const outputShell = createOutputShellController({
  elements,
  state,
  workspaceInputSources,
  addMessage,
  refreshWorkspaceSequences,
  getActiveWorkflowDefinition,
  getSelectedWorkflowPreset,
  flattenOptions,
  getOptions,
  pluralize,
  loadAlignmentViewerRegion
});

function renderMessages(result) {
  outputShell.renderMessages(result);
}

function appendWarningSummary(parent, warnings, formatter) {
  outputShell.appendWarningSummary(parent, warnings, formatter);
}

function appendOutputDetails(parent, detailsRows) {
  outputShell.appendOutputDetails(parent, detailsRows);
}

function appendWorkflowWorkspacePromotionActions(parent, result, workflowDefinition, sourceRecord) {
  outputShell.appendWorkflowWorkspacePromotionActions(parent, result, workflowDefinition, sourceRecord);
}

async function buildToolOutputDescription(result, inputText, options, imported) {
  return outputShell.buildToolOutputDescription(result, inputText, options, imported);
}

function getWorkflowOutputDetails(result, formatted) {
  return outputShell.getWorkflowOutputDetails(result, formatted);
}

function setOutputSearchRowVisible(scope, visible) {
  outputShell.setOutputSearchRowVisible(scope, visible);
}

function updateOutputActions(scope, options) {
  outputShell.updateOutputActions(scope, options);
}

function renderOutputSearch(scope) {
  outputShell.renderOutputSearch(scope);
}

function setOutputSequenceSearch(scope, text, descriptor) {
  outputShell.setOutputSequenceSearch(scope, text, descriptor);
}

function queueOutputSearch(scope) {
  outputShell.queueOutputSearch(scope);
}

function moveOutputSearch(scope, direction) {
  outputShell.moveOutputSearch(scope, direction);
}

function keepOutputSearchButtonFromScrollingPage(button) {
  outputShell.keepOutputSearchButtonFromScrollingPage(button);
}

function resetToolOutputViewer(message) {
  outputShell.resetToolOutputViewer(message);
}

function clearToolOutput() {
  outputShell.clearToolOutput();
}

function clearWorkflowTableOutput() {
  outputShell.clearWorkflowTableOutput();
}

function setOutputFormatLabel(scope, label) {
  outputShell.setOutputFormatLabel(scope, label);
}

function renderWorkflowTableOutput(tableStream, preferTable = false) {
  outputShell.renderWorkflowTableOutput(tableStream, preferTable);
}

function renderVisualOutput(scope, svg, options = {}) {
  return outputShell.renderVisualOutput(scope, svg, options);
}

function renderGeneratedToolOutputChoice(result, options = {}) {
  return outputShell.renderGeneratedToolOutputChoice(result, options);
}

function clearToolInputOutput(...args) {
  state.inputImport = null;
  if (identifierInput.clear()) return;
  const result = toolInputShell.clearToolInputOutput(...args);
  identifierInput.refresh();
  return result;
}

function formatExampleInputForDisplay(...args) {
  return toolInputShell.formatExampleInputForDisplay(...args);
}

function loadSelectedToolExample(...args) {
  state.inputImport = null;
  if (identifierInput.loadExample()) return;
  const result = toolInputShell.loadSelectedToolExample(...args);
  identifierInput.refresh();
  return result;
}

function updatePrimerInputUi() {
  const helpId = "primerOligoInputHelp";
  let guidance = document.getElementById(helpId);
  if (state.selectedTool?.metadata.id === "primer-oligo-properties") {
    if (!guidance) {
      guidance = createPrimerInputGuidance(elements.sequenceInput, {
        id: helpId, help: state.selectedTool.metadata.fileInput.help, noun: "oligo", countAttribute: "data-oligo-input-count"
      });
      elements.sequenceInput.before(guidance);
    }
    guidance.hidden = elements.sequenceInput.hidden;
  } else {
    guidance?.remove();
    const ids = (elements.sequenceInput.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(id => id && id !== helpId);
    if (ids.length) elements.sequenceInput.setAttribute("aria-describedby", ids.join(" "));
    else elements.sequenceInput.removeAttribute("aria-describedby");
  }
  updatePrimerInputCounts(elements.inputPanel);
}

function updateInputActionButtons(...args) {
  toolInputShell.updateInputActionButtons(...args);
  identifierInput.refresh();
}

function pluralize(count, singular, plural = `${singular}s`) {
  return `${count.toLocaleString()} ${count === 1 ? singular : plural}`;
}

function formatWorkflowValue(...args) {
  return workflowBuilder.formatWorkflowValue(...args);
}

function getSelectedWorkflowPreset(...args) {
  return workflowBuilder.getSelectedWorkflowPreset(...args);
}

function cloneWorkflow(...args) {
  return workflowBuilder.cloneWorkflow(...args);
}

function getActiveWorkflowDefinition(...args) {
  return workflowBuilder.getActiveWorkflowDefinition(...args);
}

function setWorkflowDefinition(...args) {
  return workflowBuilder.setWorkflowDefinition(...args);
}

function getDefaultWorkflowSaveName(...args) {
  return workflowBuilder.getDefaultWorkflowSaveName(...args);
}

function setWorkflowSavedStatus(...args) {
  return workflowBuilder.setWorkflowSavedStatus(...args);
}

function setWorkflowSourceMode(...args) {
  return workflowBuilder.setWorkflowSourceMode(...args);
}

function renderSavedWorkflowControls(...args) {
  return workflowBuilder.renderSavedWorkflowControls(...args);
}

function updateSavedWorkflowActionButtons(...args) {
  return workflowBuilder.updateSavedWorkflowActionButtons(...args);
}

function updateWorkflowRecipeActionButton(...args) {
  return workflowBuilder.updateWorkflowRecipeActionButton(...args);
}

function getWorkflowDefinitionForStorage(...args) {
  return workflowBuilder.getWorkflowDefinitionForStorage(...args);
}

function workflowUsesInput(...args) {
  return workflowBuilder.workflowUsesInput(...args);
}

function makeRunnableWorkflow(...args) {
  return workflowBuilder.makeRunnableWorkflow(...args);
}

function getToolById(...args) {
  return workflowBuilder.getToolById(...args);
}

function getWorkflowStepDisplayName(...args) {
  return workflowBuilder.getWorkflowStepDisplayName(...args);
}

function getWorkflowStepKindLabel(...args) {
  return workflowBuilder.getWorkflowStepKindLabel(...args);
}

function describeWorkflowStep(...args) {
  return workflowBuilder.describeWorkflowStep(...args);
}

function renderWorkflowView(...args) {
  const result = workflowBuilder.renderWorkflowView(...args);
  queueMicrotask(() => workflowDocumentSession?.changed("Edit workflow"));
  return result;
}

function renderWorkflowBuilderControls(...args) {
  return workflowBuilder.renderWorkflowBuilderControls(...args);
}

async function refreshSavedWorkflowList(...args) {
  return workflowBuilder.refreshSavedWorkflowList(...args);
}

async function saveCurrentWorkflowToLibrary(...args) {
  return workflowBuilder.saveCurrentWorkflowToLibrary(...args);
}

async function loadSavedWorkflowFromLibrary(...args) {
  const result = await workflowBuilder.loadSavedWorkflowFromLibrary(...args);
  workflowDocumentSession?.changed("Open saved workflow");
  return result;
}

async function deleteSavedWorkflowFromLibrary(...args) {
  return workflowBuilder.deleteSavedWorkflowFromLibrary(...args);
}

function clearWorkflowHandoffs() {
  workflowHandoffController?.abort();
  workflowHandoffController = null;
  elements.workflowMessages.querySelectorAll('.workflow-handoff').forEach(panel => panel.remove());
}

function clearWorkflowOutput() {
  clearWorkflowHandoffs();
  state.workflowRunSummary = null;
  elements.workflowOutput.value = "";
  elements.workflowOutput.dataset.rawOutput = "";
  elements.workflowOutput.dataset.tableTsv = "";
  elements.workflowOutput.dataset.visualOutput = "false";
  elements.workflowOutputHighlight.hidden = true;
  elements.workflowOutputHighlight.textContent = "";
  elements.workflowOutput.hidden = false;
  clearWorkflowTableOutput();
  renderVisualOutput("workflow", null);
  elements.workflowOutput.dataset.filename = "sms3-workflow-output.txt";
  elements.workflowOutput.dataset.mimeType = "text/plain";
  elements.workflowOutputSummary.textContent = "";
  elements.workflowMessages.textContent = "";
  elements.workflowStepInspector.textContent = "";
  setOutputFormatLabel("workflow", null);
  setOutputSearchRowVisible("workflow", false);
  elements.workflowOutputActions.hidden = true;
  setOutputSequenceSearch("workflow", "", null);
  renderOutputSearch("workflow");
  renderWorkflowView();
}

function clearWorkflowJson() {
  elements.workflowJson.value = "";
  state.importedWorkflow = null;
  state.activeSavedWorkflowId = "";
  state.pendingWorkflowRecipe = "";
  state.selectedWorkflowStepId = null;
  state.expandedWorkflowStepIds = new Set();
  workspaceInputSources.setWorkflowInputSourceMode("paste");
  elements.workflowSaveName.value = "";
  setWorkflowSavedStatus("");
}

function focusWorkflowRecipePicker() {
  elements.workflowRecipePanel?.scrollIntoView({ block: "nearest" });
  if (elements.workflowRecipePanel && "open" in elements.workflowRecipePanel) {
    elements.workflowRecipePanel.open = true;
  }
  elements.workflowPreset?.focus({ preventScroll: true });
}

function focusWorkflowRecipeTrigger() {
  if (elements.workflowRecipePanel && "open" in elements.workflowRecipePanel) {
    elements.workflowRecipePanel.open = false;
  }
  elements.workflowRecipePanel?.querySelector("summary")?.focus({ preventScroll: true });
}

function loadSelectedWorkflowRecipe({ focusPicker = false } = {}) {
  retireWorkflowRun();
  state.selectedWorkflow = state.pendingWorkflowRecipe || elements.workflowPreset.value || state.selectedWorkflow;
  state.pendingWorkflowRecipe = "";
  setWorkflowSourceMode("recipe");
  clearWorkflowJson();
  renderWorkflowView();
  loadWorkflowExample();
  clearWorkflowOutput();
  elements.workflowMessages.textContent = "";
  addWorkflowMessage(`Loaded recipe "${getSelectedWorkflowPreset().name}".`);
  setRouteHash("workflow", state.selectedWorkflow);
  if (focusPicker) {
    requestAnimationFrame(focusWorkflowRecipeTrigger);
  }
}

function addMessage(text, className = "info") {
  const message = document.createElement("div");
  message.className = `message ${className}`;
  message.textContent = text;
  elements.messages.append(message);
}

function addWorkflowMessage(text, className = "info") {
  const message = document.createElement("div");
  message.className = `message ${className}`;
  message.textContent = text;
  elements.workflowMessages.append(message);
}

function setWorkflowRunning(isRunning) {
  elements.runWorkflow.disabled = isRunning;
  elements.runWorkflow.setAttribute("aria-hidden", String(isRunning));
  elements.cancelWorkflow.disabled = !isRunning;
  elements.cancelWorkflow.setAttribute("aria-hidden", String(!isRunning));
}

function setToolRunning(isRunning) {
  elements.runTool.disabled = isRunning;
  elements.cancelTool.hidden = !isRunning;
  elements.cancelTool.disabled = !isRunning;
}

function cancelSelectedWorkflowRun() {
  if (!state.workflowRun) {
    return;
  }
  state.workflowRun.abortController.abort();
  state.workflowRun.cancelActiveTool?.();
  elements.cancelWorkflow.disabled = true;
  elements.workflowMessages.textContent = "";
  addWorkflowMessage("Cancelling workflow run...");
}

function retireWorkflowRun() {
  clearWorkflowHandoffs();
  const run = state.workflowRun;
  if (!run) {
    return;
  }
  state.workflowRun = null;
  run.abortController.abort();
  run.cancelActiveTool?.();
  state.workflowRunSummary = {
    status: "Cancelled",
    output: "",
    stepCount: 0
  };
  elements.workflowMessages.textContent = "";
  addWorkflowMessage("Workflow run cancelled after leaving or changing the workflow.");
  setWorkflowRunning(false);
}

function cancelSelectedToolRun() {
  if (!state.toolRun) {
    return;
  }
  state.toolRun.abortController.abort();
  state.toolRun.cancelActiveTool?.();
  elements.cancelTool.disabled = true;
  elements.messages.textContent = "";
  addMessage(`Cancelling ${state.selectedTool.metadata.name}...`);
}

function getToolRunStatus(tool) {
  return `Running ${tool?.metadata.name ?? "tool"}...`;
}

function getWorkflowStepRunStatus(step, index, total) {
  return `Running step ${index + 1} of ${total}: ${getWorkflowStepDisplayName(step)}.`;
}

function describeWorkerProgress(tool, message = {}) {
  if (["hashing-files", "reading-archive"].includes(message.phase)) {
    const action = message.phase === "hashing-files" ? "Hashing" : "Reading archive";
    return `${action}: ${Number(message.bytesRead ?? 0).toLocaleString()} source bytes read${message.totalBytes ? ` of ${Number(message.totalBytes).toLocaleString()}` : ""}...`;
  }
  if (message.phase === "parsing-input") {
    return `Parsing input for ${tool.metadata.name}...`;
  }
  if (message.phase === "running-fasttree") return "Inferring the FastTree tree from the alignment…";
  if (message.phase === "loading-reference-data") {
    return `Loading reference data for ${tool.metadata.name}...`;
  }
  if (message.phase === "scanning" && message.totalRecords) {
    return `Scanning ${message.recordsProcessed.toLocaleString()} of ${message.totalRecords.toLocaleString()} records with ${tool.metadata.name}...`;
  }
  if (message.phase === "scanning-frames" && message.totalFrames) {
    return `Scanning ${message.framesProcessed.toLocaleString()} of ${message.totalFrames.toLocaleString()} frames with ${tool.metadata.name}...`;
  }
  if (message.phase === "scanning-records" && message.totalRecords) {
    return `Scanning ${message.recordsProcessed.toLocaleString()} of ${message.totalRecords.toLocaleString()} records with ${tool.metadata.name}...`;
  }
  if (message.phase === "building-windows" && message.totalRecords) {
    return `Building windows for ${message.recordsProcessed.toLocaleString()} of ${message.totalRecords.toLocaleString()} records with ${tool.metadata.name}...`;
  }
  if (message.phase === "building-output") {
    return `Building output for ${tool.metadata.name}...`;
  }
  if (message.phase === "started") {
    return getToolRunStatus(tool);
  }
  return "";
}

function showWorkflowWorkerProgress(tool, context, message) {
  const detail = describeWorkerProgress(tool, message);
  if (!detail) {
    return;
  }
  elements.workflowMessages.textContent = "";
  addWorkflowMessage(
    `Step ${context.stepIndex + 1} of ${context.totalSteps}: ${detail}`
  );
}

function makeRunAbortError(message = "Tool run was cancelled.") {
  const error = new Error(message);
  error.name = "AbortError";
  return error;
}

async function loadWorkflowExample() {
  retireWorkflowRun();
  const requestId = workflowExampleLoadRequest + 1;
  workflowExampleLoadRequest = requestId;
  const preset = getSelectedWorkflowPreset();
  const importedWorkflow = state.importedWorkflow;
  workspaceInputSources.setWorkflowInputSourceMode("paste");
  elements.workflowInput.value = "";
  clearWorkflowOutput();
  updateInputActionButtons();
  const example = await loadWorkflowPresetExample(preset);
  if (
    requestId !== workflowExampleLoadRequest ||
    getSelectedWorkflowPreset().id !== preset.id ||
    state.importedWorkflow !== importedWorkflow
  ) {
    return;
  }
  elements.workflowInput.value = example;
  updateInputActionButtons();
  const activeWorkflow = getActiveWorkflowDefinition();
  workspaceInputSources.renderWorkflowSource(activeWorkflow, workflowUsesInput(activeWorkflow));
  workflowBuilder.refreshWorkflowFeatureOptions();
  workflowDocumentSession?.changed("Load recipe input");
}

function clearWorkflowInput() {
  retireWorkflowRun();
  workflowExampleLoadRequest += 1;
  workspaceInputSources.setWorkflowInputSourceMode("paste");
  elements.workflowInput.value = "";
  clearWorkflowOutput();
  updateInputActionButtons();
  const activeWorkflow = getActiveWorkflowDefinition();
  workspaceInputSources.renderWorkflowSource(activeWorkflow, workflowUsesInput(activeWorkflow));
  workflowBuilder.refreshWorkflowFeatureOptions();
}

function copyWorkflowDefinitionToEditor() {
  const workflow = cloneWorkflow(getActiveWorkflowDefinition());
  const inputStep = workflow.steps.find((step) => step.type === "input");
  if (inputStep) {
    inputStep.text = "";
    delete inputStep.stream;
    delete inputStep.workspaceSource;
    delete inputStep.workspaceSources;
  }
  elements.workflowJson.value = JSON.stringify(workflow, null, 2);
  elements.workflowJsonPanel.open = true;
  elements.workflowMessages.textContent = "";
  addWorkflowMessage("Copied the current workflow recipe into the import/export editor.");
}

function parseWorkflowJson() {
  try {
    return { workflow: JSON.parse(elements.workflowJson.value), errors: [] };
  } catch (error) {
    return { workflow: null, errors: [`Workflow JSON could not be parsed: ${error.message}`] };
  }
}

async function loadWorkflowFile(file) {
  if (!file) return;
  editorRecoveryEpoch++;
  elements.workflowMessages.textContent = "";
  try {
    if (file.size > STANDARD_BROWSER_FILE_BYTES) throw new Error("Workflow file exceeds 25 MiB.");
    const doc = await readEditorDocumentFile(file);
    if (doc) {
      await openEditorDocument(doc);
      return;
    }
    const text = await file.text();
    const errors = validateWorkflowDefinition(JSON.parse(text), { tools });
    if (errors.length) throw new Error(errors.join(" "));
    elements.workflowJson.value = text;
    importWorkflowJson();
    workflowDocumentSession.changed("Import workflow");
  } catch (error) {
    const detail = error instanceof SyntaxError
      ? "The workflow file is not valid JSON."
      : error.message;
    addWorkflowMessage(`Could not import workflow: ${detail}`, "warning");
  }
}

function importWorkflowJson() {
  const parsed = parseWorkflowJson();
  const errors = parsed.errors.length > 0 ? parsed.errors : validateWorkflowDefinition(parsed.workflow, { tools });
  elements.workflowMessages.textContent = "";

  if (errors.length > 0) {
    state.importedWorkflow = null;
    renderWorkflowView();
    clearWorkflowOutput();
    errors.forEach((error) => addWorkflowMessage(error, "warning"));
    return false;
  }

  retireWorkflowRun();
  state.importedWorkflow = parsed.workflow;
  state.activeSavedWorkflowId = "";
  state.selectedWorkflowStepId = null;
  state.expandedWorkflowStepIds = new Set();
  workspaceInputSources.setWorkflowInputSourceMode("paste");
  elements.workflowSaveName.value = parsed.workflow?.name ?? "";
  const inputStep = parsed.workflow.steps.find(step => step.type === "input");
  if (inputStep) elements.workflowInput.value = workflowInputDisplayText(inputStep);
  updateInputActionButtons();
  setWorkflowSavedStatus("");
  renderWorkflowView();
  clearWorkflowOutput();
  addWorkflowMessage("Using the edited workflow.");
  return true;
}

function validateWorkflowJsonFromEditor() {
  const parsed = parseWorkflowJson();
  const errors = parsed.errors.length > 0 ? parsed.errors : validateWorkflowDefinition(parsed.workflow, { tools });
  elements.workflowMessages.textContent = "";

  if (errors.length > 0) {
    errors.forEach((error) => addWorkflowMessage(error, "warning"));
    return false;
  }

  addWorkflowMessage("Workflow definition is valid.");
  return true;
}

function summarizeWorkflowStepValue(value) {
  if (!value) {
    return "no output";
  }
  if (value.kind === "text") {
    return describeStream(value);
  }
  if (value.kind === "table") {
    return `table rows (${pluralize(value.rows?.length ?? 0, "row")})`;
  }
  if (value.kind === "sequence-records") {
    return `${value.alphabet === "protein" ? "protein" : "DNA/RNA"} sequences (${pluralize(value.records?.length ?? 0, "record")})`;
  }
  if (value.kind === "orf-records") {
    return `ORFs (${pluralize(value.records?.length ?? 0, "record")})`;
  }
  if (value.kind === "collection") {
    return `set (${pluralize(value.items?.length ?? 0, "item")})`;
  }
  return value.kind ?? "unknown output";
}

function makeWorkflowStepOutputFilename(index, formatted) {
  const filename = formatted.filename || "sms3-workflow-step-output.txt";
  return filename.replace(/^sms3-workflow-output/, `sms3-workflow-step-${index + 1}`);
}

function renderWorkflowStepInspector(result, workflowDefinition = getActiveWorkflowDefinition()) {
  elements.workflowStepInspector.textContent = "";

  if (!result?.steps?.length) {
    return;
  }

  const details = document.createElement("details");
  details.className = "workflow-run-details";
  const summary = document.createElement("summary");
  summary.textContent = "Step outputs";
  details.append(summary);

  for (const [index, stepResult] of result.steps.entries()) {
    const item = document.createElement("div");
    item.className = "workflow-step-result";
    const stepLabel = document.createElement("span");
    stepLabel.className = "workflow-step-result-title";
    stepLabel.textContent = `Step ${index + 1}: ${describeWorkflowStep(stepResult.step, workflowDefinition)}`;
    const stepOutput = document.createElement("span");
    stepOutput.className = "workflow-step-result-value";
    stepOutput.textContent = `Produced: ${summarizeWorkflowStepValue(stepResult.value)}`;
    item.append(stepLabel, stepOutput);

    const formatted = formatWorkflowValue(stepResult.value, stepResult.result);
    const stepRawOutput = formatted.rawText || formatted.text || "";
    if (stepRawOutput) {
      const actions = document.createElement("div");
      actions.className = "workflow-step-result-actions output-action-row";
      if (getBaseMimeType(formatted.mimeType) !== "image/svg+xml") {
        const copyButton = document.createElement("button");
        copyButton.type = "button";
        copyButton.textContent = "Copy output";
        copyButton.addEventListener("click", async () => {
          await copyTextWithFeedback(copyButton, stepRawOutput);
          addWorkflowMessage(`Copied output from step ${index + 1}.`);
        });
        actions.append(copyButton);
      }
      const downloadButton = document.createElement("button");
      downloadButton.type = "button";
      downloadButton.textContent = "Download";
      downloadButton.addEventListener("click", () => {
        downloadText(
          stepRawOutput,
          makeWorkflowStepOutputFilename(index, formatted),
          formatted.mimeType || "text/plain;charset=utf-8"
        );
      });
      actions.append(downloadButton);
      item.append(actions);
    }

    if (stepResult.warnings.length > 0) {
      const warnings = document.createElement("ul");
      warnings.className = "reference-notes";
      for (const warning of stepResult.warnings) {
        const warningItem = document.createElement("li");
        warningItem.textContent = warning.message;
        warnings.append(warningItem);
      }
      item.append(warnings);
    }

    details.append(item);
  }

  elements.workflowStepInspector.append(details);
}

function appendWorkflowStep(...args) {
  return workflowBuilder.appendWorkflowStep(...args);
}

function openWorkflowAddStepDraft(...args) {
  return workflowBuilder.openWorkflowAddStepDraft(...args);
}

function cancelWorkflowAddStepDraft(...args) {
  return workflowBuilder.cancelWorkflowAddStepDraft(...args);
}

function removeWorkflowStep(...args) {
  return workflowBuilder.removeWorkflowStep(...args);
}

async function runAppTool(tool, input, options = {}, context = {}) {
  const { onProgress, signal } = context;
  if (signal?.aborted) {
    throw makeRunAbortError();
  }
  // Retrieval is bounded asynchronous I/O; keep its shared browser rate limiter and AbortSignal.
  if (tool.metadata.id === "get-data") return tool.run(input, options, context);
  const run = toolWorkerClient.runTool({
    toolId: tool.metadata.id,
    input,
    options,
    onProgress: (message) => {
      onProgress?.(message);
      if (state.workflowRun && signal === state.workflowRun.abortController.signal && context.step) {
        showWorkflowWorkerProgress(tool, context, message);
      }
    }
  });
  const abortActiveRun = () => run.cancel();
  signal?.addEventListener("abort", abortActiveRun, { once: true });
  if (state.workflowRun && signal === state.workflowRun.abortController.signal) {
    state.workflowRun.cancelActiveTool = run.cancel;
  }
  if (state.toolRun && signal === state.toolRun.abortController.signal) {
    state.toolRun.cancelActiveTool = run.cancel;
  }
  try {
    return await run.promise;
  } finally {
    signal?.removeEventListener("abort", abortActiveRun);
    if (state.workflowRun?.cancelActiveTool === run.cancel) {
      state.workflowRun.cancelActiveTool = null;
    }
    if (state.toolRun?.cancelActiveTool === run.cancel) {
      state.toolRun.cancelActiveTool = null;
    }
  }
}

async function runSelectedWorkflow() {
  if (state.workflowRun) {
    return;
  }
  const abortController = new AbortController();
  state.workflowRun = {
    abortController,
    cancelActiveTool: null
  };
  const runState = state.workflowRun;
  const isCurrent = () => state.workflowRun === runState && state.activeView === "workflow";
  state.workflowRunSummary = {
    status: "Running",
    output: "",
    stepCount: 0
  };
  renderWorkflowView();
  setWorkflowRunning(true);
  try {
    const workflow = makeRunnableWorkflow();
    clearWorkflowOutput();
    state.workflowRunSummary = {
      status: "Running",
      output: "",
      stepCount: 0
    };
    renderWorkflowView();
    addWorkflowMessage("Running workflow...");
    const result = await runWorkflow(workflow, {
      tools,
      runTool: runAppTool,
      signal: abortController.signal,
      onStepStart: (step, index, total) => {
        if (!isCurrent()) return;
        elements.workflowMessages.textContent = "";
        addWorkflowMessage(getWorkflowStepRunStatus(step, index, total));
      }
    });
    if (!isCurrent()) return;
    const formatted = formatWorkflowValue(result.value, result.steps.at(-1)?.result);
    const inputStep = workflow.steps.find((step) => step.type === "input");
    const workflowSource = inputStep?.workspaceSource;
    const outputStep = workflow.steps.at(-1);
    const outputUsesWorkspaceSourceDirectly = Boolean(
      workflowSource &&
      outputStep?.type === "tool" &&
      (
        outputStep.input?.from === inputStep.id ||
        (!outputStep.input && workflow.steps.indexOf(outputStep) === workflow.steps.indexOf(inputStep) + 1)
      )
    );
    if (outputUsesWorkspaceSourceDirectly) {
      const workspaceLayerContext = {
        sequenceId: workflowSource.id,
        alphabet: workflowSource.alphabet
      };
      formatted.viewer = attachWorkspaceFeatureLayersToViewer(
        formatted.viewer,
        state.workspaceFeatureLayers,
        workspaceLayerContext
      );
      formatted.sequenceExtractor = attachWorkspaceFeatureLayersToViewer(
        formatted.sequenceExtractor,
        state.workspaceFeatureLayers,
        workspaceLayerContext
      );
    }
    state.workflowRunSummary = {
      status: "Completed",
      output: formatted.summary?.replace(/^Workflow output:\s*/i, "") || formatted.outputLabel || "",
      stepCount: result.steps.length
    };
    renderWorkflowView();
    const hasWorkflowVisual = Boolean(formatted.handoff || formatted.filePreview || formatted.svg || formatted.viewer || formatted.figure || formatted.proteinFigure || formatted.proteinStructure || formatted.sequenceLogo || formatted.sequenceExtractor || formatted.treeViewer || formatted.graphicEditor || formatted.alignedSequence || formatted.textTableImage || formatted.plateLayout);
    elements.workflowOutput.value = formatted.text;
    elements.workflowOutput.dataset.rawOutput = formatted.rawText;
    elements.workflowOutput.dataset.filename = formatted.filename ?? "sms3-workflow-output.txt";
    elements.workflowOutput.dataset.mimeType = formatted.mimeType ?? "text/plain";
    elements.workflowOutput.dataset.visualOutput = hasWorkflowVisual ? "true" : "false";
    setOutputSequenceSearch("workflow", formatted.text, formatted.sequenceSearch);
    elements.workflowOutputSummary.textContent = formatted.summary;
    setOutputFormatLabel("workflow", formatted.outputLabel);
    renderWorkflowTableOutput(formatted.tableStream, Boolean(formatted.tableStream));
    await Promise.resolve(renderVisualOutput("workflow", formatted.svg, {
      filePreview: formatted.filePreview,
      viewer: formatted.viewer,
      figure: formatted.figure,
      proteinFigure: formatted.proteinFigure,
      proteinStructure: formatted.proteinStructure,
      sequenceLogo: formatted.sequenceLogo,
      sequenceExtractor: formatted.sequenceExtractor,
      treeViewer: formatted.treeViewer,
      graphicEditor: formatted.graphicEditor,
      alignedSequence: formatted.alignedSequence,
      textTableImage: formatted.textTableImage,
      plateLayout: formatted.plateLayout,
      editorDocument: formatted.editorDocument,
      signal: abortController.signal
    }));
    if (!isCurrent() || abortController.signal.aborted) throw makeRunAbortError("Workflow run was cancelled.");
    elements.workflowOutput.hidden = Boolean(formatted.tableStream || hasWorkflowVisual);
    setOutputSearchRowVisible("workflow", Boolean(formatted.tableStream || (!hasWorkflowVisual && formatted.text)));
    updateOutputActions("workflow", {
      hidden: Boolean(formatted.handoff || formatted.filePreview || formatted.tableStream || formatted.graphicEditor || formatted.alignedSequence || formatted.textTableImage || formatted.plateLayout || formatted.proteinFigure || formatted.sequenceLogo),
      mimeType: formatted.mimeType,
      label: formatted.outputLabel
    });
    elements.workflowMessages.textContent = "";
    renderWorkflowStepInspector(result, workflow);
    workflowHandoffController = new AbortController();
    const handoffs = result.steps.flatMap((step, index) => {
      const plans = step.result?.handoff ? [step.result.handoff] : (step.result?.mappedResults ?? []).flatMap(item => item.handoff ? [item.handoff] : []);
      return plans.map((plan, itemIndex) => ({ plan, title: `Step ${index + 1}: Send Data${plans.length > 1 ? ` · Record ${itemIndex + 1}` : ''}` }));
    });
    for (const { plan, title } of handoffs) appendHandoffActions(elements.workflowMessages, plan, workflowHandoffController.signal, handoffs.length > 1 ? title : '');
    addWorkflowMessage(`Ran ${pluralize(result.steps.length, "step")}.`);
    appendOutputDetails(elements.workflowMessages, getWorkflowOutputDetails(result, formatted));
    const sourceRecord = outputUsesWorkspaceSourceDirectly
      ? state.workspaceSequences.find(record => record.id === workflowSource.id)
      : null;
    appendWorkflowWorkspacePromotionActions(elements.workflowMessages, result, workflow, sourceRecord);
    appendWarningSummary(
      elements.workflowMessages,
      result.warnings,
      (warning) => `${warning.stepId}: ${warning.message}`
    );
    renderOutputSearch("workflow");
  } catch (error) {
    if (!isCurrent()) return;
    clearWorkflowOutput();
    if (error.name === "AbortError" || abortController.signal.aborted) {
      state.workflowRunSummary = {
        status: "Cancelled",
        output: "",
        stepCount: 0
      };
      renderWorkflowView();
      addWorkflowMessage("Workflow run cancelled.");
    } else {
      state.workflowRunSummary = {
        status: "Error",
        output: "",
        stepCount: 0
      };
      renderWorkflowView();
      addWorkflowMessage(`Could not run workflow: ${error.message}`, "warning");
    }
  } finally {
    if (state.workflowRun === runState) {
      state.workflowRun = null;
      setWorkflowRunning(false);
    }
  }
}

async function displayToolResult(result, inputText, options, isCurrent = () => true, signal = null, source = null) {
  if (!isCurrent()) return;
  // Retain material import warnings (for example ignored Excel worksheets) with
  // results only while the same tool and unchanged imported source are in use.
  const imported = source?.toolId === state.selectedTool.metadata.id && source.text === inputText ? source : null;
  if (imported?.warnings.length) {
    const warnings = [...(result.warnings ?? [])];
    for (const message of imported.warnings) if (!warnings.some(w => (typeof w === "string" ? w : w.message) === message)) warnings.push(message);
    result = { ...result, warnings, streams: { ...result.streams, warnings: makeWarningsStream(warnings) } };
  }
  const description = await buildToolOutputDescription(result, inputText, options, imported);
  if (!isCurrent()) return;
  if (signal?.aborted) throw makeRunAbortError();
  state.currentToolDescription = description;
  await renderGeneratedToolOutputChoice(result, { signal });
  if (!isCurrent()) return;
  if (signal?.aborted) throw makeRunAbortError();
  updateResultOptionChoices(elements.toolOptions, state.selectedTool.metadata, result.streams);
  renderMessages(result);
}

async function runSelectedTool() {
  editorRecoveryEpoch++;
  if (state.toolRun) {
    return;
  }
  if (["alignment-viewer", "sam-bam-summary-region-viewer"].includes(state.selectedTool?.metadata?.id)) {
    state.alignmentViewerHistorySession += 1;
  }
  const tool = state.selectedTool;
  const abortController = new AbortController();
  state.toolRun = {
    abortController,
    cancelActiveTool: null
  };
  const runState = state.toolRun;
  const isCurrent = () => state.toolRun === runState && state.selectedTool === tool && state.activeView === "tool";
  setToolRunning(true);
  resetToolOutputViewer("Run is in progress...");
  try {
    elements.messages.textContent = "";
    addMessage(getToolRunStatus(tool));
    const workspaceValidation = workspaceInputSources.getToolWorkspaceSelectionValidation(tool);
    if (!workspaceValidation.valid && !identifierInput.replacesWholeInput()) {
      throw new Error(workspaceValidation.message);
    }
    const retrieved = await identifierInput.resolve(abortController.signal);
    if (!isCurrent()) return;
    if (abortController.signal.aborted) throw makeRunAbortError();
    const inputText = getSelectedToolInputText();
    const options = getOptions();
    const imported = state.inputImport;
    const result = await runAppTool(tool, inputText, options, {
        signal: abortController.signal,
        onProgress: (message) => {
          if (!isCurrent()) return;
          const detail = describeWorkerProgress(tool, message);
          if (!detail) {
            return;
          }
          elements.messages.textContent = "";
          addMessage(detail);
        }
      });
    if (retrieved.length) result.downloads = [...(result.downloads ?? []), ...identifierDownloads(retrieved)];
    await displayToolResult(
      result,
      inputText,
      options,
      isCurrent,
      abortController.signal,
      imported
    );
    if (isCurrent()) {
      trackPlausibleToolRun(tool.metadata, appVersion);
    }
  } catch (error) {
    if (!isCurrent()) return;
    if (error.name === "AbortError" || abortController.signal.aborted) {
      resetToolOutputViewer(`${tool.metadata.name} run cancelled. Input and settings were kept.`);
      addMessage(`${tool.metadata.name} run cancelled.`);
    } else {
      resetToolOutputViewer("Run did not produce output.");
      addMessage(`Could not run ${tool.metadata.name}: ${error.message}`, "warning");
    }
  } finally {
    if (state.toolRun === runState) {
      state.toolRun = null;
      setToolRunning(false);
    }
  }
}

async function loadInputFile(file) {
  if (await tryOpenEditorDocumentFile(file)) return;
  if (!file) {
    return;
  }

  if (getDirectInputFileOptionId(state.selectedTool)) {
    workspaceInputSources.setToolSourceMode(state.selectedTool?.metadata?.id, "paste");
    setDirectInputFile(file, state.selectedTool);
    workspaceInputSources.renderToolSource();
    addMessage(`Selected ${file.name || "local file"} (${Number(file.size ?? 0).toLocaleString()} bytes).`);
    return;
  }

  if (selectedToolLimitIsEnforced("standardFileUploadLimit") && file.size > STANDARD_BROWSER_FILE_BYTES) {
    addMessage(`${file.name}: file is larger than 25 MiB.`, "warning");
    return;
  }

  try {
    workspaceInputSources.setToolSourceMode(state.selectedTool?.metadata?.id, "paste");
    const importMessages = [];
    let worksheet;
    elements.sequenceInput.value = state.selectedTool.metadata.graphicInput ? await readGraphicFile(file, state.selectedTool.metadata.graphicInput) : await readToolInputFileText(
      file,
      { ...selectedToolTextReadOptions((...args) => importMessages.push(args)), onWorksheet: name => { worksheet = name; } }
    );
    state.inputImport = { filename: file.name, worksheet, toolId: state.selectedTool.metadata.id, text: elements.sequenceInput.value,
      warnings: importMessages.filter(([, level]) => level === "warning").map(([message]) => message) };
    if (isMarkdownNotebookSelected()) {
      elements.markdownInputFileName.value = markdownFilenameFromLoadedFile(file.name);
      setMarkdownInputStatus(`Loaded ${file.name}. Click Run to start editing.`);
      const workspaceFilename = getMarkdownWorkspaceControl("fileName");
      if (workspaceFilename) {
        workspaceFilename.value = markdownFilenameFromLoadedFile(file.name);
      }
      syncMarkdownWorkspaceFromSource(`Opened ${file.name}`);
    }
    if (isSamBamSummaryRegionViewerTool()) {
      updateSamBamInputModeUi();
    }
    if (isVcfTabbedInputTool()) {
      updateVcfInputModeUi();
    }
    if (isAlignmentViewerTool()) {
      updateAlignmentViewerInputUi();
    }
    if (isFastaSourceTabbedTool()) {
      updateFastaSourceInputUi();
    }
    if (isFastaRegionExtractorTool()) {
      updateFastaRegionExtractorSourceUi();
    }
    if (isProteinStructureViewerTool()) {
      updateProteinStructureViewerUi();
    }
    clearToolOutput();
    updateInputActionButtons({ previewTable: true });
    workspaceInputSources.renderToolSource();
    updateToolOptionSuggestions({ autofillColumns: true });
    for (const args of importMessages) addMessage(...args);
    addMessage(`Loaded ${file.name} (${file.size.toLocaleString()} bytes).`);
  } catch (error) {
    const detail = error?.message ? ` ${error.message}` : "";
    addMessage(`${file.name}: could not read this file as text.${detail}`, "warning");
  }
}

function wirePageHelpPopovers() {
  document.querySelectorAll(".page-help").forEach((help) => {
    const popover = help.nextElementSibling;
    if (!popover?.classList?.contains("option-help-popover")) {
      return;
    }
    const positionPopover = () => positionPageHelpPopover(help, popover);
    help.addEventListener("mouseenter", positionPopover);
    help.addEventListener("focus", positionPopover);
    help.addEventListener("click", positionPopover);
  });
}

function positionPageHelpPopover(help, popover) {
  popover.style.setProperty("--option-help-left", "0px");
  popover.style.setProperty("--option-help-top", "0px");
  const helpRect = help.getBoundingClientRect();
  const width = popover.offsetWidth || 320;
  const height = popover.offsetHeight || 64;
  const margin = 12;
  const preferredLeft = helpRect.left;
  const preferredTop = helpRect.bottom + 8;
  const maxLeft = Math.max(margin, window.innerWidth - width - margin);
  const left = Math.min(Math.max(margin, preferredLeft), maxLeft);
  let top = preferredTop;
  if (top + height + margin > window.innerHeight) {
    top = helpRect.top - height - 8;
  }
  top = Math.max(margin, top);
  popover.style.setProperty("--option-help-left", `${left}px`);
  popover.style.setProperty("--option-help-top", `${top}px`);
}

elements.toolSearch.addEventListener("input", renderToolList);
wirePageHelpPopovers();
for (const homeLink of [elements.appSuiteHomeLink, elements.appHomeLink]) {
  homeLink.addEventListener("click", (event) => {
    if (
      event.defaultPrevented
      || event.button !== 0
      || event.metaKey
      || event.ctrlKey
      || event.shiftKey
      || event.altKey
    ) {
      return;
    }
    event.preventDefault();
    selectHome();
  });
}
elements.homeLink.addEventListener("click", () => {
  selectHome();
});
elements.showcaseLink.addEventListener("click", () => {
  selectReference(SHOWCASE_REFERENCE_ID, { revealInSidebar: true });
});
elements.workflowLink.addEventListener("click", () => {
  selectWorkflow();
});
elements.workspaceLink.addEventListener("click", () => {
  selectWorkspace();
});
elements.feedbackLink.addEventListener("click", () => {
  selectFeedback();
});
elements.toolFeedbackLink.addEventListener("click", () => {
  if (!state.selectedTool) {
    return;
  }
  const { metadata } = state.selectedTool;
  openFeedbackDialog(makeToolFeedbackDraft(metadata), `Feedback about ${metadata.name}`);
});
elements.feedbackSubject.addEventListener("input", updateFeedbackMailtoLink);
elements.feedbackMessage.addEventListener("input", updateFeedbackMailtoLink);
elements.feedbackCopy.addEventListener("click", copyPreparedFeedback);
elements.workflowRecipeTab.addEventListener("click", () => {
  setWorkflowSourceMode("recipe");
  requestAnimationFrame(focusWorkflowRecipePicker);
});
elements.workflowSavedTab.addEventListener("click", () => {
  setWorkflowSourceMode("saved");
});
elements.workflowPreset.addEventListener("change", () => {
  const selectedRecipeId = elements.workflowPreset.value;
  elements.workflowMessages.textContent = "";
  const canResetActiveWorkflow = Boolean(state.importedWorkflow || state.activeSavedWorkflowId);
  state.pendingWorkflowRecipe = selectedRecipeId === state.selectedWorkflow && !canResetActiveWorkflow
    ? ""
    : selectedRecipeId;
  updateWorkflowRecipeActionButton();
  const pendingRecipe = workflowPresets.find((item) => item.id === selectedRecipeId);
  if (state.pendingWorkflowRecipe) {
    addWorkflowMessage(`Selected recipe "${pendingRecipe?.name ?? "recipe"}". Click Load recipe to replace the current workflow.`);
  }
});
elements.workflowLoadRecipe.addEventListener("click", () => loadSelectedWorkflowRecipe({ focusPicker: true }));
elements.workflowLoadExample.addEventListener("click", loadWorkflowExample);
elements.workflowClearInput.addEventListener("click", clearWorkflowInput);
elements.workflowInput.addEventListener("input", () => {
  retireWorkflowRun();
  updateInputActionButtons();
  workflowBuilder.refreshWorkflowFeatureOptions();
});
elements.workflowSavedSelect.addEventListener("change", updateSavedWorkflowActionButtons);
elements.workflowSaveCurrent.addEventListener("click", saveCurrentWorkflowToLibrary);
elements.workflowLoadSaved.addEventListener("click", loadSavedWorkflowFromLibrary);
elements.workflowDeleteSaved.addEventListener("click", deleteSavedWorkflowFromLibrary);
elements.workflowExportJson.addEventListener("click", copyWorkflowDefinitionToEditor);
elements.workflowImportJson.addEventListener("click", importWorkflowJson);
const workflowFileInput = document.querySelector("#workflowFileInput");
workflowFileInput.addEventListener("change", async () => {
  await loadWorkflowFile(workflowFileInput.files?.[0]);
  workflowFileInput.value = "";
});
const workflowFileDropZone = document.querySelector("#workflowFileDropZone");
workflowFileDropZone.addEventListener("dragover", event => {
  event.preventDefault();
  workflowFileDropZone.classList.add("drag-over");
});
workflowFileDropZone.addEventListener("dragleave", () => workflowFileDropZone.classList.remove("drag-over"));
workflowFileDropZone.addEventListener("drop", async event => {
  event.preventDefault();
  workflowFileDropZone.classList.remove("drag-over");
  await loadWorkflowFile(event.dataTransfer.files?.[0]);
});
elements.workflowValidateJson.addEventListener("click", validateWorkflowJsonFromEditor);
elements.workflowAddStepType.addEventListener("change", renderWorkflowBuilderControls);
elements.workflowAddTool.addEventListener("change", renderWorkflowBuilderControls);
elements.workflowOpenAddStep.addEventListener("click", openWorkflowAddStepDraft);
elements.workflowCancelAddStep.addEventListener("click", cancelWorkflowAddStepDraft);
elements.workflowAppendStep.addEventListener("click", appendWorkflowStep);
elements.runWorkflow.addEventListener("click", runSelectedWorkflow);
elements.cancelWorkflow.addEventListener("click", cancelSelectedWorkflowRun);
elements.workflowCopyOutput.addEventListener("click", async () => {
  await copyTextWithFeedback(elements.workflowCopyOutput, elements.workflowOutput.dataset.rawOutput || elements.workflowOutput.value);
});

elements.workflowDownloadOutput.addEventListener("click", () => {
  downloadText(
    elements.workflowOutput.dataset.rawOutput || elements.workflowOutput.value,
    elements.workflowOutput.dataset.filename || "sms3-workflow-output.txt",
    elements.workflowOutput.dataset.mimeType || "text/plain"
  );
});
elements.workflowOutputSearch.addEventListener("input", () => queueOutputSearch("workflow"));
elements.workflowOutputSearchMode.addEventListener("change", () => renderOutputSearch("workflow"));
elements.workflowOutputSearchPrevious.addEventListener("click", () => moveOutputSearch("workflow", -1));
elements.workflowOutputSearchNext.addEventListener("click", () => moveOutputSearch("workflow", 1));
keepOutputSearchButtonFromScrollingPage(elements.workflowOutputSearchPrevious);
keepOutputSearchButtonFromScrollingPage(elements.workflowOutputSearchNext);
elements.loadExample.addEventListener("click", loadSelectedToolExample);
elements.clearInput.addEventListener("click", clearToolInputOutput);
elements.sequenceInput.addEventListener("input", () => {
  state.inputImport = null;
  if (getCurrentDirectInputFile(state.selectedTool)) {
    clearDirectInputFile();
  }
  updateInputActionButtons();
  updateToolOptionSuggestions({ autofillColumns: true });
  updateSamBamInputModeUi();
  updateVcfInputModeUi();
  updateAlignmentViewerInputUi();
  updateFastaSourceInputUi();
  updateFastaRegionExtractorSourceUi();
  updateBiologicalRecordFormatConverterInputUi();
  updateProteinStructureViewerUi();
  if (isMarkdownNotebookSelected()) {
    setMarkdownInputStatus("Unsaved changes");
  }
});
elements.toolOptions.addEventListener("input", (event) => {
  if (event.target?.dataset?.autofilledColumn === "true") {
    event.target.dataset.autofilledColumn = "false";
  }
  updateToolOptionSuggestions();
  updateSamBamInputModeUi();
  updateVcfInputModeUi();
  updateAlignmentViewerInputUi();
  updateFastaSourceInputUi();
  updateFastaRegionExtractorSourceUi();
  updateBiologicalRecordFormatConverterInputUi();
  updateProteinStructureViewerUi();
  sangerTraceWorkspace.update();
  updatePcrPrimerDesignUi();
  if (
    (event.target?.name === "inputFormat" || event.target?.id === "inputFormat") &&
    isSequenceExtractorTool()
  ) {
    loadSequenceExtractorModeExampleIfSafe();
    clearToolOutput();
  }
});
elements.toolOptions.addEventListener("change", (event) => {
  updateSplitInputAddButtonVisibility();
  handleProteinStructureChainControlChange(event.target);
  refreshSplitTableInputPreviews();
  updateToolOptionSuggestions();
  updateSamBamInputModeUi();
  updateVcfInputModeUi();
  updateAlignmentViewerInputUi();
  updateFastaSourceInputUi();
  updateFastaRegionExtractorSourceUi();
  updateBiologicalRecordFormatConverterInputUi();
  updateProteinStructureViewerUi();
  sangerTraceWorkspace.update();
  updatePcrPrimerDesignUi({
    applyPreset: event.target?.name === "designPreset" || event.target?.id === "designPreset"
  });
  if (
    (event.target?.name === "inputFormat" || event.target?.id === "inputFormat") &&
    isGffGtfFeatureExtractorTool()
  ) {
    loadGffGtfFeatureExtractorModeExampleIfSafe();
    clearToolOutput();
  }
  if (
    (event.target?.name === "inputFormat" || event.target?.id === "inputFormat") &&
    isSequenceExtractorTool()
  ) {
    loadSequenceExtractorModeExampleIfSafe();
    clearToolOutput();
  }
  updateMarkdownInputUi();
});
elements.toolOptions.addEventListener("click", (event) => {
  if (queueProteinStructureChainControlUpdate(event.target)) {
    return;
  }
});
// Local source controls refresh when analysis options change. Reapply the
// selected identifier tab after those updates without changing local drafts.
elements.toolOptions.addEventListener('input', identifierInput.refresh);
elements.toolOptions.addEventListener('change', identifierInput.refresh);
elements.markdownSaveDraft.addEventListener("click", async () => {
  try {
    await saveMarkdownNotebookDraft({
      markdown: elements.sequenceInput.value,
      filename: getMarkdownInputFilename()
    });
    setMarkdownInputStatus(`Saved ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
  } catch (error) {
    setMarkdownInputStatus(error.message || "Draft save failed");
  }
});
elements.markdownLoadDraft.addEventListener("click", async () => {
  try {
    const draft = await loadMarkdownNotebookDraft();
    if (!draft) {
      setMarkdownInputStatus("No saved draft found");
      return;
    }
    elements.sequenceInput.value = draft.markdown ?? "";
    elements.markdownInputFileName.value = normalizeMarkdownFilename(draft.filename);
    elements.sequenceInput.dispatchEvent(new Event("input", { bubbles: true }));
    setMarkdownInputStatus(`Loaded draft from ${new Date(draft.updatedAt).toLocaleString()}`);
  } catch (error) {
    setMarkdownInputStatus(error.message || "Draft load failed");
  }
});
elements.markdownCopyInput.addEventListener("click", async () => {
  await copyTextWithFeedback(elements.markdownCopyInput, elements.sequenceInput.value);
  setMarkdownInputStatus("Copied Markdown");
});
elements.markdownDownloadInput.addEventListener("click", () => {
  downloadText(elements.sequenceInput.value, getMarkdownInputFilename(), "text/markdown;charset=utf-8");
  setMarkdownInputStatus("Downloaded Markdown");
});
elements.cancelTool.addEventListener("click", cancelSelectedToolRun);
elements.restoreDefaults.addEventListener("click", restoreCurrentToolDefaults);
elements.fileInput.addEventListener("change", async () => {
  await loadInputFile(elements.fileInput.files?.[0]);
  elements.fileInput.value = "";
});
elements.dropZone.addEventListener("dragover", (event) => {
  event.preventDefault();
  elements.dropZone.classList.add("drag-over");
});
elements.dropZone.addEventListener("dragleave", () => {
  elements.dropZone.classList.remove("drag-over");
});
elements.dropZone.addEventListener("drop", async (event) => {
  event.preventDefault();
  elements.dropZone.classList.remove("drag-over");
  await loadInputFile(event.dataTransfer.files?.[0]);
});
elements.runTool.addEventListener("click", runSelectedTool);
elements.copyOutput.addEventListener("click", async () => {
  await copyTextWithFeedback(elements.copyOutput, elements.toolOutput.dataset.rawOutput || elements.toolOutput.value);
});
elements.outputSearch.addEventListener("input", () => queueOutputSearch("tool"));
elements.outputSearchMode.addEventListener("change", () => renderOutputSearch("tool"));
elements.outputSearchPrevious.addEventListener("click", () => moveOutputSearch("tool", -1));
elements.outputSearchNext.addEventListener("click", () => moveOutputSearch("tool", 1));
keepOutputSearchButtonFromScrollingPage(elements.outputSearchPrevious);
keepOutputSearchButtonFromScrollingPage(elements.outputSearchNext);
elements.downloadOutput.addEventListener("click", () => {
  downloadText(
    elements.toolOutput.dataset.rawOutput || elements.toolOutput.value,
    elements.toolOutput.dataset.filename || "sms3-output.txt",
    elements.toolOutput.dataset.mimeType || "text/plain",
    { exactFilename: elements.toolOutput.dataset.exactFilename === "true" }
  );
});
elements.downloadPngOutput.addEventListener("click", async () => {
  const svg = elements.toolOutput.dataset.pngOutput || elements.toolOutput.dataset.rawOutput || elements.toolOutput.value;
  if (!svg) {
    return;
  }
  elements.downloadPngOutput.disabled = true;
  try {
    await downloadSvgAsPng(svg, getPngFilename(elements.toolOutput.dataset.filename || "sms3-output.svg"));
  } catch (error) {
    addMessage(error.message, "warning");
  } finally {
    elements.downloadPngOutput.disabled = false;
  }
});
appLayout.mount();
window.addEventListener("popstate", applyRouteFromHash);
window.addEventListener("hashchange", applyRouteFromHash);

appLayout.applyStoredTheme();
appLayout.applyStoredSidebarState();
loadAppVersion();
if (!applyRouteFromHash()) {
  renderActiveView();
  renderSelectedTool();
  renderToolList();
  renderReferenceList();
  renderSelectedReference();
  renderFeedbackTemplates();
  renderWorkflowView();
  renderWorkspaceView();
  loadSelectedToolExample();
}
refreshSavedWorkflowList();
refreshWorkspaceSequences();


async function openEditorDocument(doc, {recovered = false} = {}) {
  if (doc?.format === "sms3-tree-document") {
    doc = {format: "sms3-editor-document", version: 1, tool: "tree-viewer", source: {document: doc}, state: {document: doc}};
  }
  doc = parseEditorDocument(JSON.stringify(doc));
  if (IMAGE_EDITOR_TOOLS.includes(doc.tool)) layoutImage(doc.state.image, measureImageText);
  if (doc.tool === "tree-viewer") {
    const {validateTreeDocument} = await import("../../packages/tree-viewer/src/core/schema.js");
    validateTreeDocument(doc.state.document);
  }
  if (doc.tool === 'workflow') {
    const errors = validateWorkflowDefinition(doc.state.workflow, {tools});
    if (errors.length) throw new Error(errors.join(' '));
    selectWorkflow(state.selectedWorkflow, {recover:false});
    workflowExampleLoadRequest++;
    workspaceInputSources.setWorkflowInputSourceMode("paste");
    workflowBuilder.setWorkflowDefinition(doc.state.workflow);
    elements.workflowInput.value = String(doc.state.input || '');
    renderWorkflowView();
    workflowDocumentSession.changed('Open document'); await workflowDocumentSession.flush();
    return;
  }
  const tool = tools.find(item => item.metadata.id === doc.tool);
  if (!tool) throw new Error('This document needs a tool that is not installed.');
  if (state.selectedTool !== tool || state.activeView !== 'tool') selectTool(tool, {recover:false});
  editorRecoveryEpoch++;
  if (state.toolRun) {
    state.toolRun.abortController.abort();
    state.toolRun.cancelActiveTool?.();
    state.toolRun = null;
    setToolRunning(false);
  }
  clearToolOutput();
  if (IMAGE_EDITOR_TOOLS.includes(doc.tool)) {
    for (const [id, value] of Object.entries({ delimiter: doc.source.image.delimiter, hasHeader: doc.source.image.hasHeader })) setToolOptionValue(id, value);
    dispatchToolOptionChange('delimiter');
  }
  if (doc.tool === 'markdown-notebook') {
    elements.sequenceInput.value = doc.state.markdown || '';
    markdownWorkspace.render({...doc.state,__documentLoaded:true,__documentSource:doc.source});
  } else {
    const key = doc.tool === 'aligned-sequence-viewer' ? 'alignedSequence' : ['svg-editor','image-annotator'].includes(doc.tool) ? 'graphicEditor' : IMAGE_EDITOR_TOOLS.includes(doc.tool) ? 'textTableImage' : doc.tool === 'plate-layout-planner' ? 'plateLayout' : doc.tool === 'tree-viewer' ? 'treeViewer' : doc.tool === 'sequence-editor' ? 'sequenceEditor' : doc.tool === 'sequence-extractor' ? 'sequenceExtractor' : doc.tool.includes('genome-figure') ? 'figure' : 'sangerTrace';
    if (doc.tool === 'tree-viewer') elements.sequenceInput.value=JSON.stringify(doc.state.document,null,2);
    if (doc.tool === 'sequence-editor') elements.sequenceInput.value=String(doc.source.input||'');
    if (['aligned-sequence-viewer', 'plate-layout-planner', ...IMAGE_EDITOR_TOOLS, 'svg-editor', 'image-annotator'].includes(doc.tool)) elements.sequenceInput.value=doc.source.input;
    await Promise.resolve(renderVisualOutput('tool', null, {[key]:doc.source, editorDocument:doc}));
    elements.toolOutputEmpty.hidden = true;
  }
  addMessage(recovered ? 'Recovered your browser changes.' : 'Opened SMS3 document.');
  updateInputActionButtons({ previewTable: true });
}
window.addEventListener('sms3-open-editor-document', event => {
  openEditorDocument(event.detail).catch(error => addMessage(error.message, 'warning'));
});
async function tryOpenEditorDocumentFile(file, { multiple = false, isCurrent = () => true } = {}) {
  if (!file) return false;
  // Stop pending recovery before reading a newly selected file.
  editorRecoveryEpoch++;
  try {
    const doc = await readEditorDocumentFile(file);
    if (!isCurrent()) return true;
    if (!doc) return false;
    if (multiple) throw new Error("Load an SMS3 document by itself.");
    await openEditorDocument(doc);
  } catch (error) {
    if (isCurrent()) addMessage(error.message, 'warning');
  }
  return true;
}
elements.loadExample.addEventListener('click', () => editorRecoveryEpoch++);
elements.toolView.addEventListener('input', () => editorRecoveryEpoch++);

elements.workflowView.addEventListener("input", () => editorRecoveryEpoch++);
elements.workflowView.addEventListener("change", () => editorRecoveryEpoch++);
