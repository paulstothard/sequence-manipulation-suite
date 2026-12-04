import { sequenceCoordinateUnit } from "../core/sequence-coordinate-unit.js";
import { getViewerItemTypeKey, getViewerFeatureTypeColor } from '../core/viewer-feature-style.js';
export { getViewerItemTypeKey } from '../core/viewer-feature-style.js';
import { isViewerGeneratedCompositionTrack } from "./dna-viewer-composition-controls.js";
import { showCopiedFeedback } from "./copy-feedback.js";
import { isStackedIntervalTrack } from "../core/viewer-track-layout.js";

const TRACK_DISPLAY_MODES = [
  {
    value: "auto",
    label: "Automatic",
    help: "Shows individual features when readable and a density summary when crowded."
  },
  {
    value: "full",
    label: "Full",
    help: "Shows individual features in full-height rows."
  },
  {
    value: "squished",
    label: "Squished",
    help: "Shows individual features in compact rows."
  }
];

export function makeTargetKey(target) {
  return [
    target.kind,
    target.trackId || "",
    target.itemIndex ?? "",
    target.position ?? "",
    target.start ?? "",
    target.end ?? "",
    target.strand || "",
    target.frame || ""
  ].join("|");
}

export function viewerTargetsMatch(selected, target) {
  if (!selected || !target) return false;
  if (selected.cdsParentKey && selected.cdsParentKey === makeTargetKey(target)) return true;
  if (selected.key && selected.key === makeTargetKey(target)) return true;
  return selected.kind === "search-result" &&
    selected.trackId &&
    selected.trackId === target.trackId &&
    selected.itemIndex !== undefined &&
    selected.itemIndex === target.itemIndex;
}

export function searchResultUsesFeatureGlyph(result) {
  return Boolean(result?.trackId && result.itemIndex !== undefined);
}

export function addRectHit(state, rect, target) {
  if (!state.hitRegions) state.hitRegions = [];
  state.hitRegions.push({
    shape: "rect",
    x1: Math.min(rect.x1, rect.x2),
    y1: Math.min(rect.y1, rect.y2),
    x2: Math.max(rect.x1, rect.x2),
    y2: Math.max(rect.y1, rect.y2),
    target: { ...target, key: target.key || makeTargetKey(target) }
  });
}

export function addCircleHit(state, circle, target) {
  if (!state.hitRegions) state.hitRegions = [];
  state.hitRegions.push({
    shape: "circle",
    x: circle.x,
    y: circle.y,
    radius: circle.radius,
    target: { ...target, key: target.key || makeTargetKey(target) }
  });
}

export function addPolarHit(state, polar, target) {
  if (!state.hitRegions) state.hitRegions = [];
  state.hitRegions.push({
    shape: "polar",
    cx: polar.cx,
    cy: polar.cy,
    innerRadius: Math.min(polar.innerRadius, polar.outerRadius),
    outerRadius: Math.max(polar.innerRadius, polar.outerRadius),
    startAngle: polar.startAngle,
    endAngle: polar.endAngle,
    target: { ...target, key: target.key || makeTargetKey(target) }
  });
}

export function hitTestRegions(state, clientX, clientY, canvas) {
  const rect = canvas.getBoundingClientRect();
  const scale = state.canvasDisplayScale || 1;
  const x = (clientX - rect.left) / scale;
  const y = (clientY - rect.top) / scale;
  if (state.featureLegendHeight && y >= rect.height / scale - state.featureLegendHeight) return null;
  const regions = state.hitRegions || [];
  for (let index = regions.length - 1; index >= 0; index -= 1) {
    const region = regions[index];
    if (region.shape === "rect" && x >= region.x1 && x <= region.x2 && y >= region.y1 && y <= region.y2) {
      return region.target;
    }
    if (region.shape === "circle") {
      const distance = Math.hypot(x - region.x, y - region.y);
      if (distance <= region.radius) return region.target;
    }
    if (region.shape === "polar") {
      const dx = x - region.cx;
      const dy = y - region.cy;
      const radius = Math.hypot(dx, dy);
      if (radius < region.innerRadius || radius > region.outerRadius) continue;
      const angle = Math.atan2(dy, dx);
      if (isAngleWithin(angle, region.startAngle, region.endAngle)) return region.target;
    }
  }
  return null;
}

export function getViewerHitTargets(state) {
  const targets = [];
  const seen = new Set();
  for (const region of state?.hitRegions ?? []) {
    const target = region?.target;
    if (!target) continue;
    const key = target.key || makeTargetKey(target);
    if (seen.has(key)) continue;
    seen.add(key);
    targets.push(target);
  }
  return targets;
}

export function getViewerTargetClientPosition(state, target, canvas) {
  if (!target || !(canvas instanceof HTMLCanvasElement)) return null;
  const key = target.key || makeTargetKey(target);
  const region = (state?.hitRegions ?? []).find((candidate) => {
    const candidateTarget = candidate?.target;
    return candidateTarget && (candidateTarget.key || makeTargetKey(candidateTarget)) === key;
  });
  if (!region) return null;
  let x;
  let y;
  if (region.shape === "rect") {
    x = (region.x1 + region.x2) / 2;
    y = (region.y1 + region.y2) / 2;
  } else if (region.shape === "circle") {
    x = region.x;
    y = region.y;
  } else if (region.shape === "polar") {
    let angleSpan = region.endAngle - region.startAngle;
    while (angleSpan < 0) angleSpan += Math.PI * 2;
    const angle = region.startAngle + angleSpan / 2;
    const radius = (region.innerRadius + region.outerRadius) / 2;
    x = region.cx + Math.cos(angle) * radius;
    y = region.cy + Math.sin(angle) * radius;
  }
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const rect = canvas.getBoundingClientRect();
  const scale = state.canvasDisplayScale || 1;
  return { clientX: rect.left + x * scale, clientY: rect.top + y * scale };
}

export function getViewerTrackKey(track, index = 0) {
  return String(track?.id || track?.type || `track-${index + 1}`);
}

export function getViewerTrackTypeEntries(track) {
  const counts = new Map();
  for (const item of track?.items ?? []) {
    const type = getViewerItemTypeKey(item);
    counts.set(type, (counts.get(type) || 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([type, count]) => ({ type, count }))
    .sort((left, right) => left.type.localeCompare(right.type, undefined, { numeric: true, sensitivity: "base" }));
}

export function hasHiddenViewerItemTypes(track, state) {
  const hidden = state?.hiddenTrackItemTypes?.get(getViewerTrackKey(track));
  return Boolean(hidden?.size);
}

// Explicit type filters start a new packing arrangement. Zoom and pan retain
// the arrangement so surviving features do not jump between rows.
export function getViewerStableLaneMemory(track, state) {
  state.stableLaneMemory ??= new WeakMap();
  const key = [...(state.hiddenTrackItemTypes?.get(getViewerTrackKey(track)) ?? [])].sort().join('\0');
  let memory = state.stableLaneMemory.get(track);
  if (!memory || memory.filterKey !== key) {
    memory = new Map(); memory.filterKey = key;
    state.stableLaneMemory.set(track, memory);
  }
  return memory;
}

// Keep the current arrangement when rendering a detached export, without
// letting its layout pass change the interactive viewer's lane memory.
export function cloneViewerStableLaneMemory(record, state) {
  const clone = new WeakMap();
  for (const track of record.tracks ?? []) {
    const memory = state.stableLaneMemory?.get(track);
    if (!memory) continue;
    const copy = new Map(memory);
    copy.filterKey = memory.filterKey;
    clone.set(track, copy);
  }
  return clone;
}

export function getViewerTrackItems(track, state) {
  const items = Array.isArray(track?.items) ? track.items : [];
  const hidden = state?.hiddenTrackItemTypes?.get(getViewerTrackKey(track));
  if (!hidden?.size) return items;
  return items.filter((item) => !hidden.has(getViewerItemTypeKey(item)));
}

export function getViewerFeatureTypeStyle(item, fallback = "#2563eb", categoryColors, fillOpacity = 0.18) {
  const stroke = getViewerFeatureTypeColor(item, fallback, categoryColors);
  return {
    stroke,
    fill: colorWithAlpha(stroke, fillOpacity) || colorWithAlpha(fallback, fillOpacity) || "#dbeafe"
  };
}

export function makeViewerItemTargetDetails(item = {}) {
  return {
    matchNumber: item.matchNumber,
    motifId: item.motifId,
    score: item.score,
    source: item.source,
    matchedText: item.matchedText,
    primerSequence: item.primerSequence,
    tmC: item.tmC,
    gcPercent: item.gcPercent,
    productSize: item.productSize,
    genomicPosition: item.genomicPosition,
    genomicCoordinates: item.genomicCoordinates,
    genomicSpan: item.genomicSpan,
    genomicStrand: item.genomicStrand,
    referenceId: item.referenceId,
    referenceName: item.referenceName,
    referenceAccession: item.referenceAccession,
    referenceCoordinates: item.referenceCoordinates,
    percentIdentity: item.percentIdentity,
    mismatches: item.mismatches,
    editDistance: item.editDistance,
    gaps: item.gaps,
    vectorConfidence: item.vectorConfidence,
    variantId: item.variantId,
    refAllele: item.refAllele,
    altAllele: item.altAllele,
    filter: item.filter,
    qual: item.qual,
    info: item.info,
    sampleGenotypes: item.sampleGenotypes,
    featureId: item.featureId,
    sequenceLocation: item.sequenceLocation,
    transcriptId: item.transcriptId,
    proteinId: item.proteinId,
    readName: item.readName,
    flag: item.flag,
    paired: item.paired,
    properPair: item.properPair,
    firstMate: item.firstMate,
    secondMate: item.secondMate,
    mateKey: item.mateKey,
    mateName: item.mateName,
    mateNumber: item.mateNumber,
    mateReference: item.mateReference,
    matePosition: item.matePosition,
    mateStart: item.mateStart,
    mateEnd: item.mateEnd,
    mateFeatureId: item.mateFeatureId,
    matePresentInViewer: item.matePresentInViewer,
    pairStatus: item.pairStatus,
    mapq: item.mapq,
    cigar: item.cigar,
    readLength: item.readLength,
    readSequence: item.readSequence,
    readQuality: item.readQuality,
    insertionSummary: item.insertionSummary,
    deletionSummary: item.deletionSummary,
    clippedBaseSummary: item.clippedBaseSummary,
    referenceSpan: item.referenceSpan,
    templateLength: item.templateLength,
    readGroup: item.readGroup,
    sample: item.sample,
    status: item.status,
    note: item.note,
    translation: item.translation,
    translationSource: item.translationSource,
    translationTable: item.translationTable,
    codonStart: item.codonStart,
    details: normalizeViewerDetailRows(item.details)
  };
}

export function normalizeViewerDetailRows(details) {
  if (!details) return [];
  const entries = Array.isArray(details) ? details : Object.entries(details);
  return entries.map((entry) => {
    if (Array.isArray(entry)) return [entry[0], entry[1]];
    if (entry && typeof entry === "object") return [entry.label, entry.value];
    return [undefined, undefined];
  }).filter(([label, value]) =>
    String(label ?? "").trim() && value !== undefined && value !== null && value !== ""
  ).map(([label, value]) => [String(label).trim(), value]);
}

export function getVisibleViewerTracks(record, state) {
  const hidden = state?.hiddenTrackIds ?? new Set();
  return (record?.tracks ?? []).filter((track, index) => !hidden.has(getViewerTrackKey(track, index))
    && (!hasHiddenViewerItemTypes(track, state) || getViewerTrackItems(track, state).length > 0));
}

export function getViewerTrackDisplayMode(track, state) {
  const value = state?.trackDisplayModes?.get(getViewerTrackKey(track));
  return TRACK_DISPLAY_MODES.some((mode) => mode.value === value) ? value : "auto";
}

export function isViewerTrackExpanded(track, state) {
  return state?.expandedTrackIds?.has(getViewerTrackKey(track)) === true;
}

function setViewerTrackDisplayMode(track, state, value) {
  if (!state.trackDisplayModes) {
    state.trackDisplayModes = new Map();
  }
  const key = getViewerTrackKey(track);
  if (!value || value === "auto") {
    state.trackDisplayModes.delete(key);
  } else {
    state.trackDisplayModes.set(key, value);
  }
}

export function createViewerTrackControls(record, state, onChange, options = {}) {
  const tracks = (record?.tracks ?? []).filter((track) => !isViewerGeneratedCompositionTrack(track));
  if (tracks.length === 0) {
    return null;
  }
  const showDisplayModes = options.displayModes === true;
  state.expandedTrackIds ??= new Set();
  if (!state.hiddenTrackIds) {
    state.hiddenTrackIds = new Set();
  }
  if (!state.hiddenTrackItemTypes) {
    state.hiddenTrackItemTypes = new Map();
  }
  if (showDisplayModes && !state.trackDisplayModes) {
    state.trackDisplayModes = new Map();
  }
  const details = document.createElement("details");
  details.className = "dna-viewer-track-controls";
  const summary = document.createElement("summary");
  summary.textContent = "Track settings";
  const list = document.createElement("div");
  list.className = "dna-viewer-track-list";
  const visibilityUpdates = [];
  tracks.forEach((track, index) => {
    const key = getViewerTrackKey(track, index);
    const row = document.createElement("div");
    row.className = "dna-viewer-track-row";
    const text = track.label || track.type || `Track ${index + 1}`;
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", `${text} track`);
    const label = document.createElement("label");
    label.className = "dna-viewer-track-toggle";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = !state.hiddenTrackIds.has(key);
    visibilityUpdates.push(() => { checkbox.checked = !state.hiddenTrackIds.has(key); });
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
        state.hiddenTrackIds.delete(key);
      } else {
        state.hiddenTrackIds.add(key);
      }
      onChange?.();
    });
    const count = Array.isArray(track.items) ? ` (${track.items.length.toLocaleString()})` : "";
    label.append(checkbox, document.createTextNode(`${text}${count}`));
    row.append(label);

    if (isStackedIntervalTrack(track)) {
      const expand = document.createElement("button");
      expand.type = "button";
      expand.className = "dna-viewer-track-expansion";
      const syncExpansion = () => {
        const action = state.trackOverflows?.find(entry => getViewerTrackKey(entry.track) === key)?.action;
        expand.hidden = !action;
        if (!action) return;
        expand.textContent = action.label;
        expand.title = action.title;
        expand.setAttribute("aria-expanded", String(!action.expand));
      };
      expand.addEventListener("click", () => {
        const action = state.trackOverflows?.find(entry => getViewerTrackKey(entry.track) === key)?.action;
        if (!action) return;
        if (action.expand) state.expandedTrackIds.add(key);
        else state.expandedTrackIds.delete(key);
        onChange?.();
      });
      visibilityUpdates.push(syncExpansion);
      syncExpansion();
      row.append(expand);
    }

    if (showDisplayModes && track.type !== "quantitative") {
      const modeLabel = document.createElement("label");
      modeLabel.className = "dna-viewer-track-mode";
      const modeText = document.createElement("span");
      modeText.textContent = "Layout";
      const modeSelect = document.createElement("select");
      modeSelect.setAttribute("aria-label", `${text} track layout`);
      const modeHelp = document.createElement("small");
      modeHelp.className = "dna-viewer-track-mode-help";
      for (const mode of TRACK_DISPLAY_MODES) {
        const option = document.createElement("option");
        option.value = mode.value;
        option.textContent = mode.label;
        modeSelect.append(option);
      }
      modeSelect.value = getViewerTrackDisplayMode(track, state);
      const updateModeHelp = () => {
        modeHelp.textContent = isViewerTrackExpanded(track, state)
          ? "Individual features stay enabled while navigating, within the display limit."
          : TRACK_DISPLAY_MODES.find((mode) => mode.value === modeSelect.value)?.help || "";
      };
      visibilityUpdates.push(updateModeHelp);
      updateModeHelp();
      modeSelect.addEventListener("change", () => {
        setViewerTrackDisplayMode(track, state, modeSelect.value);
        updateModeHelp();
        onChange?.();
      });
      modeLabel.append(modeText, modeSelect, modeHelp);
      row.append(modeLabel);
    } else if (showDisplayModes && track.type === "quantitative") {
      const fixedLayoutNote = document.createElement("div");
      fixedLayoutNote.className = "dna-viewer-track-fixed-layout";
      fixedLayoutNote.textContent = "Fixed plot layout";
      row.append(fixedLayoutNote);
    }

    const typeEntries = getViewerTrackTypeEntries(track);
    if (typeEntries.length > 1) {
      const typeList = document.createElement("div");
      typeList.className = "dna-viewer-track-type-list";
      const typeHeading = document.createElement("div");
      typeHeading.className = "dna-viewer-track-type-heading";
      typeHeading.textContent = "Visible feature types";
      typeList.append(typeHeading);
      const hiddenTypes = state.hiddenTrackItemTypes.get(key) || new Set();
      for (const entry of typeEntries.slice(0, 32)) {
        const typeLabel = document.createElement("label");
        typeLabel.className = "dna-viewer-track-type-option";
        const typeCheckbox = document.createElement("input");
        typeCheckbox.type = "checkbox";
        typeCheckbox.checked = !hiddenTypes.has(entry.type);
        visibilityUpdates.push(() => { typeCheckbox.checked = !state.hiddenTrackItemTypes.get(key)?.has(entry.type); });
        typeCheckbox.addEventListener("change", () => {
          const nextHidden = state.hiddenTrackItemTypes.get(key) || new Set();
          if (typeCheckbox.checked) {
            nextHidden.delete(entry.type);
          } else {
            nextHidden.add(entry.type);
          }
          if (nextHidden.size === 0) {
            state.hiddenTrackItemTypes.delete(key);
          } else {
            state.hiddenTrackItemTypes.set(key, nextHidden);
          }
          onChange?.();
        });
        typeLabel.append(typeCheckbox, document.createTextNode(`${entry.type} (${entry.count.toLocaleString()})`));
        typeList.append(typeLabel);
      }
      if (typeEntries.length > 32) {
        const note = document.createElement("div");
        note.className = "dna-viewer-track-type-note";
        note.textContent = `${(typeEntries.length - 32).toLocaleString()} additional types not shown`;
        typeList.append(note);
      }
      row.append(typeList);
    }
    list.append(row);
  });
  details.append(summary, list);
  details.syncVisibility = () => visibilityUpdates.forEach(update => update());
  state.syncTrackControls = details.syncVisibility;
  return details;
}

export function createSelectionPanel(emptyText = "Click a feature, site, base, codon, amino acid, or coordinate to inspect it.") {
  const panel = document.createElement("div");
  panel.className = "dna-viewer-selection-panel";
  const empty = document.createElement("div");
  empty.className = "dna-viewer-selection-empty";
  empty.textContent = emptyText;
  panel.append(empty);
  return panel;
}

export function createRangePanel() {
  const panel = document.createElement("div");
  panel.className = "dna-viewer-range-panel";
  return panel;
}

export function createViewerInspectorWorkspace(canvas, selectionPanel, rangePanel) {
  const workspace = document.createElement("div");
  workspace.className = "interactive-sequence-viewer-workspace";

  const main = document.createElement("div");
  main.className = "interactive-sequence-viewer-main";
  main.append(canvas);

  const inspector = document.createElement("aside");
  inspector.className = "interactive-sequence-viewer-inspector";
  inspector.setAttribute("aria-label", "Selected item and range details");

  const header = document.createElement("div");
  header.className = "interactive-sequence-viewer-inspector-header";
  const title = document.createElement("strong");
  title.textContent = "Selection";
  const note = document.createElement("span");
  note.textContent = "Item and range details";
  header.append(title, note);

  const body = document.createElement("div");
  body.className = "interactive-sequence-viewer-inspector-body";
  body.append(selectionPanel, rangePanel);

  inspector.append(header, body);
  workspace.append(main, inspector);
  return workspace;
}

export function createViewerSearchControls(callbacks = {}, options = {}) {
  const wrapper = document.createElement("div");
  wrapper.className = "dna-viewer-search";

  const label = document.createElement("label");
  const labelText = document.createElement("span");
  labelText.textContent = "Search";
  const scope = document.createElement("select");
  const scopes = options.scopes ?? [["dna", "DNA"], ["protein", "Translations"], ["features", "Features"]];
  for (const [value, text] of scopes) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    scope.append(option);
  }
  const input = document.createElement("input");
  input.type = "search";
  input.placeholder = options.placeholder || "Find sequence, translation, or feature";
  input.title = "Enter: next result. Shift+Enter: previous result. Esc: clear search.";
  const featureSuggestions = Array.from(new Set(options.featureSuggestions ?? []))
    .map((value) => String(value ?? "").trim())
    .filter(Boolean)
    .slice(0, 300);
  const datalist = document.createElement("datalist");
  if (featureSuggestions.length > 0) {
    datalist.id = `dna-viewer-feature-search-${Math.random().toString(36).slice(2)}`;
    for (const suggestion of featureSuggestions) {
      const option = document.createElement("option");
      option.value = suggestion;
      datalist.append(option);
    }
    if (scope.value === "features") {
      input.setAttribute("list", datalist.id);
    }
  }
  label.append(labelText, scope, input);

  const status = document.createElement("span");
  status.className = "dna-viewer-search-status";
  status.textContent = "No search";

  const previous = document.createElement("button");
  previous.type = "button";
  previous.textContent = "Prev";
  previous.title = "Previous result (Shift+Enter in search box)";
  previous.disabled = true;
  const next = document.createElement("button");
  next.type = "button";
  next.textContent = "Next";
  next.title = "Next result (Enter in search box)";
  next.disabled = true;
  const clear = document.createElement("button");
  clear.type = "button";
  clear.textContent = "Clear";
  clear.title = "Clear search (Esc in search box)";
  clear.disabled = true;

  let timer = null;
  let lastSearchScope = scope.value;
  let lastSearchQuery = input.value;
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      lastSearchScope = scope.value;
      lastSearchQuery = input.value;
      callbacks.onSearch?.(scope.value, input.value);
    }, 180);
  };
  const runImmediateSearch = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (lastSearchScope === scope.value && lastSearchQuery === input.value) {
      return;
    }
    lastSearchScope = scope.value;
    lastSearchQuery = input.value;
    callbacks.onSearch?.(scope.value, input.value);
  };
  scope.addEventListener("change", () => {
    if (datalist.id && scope.value === "features") {
      input.setAttribute("list", datalist.id);
    } else {
      input.removeAttribute("list");
    }
    schedule();
  });
  input.addEventListener("input", schedule);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      runImmediateSearch();
      if (event.shiftKey) {
        callbacks.onPrevious?.();
      } else {
        callbacks.onNext?.();
      }
    } else if (event.key === "Escape") {
      if (!input.value) return;
      event.preventDefault();
      input.value = "";
      runImmediateSearch();
    }
  });
  previous.addEventListener("click", () => callbacks.onPrevious?.());
  next.addEventListener("click", () => callbacks.onNext?.());
  clear.addEventListener("click", () => {
    input.value = "";
    callbacks.onSearch?.(scope.value, "");
    input.focus();
  });

  wrapper.append(label, datalist, previous, next, clear, status);
  return { element: wrapper, scope, input, status, previous, next, clear };
}

export function makeViewerFeatureSuggestions(record, limit = 300) {
  const values = [];
  for (const track of record?.tracks ?? []) {
    for (const item of track.items ?? []) {
      values.push(
        item.label,
        item.name,
        item.enzyme,
        item.recognition,
        item.referenceId,
        item.referenceName,
        item.referenceAccession,
        item.referenceCoordinates,
        item.variantId,
        item.genomicCoordinates,
        item.refAllele,
        item.altAllele,
        item.readName,
        item.mateName,
        item.mateReference,
        item.matePosition,
        item.mateKey,
        item.mateNumber,
        item.pairStatus,
        item.cigar,
        item.mapq,
        item.flag,
        item.sample,
        item.status,
        item.gene,
        item.locus_tag,
        item.product,
        item.type,
        track.label
      );
    }
  }
  return Array.from(new Set(values
    .map((value) => String(value ?? "").replace(/\s+/g, " ").trim())
    .filter(Boolean)))
    .sort((left, right) => left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" }))
    .slice(0, limit);
}

export function updateViewerSearchControls(controls, results, activeIndex) {
  const count = results?.length || 0;
  const countLabel = count.toLocaleString();
  const omittedSuffix = results?.omitted ? " shown; more not shown" : "";
  controls.previous.disabled = count === 0;
  controls.next.disabled = count === 0;
  controls.clear.disabled = !String(controls.input.value || "").trim();
  if (!String(controls.input.value || "").trim()) {
    controls.status.textContent = "No search";
  } else if (count === 0) {
    controls.status.textContent = "0 results";
  } else if (activeIndex < 0) {
    controls.status.textContent = `${countLabel} result${count === 1 ? "" : "s"}${omittedSuffix}`;
  } else {
    controls.status.textContent = `${(activeIndex + 1).toLocaleString()} of ${countLabel}${omittedSuffix}`;
  }
}

export function renderRangePanel(panel, range, actions = {}) {
  panel.textContent = "";
  const heading = document.createElement("div");
  heading.className = "dna-viewer-selection-heading";
  const title = document.createElement("strong");
  title.textContent = "Range selection";
  heading.append(title);

  if (!range?.anchors?.length) {
    const empty = document.createElement("div");
    empty.className = "dna-viewer-selection-empty";
    empty.textContent = actions.emptyText || "Add two anchors from selected coordinates, bases, sites, or codons to build a forward-DNA range.";
    panel.append(heading, empty);
    return;
  }

  const clear = document.createElement("button");
  clear.type = "button";
  clear.textContent = "Clear range";
  clear.addEventListener("click", () => actions.clearRange?.());
  heading.append(clear);

  const anchorSummary = document.createElement("div");
  anchorSummary.className = "dna-viewer-range-anchor-summary";
  const rows = document.createElement("dl");
  rows.className = "dna-viewer-selection-details dna-viewer-range-details";
  range.anchors.forEach((anchor, index) => {
    const term = document.createElement("dt");
    term.textContent = `Anchor ${index + 1}`;
    const description = document.createElement("dd");
    const anchorStart = positiveCoordinate(anchor.start) ?? positiveCoordinate(anchor.position);
    const anchorEnd = positiveCoordinate(anchor.end) ?? anchorStart;
    const coordinates = anchorStart !== null && anchorEnd !== null && anchorStart !== anchorEnd
      ? `${Math.min(anchorStart, anchorEnd).toLocaleString()}-${Math.max(anchorStart, anchorEnd).toLocaleString()}`
      : Number(anchorStart).toLocaleString();
    description.textContent = `${coordinates}${anchor.label ? ` (${anchor.label})` : ""}`;
    rows.append(term, description);
  });
  anchorSummary.append(rows);
  if (range.ready && range.canSwap) {
    const pathButton = document.createElement("button");
    pathButton.type = "button";
    pathButton.className = "dna-viewer-range-path-toggle";
    pathButton.textContent = range.oppositePath ? "Direct path" : "Opposite path";
    pathButton.title = range.oppositePath
      ? "Use the direct interval between the two anchors"
      : "Use the interval that runs through the sequence origin";
    pathButton.addEventListener("click", () => actions.swapRange?.());
    anchorSummary.append(pathButton);
  }

  const rangeRows = document.createElement("dl");
  rangeRows.className = "dna-viewer-selection-details dna-viewer-range-details";
  if (range.ready) {
    for (const [label, value] of [
      [actions.windowRelativeCoordinates ? "Window-relative range" : "Forward range", range.label],
      ["Length", `${Number(range.length).toLocaleString()} ${actions.unitLabel || "bp"}`],
      ["Wraps origin", range.wraps ? "yes" : "no"]
    ]) {
      const term = document.createElement("dt");
      term.textContent = label;
      const description = document.createElement("dd");
      description.textContent = value;
      rangeRows.append(term, description);
    }
  }

  const buttons = document.createElement("div");
  buttons.className = "dna-viewer-selection-actions";
  if (range.ready) {
    addAction(buttons, actions.windowRelativeCoordinates ? "Copy window-relative coordinates" : "Copy coordinates", () => actions.copyCoordinates?.(), true);
    addAction(buttons, actions.copySequenceLabel || "Copy forward DNA", () => actions.copyForwardDna?.(), actions.showSequence !== false);
    if (actions.showReverseComplement !== false) {
      addAction(buttons, "Copy reverse complement", () => actions.copyReverseComplement?.(), true);
    }
    if (actions.showTranslation !== false) {
      const translationControl = document.createElement("label");
      translationControl.className = "dna-viewer-range-translation";
      const translationText = document.createElement("span");
      translationText.textContent = "Copy translation";
      const frameSelect = document.createElement("select");
      for (const frame of ["+1", "+2", "+3", "-1", "-2", "-3"]) {
        const option = document.createElement("option");
        option.value = frame;
        option.textContent = frame;
        frameSelect.append(option);
      }
      const translationButton = document.createElement("button");
      translationButton.type = "button";
      translationButton.textContent = "Copy";
      translationButton.addEventListener("click", async () => {
        try {
          if (await actions.copyTranslation?.(frameSelect.value) !== false) showCopiedFeedback(translationButton);
        } catch {
          // The clipboard rejected the copy; keep the original label.
        }
      });
      translationControl.append(translationText, frameSelect, translationButton);
      buttons.append(translationControl);
    }
    addAction(buttons, "Zoom to range", () => actions.zoomToRange?.(), true);
  }

  panel.append(heading, anchorSummary, rangeRows, buttons);
}

export function renderSelectionPanel(panel, target, actions = {}) {
  panel.textContent = "";
  if (!target) {
    const empty = document.createElement("div");
    empty.className = "dna-viewer-selection-empty";
    empty.textContent = actions.emptyText || "Click a feature, site, base, codon, amino acid, or coordinate to inspect it.";
    panel.append(empty);
    return;
  }

  const heading = document.createElement("div");
  heading.className = "dna-viewer-selection-heading";
  const title = document.createElement("strong");
  title.textContent = makeTitle(target);
  const clear = document.createElement("button");
  clear.type = "button";
  clear.textContent = "Clear";
  clear.addEventListener("click", () => actions.clearSelection?.());
  heading.append(title, clear);

  const rows = document.createElement("dl");
  rows.className = "dna-viewer-selection-details";
  for (const [label, value] of makeDetailRows(target, actions)) {
    if (value === undefined || value === null || value === "") continue;
    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");
    description.textContent = String(value);
    rows.append(term, description);
  }

  const featureSequences = actions.featureSequenceControls?.(target);
  const buttons = document.createElement("div");
  buttons.className = "dna-viewer-selection-actions";
  const genomicCoordinates = actions.windowRelativeCoordinates && target.genomicCoordinates;
  const coordinateButtonLabel = actions.coordinateCopyLabel || (genomicCoordinates ? "Copy genomic coordinates"
    : actions.windowRelativeCoordinates ? "Copy window-relative coordinates" : "Copy coordinates");
  addAction(buttons, coordinateButtonLabel, () => actions.copyText?.(genomicCoordinates || formatCoordinates(target)),
    Boolean(genomicCoordinates || target.position || target.start || target.end));
  addAction(buttons, "Copy sequence", () => actions.copySequence?.(target),
    actions.showSequence !== false && !featureSequences && Boolean(target.start || target.end || target.position));
  const translation = getSelectionTranslation(target);
  const canCopyTranslation = !featureSequences && (actions.canCopyTranslation
    ? actions.canCopyTranslation(target, translation)
    : Boolean(translation));
  addAction(
    buttons,
    "Copy translation",
    () => actions.copyTranslation?.(target) ?? actions.copyText?.(translation),
    !featureSequences && canCopyTranslation
  );
  addAction(buttons, "Zoom to selection", () => actions.zoomToTarget?.(target), Boolean(target.start || target.end || target.position));
  addAction(buttons, "Zoom to mate", () => actions.zoomToMate?.(target), actions.canZoomToMate?.(target) ?? Boolean(target.matePresentInViewer));
  if (target.kind === "restriction-site" && target.enzyme) {
    addAction(buttons, `Show ${target.enzyme} sites`, () => actions.showRelatedSites?.(target), true);
  }

  if (featureSequences) panel.append(heading, featureSequences, buttons, rows);
  else panel.append(heading, rows, buttons);
}

export function getSelectionTranslation(target) {
  if (!target || target.alphabet === "protein") return "";
  const translation = String(target.translation ?? "").replace(/\s+/g, "");
  if (translation) return translation;
  return String(target.aminoAcid ?? "").replace(/\s+/g, "");
}

function positiveCoordinate(value) {
  const coordinate = Number(value);
  return Number.isFinite(coordinate) && coordinate > 0 ? coordinate : null;
}

export function getRangeAnchorChoices(target) {
  const start = positiveCoordinate(target?.start);
  const end = positiveCoordinate(target?.end);
  if (start !== null && end !== null && start !== end) {
    return [
      { endpoint: "start", position: start, actionLabel: "Add start as range anchor" },
      { endpoint: "end", position: end, actionLabel: "Add end as range anchor" }
    ];
  }

  const position = positiveCoordinate(target?.position) ?? start ?? end;
  return position === null
    ? []
    : [{ endpoint: "position", position, actionLabel: "Add as range anchor" }];
}

export function makeRangeAnchor(target, endpoint = "start") {
  const choices = getRangeAnchorChoices(target);
  const choice = choices.find((candidate) => candidate.endpoint === endpoint) ?? choices[0];
  if (!choice) return null;
  const itemLabel = target?.label || target?.enzyme || target?.base || target?.codon || target?.kind;
  return {
    position: Math.round(choice.position),
    label: choices.length > 1 && itemLabel ? `${itemLabel} ${choice.endpoint}` : itemLabel
  };
}

export function canUseAsRangeAnchor(target, endpoint = "start") {
  return Boolean(makeRangeAnchor(target, endpoint));
}

export function isAutomaticRangeAnchorTarget(target) {
  return target?.kind === "base" || target?.kind === "codon" || target?.kind === "amino-acid";
}

export function makeAutomaticRangeAnchor(target) {
  if (!isAutomaticRangeAnchorTarget(target)) return null;
  const position = positiveCoordinate(target.position);
  const rawStart = positiveCoordinate(target.start) ?? position;
  const rawEnd = positiveCoordinate(target.end) ?? position ?? rawStart;
  if (rawStart === null || rawEnd === null) return null;
  const start = Math.min(rawStart, rawEnd);
  const end = Math.max(rawStart, rawEnd);
  const label = target.aminoAcid && target.codon
    ? `${target.aminoAcid} (${target.codon})`
    : target.base || target.aminoAcid || target.codon || target.label || target.type || target.kind;
  return {
    position: position ?? start,
    start,
    end,
    label,
    kind: target.kind,
    strand: target.strand,
    targetKey: target.key || makeTargetKey(target)
  };
}

export function appendAutomaticRangeAnchor(anchors, target) {
  const current = Array.isArray(anchors) ? anchors : [];
  if (current.length >= 2) return current;
  const anchor = makeAutomaticRangeAnchor(target);
  return anchor ? [...current, anchor] : current;
}

export function rangeAnchorMatchesTarget(anchor, target) {
  if (!anchor || !target) return false;
  if (anchor.targetKey) return anchor.targetKey === (target.key || makeTargetKey(target));
  if (anchor.kind && anchor.kind !== target.kind) return false;
  if (anchor.strand && target.strand && anchor.strand !== target.strand) return false;
  const anchorPosition = positiveCoordinate(anchor.position);
  const targetPosition = positiveCoordinate(target.position);
  if (anchorPosition !== null && targetPosition !== null) return anchorPosition === targetPosition;
  const anchorStart = positiveCoordinate(anchor.start) ?? anchorPosition;
  const anchorEnd = positiveCoordinate(anchor.end) ?? anchorPosition;
  const targetStart = positiveCoordinate(target.start) ?? targetPosition;
  const targetEnd = positiveCoordinate(target.end) ?? targetPosition;
  return anchorStart !== null && anchorEnd !== null && targetStart !== null && targetEnd !== null &&
    Math.min(anchorStart, anchorEnd) === Math.min(targetStart, targetEnd) &&
    Math.max(anchorStart, anchorEnd) === Math.max(targetStart, targetEnd);
}

export function makeViewerRangeState(anchors, recordLength, options = {}) {
  const safeLength = Math.max(1, Math.floor(Number(recordLength) || 1));
  const normalizedAnchors = (Array.isArray(anchors) ? anchors : []).slice(-2);
  if (normalizedAnchors.length < 2) {
    return { anchors: normalizedAnchors, ready: false, oppositePath: false };
  }
  const bounds = normalizedAnchors.map((anchor) => {
    const position = positiveCoordinate(anchor.position);
    const rawStart = positiveCoordinate(anchor.start) ?? position;
    const rawEnd = positiveCoordinate(anchor.end) ?? position ?? rawStart;
    const start = Math.max(1, Math.min(safeLength, Math.min(rawStart, rawEnd)));
    const end = Math.max(1, Math.min(safeLength, Math.max(rawStart, rawEnd)));
    return { start, end };
  });
  const orderedBounds = [...bounds].sort((left, right) => left.start - right.start || left.end - right.end);
  const lowerAnchor = orderedBounds[0];
  const upperAnchor = orderedBounds.at(-1);
  const directStart = Math.min(...bounds.map((bound) => bound.start));
  const directEnd = Math.max(...bounds.map((bound) => bound.end));
  const canSwap = upperAnchor.start > lowerAnchor.end;
  const oppositePath = options.oppositePath === true && canSwap;
  const start = oppositePath ? upperAnchor.start : directStart;
  const end = oppositePath ? lowerAnchor.end : directEnd;
  const length = oppositePath
    ? safeLength - start + 1 + end
    : end - start + 1;
  return {
    anchors: normalizedAnchors,
    ready: true,
    start,
    end,
    length,
    wraps: oppositePath,
    canSwap,
    oppositePath,
    label: oppositePath
      ? `${start.toLocaleString()}-${safeLength.toLocaleString()}, 1-${end.toLocaleString()}`
      : `${start.toLocaleString()}-${end.toLocaleString()}`
  };
}

export function getViewerRangeSequence(sequence, range) {
  const source = String(sequence ?? "");
  if (!range?.ready) return "";
  if (!range.wraps) return source.slice(range.start - 1, range.end);
  return source.slice(range.start - 1) + source.slice(0, range.end);
}

export function formatCoordinates(target) {
  if (target.start && target.end) return `${formatNumber(target.start)}-${formatNumber(target.end)}`;
  if (target.position) return formatNumber(target.position);
  return "";
}

function formatRestrictionCut(target) {
  return formatNumber(target.cutAfter ?? target.cutPosition ?? target.position);
}

function formatRestrictionRecognitionCoordinates(target) {
  if (!target.siteStart || !target.siteEnd) return "";
  return `${formatNumber(target.siteStart)}-${formatNumber(target.siteEnd)}`;
}

function formatNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toLocaleString() : "";
}

function formatLength(target) {
  if (!target.length) return "";
  return `${formatNumber(target.length)} ${target.coordinateUnit || sequenceCoordinateUnit(target)}`;
}

function addAction(container, label, handler, enabled) {
  if (!enabled) return;
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  if (label.startsWith("Copy ")) {
    button.addEventListener("click", async () => {
      try {
        if (await handler() !== false) showCopiedFeedback(button);
      } catch {
        // The clipboard rejected the copy; keep the original label.
      }
    });
  } else {
    button.addEventListener("click", handler);
  }
  container.append(button);
}

// Hover is an identification summary. The selection panel keeps original values.
function compactHoverValue(value, limit = 160) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  const characters = Array.from(text);
  return characters.length > limit ? `${characters.slice(0, limit - 1).join("")}…` : text;
}

export function makeTooltipText(target) {
  switch (target.kind) {
    case "search-result":
      return compactHoverValue(target.label) || `Search result ${formatCoordinates(target)}`;
    case "coordinate":
      return `Coordinate ${Number(target.position).toLocaleString()}`;
    case "restriction-site":
      return [
        `${target.enzyme || target.label || "Restriction site"} cut after base ${formatRestrictionCut(target) || formatCoordinates(target)}`,
        formatRestrictionRecognitionCoordinates(target) ? `site ${formatRestrictionRecognitionCoordinates(target)}` : "",
        target.recognition || ""
      ].filter(Boolean).join(" | ");
    case "interval":
      if (target.cdsResidueIndex) return [target.label || 'CDS', target.aminoAcid === '*' ? `Stop after residue ${target.cdsResidueIndex - 1}` : `${target.aminoAcid}${target.cdsResidueIndex}`,
        target.codon, `bases ${target.cdsPositions.join(', ')}`, target.cdsSplitCodon ? 'split codon across CDS segments' : ''].filter(Boolean).join(' | ');
      return [
        compactHoverValue(target.label || target.type || "Feature"),
        target.modelRegion || (target.featureType && target.featureType !== target.label ? `Type: ${target.featureType}` : ""),
        target.genomicCoordinates || `coordinates ${formatCoordinates(target)}`,
        target.strand ? `${target.strand} strand` : "",
        formatLength(target)
      ].filter(Boolean).join(" | ");
    case "base":
      return `${target.alphabet === "protein" ? "Residue" : target.strand === "-" ? "Complement base" : "Base"} ${target.base} at ${formatCoordinates(target)}`;
    case "codon":
      return `${target.frame || ""} ${target.codon || ""} -> ${target.aminoAcid || ""} at ${formatCoordinates(target)}`.trim();
    default:
      return target.label || target.type || "Viewer item";
  }
}

export function makeTooltipDetailRows(target) {
  if (!["interval", "search-result"].includes(target?.kind)) return [];
  const details = normalizeViewerDetailRows(target.details);
  const detail = label => details.find(([key]) => key.toLowerCase() === label)?.[1];
  const localLocation = detail("local location");
  const genomicStrand = target.genomicStrand || detail("genomic strand");
  return [
    // The main interval summary already includes the genomic (or local) range.
    [localLocation ? "Local location" : "Viewer coordinates", localLocation ||
      (target.genomicCoordinates || target.kind === "search-result" ? formatCoordinates(target) : "")],
    ["Genomic coordinates", target.kind === "search-result" ? target.genomicCoordinates : ""],
    ["Genomic strand", genomicStrand !== target.strand ? genomicStrand : ""],
    ["Partial feature", detail("partial feature")],
    ["Details", "Click feature or press Enter in viewer"]
  ].filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => [key, compactHoverValue(value)]);
}

function makeTitle(target) {
  switch (target.kind) {
    case "coordinate": return "Coordinate";
    case "restriction-site": return target.enzyme || target.label || "Restriction site";
    case "interval": return target.label || target.name || target.type || "Feature";
    case "base": return target.alphabet === "protein" ? "Residue" : target.strand === "-" ? "Complement base" : "Base";
    case "codon": return "Codon / amino acid";
    case "search-result": return target.label || "Search result";
    default: return target.label || "Viewer item";
  }
}

export function makeDetailRows(target, options = {}) {
  const rawType = target.type || target.kind;
  const genericFeatureType = target.featureType &&
    ["feature", "features", "integron components"].includes(
      String(rawType).trim().toLowerCase()
    );
  const type = genericFeatureType ? undefined : rawType;
  const featureType = target.featureType === rawType ? undefined : target.featureType;
  const name = target.name && target.name !== target.label && target.name !== featureType
    ? target.name
    : undefined;
  return [
    ["Type", type],
    ["Feature type", featureType],
    ["Name", name],
    ["Feature ID", target.featureId],
    ["Genomic position", target.genomicPosition],
    ["Genomic coordinates", target.genomicCoordinates],
    ["Reference", target.referenceName],
    ["Reference accession", target.referenceAccession],
    ["Reference ID", target.referenceId],
    ["Reference coordinates", target.referenceCoordinates],
    ["Percent identity", target.percentIdentity],
    ["Mismatches", target.mismatches],
    ["Edit distance", target.editDistance],
    ["Gaps", target.gaps],
    ["Confidence", target.vectorConfidence],
    ["Variant ID", target.variantId],
    ["Ref allele", target.refAllele],
    ["Alt allele", target.altAllele],
    ["Filter", target.filter],
    ["Qual", target.qual],
    ["Sample genotypes", target.sampleGenotypes],
    ["Read name", target.readName],
    ["FLAG", target.flag],
    ["Paired", target.paired === true ? "yes" : target.paired === false ? "no" : undefined],
    ["Proper pair", target.properPair === true ? "yes" : target.properPair === false ? "no" : undefined],
    ["First mate", target.firstMate === true ? "yes" : target.firstMate === false ? "no" : undefined],
    ["Second mate", target.secondMate === true ? "yes" : target.secondMate === false ? "no" : undefined],
    ["Mate key", target.mateKey],
    ["Mate name", target.mateName],
    ["Mate number", target.mateNumber],
    ["Mate reference", target.mateReference],
    ["Mate position", target.matePosition],
    ["Mate in viewer", target.matePresentInViewer === true ? "yes" : target.matePresentInViewer === false ? "no" : undefined],
    ["Pair status", target.pairStatus],
    ["MAPQ", target.mapq],
    ["CIGAR", target.cigar],
    ["Read length", target.readLength],
    ["Read sequence", target.readSequence],
    ["Read quality", target.readQuality],
    ["Insertions", target.insertionSummary],
    ["Deletions/skips", target.deletionSummary],
    ["Clipped bases", target.clippedBaseSummary],
    ["Reference span", target.referenceSpan],
    ["Template length", target.templateLength],
    ["Read group", target.readGroup],
    ["Sample", target.sample],
    ["Status", target.status],
    ["Note", target.note],
    ["Info", target.info],
    ["Match", target.matchNumber],
    ["Motif ID", target.motifId],
    ["Score", target.score],
    ["Matched sequence", target.matchedText],
    ["Source", target.source],
    ...normalizeViewerDetailRows(target.details),
    ["Primer sequence", target.primerSequence],
    ["Tm C", target.tmC],
    ["GC percent", target.gcPercent],
    ["Product size", target.productSize],
    ["Cut after base", target.kind === "restriction-site" ? formatRestrictionCut(target) : undefined],
    ["Recognition coordinates", target.kind === "restriction-site" ? formatRestrictionRecognitionCoordinates(target) : undefined],
    [options.windowRelativeCoordinates ? "Window-relative coordinates" : "Coordinates", formatCoordinates(target)],
    ["Strand", target.strand],
    ["Frame", target.frame],
    ["Translation table", target.translationTable],
    ["Translation source", target.translationSource],
    ["Codon start", target.codonStart],
    [target.alphabet === "protein" ? "Residue" : "Base", target.base],
    ["Codon", target.codon],
    ["Amino acid", target.aminoAcid],
    ["Enzyme", target.enzyme],
    ["Recognition site", target.recognition],
    ["Length", formatLength(target)]
  ].filter(([, value]) => value !== undefined && value !== null && value !== "");
}

function isAngleWithin(angle, startAngle, endAngle) {
  const normalizedAngle = normalizeAngle(angle);
  const start = normalizeAngle(startAngle);
  const end = normalizeAngle(endAngle);
  if (start <= end) return normalizedAngle >= start && normalizedAngle <= end;
  return normalizedAngle >= start || normalizedAngle <= end;
}

function normalizeAngle(angle) {
  const twoPi = Math.PI * 2;
  return ((angle % twoPi) + twoPi) % twoPi;
}

function colorWithAlpha(color, alpha) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(color || ""));
  if (!match) return "";
  const value = match[1];
  const red = Number.parseInt(value.slice(0, 2), 16);
  const green = Number.parseInt(value.slice(2, 4), 16);
  const blue = Number.parseInt(value.slice(4, 6), 16);
  return `rgb(${red} ${green} ${blue} / ${alpha})`;
}
