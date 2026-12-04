import { renderAlignedSequenceViewer } from "./aligned-sequence-viewer-ui.js";
import { renderOrfExplorer } from "./orf-explorer-ui.js";
import { preserveRenderHeight } from "./preserve-render-height.js";
import {renderGraphicEditor} from './graphic-editor-ui.js';
import { renderTextTableImage } from './text-table-image-ui.js';
import { renderFilePreview } from './file-preview-ui.js';
import { ToolWorkerClient } from './worker-client.js';
import { getRetrievedWorkspaceValues } from '../core/retrieved-workspace-records.js';
import { updateOutputSearchControls } from './output-search-ui.js';
import { renderSangerPlotControls } from './sanger-plot-ui.js';
import { renderTreeViewer } from "./tree-viewer-ui.js";
import { copyTextWithFeedback } from "./copy-feedback.js";
import { renderPlateLayout } from "./plate-layout-ui.js";
import { describeStream, describeViewerStream, describeWorkflowStreamChoice } from "./workflow-stream-labels.js";
import { buildOutputDescriptionText, sha256Hex } from "./output-description.js";
import {
  saveWorkspaceBatch,
  saveWorkspaceSequenceLayerGroups
} from "./workspace-storage.js";
import {
  getResultWorkspaceFeatureLayerDrafts,
  getResultWorkspaceSequenceDrafts,
  getResultWorkspaceSequenceLayerGroups,
  getWorkflowWorkspaceFeatureLayerDrafts,
  getWorkflowWorkspaceSequenceDrafts,
  getWorkflowWorkspaceSequenceLayerGroups
} from "./workspace-promotion.js";
import {
  attachWorkspaceFeatureLayersToFigure,
  attachWorkspaceFeatureLayersToViewer
} from "../core/workspace-layers.js";
import {
  alignTsv,
  getDeclaredTableStream,
  getBaseMimeType,
  tableRowsToCsv,
  tableRowsToTsv,
  tableStreamToTsv
} from "./table-output-format.js";
import {
  findOutputMatches,
  getNextSearchIndex,
  getOutputHighlightModel,
  getOutputSearchCountText
} from "./output-search.js";
import {
  buildSequenceSearchDocument,
  inferSequenceSearchDescriptor
} from "../core/sequence-text-search.js";
import {
  getColumnPresetDefinitions,
  formatTableCellValue,
  getHiddenColumnsForPreset,
  getTableActionScopeText,
  getTableViewData as buildTableViewData,
  getVisibleTableColumns as getVisibleColumnsForTable
} from "./table-output-view-model.js";
import { downloadBlob, downloadText } from "./file-download.js";
import { serializeSvgElement } from "./svg-export.js";
import {
  cleanupRenderedCircularDnaViewer,
  renderCircularDnaViewer,
  snapshotRenderedCircularDnaViewer
} from "./dna-circular-viewer-canvas.js";
import {
  cleanupRenderedDnaViewer,
  renderDnaViewer,
  snapshotRenderedDnaViewer
} from "./dna-viewer-canvas.js";
import { renderProteinViewer } from "./protein-viewer-canvas.js";
import { renderProteinSequenceFigure } from "./protein-sequence-figure-ui.js";
import { renderSequenceLogo } from "./sequence-logo-ui.js";
import { renderGenomeFigure } from "./genome-figure-svg.js";
import { renderProteinStructureViewer } from "./protein-structure-viewer.js";
import { renderSangerTraceViewer } from "./sanger-trace-viewer.js";
import { renderSequenceEditorOutput } from "./sequence-editor-workspace-ui.js";
import { renderSequenceExtractorWorkspace } from "./sequence-extractor-workspace-ui.js";
import { loadMarkdownNotebookDraft, saveMarkdownNotebookDraft } from "./markdown-notebook-model.js";
import { renderObservablePlotPreview } from "./plot-preview-ui.js";
import { installVisualInspection } from "./visual-inspection.js";
import {
  createAlignmentViewerRegionHistory,
  renderAlignmentViewerRegionNavigation
} from "./alignment-viewer-region-ui.js";
import {
  formatViewerSequenceHeading,
  makeViewerSequenceInitialState,
  normalizeViewerSequenceChoices,
  renderViewerSequenceNavigation,
  supportsViewerSequenceNavigation,
  validateViewerSequenceRegionRequest
} from "./viewer-sequence-navigation-ui.js";
import {
  downloadStandalonePortableViewer,
  supportsPortableViewerExport
} from "./portable-viewer-export.js";

import { XLSX_EXPORT_CELL_LIMIT, XLSX_EXPORT_ROW_LIMIT } from "../core/tool-limit-options.js";
import { writeXlsxPreservingText } from "../core/xlsx-text-export.js";
export function createOutputShellController({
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
}) {
  const alignmentViewerRegionHistory = createAlignmentViewerRegionHistory();

function processedCounts(result) {
  const recordUnit = state.selectedTool?.metadata?.inputRecordUnit;
  if (recordUnit) return pluralize(result.recordsProcessed, recordUnit);
  return `${pluralize(result.recordsProcessed, "record")}, ${pluralize(result.basesProcessed, result.processedUnitLabel ?? "base")}`;
}

function renderMessages(result) {
  elements.messages.textContent = "";

  if (result.visual?.alignedSequence || result.visual?.graphicEditor || result.visual?.textTableImage) {
    appendOutputDetails(elements.messages, (result.notes ?? []).map(note => ["Run note", note]));
    if (result.visual?.alignedSequence && state.selectedTool?.metadata?.id !== "aligned-sequence-viewer") {
      appendToolDescriptionActions(elements.messages);
    }
    appendWarningSummary(elements.messages,result.warnings);
    return;
  }
  const summary = document.createElement("div");
  summary.className = "message info";
  summary.textContent = state.selectedTool?.metadata?.inputRecordUnit
    ? `${processedCounts(result)} processed.`
    : `${processedCounts(result)}, ${pluralize(result.charactersRemoved, "character")} removed.`;
  if (state.selectedTool?.metadata?.id === "tree-viewer" && result.visual?.treeViewer?.document) {
    const trees = result.visual.treeViewer.document.trees;
    let tips = 0, nodes = 0;
    for (const tree of trees) {
      const parents = new Set(tree.edges.map(edge => edge.parent));
      nodes += tree.nodes.length;
      tips += tree.nodes.filter(node => !parents.has(node.id)).length;
    }
    summary.textContent = `${pluralize(trees.length, "tree")} · ${pluralize(tips, "tip")} · ${pluralize(nodes, "node")}`;
  }
  if (result.visual?.previewStatus) summary.textContent = result.visual.previewStatus;
  elements.messages.append(summary);

  appendOutputDetails(elements.messages, getToolOutputDetails(result));
  appendToolDescriptionActions(elements.messages);
  appendAdditionalDownloadActions(elements.messages, result);
  appendRetrievedWorkspacePromotionActions(elements.messages, result.streams?.primary);
  appendWorkspacePromotionActions(elements.messages, result);
  appendWorkspaceFeatureLayerPromotionActions(elements.messages, result);
  appendWarningSummary(elements.messages, result.warnings);
}

function appendRetrievedWorkspacePromotionActions(parent, value) {
  const values = getRetrievedWorkspaceValues(value);
  if (!values.length) return false;
  const wrapper = document.createElement('div');
  wrapper.className = 'message workspace-promotion';
  const text = document.createElement('span');
  text.textContent = values.every(item => item.workspaceImport.format === 'fasta')
    ? 'Save retrieved sequences to use in other tools.'
    : 'Save retrieved records and their features to use in other tools.';
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Save to workspace';
  const status = document.createElement('span');
  status.className = 'workspace-promotion-status';
  status.setAttribute('role', 'status');
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'Cancel';
  cancel.hidden = true;
  const workspaceLink = document.createElement('a');
  workspaceLink.href = '#workspace=sequences';
  workspaceLink.textContent = 'Open Workspace';
  workspaceLink.hidden = true;
  button.addEventListener('click', async () => {
    button.disabled = true;
    status.textContent = 'Preparing records…';
    cancel.hidden = false;
    const worker = new ToolWorkerClient();
    let cancelled = false;
    const stop = () => { cancelled = true; worker.terminate(); };
    cancel.addEventListener('click', stop);
    const observer = new MutationObserver(() => { if (!wrapper.isConnected) stop(); });
    observer.observe(parent, { childList: true });
    try {
      const groups = [], warnings = [];
      for (const item of values) {
        const prepared = await worker.runTool({ toolId: 'workspace-import-retrieval', input: item.text, options: item.workspaceImport }).promise;
        groups.push(...prepared.groups);
        warnings.push(...prepared.warnings);
      }
      if (cancelled || !wrapper.isConnected) return;
      cancel.hidden = true;
      const saved = await saveWorkspaceSequenceLayerGroups(groups);
      status.textContent = `Saved ${pluralize(saved.sequences.length, 'record')}${saved.featureLayers.length ? ` and ${pluralize(saved.featureLayers.length, 'feature layer')}` : ''} to the workspace.`;
      workspaceLink.hidden = false;
      appendWarningSummary(wrapper, [...new Set(warnings)]);
      await refreshWorkspaceSequences();
    } catch (error) {
      status.textContent = cancelled ? 'Save cancelled.' : error?.message || 'Could not save retrieved records.';
      button.disabled = false;
    } finally {
      cancel.hidden = true;
      cancel.removeEventListener('click', stop);
      observer.disconnect();
      worker.terminate();
    }
  });
  wrapper.append(text, button, cancel, status, workspaceLink);
  parent.append(wrapper);
  return true;
}

function getWorkspaceSequenceDraftsFromResult(result) {
  return getResultWorkspaceSequenceDrafts(result, {
    sourceToolId: state.selectedTool?.metadata?.id ?? "",
    sourceToolName: state.selectedTool?.metadata?.name ?? ""
  });
}

function appendWorkspacePromotionActions(parent, result) {
  const drafts = getWorkspaceSequenceDraftsFromResult(result);
  if (drafts.length === 0) {
    return;
  }

  const wrapper = document.createElement("div");
  wrapper.className = "message workspace-promotion";
  const text = document.createElement("span");
  text.textContent = `Sequence output available: ${pluralize(drafts.length, "record")}.`;
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = drafts.length === 1 ? "Save to workspace" : "Save records to workspace";
  const status = document.createElement("span");
  status.className = "workspace-promotion-status";
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      await saveWorkspaceBatch({ sequences: drafts });
      status.textContent = `Saved ${pluralize(drafts.length, "sequence")} to the workspace.`;
      await refreshWorkspaceSequences();
    } catch (error) {
      status.textContent = error?.message || "Could not save sequence output.";
      button.disabled = false;
    }
  });
  wrapper.append(text, button, status);
  parent.append(wrapper);
}

function getWorkspaceFeatureLayerDraftsFromResult(result) {
  const workspaceContext = workspaceInputSources.getToolLayerContext(state.selectedTool);
  return getResultWorkspaceFeatureLayerDrafts(result, {
    ...workspaceContext,
    sourceToolId: state.selectedTool?.metadata?.id ?? "",
    sourceToolName: state.selectedTool?.metadata?.name ?? "",
    sourceStreamId: "visual.viewer",
    options: result.optionsUsed ?? {}
  });
}

function getWorkspaceSequenceLayerGroupsFromResult(result) {
  const workspaceContext = workspaceInputSources.getToolLayerContext(state.selectedTool);
  if (workspaceContext.sequenceId) {
    return [];
  }
  return getResultWorkspaceSequenceLayerGroups(result, {
    sourceToolId: state.selectedTool?.metadata?.id ?? "",
    sourceToolName: state.selectedTool?.metadata?.name ?? "",
    sourceStreamId: "visual.viewer",
    options: result.optionsUsed ?? {}
  });
}

function getSequenceLayerPromotionButtonText(sequenceCount, layerCount) {
  if (sequenceCount === 1 && layerCount === 1) {
    return "Create sequence and save layer";
  }
  if (sequenceCount === 1) {
    return "Create sequence and save layers";
  }
  return "Create sequences and save layers";
}

function appendWorkspaceFeatureLayerPromotionActions(parent, result) {
  const drafts = getWorkspaceFeatureLayerDraftsFromResult(result);
  if (drafts.length === 0) {
    return;
  }
  const sequenceLayerGroups = getWorkspaceSequenceLayerGroupsFromResult(result);
  const shouldCreateSequences = sequenceLayerGroups.length > 0;
  const layerCount = shouldCreateSequences
    ? sequenceLayerGroups.reduce((count, group) => count + group.layerDrafts.length, 0)
    : drafts.length;
  const sequenceCount = sequenceLayerGroups.length;

  const wrapper = document.createElement("div");
  wrapper.className = "message workspace-promotion workspace-layer-promotion";
  const text = document.createElement("span");
  text.textContent = shouldCreateSequences
    ? `Viewer output can create ${pluralize(sequenceCount, "workspace sequence")} and ${pluralize(layerCount, "feature layer")}.`
    : `Feature layer output available: ${pluralize(drafts.length, "layer")}.`;
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = shouldCreateSequences
    ? getSequenceLayerPromotionButtonText(sequenceCount, layerCount)
    : drafts.length === 1 ? "Save layer to workspace" : "Save layers to workspace";
  const status = document.createElement("span");
  status.className = "workspace-promotion-status";
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      if (shouldCreateSequences) {
        const saved = await saveWorkspaceSequenceLayerGroups(sequenceLayerGroups);
        status.textContent = `Created ${pluralize(saved.sequences.length, "sequence")} and saved ${pluralize(saved.featureLayers.length, "feature layer")} to the workspace.`;
      } else {
        await saveWorkspaceBatch({ featureLayers: drafts.map((draft) => ({ ...draft, id: "" })) });
        status.textContent = `Saved ${pluralize(drafts.length, "feature layer")} to the workspace.`;
      }
      await refreshWorkspaceSequences();
    } catch (error) {
      status.textContent = error?.message || "Could not save feature layer output.";
      button.disabled = false;
    }
  });
  wrapper.append(text, button, status);
  parent.append(wrapper);
}

function appendWorkflowWorkspacePromotionActions(parent, result, workflowDefinition = getActiveWorkflowDefinition(), sourceRecord) {
  if (appendRetrievedWorkspacePromotionActions(parent, result?.value)) return;
  const drafts = getWorkflowWorkspaceSequenceDrafts(result?.value, {
    sourceToolId: "workflow-builder",
    sourceToolName: workflowDefinition?.name ?? getSelectedWorkflowPreset().name ?? "Workflow",
    sourceStreamId: "workflow-output"
  });
  if (drafts.length === 0) {
    appendWorkflowFeatureLayerPromotionActions(parent, result, workflowDefinition, sourceRecord);
    return;
  }

  const wrapper = document.createElement("div");
  wrapper.className = "message workspace-promotion";
  const text = document.createElement("span");
  text.textContent = `Workflow sequence output available: ${pluralize(drafts.length, "record")}.`;
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = drafts.length === 1 ? "Save to workspace" : "Save records to workspace";
  const status = document.createElement("span");
  status.className = "workspace-promotion-status";
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      await saveWorkspaceBatch({ sequences: drafts });
      status.textContent = `Saved ${pluralize(drafts.length, "sequence")} to the workspace.`;
      await refreshWorkspaceSequences();
    } catch (error) {
      status.textContent = error?.message || "Could not save workflow output.";
      button.disabled = false;
    }
  });
  wrapper.append(text, button, status);
  parent.append(wrapper);

  appendWorkflowFeatureLayerPromotionActions(parent, result, workflowDefinition, sourceRecord);
}

function appendWorkflowFeatureLayerPromotionActions(parent, result, workflowDefinition, sourceRecord) {
  const records = result?.value?.viewer?.records;
  const reuseSource = sourceRecord && records?.length === 1 &&
    records[0].sequence?.toUpperCase() === sourceRecord.sequence.toUpperCase();
  const context = {
    sourceToolId: "workflow-builder",
    sourceToolName: workflowDefinition?.name ?? getSelectedWorkflowPreset().name ?? "Workflow",
    sourceStreamId: "workflow-output"
  };
  const drafts = getWorkflowWorkspaceFeatureLayerDrafts(result?.value, {
    ...context,
    sequenceId: reuseSource ? sourceRecord.id : "",
    sequenceHash: reuseSource ? sourceRecord.sequenceHash ?? "" : ""
  });
  if (drafts.length === 0) return;
  const sequenceLayerGroups = reuseSource ? [] : getWorkflowWorkspaceSequenceLayerGroups(result?.value, context);
  const shouldCreateSequences = sequenceLayerGroups.length > 0;
  const layerCount = shouldCreateSequences
    ? sequenceLayerGroups.reduce((count, group) => count + group.layerDrafts.length, 0)
    : drafts.length;
  const sequenceCount = sequenceLayerGroups.length;

  const wrapper = document.createElement("div");
  wrapper.className = "message workspace-promotion workspace-layer-promotion";
  const text = document.createElement("span");
  text.textContent = shouldCreateSequences
    ? `Workflow viewer output can create ${pluralize(sequenceCount, "workspace sequence")} and ${pluralize(layerCount, "feature layer")}.`
    : `Workflow feature layer output available: ${pluralize(drafts.length, "layer")}.`;
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = shouldCreateSequences
    ? getSequenceLayerPromotionButtonText(sequenceCount, layerCount)
    : drafts.length === 1 ? "Save layer to workspace" : "Save layers to workspace";
  const status = document.createElement("span");
  status.className = "workspace-promotion-status";
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      if (shouldCreateSequences) {
        const saved = await saveWorkspaceSequenceLayerGroups(sequenceLayerGroups);
        status.textContent = `Created ${pluralize(saved.sequences.length, "sequence")} and saved ${pluralize(saved.featureLayers.length, "feature layer")} to the workspace.`;
      } else {
        await saveWorkspaceBatch({ featureLayers: drafts.map((draft) => ({ ...draft, id: "" })) });
        status.textContent = `Saved ${pluralize(drafts.length, "feature layer")} to the workspace.`;
      }
      await refreshWorkspaceSequences();
    } catch (error) {
      status.textContent = error?.message || "Could not save workflow feature layer output.";
      button.disabled = false;
    }
  });
  wrapper.append(text, button, status);
  parent.append(wrapper);
}

function appendWarningSummary(parent, warnings, formatter = (warning) => warning) {
  if (!warnings?.length) {
    return;
  }

  const details = document.createElement("details");
  details.className = "message warning warning-summary";

  const summary = document.createElement("summary");
  summary.textContent = pluralize(warnings.length, "warning");
  details.append(summary);

  const list = document.createElement("ul");
  for (const warning of warnings) {
    const item = document.createElement("li");
    item.textContent = formatter(warning);
    list.append(item);
  }
  details.append(list);
  parent.append(details);
}

function describeStructuredOutput(id, stream) {
  if (!stream) {
    return id;
  }
  const label = describeWorkflowStreamChoice({ id, ...stream });
  if (stream.kind === "table") {
    return `${label}: ${pluralize(stream.rows?.length ?? 0, "row")}, ${pluralize(stream.columns?.length ?? 0, "column")}`;
  }
  if (stream.kind === "sequence-records") {
    return `${label}: ${pluralize(stream.records?.length ?? 0, "record")}`;
  }
  if (stream.kind === "warnings") {
    return `${label}: ${pluralize(stream.warnings?.length ?? 0, "warning")}`;
  }
  if (stream.kind === "text") {
    return `${label}: ${describeStream(stream)}`;
  }
  if (stream.kind === "collection") {
    return `${label}: set with ${pluralize(stream.items?.length ?? 0, "item")}`;
  }
  if (stream.records) {
    return `${label}: ${describeStream(stream)} (${pluralize(stream.records.length, "record")})`;
  }
  return `${label}: ${describeStream(stream)}`;
}

function appendOutputDetails(parent, detailsRows) {
  const rows = detailsRows.filter(Boolean);
  if (rows.length === 0) {
    return;
  }

  const details = document.createElement("details");
  details.className = "message output-details";
  const summary = document.createElement("summary");
  summary.textContent = "Output details";
  details.append(summary);

  const list = document.createElement("dl");
  for (const [label, value] of rows) {
    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");
    description.textContent = value;
    list.append(term, description);
  }
  details.append(list);
  parent.append(details);
}

function appendToolDescriptionActions(parent) {
  if (!state.currentToolDescription) {
    return;
  }
  const row = document.createElement("div");
  row.className = "output-description-actions";
  const download = document.createElement("button");
  download.type = "button";
  download.textContent = "Download description";
  download.addEventListener("click", () => {
    downloadText(
      state.currentToolDescription,
      `${state.selectedTool.metadata.id || "sms3-output"}-description.txt`,
      "text/plain;charset=utf-8"
    );
  });
  const copy = document.createElement("button");
  copy.type = "button";
  copy.textContent = "Copy description";
  copy.addEventListener("click", async () => {
    await copyTextWithFeedback(copy, state.currentToolDescription);
  });
  row.append(download, copy);
  parent.append(row);
}

function getAdditionalDownloads(result) {
  return (Array.isArray(result?.downloads) ? result.downloads : [])
    .filter((item) => item && (typeof item.text === "string" || Array.isArray(item.bytes)) && item.filename);
}

function appendAdditionalDownloadActions(parent, result) {
  const downloads = getAdditionalDownloads(result);
  if (downloads.length === 0) {
    return;
  }

  const row = document.createElement("div");
  row.className = "output-description-actions output-download-actions";
  for (const item of downloads) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = item.label || `Download ${item.filename}`;
    button.addEventListener("click", () => {
      const options = { exactFilename: item.exactFilename === true };
      if (Array.isArray(item.bytes)) {
        downloadBlob(new Blob([Uint8Array.from(item.bytes)], { type: item.mimeType || 'application/octet-stream' }), item.filename, options);
        return;
      }
      downloadText(
        item.text,
        item.filename,
        item.mimeType || "text/plain;charset=utf-8",
        options
      );
    });
    row.append(button);
  }
  parent.append(row);
}

async function buildToolOutputDescription(result, inputText, options, imported) {
  const tool = state.selectedTool.metadata;
  const lookupTextCharacters = tool.id === "fasta-extract-by-id"
    ? result.optionsUsed?.fastaTextCharacters + result.optionsUsed?.idListCharacters : NaN;
  // File-backed tools can explicitly indicate that visible draft text did not
  // contribute to the completed run. Do not fingerprint that inactive text.
  const inputTextCharacters = result.optionsUsed?.activeTextInputCharacters === 0 ? 0
    : Number.isSafeInteger(lookupTextCharacters) ? lookupTextCharacters : String(inputText ?? "").length;
  const checksum = inputTextCharacters ? await sha256Hex(inputText, { crypto: window.crypto }) : "";
  return buildOutputDescriptionText({
    tool,
    result,
    options: result.optionsUsedIsComplete ? result.optionsUsed : result.optionsUsed ? { ...options, ...result.optionsUsed } : options,
    formatLabel: getCurrentToolOutputFormatLabel(result),
    imported: inputTextCharacters ? imported : null,
    inputChecksum: checksum,
    inputTextCharacters,
    appVersion: elements.appVersion?.textContent || ""
  });
}

function getToolOutputDetails(result) {
  const additionalDownloads = getAdditionalDownloads(result);
  const structuredOutputs = Object.entries(result.streams ?? {})
    .filter(([id]) => id !== "primary")
    .map(([id, stream]) => describeStructuredOutput(id, stream))
    .join("; ");

  return [
    ["Processed", processedCounts(result)],
    ...(result.notes ?? []).map(note => ["Run note", note]),
    result.charactersRemoved > 0
      ? ["Cleaned", `${pluralize(result.charactersRemoved, "character")} removed`]
      : null,
    ["Default export", `${result.download?.filename ?? "sms3-output.txt"} (${result.download?.mimeType ?? "text/plain"})`],
    additionalDownloads.length > 0
      ? ["Additional downloads", additionalDownloads.map((item) => item.filename).join(", ")]
      : null,
    structuredOutputs ? ["Available results", structuredOutputs] : null,
    result.visual?.svg ? ["Visual output", "Visual preview"] : null
  ];
}

function getWorkflowOutputDetails(result, formatted) {
  return [
    ["Workflow run", pluralize(result.steps?.length ?? 0, "step")],
    ...(result.steps ?? []).flatMap((step, index) =>
      (step.notes ?? []).map(note => [`Step ${index + 1} note`, note.message])),
    ["Final output", formatted.summary],
    ["Default export", `${formatted.filename ?? "sms3-workflow-output.txt"} (${formatted.mimeType ?? "text/plain"})`],
    formatted.tableStream
      ? ["Available results", describeStructuredOutput("table", formatted.tableStream)]
      : null
  ];
}

function getOutputSearchParts(scope) {
  return scope === "workflow"
    ? {
        textarea: elements.workflowOutput,
        preview: elements.workflowOutputHighlight,
        input: elements.workflowOutputSearch,
        mode: elements.workflowOutputSearchMode,
        modeLabel: elements.workflowOutputSearchModeLabel,
        previous: elements.workflowOutputSearchPrevious,
        next: elements.workflowOutputSearchNext,
        count: elements.workflowOutputSearchCount,
        row: elements.workflowOutputSearchRow,
        table: elements.workflowTableOutput
      }
    : {
        textarea: elements.toolOutput,
        preview: elements.toolOutputHighlight,
        input: elements.outputSearch,
        mode: elements.outputSearchMode,
        modeLabel: elements.outputSearchModeLabel,
        previous: elements.outputSearchPrevious,
        next: elements.outputSearchNext,
        count: elements.outputSearchCount,
        row: elements.outputSearchRow,
        table: elements.toolTableOutput
      };
}

function setOutputSearchRowVisible(scope, visible) {
  getOutputSearchParts(scope).row.hidden = !visible;
}

function getOutputViewParts(scope) {
  return scope === "workflow"
    ? {
        tabs: elements.workflowOutputViewTabs,
        note: elements.workflowOutputViewNote,
        actions: elements.workflowOutputActions,
        copyButton: elements.workflowCopyOutput,
        downloadButton: elements.workflowDownloadOutput,
        textarea: elements.workflowOutput,
        preview: elements.workflowOutputHighlight,
        table: elements.workflowTableOutput
      }
    : {
        tabs: elements.outputViewTabs,
        actions: elements.toolOutputActions,
        copyButton: elements.copyOutput,
        downloadButton: elements.downloadOutput,
        textarea: elements.toolOutput,
        preview: elements.toolOutputHighlight,
        table: elements.toolTableOutput
      };
}

function getOutputActionKind(mimeType = "", label = "") {
  const normalized = `${mimeType} ${label}`.toLowerCase();
  if (String(label).toLowerCase() === "fasta index") {
    return ".fai";
  }
  if (normalized.includes("svg")) {
    return "SVG";
  }
  if (normalized.includes("fasta")) {
    return "FASTA";
  }
  if (normalized.includes("csv")) {
    return "CSV";
  }
  if (normalized.includes("tsv") || normalized.includes("tab-separated")) {
    return "TSV";
  }
  if (normalized.includes("json")) {
    return "JSON";
  }
  if (normalized.includes("report")) {
    return "report";
  }
  return "text";
}

function updateOutputActions(scope, { hidden = false, mimeType = "", label = "" } = {}) {
  const parts = getOutputViewParts(scope);
  parts.actions.hidden = hidden;
  if (scope === "tool" && elements.downloadPngOutput) {
    elements.downloadPngOutput.hidden = true;
  }
  if (hidden) {
    return;
  }
  const kind = getOutputActionKind(mimeType, label);
  parts.downloadButton.textContent = `Download ${kind}`;
  parts.copyButton.hidden = kind === "SVG";
  parts.copyButton.textContent = `Copy ${kind}`;
}

function appendOutputText(parent, text) {
  if (text) {
    parent.append(document.createTextNode(text));
  }
}

function appendOutputHighlightSegments(parent, segments) {
  for (const segment of segments) {
    if (segment.type !== "match") {
      appendOutputText(parent, segment.text);
      continue;
    }
    const mark = document.createElement("mark");
    mark.className = segment.current ? "current-output-match" : "";
    mark.textContent = segment.text;
    mark.dataset.matchType = segment.matchType ?? "text";
    if (segment.trackLabel) mark.title = segment.trackLabel;
    parent.append(mark);
  }
}

function renderOutputHighlight(scope) {
  const search = state.outputSearch[scope];
  const parts = getOutputSearchParts(scope);
  const query = parts.input.value;
  parts.preview.textContent = "";

  if (!query || search.matches.length === 0) {
    parts.preview.hidden = true;
    parts.textarea.style.visibility = "";
    return;
  }

  const model = getOutputHighlightModel(parts.textarea.value, search.matches, search.currentIndex);
  if (model.mode === "none") {
    parts.preview.hidden = true;
    parts.textarea.style.visibility = "";
    return;
  }
  appendOutputHighlightSegments(parts.preview, model.segments);
  parts.preview.hidden = false;
  parts.textarea.style.visibility = "hidden";
}

function selectOutputMatch(scope) {
  if (isTableViewActive(scope)) {
    selectTableOutputMatch(scope);
    return;
  }
  const search = state.outputSearch[scope];
  const parts = getOutputSearchParts(scope);
  if (search.currentIndex < 0 || search.matches.length === 0) {
    return;
  }
  if (!parts.preview.hidden) {
    const mark = parts.preview.querySelector(".current-output-match");
    if (mark) {
      const verticalTarget = mark.offsetTop - parts.preview.clientHeight / 2 + mark.offsetHeight / 2;
      const horizontalTarget = mark.offsetLeft - parts.preview.clientWidth / 2 + mark.offsetWidth / 2;
      parts.preview.scrollTop = Math.max(0, verticalTarget);
      parts.preview.scrollLeft = Math.max(0, horizontalTarget);
    }
    return;
  }
  const match = search.matches[search.currentIndex];
  parts.textarea.focus({ preventScroll: true });
  parts.textarea.setSelectionRange(match.start, match.end);
}

function renderOutputSearch(scope) {
  if (isTableViewActive(scope)) {
    renderTableOutputSearch(scope);
    return;
  }
  const search = state.outputSearch[scope];
  const parts = getOutputSearchParts(scope);
  parts.input.placeholder = "Search output";
  if (parts.textarea.dataset.visualOutput === "true") {
    search.matches = [];
    search.currentIndex = -1;
    parts.count.textContent = getOutputSearchCountText();
    parts.count.title = "";
    parts.previous.disabled = true;
    parts.next.disabled = true;
    parts.preview.hidden = true;
    parts.preview.textContent = "";
    return;
  }
  const query = parts.input.value;
  if (!query) {
    search.matches = [];
    search.currentIndex = -1;
    parts.count.textContent = getOutputSearchCountText();
    parts.count.title = "";
    parts.previous.disabled = true;
    parts.next.disabled = true;
    renderOutputHighlight(scope);
    return;
  }

  search.matches = findOutputMatches(parts.textarea.value, query, search.sequenceDocument, parts.mode?.value ?? "smart");
  search.currentIndex = search.matches.length > 0 ? 0 : -1;
  updateOutputSearchControls(parts, search.matches, search.currentIndex);
  renderOutputHighlight(scope);
  selectOutputMatch(scope);
}

function queueOutputSearch(scope) {
  window.clearTimeout(state.outputSearch[scope].debounceTimer);
  state.outputSearch[scope].debounceTimer = window.setTimeout(() => {
    renderOutputSearch(scope);
  }, 180);
}

function moveOutputSearch(scope, direction) {
  const search = state.outputSearch[scope];
  if (search.matches.length === 0) {
    return;
  }
  search.currentIndex = getNextSearchIndex(search.currentIndex, search.matches.length, direction);
  const parts = getOutputSearchParts(scope);
  updateOutputSearchControls(parts, search.matches, search.currentIndex, {
    scopeLabel: isTableViewActive(scope) && parts.table.dataset.preview === "true" ? "preview" : ""
  });
  if (isTableViewActive(scope)) {
    selectTableOutputMatch(scope);
    return;
  }
  renderOutputHighlight(scope);
  selectOutputMatch(scope);
}

function keepOutputSearchButtonFromScrollingPage(button) {
  // Retain the search field's pointer focus. Keyboard activation keeps its
  // normal focus path; neither needs a saved page position or a later scroll.
  button.addEventListener("mousedown", event => event.preventDefault());
}

function resetToolOutputViewer(message = "Run this tool to generate the selected output.") {
  clearTextRegions("tool");
  elements.toolOutput.value = "";
  elements.toolOutput.dataset.rawOutput = "";
  delete elements.toolOutput.dataset.exactFilename;
  elements.toolOutput.dataset.tableTsv = "";
  elements.toolOutput.dataset.visualOutput = "false";
  elements.toolOutput.dataset.pngOutput = "";
  elements.toolOutputHighlight.hidden = true;
  elements.toolOutputHighlight.textContent = "";
  elements.toolOutputEmpty.textContent = message;
  elements.toolOutputEmpty.hidden = false;
  clearToolTableOutput();
  elements.toolOutput.hidden = true;
  elements.toolOutput.style.visibility = "";
  elements.visualOutput.hidden = true;
  elements.visualOutput.textContent = "";
  elements.messages.textContent = "";
  state.currentToolOutputChoices = [];
  state.currentToolDescription = "";
  elements.outputFormatSelect.textContent = "";
  elements.outputViewTabs.hidden = true;
  elements.toolOutputActions.hidden = true;
  elements.outputSearch.value = "";
  setOutputSearchRowVisible("tool", false);
  elements.outputSearchCount.textContent = getOutputSearchCountText();
  elements.outputSearchPrevious.disabled = true;
  elements.outputSearchNext.disabled = true;
  setOutputSequenceSearch("tool", "", null);
  setOutputFormatLabel("tool", null);
  renderOutputSearch("tool");
}

function setOutputSequenceSearch(scope, text, descriptor) {
  const search = state.outputSearch[scope];
  const parts = getOutputSearchParts(scope);
  search.sequenceDocument = descriptor ? buildSequenceSearchDocument(text, descriptor) : null;
  parts.row.dataset.sequenceSearch = search.sequenceDocument ? "true" : "false";
  parts.modeLabel.hidden = !search.sequenceDocument;
  if (!search.sequenceDocument) parts.mode.value = "smart";
  parts.input.placeholder = search.sequenceDocument ? "Search text or sequence" : "Search output";
}

function clearToolOutput() {
  resetToolOutputViewer();
}

function getOutputFormatOption(tool = state.selectedTool) {
  return flattenOptions(tool?.metadata.options ?? []).find((option) => option.id === "outputFormat");
}

function getSelectedToolOutputFormat(tool = state.selectedTool) {
  const option = getOutputFormatOption(tool);
  if (!option) {
    return null;
  }
  const selected = elements.toolOptions.querySelector(`select[name="${option.id}"]`)?.value
    ?? elements.toolOptions.querySelector(`input[name="${option.id}"]:checked`)?.value;
  return selected ?? option.defaultValue;
}

function getSelectedToolOutputChoice(tool = state.selectedTool) {
  const option = getOutputFormatOption(tool);
  const selectedFormat = getSelectedToolOutputFormat(tool);
  return (option?.choices ?? []).find((choice) => choice.value === selectedFormat) ?? null;
}

function getCurrentToolOutputFormatLabel(result) {
  const options = flattenOptions(state.selectedTool.metadata.options ?? []);
  const values = getOptions();
  const formatOption = options.find((option) => option.id === "outputFormat")
    ?? options.find((option) => option.label === "Output format");

  if (formatOption) {
    const choice = (formatOption.choices ?? []).find((item) => item.value === values[formatOption.id]);
    if (choice?.label) {
      return choice.label;
    }
  }

  const filename = result.download?.filename?.toLowerCase() ?? "";
  const mimeType = result.download?.mimeType ?? "";
  if (filename.endsWith(".tsv") || mimeType === "text/tab-separated-values") {
    return "Table";
  }
  if (filename.endsWith(".csv") || mimeType === "text/csv") {
    return "Table";
  }
  if (filename.endsWith(".svg") || mimeType.includes("svg")) {
    return "Visual output";
  }
  if (filename.endsWith(".fasta") || filename.endsWith(".fa")) {
    return "FASTA";
  }
  if (mimeType.includes("json")) {
    return "JSON";
  }
  return "Text";
}

function normalizeStreamSelector(value = "") {
  return String(value).toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function scoreTableStreamForFormat(streamId, selectedFormat) {
  const id = normalizeStreamSelector(streamId);
  const format = normalizeStreamSelector(selectedFormat);
  if (!format) {
    return 0;
  }
  let score = 0;
  if (id === format) {
    score += 20;
  }
  if (format.includes(id) || id.includes(format)) {
    score += 12;
  }
  if (format.includes("summary") && id.includes("summary")) {
    score += 10;
  }
  if ((format.includes("missing") || format.includes("rows")) && id.includes("missing")) {
    score += 10;
  }
  if ((format.includes("issue") || format.includes("validat")) && id.includes("issue")) {
    score += 10;
  }
  if ((format.includes("duplicate") || format.includes("dup")) && id.includes("duplicate")) {
    score += 10;
  }
  if ((format.includes("offtarget") || format.includes("reference")) && (id.includes("offtarget") || id.includes("reference"))) {
    score += 14;
  }
  return score;
}

function getDelimitedTableStream(result, selectedFormat) {
  const tableStreams = Object.entries(result.streams ?? {}).filter(
    ([, stream]) => stream?.kind === "table" && Array.isArray(stream.rows)
  );
  if (tableStreams.length === 0) {
    return null;
  }
  if (tableStreams.length === 1) {
    return tableStreams[0][1];
  }
  const ranked = tableStreams
    .map(([id, stream], index) => ({ id, stream, index, score: scoreTableStreamForFormat(id, selectedFormat) }))
    .sort((left, right) => right.score - left.score || left.index - right.index);
  if (ranked[0].score > 0) {
    return ranked[0].stream;
  }
  return result.streams?.table?.kind === "table" ? result.streams.table : ranked[0].stream;
}

function resetOutputTableSort(scope) {
  state.outputTable[scope].sortColumn = null;
  state.outputTable[scope].sortDirection = "asc";
  state.outputTable[scope].hiddenColumns = new Set();
  state.outputTable[scope].columnPreset = "all";
}

function clearTableOutput(scope) {
  const parts = getOutputViewParts(scope);
  parts.table.hidden = true;
  parts.table.textContent = "";
  parts.table.dataset.active = "false";
  parts.table.dataset.hasTable = "false";
  parts.table._tableStream = null;
  parts.textarea.hidden = false;
  parts.textarea.style.visibility = "";
  resetOutputTableSort(scope);
}

function clearToolTableOutput() {
  clearTableOutput("tool");
}

function clearWorkflowTableOutput() {
  clearTableOutput("workflow");
}

function isTableViewActive(scope) {
  const table = getOutputViewParts(scope).table;
  return table.dataset.active === "true" && !table.hidden;
}

function setOutputFormatLabel(scope, label) {
  const parts = getOutputViewParts(scope);
  const selectedLabel = label || "Not run";
  if (scope === "workflow") {
    parts.tabs.hidden = !label;
    parts.note.textContent = selectedLabel;
  }
}

function appendHighlightedCellText(parent, text, query) {
  const source = String(text ?? "");
  if (!query) {
    parent.textContent = source;
    return false;
  }
  const lowerSource = source.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const start = lowerSource.indexOf(lowerQuery);
  if (start === -1) {
    parent.textContent = source;
    return false;
  }
  parent.append(document.createTextNode(source.slice(0, start)));
  const mark = document.createElement("mark");
  mark.textContent = source.slice(start, start + query.length);
  parent.append(mark, document.createTextNode(source.slice(start + query.length)));
  return true;
}

function getTableViewData(scope, stream) {
  return buildTableViewData(stream, state.outputTable[scope]);
}

function getTableSortLabel(scope, column) {
  if (state.outputTable[scope].sortColumn !== column.id) {
    return "";
  }
  return state.outputTable[scope].sortDirection === "desc" ? " desc" : " asc";
}

function applyTableColumnPreset(scope, columns, preset) {
  const tableState = state.outputTable[scope];
  const { preset: selected, hiddenColumns } = getHiddenColumnsForPreset(columns, preset);
  tableState.columnPreset = selected.id;
  tableState.hiddenColumns = hiddenColumns;
}

function getVisibleTableText(scope, stream) {
  const { visibleColumns, displayedRows } = getTableViewData(scope, stream);
  return getBaseMimeType(getOutputViewParts(scope).textarea.dataset.mimeType) === "text/csv"
    ? tableRowsToCsv(visibleColumns, displayedRows)
    : tableRowsToTsv(visibleColumns, displayedRows);
}

function getFullTableText(scope, stream) {
  const { visibleColumns, sortedRows } = getTableViewData(scope, stream);
  return getBaseMimeType(getOutputViewParts(scope).textarea.dataset.mimeType) === "text/csv"
    ? tableRowsToCsv(visibleColumns, sortedRows)
    : tableRowsToTsv(visibleColumns, sortedRows);
}

function getTableDelimitedFormatLabel(scope) {
  return getBaseMimeType(getOutputViewParts(scope).textarea.dataset.mimeType) === "text/csv" ? "CSV" : "TSV";
}

function getTableXlsxFilename(scope, suffix = "table") {
  const parts = getOutputViewParts(scope);
  const filename = parts.textarea.dataset.filename ?? (scope === "workflow" ? "sms3-workflow-output.xlsx" : "sms3-output.xlsx");
  return filename.toLowerCase().endsWith(".xlsx")
    ? filename.replace(/\.xlsx$/i, `-${suffix}.xlsx`)
    : `${filename.replace(/\.[^.]+$/, "")}-${suffix}.xlsx`;
}

async function downloadTableAsXlsx(columns, rows, filename) {
  if (!window.ExcelJS?.Workbook) {
    throw new Error("Excel export library is not available.");
  }
  const cellCount = rows.length * Math.max(1, columns.length);
  if (rows.length > XLSX_EXPORT_ROW_LIMIT || cellCount > XLSX_EXPORT_CELL_LIMIT) {
    throw new Error(
      `XLSX export is limited to ${XLSX_EXPORT_ROW_LIMIT.toLocaleString()} rows or ${XLSX_EXPORT_CELL_LIMIT.toLocaleString()} cells in the browser. Download TSV/CSV for this larger table.`
    );
  }
  const workbook = new window.ExcelJS.Workbook();
  workbook.creator = "SMS3";
  workbook.created = new Date();
  const worksheet = workbook.addWorksheet("Table");
  worksheet.columns = columns.map((column) => ({
    header: column.label ?? column.id,
    key: column.id,
    width: Math.max(10, Math.min(42, String(column.label ?? column.id).length + 4))
  }));
  for (const row of rows) {
    worksheet.addRow(Object.fromEntries(columns.map((column) => [column.id, row[column.id] ?? ""])));
  }
  worksheet.views = [{ state: "frozen", ySplit: 1 }];
  worksheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: Math.max(1, columns.length) }
  };
  const header = worksheet.getRow(1);
  header.font = { bold: true };
  header.alignment = { vertical: "middle" };
  const buffer = await writeXlsxPreservingText(workbook);
  downloadBlob(
    new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    filename
  );
}

function getVisibleTableFilename(scope, suffix = "visible") {
  const parts = getOutputViewParts(scope);
  const filename = parts.textarea.dataset.filename ?? (scope === "workflow" ? "sms3-workflow-output.tsv" : "sms3-output.tsv");
  const extension = getBaseMimeType(parts.textarea.dataset.mimeType) === "text/csv" ? "csv" : "tsv";
  if (!suffix) {
    return filename.toLowerCase().match(/\.(csv|tsv)$/) ? filename : `${filename}.${extension}`;
  }
  return filename.toLowerCase().match(/\.(csv|tsv)$/)
    ? filename.replace(/\.(csv|tsv)$/i, `-${suffix}.${extension}`)
    : `${filename}-${suffix}.${extension}`;
}

function getVisibleTableMimeType(scope) {
  return getBaseMimeType(getOutputViewParts(scope).textarea.dataset.mimeType) === "text/csv"
    ? "text/csv"
    : "text/tab-separated-values";
}

function renderTableControls(scope, stream, columns, sortedRows, displayedRows, isPreview) {
  const tableState = state.outputTable[scope];
  const isXlsxOutput = getBaseMimeType(getOutputViewParts(scope).textarea.dataset.mimeType) === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const visibleColumns = getVisibleColumnsForTable(columns, tableState.hiddenColumns);
  const hasHiddenColumns = tableState.hiddenColumns.size > 0;
  const delimitedFormat = getTableDelimitedFormatLabel(scope);
  const visibleScopeText = getTableActionScopeText({ isPreview, hasHiddenColumns });
  const fullRowsScopeText = hasHiddenColumns ? "all rows and visible columns" : "all rows and columns";
  const controls = document.createElement("div");
  controls.className = "table-output-controls";

  const actions = document.createElement("div");
  actions.className = "table-output-actions";

  const appendXlsxDownloadButton = ({ rows, label, suffix, title }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.title = title;
    button.disabled = visibleColumns.length === 0;
    button.addEventListener("click", async () => {
      try {
        await downloadTableAsXlsx(visibleColumns, rows, getTableXlsxFilename(scope, suffix));
      } catch (error) {
        addMessage(error.message, "warning");
      }
    });
    actions.append(button);
  };

  const copyVisible = document.createElement("button");
  copyVisible.type = "button";
  copyVisible.textContent = isPreview ? "Copy preview" : "Copy table";
  copyVisible.title = `Copy ${visibleScopeText} as ${delimitedFormat}`;
  copyVisible.disabled = visibleColumns.length === 0;
  copyVisible.addEventListener("click", async () => {
    await copyTextWithFeedback(copyVisible, getVisibleTableText(scope, stream));
  });
  actions.append(copyVisible);

  const downloadVisible = document.createElement("button");
  downloadVisible.type = "button";
  downloadVisible.textContent = isXlsxOutput ? "Download XLSX" : isPreview ? `Download preview ${delimitedFormat}` : `Download ${delimitedFormat}`;
  downloadVisible.title = isXlsxOutput
    ? `Download ${visibleScopeText} as an Excel workbook`
    : `Download ${visibleScopeText} as ${delimitedFormat}`;
  downloadVisible.disabled = visibleColumns.length === 0;
  downloadVisible.addEventListener("click", async () => {
    try {
      if (isXlsxOutput) {
        await downloadTableAsXlsx(
          visibleColumns,
          displayedRows,
          getTableXlsxFilename(scope, isPreview ? "preview" : hasHiddenColumns ? "visible" : "table")
        );
        return;
      }
      downloadText(
        getVisibleTableText(scope, stream),
        getVisibleTableFilename(scope, isPreview ? "preview" : hasHiddenColumns ? "visible" : ""),
        getVisibleTableMimeType(scope)
      );
    } catch (error) {
      addMessage(error.message, "warning");
    }
  });
  actions.append(downloadVisible);

  if (!isXlsxOutput) {
    appendXlsxDownloadButton({
      rows: displayedRows,
      label: isPreview ? "Download preview XLSX" : "Download XLSX",
      suffix: isPreview ? "preview" : "table",
      title: `Download ${visibleScopeText} as an Excel workbook`
    });
  }

  if (isPreview) {
    const copyAll = document.createElement("button");
    copyAll.type = "button";
    copyAll.textContent = "Copy all rows";
    copyAll.title = `Copy ${fullRowsScopeText} as ${delimitedFormat}`;
    copyAll.disabled = visibleColumns.length === 0;
    copyAll.addEventListener("click", async () => {
      await copyTextWithFeedback(copyAll, getFullTableText(scope, stream));
    });
    actions.append(copyAll);

    const downloadAll = document.createElement("button");
    downloadAll.type = "button";
    downloadAll.textContent = isXlsxOutput ? "Download all XLSX" : `Download all ${delimitedFormat}`;
    downloadAll.title = isXlsxOutput
      ? `Download ${fullRowsScopeText} as an Excel workbook`
      : `Download ${fullRowsScopeText} as ${delimitedFormat}`;
    downloadAll.disabled = visibleColumns.length === 0;
    downloadAll.addEventListener("click", async () => {
      try {
        if (isXlsxOutput) {
          await downloadTableAsXlsx(visibleColumns, sortedRows, getTableXlsxFilename(scope, "all"));
          return;
        }
        downloadText(
          getFullTableText(scope, stream),
          getVisibleTableFilename(scope, "all"),
          getVisibleTableMimeType(scope)
        );
      } catch (error) {
        addMessage(error.message, "warning");
      }
    });
    actions.append(downloadAll);

    if (!isXlsxOutput) {
      appendXlsxDownloadButton({
        rows: sortedRows,
        label: "Download all XLSX",
        suffix: "all",
        title: `Download ${fullRowsScopeText} as an Excel workbook`
      });
    }
  }

  controls.append(actions);

  const options = document.createElement("div");
  options.className = "table-output-options";

  const columnDetails = document.createElement("details");
  columnDetails.className = "table-column-chooser";
  const columnSummary = document.createElement("summary");
  const hiddenCount = tableState.hiddenColumns.size;
  columnSummary.dataset.tableControl = "columns";
  columnSummary.textContent = hiddenCount > 0
    ? `${columns.length - hiddenCount} of ${columns.length} columns`
    : `All ${columns.length} columns`;
  columnDetails.append(columnSummary);

  const columnPanel = document.createElement("div");
  columnPanel.className = "table-column-panel";

  const presets = getColumnPresetDefinitions(columns);
  if (presets.length > 1) {
    const presetLabel = document.createElement("label");
    presetLabel.textContent = "Column set";
    const presetSelect = document.createElement("select");
    presetSelect.className = "table-column-preset";
    presetSelect.dataset.tableControl = "preset";
    for (const preset of presets) {
      const option = document.createElement("option");
      option.value = preset.id;
      option.textContent = preset.label;
      presetSelect.append(option);
    }
    presetSelect.value = presets.some((preset) => preset.id === tableState.columnPreset)
      ? tableState.columnPreset
      : "all";
    presetSelect.addEventListener("change", () => {
      applyTableColumnPreset(scope, columns, presetSelect.value);
      renderTableOutputSearch(scope, { scrollToMatch: false });
    });
    presetLabel.append(presetSelect);
    columnPanel.append(presetLabel);
  }

  const columnGrid = document.createElement("div");
  columnGrid.className = "table-column-grid";
  for (const column of columns) {
    const columnLabel = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = !tableState.hiddenColumns.has(column.id);
    checkbox.dataset.tableControl = `column:${column.id}`;
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
        tableState.hiddenColumns.delete(column.id);
      } else if (columns.length - tableState.hiddenColumns.size > 1) {
        tableState.hiddenColumns.add(column.id);
      }
      tableState.columnPreset = "custom";
      renderTableOutputSearch(scope, { scrollToMatch: false });
    });
    columnLabel.append(checkbox, document.createTextNode(column.label ?? column.id));
    columnGrid.append(columnLabel);
  }
  columnPanel.append(columnGrid);
  columnDetails.append(columnPanel);
  options.append(columnDetails);
  controls.append(options);

  return controls;
}

function renderTableStream(scope, stream, query = "") {
  const parts = getOutputViewParts(scope);
  const active = document.activeElement;
  const focusKey = parts.table.contains(active) ? active.dataset.tableControl : null;
  const chooserOpen = parts.table.querySelector('.table-column-chooser')?.open;
  const scroll = { left: parts.table.scrollLeft, top: parts.table.scrollTop };
  // Build off-screen so old controls and the scroll range survive preparation.
  const content = document.createDocumentFragment();
  const { rows, columns, visibleColumns, sortedRows, displayedRows, isPreview, cellCount } = getTableViewData(scope, stream);
  parts.table.dataset.preview = String(isPreview);
  const heading = document.createElement("h4");
  heading.className = "table-output-heading";
  heading.textContent = "Table";
  const summary = document.createElement("div");
  summary.className = "table-output-summary";
  const sortColumn = visibleColumns.find((column) => column.id === state.outputTable[scope].sortColumn);
  summary.textContent = `${isPreview ? `${displayedRows.length.toLocaleString()} displayed from ` : ""}${sortedRows.length.toLocaleString()} of ${pluralize(rows.length, "row")}, ${visibleColumns.length.toLocaleString()} of ${pluralize(columns.length, "column")}${
    sortColumn ? `; sorted by ${sortColumn.label ?? sortColumn.id} ${state.outputTable[scope].sortDirection}` : ""
  }`;
  content.append(heading, summary);
  if (isPreview) {
    const warning = document.createElement("div");
    warning.className = "table-output-warning";
    warning.textContent = `Large table preview: rendering ${pluralize(displayedRows.length, "row")} from ${pluralize(sortedRows.length, "row")} (${cellCount.toLocaleString()} cells). Use Copy all rows or Download all ${getTableDelimitedFormatLabel(scope)} for the full visible-column data.`;
    content.append(warning);
  }
  content.append(renderTableControls(scope, stream, columns, sortedRows, displayedRows, isPreview));
  const table = document.createElement("table");
  table.className = "result-table";
  table.style.setProperty("--visible-table-columns", Math.max(1, visibleColumns.length));
  const thead = document.createElement("thead");
  const headerRow = document.createElement("tr");
  for (const column of visibleColumns) {
    const th = document.createElement("th");
    th.scope = "col";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "table-sort-button";
    button.dataset.tableControl = `sort:${column.id}`;
    button.textContent = `${column.label ?? column.id}${getTableSortLabel(scope, column)}`;
    button.addEventListener("click", () => {
      if (state.outputTable[scope].sortColumn === column.id) {
        state.outputTable[scope].sortDirection = state.outputTable[scope].sortDirection === "asc" ? "desc" : "asc";
      } else {
        state.outputTable[scope].sortColumn = column.id;
        state.outputTable[scope].sortDirection = column.type === "number" ? "desc" : "asc";
      }
      renderTableOutputSearch(scope, { scrollToMatch: false });
    });
    th.append(button);
    headerRow.append(th);
  }
  thead.append(headerRow);
  table.append(thead);

  let matchingCells = 0;
  const tbody = document.createElement("tbody");
  for (const row of displayedRows) {
    const tr = document.createElement("tr");
    for (const column of visibleColumns) {
      const td = document.createElement("td");
      const matched = appendHighlightedCellText(td, formatTableCellValue(row[column.id], column), query);
      if (matched) {
        matchingCells++;
        td.classList.add("output-table-match");
      }
      tr.append(td);
    }
    tbody.append(tr);
  }
  if (query) {
    // Finish sizing the summary before restoring the table's scroll position.
    summary.textContent += `; ${pluralize(matchingCells, "matching cell")}`;
  }
  table.append(tbody);
  content.append(table);
  content.querySelector('.table-column-chooser').open = Boolean(chooserOpen);
  preserveRenderHeight(parts.table, () => {
    parts.table.replaceChildren(content);
    if (focusKey) {
      [...parts.table.querySelectorAll('[data-table-control]')]
        .find(control => control.dataset.tableControl === focusKey)?.focus({ preventScroll: true });
    }
    parts.table.scrollLeft = scroll.left;
    parts.table.scrollTop = scroll.top;
  });
}

function renderTableOutputSearch(scope, { scrollToMatch = true } = {}) {
  const search = state.outputSearch[scope];
  const parts = getOutputSearchParts(scope);
  const query = parts.input.value;
  const tableStream = parts.table._tableStream;
  if (!tableStream) {
    renderOutputSearch(scope);
    return;
  }
  renderTableStream(scope, tableStream, query);
  const isPreview = parts.table.dataset.preview === "true";
  parts.input.placeholder = isPreview ? "Search preview" : "Search table";
  const matches = [...parts.table.querySelectorAll(".output-table-match")];
  search.matches = matches;
  search.currentIndex = query && matches.length > 0 ? 0 : -1;
  updateOutputSearchControls(parts, matches, search.currentIndex, { scopeLabel: isPreview ? "preview" : "" });
  selectTableOutputMatch(scope, scrollToMatch);
}

function scrollElementInsideContainer(element, container) {
  const elementRect = element.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  container.scrollTop += elementRect.top - containerRect.top - container.clientHeight / 2 + elementRect.height / 2;
  container.scrollLeft += elementRect.left - containerRect.left - container.clientWidth / 2 + elementRect.width / 2;
}

function selectTableOutputMatch(scope, scrollToMatch = true) {
  const search = state.outputSearch[scope];
  const matches = search.matches ?? [];
  for (const cell of matches) {
    cell.classList.remove("current-output-table-match");
  }
  if (search.currentIndex < 0 || matches.length === 0) {
    return;
  }
  const cell = matches[search.currentIndex];
  cell.classList.add("current-output-table-match");
  if (scrollToMatch) scrollElementInsideContainer(cell, getOutputViewParts(scope).table);
}

function renderTableOutputForScope(scope, tableStream, preferTable = false) {
  const parts = getOutputViewParts(scope);
  const hasTable = Boolean(tableStream?.columns?.length && Array.isArray(tableStream.rows));
  parts.table._tableStream = hasTable ? tableStream : null;
  parts.table.dataset.hasTable = String(hasTable);
  parts.textarea.dataset.tableTsv = hasTable ? tableStreamToTsv(tableStream) : "";
  parts.textarea.dataset.visualOutput = "false";
  resetOutputTableSort(scope);

  if (!hasTable) {
    clearTableOutput(scope);
    return;
  }

  renderTableStream(scope, tableStream);
  parts.table.hidden = false;
  parts.table.dataset.active = preferTable ? "true" : "false";
  parts.textarea.hidden = preferTable;
  parts.preview.hidden = true;
  parts.textarea.style.visibility = "";
  renderOutputSearch(scope);
}

function renderWorkflowTableOutput(tableStream, preferTable = false) {
  renderTableOutputForScope("workflow", tableStream, preferTable);
}

function getVisualOutputElement(scope) {
  return scope === "workflow" ? elements.workflowVisualOutput : elements.visualOutput;
}

function renderMarkdownNotebook(container, notebook = {}) {
  const panel = document.createElement("section");
  panel.className = "markdown-notebook-panel";

  const toolbar = document.createElement("div");
  toolbar.className = "markdown-notebook-toolbar";

  const title = document.createElement("div");
  title.className = "markdown-notebook-title";
  title.textContent = notebook.title || "SMS3 Notebook";

  const filenameLabel = document.createElement("label");
  filenameLabel.className = "markdown-notebook-filename";
  filenameLabel.textContent = "Download name";
  const filenameInput = document.createElement("input");
  filenameInput.type = "text";
  filenameInput.value = notebook.filename || "sms3-notebook.md";
  filenameInput.setAttribute("aria-label", "Markdown download name");
  filenameLabel.append(filenameInput);

  const saveButton = document.createElement("button");
  saveButton.type = "button";
  saveButton.textContent = "Save draft";

  const loadButton = document.createElement("button");
  loadButton.type = "button";
  loadButton.textContent = "Load draft";

  const copyButton = document.createElement("button");
  copyButton.type = "button";
  copyButton.textContent = "Copy Markdown";

  const downloadButton = document.createElement("button");
  downloadButton.type = "button";
  downloadButton.textContent = "Download .md";

  const status = document.createElement("span");
  status.className = "markdown-notebook-status";
  status.textContent = "Saved drafts stay on this computer in this browser profile. Download .md when you want a regular file.";

  toolbar.append(title, filenameLabel, saveButton, loadButton, copyButton, downloadButton, status);

  const editor = document.createElement("textarea");
  editor.className = "markdown-notebook-editor";
  editor.spellcheck = true;
  editor.value = notebook.markdown || "";
  editor.setAttribute("aria-label", "Markdown notebook editor");

  let autosaveTimer = null;
  const getFilename = () => filenameInput.value.trim() || "sms3-notebook.md";
  const setStatus = (message) => {
    status.textContent = message;
  };
  const saveDraft = async (source = "Saved") => {
    try {
      await saveMarkdownNotebookDraft({ markdown: editor.value, filename: getFilename() });
      setStatus(`${source} ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
    } catch (error) {
      setStatus(error.message || "Draft save failed");
    }
  };

  editor.addEventListener("input", () => {
    setStatus("Unsaved changes");
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => saveDraft("Autosaved"), 1200);
  });
  saveButton.addEventListener("click", () => saveDraft("Saved"));
  loadButton.addEventListener("click", async () => {
    try {
      const draft = await loadMarkdownNotebookDraft();
      if (!draft) {
        setStatus("No saved draft found");
        return;
      }
      editor.value = draft.markdown ?? "";
      filenameInput.value = draft.filename ?? getFilename();
      setStatus(`Loaded draft from ${new Date(draft.updatedAt).toLocaleString()}`);
    } catch (error) {
      setStatus(error.message || "Draft load failed");
    }
  });
  copyButton.addEventListener("click", async () => {
    await copyTextWithFeedback(copyButton, editor.value);
    setStatus("Copied Markdown");
  });
  downloadButton.addEventListener("click", () => {
    downloadText(editor.value, getFilename(), "text/markdown;charset=utf-8");
    setStatus("Downloaded Markdown");
  });

  panel.append(toolbar, editor);
  container.append(panel);
}

function describeViewerHeading(viewer, includeNavigation = false) {
  const heading = describeViewerStream(viewer, "heading");
  const navigation = viewer?.regionNavigation;
  if (!includeNavigation || !navigation?.reference) return heading;
  return `${heading} · ${navigation.reference}:${Number(navigation.start).toLocaleString()}–${Number(navigation.end).toLocaleString()}`;
}

function renderSequenceViewerNavigation(container, heading, viewer) {
  const sequences = normalizeViewerSequenceChoices(viewer);
  const initial = validateViewerSequenceRegionRequest({
    sequenceKey: sequences[0]?.key,
    start: "",
    end: ""
  }, sequences);
  if (!initial.selection) return null;

  const viewerHost = document.createElement("div");
  viewerHost.className = "viewer-sequence-host";
  const savedStates = new Map();
  const baseHeading = describeViewerStream(viewer, "heading");
  let activeSelection = null;

  const captureCurrentState = () => {
    if (!activeSelection) return;
    const snapshot = viewer.layout === "circular"
      ? snapshotRenderedCircularDnaViewer(viewerHost)[0]
      : snapshotRenderedDnaViewer(viewerHost)[0];
    if (snapshot) savedStates.set(activeSelection.sequenceKey, snapshot);
  };
  const showSelection = (selection) => preserveRenderHeight(viewerHost, () => {
    captureCurrentState();
    activeSelection = selection;
    heading.textContent = formatViewerSequenceHeading(baseHeading, selection);
    viewerHost.textContent = "";
    const selectedViewer = {
      ...viewer,
      records: [viewer.records[selection.index]]
    };
    const viewerOptions = {
      initialState: makeViewerSequenceInitialState(
        viewer,
        selection,
        savedStates.get(selection.sequenceKey)
      ),
      preserveState: false,
      showRecordTitle: false
    };
    if (selectedViewer.viewerType === "protein-sequence-viewer") {
      renderProteinViewer(viewerHost, selectedViewer, viewerOptions);
    } else if (selectedViewer.layout === "circular") {
      renderCircularDnaViewer(viewerHost, selectedViewer, viewerOptions);
    } else {
      renderDnaViewer(viewerHost, selectedViewer, viewerOptions);
    }
  });

  const navigation = renderViewerSequenceNavigation(container, viewer, {
    initialSelection: initial.selection,
    onShowSequence: showSelection
  });
  if (!navigation) return null;
  container.append(viewerHost);
  showSelection(navigation.initialSelection);
  container._sms3VisualCleanup = () => {
    cleanupRenderedDnaViewer(viewerHost);
    cleanupRenderedCircularDnaViewer(viewerHost);
  };
  return {
    snapshot() {
      captureCurrentState();
      return {
        selection: activeSelection ? { ...activeSelection } : null,
        viewerState: activeSelection ? savedStates.get(activeSelection.sequenceKey) ?? null : null
      };
    }
  };
}

function appendPortableViewerHeading(visualOutput, heading, options) {
  if (!supportsPortableViewerExport(options)) {
    visualOutput.append(heading);
    return;
  }
  const header = document.createElement("div");
  header.className = "visual-output-header";
  const actions = document.createElement("div");
  actions.className = "visual-output-header-actions";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "portable-viewer-download-button";
  const buttonLabel = "Download standalone HTML";
  button.textContent = buttonLabel;
  button.title = "Download this materialized viewer and its data as one offline HTML file";
  const status = document.createElement("span");
  status.className = "portable-viewer-download-status visually-hidden";
  status.setAttribute("aria-live", "polite");
  let resetLabelTimer = null;
  button.addEventListener("click", async () => {
    window.clearTimeout(resetLabelTimer);
    button.disabled = true;
    button.textContent = "Preparing…";
    status.textContent = "Preparing standalone HTML";
    try {
      const snapshot = typeof visualOutput._sms3PortableViewerSnapshot === "function"
        ? visualOutput._sms3PortableViewerSnapshot()
        : {};
      await downloadStandalonePortableViewer({
        viewer: options.viewer,
        proteinStructure: options.proteinStructure,
        state: snapshot || {}
      });
      button.textContent = "Downloaded";
      status.textContent = "Standalone HTML downloaded";
      resetLabelTimer = window.setTimeout(() => {
        button.textContent = buttonLabel;
      }, 1600);
    } catch (error) {
      const message = error?.message || "Download failed";
      button.textContent = "Download failed";
      button.title = message;
      status.textContent = message;
      resetLabelTimer = window.setTimeout(() => {
        button.textContent = buttonLabel;
        button.title = "Download this materialized viewer and its data as one offline HTML file";
      }, 3000);
    } finally {
      button.disabled = false;
    }
  });
  actions.append(button, status);
  header.append(heading, actions);
  visualOutput.append(header);
}

function attachVisualInspection(visualOutput, options) {
  const existingCleanup = visualOutput._sms3VisualCleanup;
  const inspectionCleanup = installVisualInspection(visualOutput, options);
  visualOutput._sms3VisualCleanup = () => {
    inspectionCleanup();
    existingCleanup?.();
  };
}

function clearTextRegions(scope) {
  const output = scope === "workflow" ? elements.workflowTextRegions : elements.toolTextRegions;
  output._sms3TextCleanup?.();
  output._sms3TextCleanup = null;
  output.replaceChildren();
  output.hidden = true;
  return output;
}

function renderVisualOutput(scope, svg, options = {}) {
  const textRegions = clearTextRegions(scope);
  const visualOutput = getVisualOutputElement(scope);
  if (typeof visualOutput._sms3VisualCleanup === "function") {
    try {
      visualOutput._sms3VisualCleanup();
    } finally {
      visualOutput._sms3VisualCleanup = null;
    }
  }
  visualOutput._sms3PortableViewerSnapshot = null;
  if (options.filePreview) {
    visualOutput.hidden = true;
    visualOutput.replaceChildren();
    textRegions.hidden = false;
    textRegions._sms3TextCleanup = renderFilePreview(textRegions, options.filePreview);
    return "";
  }
  if (!svg && !options.filePreview && !options.viewer && !options.figure && !options.proteinFigure && !options.sequenceLogo && !options.proteinStructure && !options.notebook && !options.sangerTrace && !options.sequenceEditor && !options.sequenceExtractor && !options.treeViewer && !options.plateLayout && !options.alignedSequence && !options.textTableImage && !options.graphicEditor) {
    visualOutput.hidden = true;
    visualOutput.textContent = "";
    return;
  }
  visualOutput.hidden = false;
  visualOutput.textContent = "";
  // These editors already provide their own titled viewer header.
  if (options.graphicEditor) {
    return renderGraphicEditor(visualOutput, options.graphicEditor, options.editorDocument);
  }
  if (options.alignedSequence) return renderAlignedSequenceViewer(visualOutput, options.alignedSequence, options.editorDocument);
  if (options.textTableImage) {
    renderTextTableImage(visualOutput, options.textTableImage, options.editorDocument);
    return "";
  }
  const heading = document.createElement("h4");
  heading.className = "visual-output-heading";
  heading.textContent = options.plateLayout ? "Plate Layout Planner" : options.treeViewer ? "Tree Viewer" : options.sequenceLogo
    ? "Sequence Logo"
    : options.proteinFigure
    ? "Protein Sequence Figure"
    : options.figure
    ? "Genome Figure"
    : options.sequenceExtractor
      ? "Interactive sequence extractor"
    : options.sangerTrace
      ? "Sanger Trace Editor"
      : options.sequenceEditor
        ? "Sequence Editor"
      : options.proteinStructure
        ? options.proteinStructure.conservation
          ? "Protein Conservation Structure Viewer"
          : "Protein Structure Viewer"
        : options.viewer
          ? describeViewerHeading(options.viewer, scope === "tool")
          : options.notebook
            ? "Markdown Notebook"
            : "Plot";
  appendPortableViewerHeading(visualOutput, heading, options);
  if (options.plateLayout) {
    renderPlateLayout(visualOutput, options.plateLayout, options.editorDocument);
    attachVisualInspection(visualOutput, { allowPin: false });
    return "";
  }
  if (options.treeViewer) {
    renderTreeViewer(visualOutput, options.treeViewer, options.editorDocument);
    return "";
  }
  if (options.notebook) {
    renderMarkdownNotebook(visualOutput, options.notebook);
    return "";
  }
  if (options.sangerPlot) {
    renderSangerPlotControls(visualOutput, options.sangerPlot, svg, updated => {
      const output = scope === "tool" ? elements.toolOutput : elements.workflowOutput;
      output.dataset.rawOutput = updated;
      output.dataset.pngOutput = updated;
      output.value = updated;
      options.onSvgChange?.(updated);
    });
    return svg;
  }
  if (options.sangerTrace) {
    renderSangerTraceViewer(visualOutput, options.sangerTrace, options.editorDocument);
    return "";
  }
  if (options.sequenceEditor) {
    renderSequenceEditorOutput(visualOutput, options.sequenceEditor, options.editorDocument);
    return "";
  }
  if (options.sequenceExtractor) {
    return renderSequenceExtractorWorkspace(visualOutput, options.sequenceExtractor, {
      editorDocument: options.editorDocument,
      signal: options.signal
    }).then(() => "");
  }
  if (options.proteinStructure) {
    renderProteinStructureViewer(visualOutput, options.proteinStructure);
    return "";
  }
  if (options.proteinFigure) {
    renderProteinSequenceFigure(visualOutput, options.proteinFigure);
    attachVisualInspection(visualOutput);
    return "";
  }
  if (options.sequenceLogo) {
    renderSequenceLogo(visualOutput, options.sequenceLogo);
    attachVisualInspection(visualOutput);
    return "";
  }
  if (options.figure) {
    renderGenomeFigure(visualOutput, options.figure, options.editorDocument);
    attachVisualInspection(visualOutput);
    return "";
  }
  if (options.viewer?.viewerType === "orf-explorer") {
    renderOrfExplorer(visualOutput, options.viewer);
    return "";
  }
  if (options.viewer) {
    const navigationSession = (
      supportsViewerSequenceNavigation(options.viewer) &&
      renderSequenceViewerNavigation(visualOutput, heading, options.viewer)
    );
    if (navigationSession) {
      visualOutput._sms3PortableViewerSnapshot = () => navigationSession.snapshot();
      return "";
    }
    let alignmentHistoryState = null;
    if (scope === "tool" && options.viewer.regionNavigation) {
      const navigation = options.viewer.regionNavigation;
      const referenceSignature = (navigation.references ?? [])
        .map((reference) => `${reference.name}:${reference.length ?? 0}`)
        .join("|");
      renderAlignmentViewerRegionNavigation(visualOutput, options.viewer.regionNavigation, {
        history: alignmentViewerRegionHistory,
        historyScope: `${state.selectedTool?.metadata?.id ?? "tool"}|${state.alignmentViewerHistorySession ?? 0}|${navigation.sourceMode ?? ""}|${referenceSignature}`,
        getViewerState: () => snapshotRenderedDnaViewer(visualOutput)[0] ?? null,
        onLoadRegion: loadAlignmentViewerRegion
      });
      alignmentHistoryState = alignmentViewerRegionHistory.getState();
    }
    const alignmentHistoryEntry = alignmentHistoryState?.entries[alignmentHistoryState.index];
    const viewerOptions = {
      preserveState: options.preserveViewerState === true,
      ...(alignmentHistoryState ? { showRecordTitle: false } : {}),
      ...(alignmentHistoryEntry?.viewerState ? { initialState: alignmentHistoryEntry.viewerState } : {})
    };
    if (options.viewer.viewerType === "protein-sequence-viewer") {
      renderProteinViewer(visualOutput, options.viewer, viewerOptions);
    } else if (options.viewer.layout === "circular") {
      renderCircularDnaViewer(visualOutput, options.viewer, viewerOptions);
    } else {
      renderDnaViewer(visualOutput, options.viewer, viewerOptions);
    }
    visualOutput._sms3PortableViewerSnapshot = () => ({
      viewerState: options.viewer.layout === "circular"
        ? snapshotRenderedCircularDnaViewer(visualOutput)[0] ?? null
        : snapshotRenderedDnaViewer(visualOutput)[0] ?? null
    });
    return "";
  }
  let displayedSvg = svg;
  const plotPreview = options.renderer === "observable-plot" ? renderObservablePlotPreview(options.plotSpec) : null;
  if (plotPreview) {
    visualOutput.append(plotPreview);
    displayedSvg = serializeSvgElement(plotPreview);
  } else {
    visualOutput.insertAdjacentHTML("beforeend", svg);
  }
  attachVisualInspection(visualOutput);
  return displayedSvg;
}

async function applyToolOutputChoice(choice, options = {}) {
  const hasVisualOutput = Boolean(choice.filePreview || choice.svg || choice.viewer || choice.figure || choice.proteinFigure || choice.sequenceLogo || choice.proteinStructure || choice.notebook || choice.sangerTrace || choice.sequenceEditor || choice.sequenceExtractor || choice.treeViewer || choice.graphicEditor || choice.alignedSequence || choice.textTableImage || choice.plateLayout);
  const hasPrimaryOutput = Boolean(choice.text || choice.tableStream || hasVisualOutput);
  elements.toolOutput.dataset.rawOutput = choice.text;
  elements.toolOutput.value = choice.tableStream
    ? ""
    : getBaseMimeType(choice.download.mimeType) === "text/tab-separated-values"
      ? alignTsv(choice.text)
      : choice.text;
  elements.toolOutput.dataset.filename = choice.download.filename ?? "sms3-output.txt";
  elements.toolOutput.dataset.exactFilename = String(choice.download.exactFilename === true);
  elements.toolOutput.dataset.mimeType = choice.download.mimeType ?? "text/plain";
  setOutputFormatLabel("tool", choice.label);
  renderTableOutputForScope("tool", choice.tableStream, Boolean(choice.tableStream));
  const displayedSvg = await Promise.resolve(renderVisualOutput("tool", choice.svg, {
    pngDownload: choice.pngDownload,
    filename: choice.download.filename,
    plotSpec: choice.plotSpec,
    renderer: choice.renderer,
    filePreview: choice.filePreview,
    viewer: choice.viewer,
    figure: choice.figure,
    proteinFigure: choice.proteinFigure,
    sequenceLogo: choice.sequenceLogo,
    proteinStructure: choice.proteinStructure,
    notebook: choice.notebook,
    sangerTrace: choice.sangerTrace,
    sangerPlot: choice.sangerPlot,
    onSvgChange: choice.onSvgChange,
    sequenceEditor: choice.sequenceEditor,
    sequenceExtractor: choice.sequenceExtractor,
    treeViewer: choice.treeViewer,
    graphicEditor: choice.graphicEditor,
    alignedSequence: choice.alignedSequence,
    editorDocument: choice.editorDocument,
    textTableImage: choice.textTableImage,
    plateLayout: choice.plateLayout,
    signal: options.signal
  }));
  if (options.signal?.aborted) {
    const error = new Error("Tool run was cancelled.");
    error.name = "AbortError";
    throw error;
  }
  if (choice.svg && displayedSvg) {
    elements.toolOutput.dataset.rawOutput = displayedSvg;
    elements.toolOutput.value = displayedSvg;
    elements.toolOutput.dataset.pngOutput = displayedSvg;
  } else {
    elements.toolOutput.dataset.pngOutput = "";
  }
  elements.toolOutput.dataset.visualOutput = hasVisualOutput ? "true" : "false";
  setOutputSequenceSearch("tool", elements.toolOutput.value, choice.sequenceSearch);
  elements.toolOutputEmpty.textContent = "Run completed with no primary output.";
  elements.toolOutputEmpty.hidden = hasPrimaryOutput;
  elements.toolOutput.hidden = Boolean(choice.tableStream || hasVisualOutput || !choice.text);
  setOutputSearchRowVisible("tool", Boolean(choice.tableStream || (!hasVisualOutput && choice.text)));
  updateOutputActions("tool", {
    hidden: Boolean(choice.filePreview || choice.tableStream || choice.viewer || choice.figure || choice.proteinFigure || choice.sequenceLogo || choice.proteinStructure || choice.notebook || choice.sangerTrace || choice.sequenceEditor || choice.sequenceExtractor || choice.treeViewer || choice.graphicEditor || choice.alignedSequence || choice.textTableImage || choice.plateLayout || (!choice.text && !choice.svg)),
    mimeType: choice.download.mimeType,
    label: choice.label
  });
  if (elements.downloadPngOutput) {
    elements.downloadPngOutput.hidden = !choice.svg;
  }
  renderOutputSearch("tool");
}

function inferResultSequenceAlphabet(result, selectedFormat) {
  const normalizedFormat = String(selectedFormat ?? "").toLowerCase();
  if (normalizedFormat.includes("protein")) return "protein";
  const sequenceStreams = Object.values(result.streams ?? {}).filter((stream) => stream?.kind === "sequence-records");
  if (sequenceStreams.length === 1) return sequenceStreams[0].alphabet ?? "";
  if (normalizedFormat.includes("nucleotide") || normalizedFormat.includes("dna") || normalizedFormat.includes("rna")) return "dna-rna";
  return "";
}

function getResultSequenceSearchDescriptor(result, choice, selectedFormat) {
  const matchingTextStream = Object.values(result.streams ?? {}).find((stream) =>
    stream?.kind === "text" && stream.text === choice.text && stream.sequenceSearch
  );
  return inferSequenceSearchDescriptor({
    descriptor: matchingTextStream?.sequenceSearch ?? result.streams?.primary?.sequenceSearch,
    format: selectedFormat,
    filename: choice.download.filename,
    mimeType: choice.download.mimeType,
    toolId: state.selectedTool?.metadata?.id,
    alphabet: inferResultSequenceAlphabet(result, selectedFormat),
    options: getOptions()
  });
}

async function renderGeneratedToolOutputChoice(result, options = {}) {
  const selectedFormat = getSelectedToolOutputFormat(state.selectedTool) ?? "primary";
  const selectedChoice = getSelectedToolOutputChoice(state.selectedTool);
  const download = result.download ?? { filename: "sms3-output.txt", mimeType: "text/plain" };
  const baseMimeType = getBaseMimeType(download.mimeType);
  const isDelimitedOutput = baseMimeType === "text/tab-separated-values" || baseMimeType === "text/csv";
  const isXlsxOutput = baseMimeType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const declaredTableStream = getDeclaredTableStream(result.streams, selectedChoice?.resultView);
  const svg = result.visual?.svg ?? (download.mimeType?.includes("svg") ? result.output : null);
  const workspaceLayerContext = workspaceInputSources.getToolLayerContext(state.selectedTool);
  const viewer = attachWorkspaceFeatureLayersToViewer(
    result.visual?.viewer ?? null,
    state.workspaceFeatureLayers,
    workspaceLayerContext
  );
  const figure = attachWorkspaceFeatureLayersToFigure(
    result.visual?.figure ?? null,
    state.workspaceFeatureLayers,
    workspaceLayerContext
  );
  const proteinFigure = result.visual?.proteinFigure ?? null;
  const sequenceLogo = result.visual?.sequenceLogo ?? null;
  const proteinStructure = result.visual?.proteinStructure ?? null;
  const notebook = result.visual?.notebook ?? null;
  const sangerTrace = result.visual?.sangerTrace ?? null;
  const sequenceEditor = result.visual?.sequenceEditor ?? null;
  const sequenceExtractor = attachWorkspaceFeatureLayersToViewer(
    result.visual?.sequenceExtractor ?? null,
    state.workspaceFeatureLayers,
    workspaceLayerContext
  );
  const choice = {
    format: selectedFormat,
    label: getCurrentToolOutputFormatLabel(result),
    text: result.output,
    download,
    tableStream: selectedChoice?.resultView?.kind === "table"
      ? declaredTableStream
      : isDelimitedOutput || isXlsxOutput
        ? getDelimitedTableStream(result, selectedFormat)
        : null,
    svg,
    pngDownload: Boolean(result.visual?.pngDownload),
    plotSpec: result.visual?.plotSpec,
    renderer: result.visual?.renderer,
    viewer,
    figure,
    proteinFigure,
    sequenceLogo,
    proteinStructure,
    notebook,
    sangerTrace,
    sangerPlot: result.visual?.sangerPlot,
    filePreview: result.visual?.filePreview,
    onSvgChange: updated => {
      const previous = result.output;
      result.output = updated;
      result.visual.svg = updated;
      for (const stream of Object.values(result.streams ?? {})) if (stream.text === previous) stream.text = updated;
      choice.text = updated; choice.svg = updated;
    },
    sequenceEditor,
    sequenceExtractor,
    treeViewer: result.visual?.treeViewer ?? null,
    graphicEditor: result.visual?.graphicEditor ?? null,
    alignedSequence: result.visual?.alignedSequence ?? null,
    editorDocument: result.visual?.editorDocument,
    textTableImage: result.visual?.textTableImage ?? null,
    plateLayout: result.visual?.plateLayout ?? null,
    sequenceSearch: null
  };
  choice.sequenceSearch = getResultSequenceSearchDescriptor(result, choice, selectedFormat);
  state.currentToolOutputChoices = [choice];
  elements.outputFormatSelect.textContent = "";
  elements.outputFormatSelect.closest("label").hidden = true;
  elements.outputViewTabs.hidden = false;
  await applyToolOutputChoice(choice, options);
}

  return {
    renderMessages,
    appendWarningSummary,
    appendOutputDetails,
    appendWorkflowWorkspacePromotionActions,
    buildToolOutputDescription,
    getWorkflowOutputDetails,
    setOutputSearchRowVisible,
    updateOutputActions,
    renderOutputSearch,
    setOutputSequenceSearch,
    queueOutputSearch,
    moveOutputSearch,
    keepOutputSearchButtonFromScrollingPage,
    resetToolOutputViewer,
    clearToolOutput,
    clearWorkflowTableOutput,
    setOutputFormatLabel,
    renderWorkflowTableOutput,
    renderVisualOutput,
    renderGeneratedToolOutputChoice
  };
}
