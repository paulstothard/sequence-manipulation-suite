import { isolateSvgStyles } from "./svg-style-scope.js";
import "../vendor/d3/d3.min.js";
import { escapeXml } from "./plot-renderer.js";
import {
  makePublicationPlotStyle,
  publicationPlotCss,
  publicationSvgAttributes,
  SMS3_PLOT_THEME
} from "./publication-plot-style.js";
import { exportDelimitedTable, findColumnByLabel, parseDelimitedTable, reproducibleColumnName } from "./table.js";

function escapeAttribute(value) {
  return escapeXml(value).replaceAll("\t", "&#9;").replaceAll("\n", "&#10;").replaceAll("\r", "&#13;");
}

const COLORS = SMS3_PLOT_THEME.categorical;
export const SANKEY_LIMITS = Object.freeze({ characters: 2_000_000, rows: 20_000, columns: 64, cells: 250_000, labelCharacters: 120, levels: 8, height: 20_000 });

export const sankeyFlowColumns = [
  { id: "source", label: "Source", type: "string" },
  { id: "target", label: "Target", type: "string" },
  { id: "value", label: "Value", type: "number" }
];

function asNumber(value) {
  const number = Number(String(value ?? "").trim());
  return Number.isFinite(number) && number > 0 ? number : null;
}

function niceNumber(value) {
  if (!Number.isFinite(value)) return "";
  const abs = Math.abs(value);
  if (abs >= 1000 || (abs > 0 && abs < 0.01)) return value.toExponential(2);
  return Number(value.toFixed(3)).toString();
}

const detailedNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 6 });

function formatDetail(value) {
  return value !== 0 && Math.abs(value) < 0.000001 ? String(value) : detailedNumber.format(value);
}

function compactNumber(value) {
  if (Math.abs(value) >= 1_000_000_000_000) return `${niceNumber(value / 1_000_000_000_000)}T`;
  if (Math.abs(value) >= 1_000_000_000) return `${niceNumber(value / 1_000_000_000)}B`;
  if (Math.abs(value) >= 1_000_000) return `${niceNumber(value / 1_000_000)}M`;
  if (Math.abs(value) >= 1_000) return `${niceNumber(value / 1_000)}k`;
  return niceNumber(value);
}

function valuePresentation(options = {}) {
  const column = String(options.valueColumnLabel ?? options.valueColumn ?? "value").trim() || "value";
  const normalized = column.toLowerCase().replace(/[\s-]+/g, "_");
  const declaredUnit = String(options.valueUnit ?? "").trim();
  const normalizedUnit = declaredUnit.toLowerCase().replace(/[\s-]+/g, "_");
  if (/^(?:read|reads)_?(?:million|millions)$|^millions?_?(?:of_)?reads?$/.test(declaredUnit ? normalizedUnit : normalized)) {
    return {
      subtitle: "Values are millions of reads (M)",
      label: (value) => `${niceNumber(value)}M`,
      brief: (value) => `${niceNumber(value)}M`,
      detail: (value) => `${detailedNumber.format(Math.round(value * 1_000_000))} reads (${niceNumber(value)}M)`
    };
  }
  if (/^(?:read|reads)_?count$|^count_?(?:read|reads)$|^reads?$/.test(declaredUnit ? normalizedUnit : normalized)) {
    return {
      subtitle: "Values are read counts",
      label: (value) => compactNumber(value),
      brief: compactNumber,
      detail: (value) => `${formatDetail(value)} reads`
    };
  }
  if (declaredUnit) {
    return {
      subtitle: `Values are ${declaredUnit}`,
      label: compactNumber,
      brief: compactNumber,
      detail: (value) => `${formatDetail(value)} ${declaredUnit}`
    };
  }
  const columnLabel = column.replaceAll("_", " ");
  return {
    subtitle: `Values use the ${columnLabel} column`,
    label: compactNumber,
    brief: compactNumber,
    detail: (value) => `${formatDetail(value)} (${columnLabel} column)`
  };
}

function flowPercent(value, total) {
  if (!(total > 0)) return "0%";
  return `${Number((100 * (value / total)).toFixed(1))}%`;
}

function branchSummary(rows, node, direction, presentation) {
  const matching = rows.filter((row) => direction === "incoming" ? row.target === node.id : row.source === node.id);
  if (matching.length === 0) return "";
  const total = direction === "incoming" ? node.incoming : node.outgoing;
  const branches = matching.slice(0, 3).map((row) => {
    const other = direction === "incoming" ? row.source : row.target;
    return `${other}: ${presentation.brief(row.value)} (${flowPercent(row.value, total)})`;
  });
  if (matching.length > 3) branches.push(`and ${matching.length - 3} more`);
  return `${direction === "incoming" ? "Received from" : "Sent to"} ${branches.join(", ")}`;
}

function nodeInspectionText(node, rows, presentation) {
  const unbalanced = node.incoming > 0 && node.outgoing > 0 &&
    Math.abs(node.incoming - node.outgoing) > Math.max(node.incoming, node.outgoing) * 1e-12;
  return [
    `${node.label}: ${presentation.detail(node.total)}`,
    unbalanced ? `shown incoming ${presentation.brief(node.incoming)}, outgoing ${presentation.brief(node.outgoing)}; node size uses the larger flow` : "",
    branchSummary(rows, node, "incoming", presentation),
    branchSummary(rows, node, "outgoing", presentation)
  ].filter(Boolean).join("; ");
}

function linkInspectionText(row, source, target, presentation) {
  return [
    `${row.source} → ${row.target}: ${presentation.detail(row.value)}`,
    `From ${row.source}: ${flowPercent(row.value, source.outgoing)} of displayed output`,
    `To ${row.target}: ${flowPercent(row.value, target.incoming)} of displayed input`
  ].join("; ");
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function getD3() {
  return globalThis.d3 ?? null;
}

function resolveColumns(table, options = {}) {
  for (const key of ["sourceColumn", "targetColumn", "valueColumn"]) {
    if (String(options[key] ?? "").trim() && !findColumnByLabel(table.columns, options[key])) {
      throw new Error(`Selected ${key} column "${options[key]}" was not found.`);
    }
  }
  const sourceColumn =
    findColumnByLabel(table.columns, options.sourceColumn) ??
    findColumnByLabel(table.columns, "source") ??
    findColumnByLabel(table.columns, "from") ??
    table.columns.find((column) => column.type !== "number");
  const targetColumn =
    findColumnByLabel(table.columns, options.targetColumn) ??
    findColumnByLabel(table.columns, "target") ??
    findColumnByLabel(table.columns, "to") ??
    table.columns.find((column) => column.id !== sourceColumn?.id && column.type !== "number");
  const valueColumn =
    findColumnByLabel(table.columns, options.valueColumn) ??
    findColumnByLabel(table.columns, "value") ??
    findColumnByLabel(table.columns, "count") ??
    table.columns.find((column) => column.type === "number");
  return { sourceColumn, targetColumn, valueColumn };
}

function aggregateFlows(table, columns) {
  const rows = [];
  const warnings = [];
  const merged = new Map();
  let skipped = 0;
  for (const row of table.rows) {
    const source = String(row[columns.sourceColumn.id] ?? "");
    const target = String(row[columns.targetColumn.id] ?? "");
    const value = asNumber(row[columns.valueColumn.id]);
    if (!source.trim() || !target.trim() || value === null) {
      skipped += 1;
      continue;
    }
    if (source.length > SANKEY_LIMITS.labelCharacters || target.length > SANKEY_LIMITS.labelCharacters) throw new Error("Sankey node labels exceed 120 characters. Shorten the labels.");
    const key = JSON.stringify([source, target]);
    const total = (merged.get(key) ?? 0) + value;
    if (!Number.isFinite(total)) throw new Error("Flow totals overflow finite numeric values. Reduce the weights.");
    merged.set(key, total);
  }
  if (skipped > 0) {
    warnings.push(`Skipped ${skipped} row(s) with missing source/target values or invalid, nonfinite, or nonpositive weights.`);
  }
  for (const [key, value] of merged.entries()) {
    const [source, target] = JSON.parse(key);
    rows.push({ source, target, value });
  }
  rows.sort((left, right) => right.value - left.value || left.source.localeCompare(right.source) || left.target.localeCompare(right.target));
  return { rows, warnings };
}

function nodeTotals(rows) {
  const totals = new Map();
  for (const row of rows) {
    const source = totals.get(row.source) ?? { incoming: 0, outgoing: 0 };
    source.outgoing += row.value;
    totals.set(row.source, source);
    const target = totals.get(row.target) ?? { incoming: 0, outgoing: 0 };
    target.incoming += row.value;
    totals.set(row.target, target);
  }
  if ([...totals.values()].some(total => !Number.isFinite(total.incoming) || !Number.isFinite(total.outgoing))) {
    throw new Error("Node totals overflow finite numeric values. Reduce the weights.");
  }
  return [...totals.entries()]
    .map(([label, total], index) => ({
      id: label,
      label,
      total: Math.max(total.incoming, total.outgoing),
      incoming: total.incoming,
      outgoing: total.outgoing,
      color: COLORS[index % COLORS.length]
    }))
    .sort((left, right) => right.total - left.total || left.label.localeCompare(right.label));
}

function assignLevels(rows, nodes) {
  const incoming = new Map(nodes.map((node) => [node.id, new Set()]));
  const outgoing = new Map(nodes.map((node) => [node.id, new Set()]));
  for (const row of rows) {
    outgoing.get(row.source)?.add(row.target);
    incoming.get(row.target)?.add(row.source);
  }
  const levels = new Map();
  const queue = nodes.filter((node) => (incoming.get(node.id)?.size ?? 0) === 0).map((node) => node.id);
  for (const id of queue) levels.set(id, 0);
  const remaining = new Map(nodes.map(node => [node.id, incoming.get(node.id).size]));
  let visited = 0;
  for (let index = 0; index < queue.length; index += 1) {
    const id = queue[index];
    visited += 1;
    for (const target of outgoing.get(id) ?? []) {
      levels.set(target, Math.max(levels.get(target) ?? 0, (levels.get(id) ?? 0) + 1));
      remaining.set(target, remaining.get(target) - 1);
      if (remaining.get(target) === 0) queue.push(target);
    }
  }
  if (visited !== nodes.length) throw new Error("Sankey plots require an acyclic flow graph; remove self-links and directed cycles.");
  return levels;
}

function sankeyValueScale(levelGroups, plotHeight, gap) {
  const candidates = levelGroups
    .map((group) => {
      const value = group.reduce((sum, node) => sum + node.total, 0);
      const available = plotHeight - gap * Math.max(0, group.length - 1);
      return value > 0 && available > 0 ? available / value : Number.POSITIVE_INFINITY;
    })
    .filter((value) => Number.isFinite(value) && value > 0);
  return candidates.length > 0 ? Math.min(...candidates) : 1;
}

function layoutNodes(nodes, plotTop, plotHeight, valueScale, gap) {
  const totalHeight = nodes.reduce((sum, node) => sum + (node.layoutTotal ?? node.total) * valueScale, 0) +
    gap * Math.max(0, nodes.length - 1);
  const overflow = Math.max(0, totalHeight - plotHeight);
  let y = plotTop - overflow / 2;
  return nodes.map((node) => {
    const height = (node.layoutTotal ?? node.total) * valueScale;
    const placed = { ...node, y, height, center: y + height / 2 };
    y += height + gap;
    return placed;
  });
}

function flowRibbonPath(source, target, curvature = 0.5) {
  const x1 = source.x + source.nodeWidth;
  const x2 = target.x;
  const dx = Math.max(1, x2 - x1);
  const c1 = x1 + dx * curvature;
  const c2 = x2 - dx * curvature;
  return [
    `M ${x1.toFixed(6)} ${source.y0.toFixed(6)}`,
    `C ${c1.toFixed(6)} ${source.y0.toFixed(6)}, ${c2.toFixed(6)} ${target.y0.toFixed(6)}, ${x2.toFixed(6)} ${target.y0.toFixed(6)}`,
    `L ${x2.toFixed(6)} ${target.y1.toFixed(6)}`,
    `C ${c2.toFixed(6)} ${target.y1.toFixed(6)}, ${c1.toFixed(6)} ${source.y1.toFixed(6)}, ${x1.toFixed(6)} ${source.y1.toFixed(6)}`,
    "Z"
  ].join(" ");
}

function makeOffsets(nodes) {
  return new Map(nodes.map((node) => [node.id, { node, outOffset: 0, inOffset: 0 }]));
}

function wrapLabel(text, length) {
  const lines = [];
  for (const part of String(text).split(/\r?\n/)) {
    for (let index = 0; index < part.length; index += length) lines.push(part.slice(index, index + length));
    if (!part) lines.push("");
  }
  return lines;
}

export function makeSankeyPlot(input, options = {}) {
  const renderFigure = options.outputFormat !== "flow-tsv";
  if (typeof input !== "string") throw new Error("Sankey input must be delimited table text.");
  if (input.length > SANKEY_LIMITS.characters) throw new Error("Sankey input exceeds 2,000,000 characters. Split the table.");
  const warnings = [];
  const table = parseDelimitedTable(input, {
    delimiter: options.delimiter ?? "auto",
    hasHeader: options.hasHeader !== false,
    rowLimits: { maxRows: SANKEY_LIMITS.rows + 1, maxColumns: SANKEY_LIMITS.columns, maxCells: SANKEY_LIMITS.cells, maxWarnings: 20 }
  });
  if (table.rows.length > SANKEY_LIMITS.rows) throw new Error("Sankey table exceeds 20,000 data rows. Split the table.");
  warnings.push(...table.warnings);
  const columns = resolveColumns(table, options);
  if (!columns.sourceColumn || !columns.targetColumn || !columns.valueColumn) {
    warnings.push("Source, target, and numeric value columns are required.");
    return { table, rows: [], warnings, svg: renderFigure ? renderSankeySvg([], warnings, options) : undefined };
  }
  const aggregated = aggregateFlows(table, columns);
  warnings.push(...aggregated.warnings);
  assignLevels(aggregated.rows, nodeTotals(aggregated.rows));
  const maxFlows = Math.max(1, Math.min(150, Number.parseInt(options.maxFlows ?? 80, 10) || 80));
  const rows = aggregated.rows.slice(0, maxFlows);
  if (aggregated.rows.length > rows.length) {
    warnings.push(`Only the top ${rows.length} flow(s) were drawn and returned; ${aggregated.rows.length - rows.length} smaller flow(s) were omitted.`);
  }
  return {
    table,
    rows,
    warnings,
    valueColumnLabel: columns.valueColumn.label,
    effectiveOptions: {
      delimiter: table.delimiterId, hasHeader: options.hasHeader !== false, maxFlows,
      ...Object.fromEntries(Object.entries(columns).map(([id, column]) => [id, reproducibleColumnName(table.columns, column)]))
    },
    svg: renderFigure ? renderSankeySvg(rows, warnings, { ...options, valueColumnLabel: columns.valueColumn.label }) : undefined
  };
}

export function renderSankeySvg(...args) {
  return isolateSvgStyles(renderSankeySvgUnscoped(...args));
}

function renderSankeySvgUnscoped(rows, warnings = [], options = {}) {
  const width = Number(options.width ?? 1040);
  let height = Number(options.height ?? 640);
  if (!Number.isFinite(width) || width < 640 || width > 2048 || !Number.isFinite(height) || height < 200 || height > SANKEY_LIMITS.height) throw new Error("Sankey dimensions require width 640–2048 and height 200–20,000.");
  let style = makePublicationPlotStyle(width, height, options);
  const margin = { top: 104, right: width * 190 / 1040, bottom: 50, left: width * 190 / 1040 };
  const nodeWidth = 20;
  let nodeGap = 30;
  let plotTop = margin.top;
  let plotHeight = height - margin.top - margin.bottom;
  const title = String(options.title ?? "Sankey plot");
  if (title.length > 240 || String(options.valueUnit ?? "").length > 120) throw new Error("Sankey titles are limited to 240 characters and units to 120 characters.");
  const presentation = valuePresentation(options);
  const titleLines = wrapLabel(title, Math.max(8, Math.floor((width - 56) / (style.titleFontSize * 0.65))));
  const subtitleLines = wrapLabel(rows.length ? `${presentation.subtitle}; node labels show the larger of incoming or outgoing flow.` : warnings[0] ?? "No positive flows to draw.", Math.max(8, Math.floor((width - 56) / (style.bodyFontSize * 0.65))));
  margin.top = 34 + (style.showTitle ? titleLines.length * style.titleFontSize * 1.3 : 0) + subtitleLines.length * style.bodyFontSize * 1.3 + 26;
  if (rows.length > 150 || rows.some(row => !Number.isFinite(row.value) || row.value <= 0 || typeof row.source !== "string" || typeof row.target !== "string" || !row.source.trim() || !row.target.trim() || row.source.length > SANKEY_LIMITS.labelCharacters || row.target.length > SANKEY_LIMITS.labelCharacters)) throw new Error("Sankey rendering requires at most 150 positive finite flows and valid labels of at most 120 characters.");
  if (!Number.isFinite(rows.reduce((sum, row) => sum + row.value, 0))) throw new Error("Flow graph total overflows finite numeric values. Reduce the weights.");
  plotTop = margin.top;
  const nodes = nodeTotals(rows);
  const levels = assignLevels(rows, nodes);
  const maxLevel = Math.max(0, ...levels.values());
  const levelGroups = Array.from({ length: maxLevel + 1 }, () => []);
  for (const node of nodes) {
    levelGroups[Math.max(0, Math.min(maxLevel, levels.get(node.id) ?? 0))].push(node);
  }
  for (const group of levelGroups) {
    group.sort((left, right) => right.total - left.total || left.label.localeCompare(right.label));
  }
  if (maxLevel > SANKEY_LIMITS.levels) throw new Error("Sankey graph exceeds 8 flow stages. Split the graph.");
  const labelWidth = Math.min(margin.right - 28, maxLevel > 0 ? (width - margin.left - margin.right - nodeWidth) / maxLevel - nodeWidth - 20 : margin.right - 28);
  const lineHeight = style.bodyFontSize * 1.3;
  const labelLength = Math.max(3, Math.floor(labelWidth / (style.bodyFontSize * 0.65)));
  for (const node of nodes) node.labelLines = wrapLabel(`${node.label} ${presentation.label(node.total)}`, labelLength);
  nodeGap = Math.max(30, Math.max(1, ...nodes.map(node => node.labelLines.length)) * lineHeight + 12);
  height = Math.max(height, margin.top + margin.bottom + Math.max(1, ...levelGroups.map(group => group.length)) * (nodeGap + 8));
  if (height > SANKEY_LIMITS.height) throw new Error("Sankey figure exceeds 20,000 SVG units high. Reduce flows or shorten labels.");
  style = makePublicationPlotStyle(width, height, options);
  plotHeight = height - margin.top - margin.bottom;
  const reference = Math.max(0, ...nodes.map(node => node.total)) || 1;
  const normalizedGroups = levelGroups.map(group => group.map(node => ({ ...node, total: node.total / reference })));
  const valueScale = sankeyValueScale(normalizedGroups, plotHeight, nodeGap);
  const levelScale = getD3()?.scaleLinear?.()
    .domain([0, Math.max(1, maxLevel)])
    .range([margin.left, width - margin.right - nodeWidth]);
  const xForLevel = (level) => maxLevel === 0
    ? width / 2 - nodeWidth / 2
    : levelScale
      ? levelScale(level)
      : margin.left + (level / maxLevel) * (width - margin.left - margin.right - nodeWidth);
  const placedNodes = levelGroups.flatMap((group, level) =>
    layoutNodes(group.map(node => ({ ...node, layoutTotal: node.total / reference })), plotTop, plotHeight, valueScale, nodeGap).map((node) => ({ ...node, x: xForLevel(level), level }))
  );
  const stateById = makeOffsets(placedNodes);

  const nodeRects = placedNodes.map((node) =>
    `<rect class="sankey-node" data-sms3-inspection-highlight="shade" data-node="${escapeAttribute(node.id)}" data-value="${node.total}" x="${node.x.toFixed(2)}" y="${node.y.toFixed(2)}" width="${nodeWidth}" height="${node.height.toFixed(2)}" fill="${node.color}" fill-opacity="0.9"><title>${escapeXml(nodeInspectionText(node, rows, presentation))}</title></rect>`
  ).join("");

  const labelElements = placedNodes.map(node => {
    const anchor = node.level === 0 ? "end" : "start";
    const x = node.level === 0 ? node.x - 10 : node.x + nodeWidth + 10;
    const y = node.center - (node.labelLines.length - 1) * lineHeight / 2;
    const rectX = anchor === "end" ? x - labelWidth : x;
    return `<g class="sankey-label"><rect x="${rectX}" y="${y - lineHeight * 0.85}" width="${labelWidth}" height="${node.labelLines.length * lineHeight}" fill="${SMS3_PLOT_THEME.surface}" fill-opacity="0.94"/><text x="${x}" y="${y}" text-anchor="${anchor}" class="node-label" aria-label="${escapeAttribute(node.label)}">${node.labelLines.map((line, index) => `<tspan x="${x}" dy="${index ? lineHeight : 0}">${escapeXml(line)}</tspan>`).join("")}</text></g>`;
  }).join("");

  const linkOrder = rows
    .map((row, index) => ({ row, index }))
    .sort((left, right) => {
      const leftSource = stateById.get(left.row.source)?.node;
      const rightSource = stateById.get(right.row.source)?.node;
      const leftTarget = stateById.get(left.row.target)?.node;
      const rightTarget = stateById.get(right.row.target)?.node;
      return (leftSource?.level ?? 0) - (rightSource?.level ?? 0) ||
        (leftSource?.y ?? 0) - (rightSource?.y ?? 0) ||
        (leftTarget?.y ?? 0) - (rightTarget?.y ?? 0) ||
        right.row.value - left.row.value ||
        left.index - right.index;
    });
  const linkLayouts = [];
  for (const { row } of linkOrder) {
    const sourceState = stateById.get(row.source);
    const targetState = stateById.get(row.target);
    if (!sourceState || !targetState) continue;
    const thickness = (row.value / reference) * valueScale;
    const sourceY0 = sourceState.node.y + sourceState.outOffset;
    const sourceY1 = sourceY0 + thickness;
    const targetY0 = targetState.node.y + targetState.inOffset;
    const targetY1 = targetY0 + thickness;
    sourceState.outOffset += thickness;
    targetState.inOffset += thickness;
    const color = sourceState.node.color;
    linkLayouts.push(`<path class="sankey-link" data-source="${escapeAttribute(row.source)}" data-target="${escapeAttribute(row.target)}" data-value="${row.value}" d="${flowRibbonPath({ x: sourceState.node.x, y0: sourceY0, y1: sourceY1, nodeWidth }, { x: targetState.node.x, y0: targetY0, y1: targetY1 })}" fill="${color}" fill-opacity="0.28"><title>${escapeXml(linkInspectionText(row, sourceState.node, targetState.node, presentation))}</title></path>`);
  }
  const flowElements = linkLayouts.join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" ${publicationSvgAttributes(style)} viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeAttribute(title)}" data-plot-foundation="sms3-sankey-svg" data-plot-backend="d3" data-plot-renderer="sms3-d3" data-sms3-publication-theme="default">
  <style>
    ${publicationPlotCss(style)}.subtitle{font-size:${style.bodyFontSize}px}.node-label{font-size:${style.bodyFontSize}px;font-weight:400}.sankey-link{mix-blend-mode:multiply;stroke:none}.sankey-node{shape-rendering:geometricPrecision}
  </style>
  <rect width="${width}" height="${height}" fill="${SMS3_PLOT_THEME.surface}"/>
  <desc>${escapeXml(rows.map(row => `${row.source} → ${row.target}: ${row.value}`).join("; "))}</desc>
  ${style.showTitle ? `<text x="28" y="28" class="title">${titleLines.map((line, index) => `<tspan x="28" dy="${index ? style.titleFontSize * 1.3 : 0}">${escapeXml(line)}</tspan>`).join("")}</text>` : ""}
  <text x="28" y="${34 + (style.showTitle ? titleLines.length * style.titleFontSize * 1.3 : 0)}" class="subtitle">${subtitleLines.map((line, index) => `<tspan x="28" dy="${index ? style.bodyFontSize * 1.3 : 0}">${escapeXml(line)}</tspan>`).join("")}</text>
  <g>${flowElements}</g>
  <g>${nodeRects}</g>
  <g>${labelElements}</g>
</svg>`;
}

export function sankeyRowsToTsv(rows) {
  return exportDelimitedTable(sankeyFlowColumns.map(column => ({ ...column, label: column.id })), rows, "\t");
}
