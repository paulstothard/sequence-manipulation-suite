// Q-Q-specific renderer; shared publication style and numeric axes remain authoritative.
import '../../vendor/d3/d3.min.js';
import {plotNumericExtent as extent,applyAxisLimits} from '../../core/plot-tools.js';
import {escapeXml} from '../../core/plot-renderer.js';
import {isolateSvgStyles} from '../../core/svg-style-scope.js';
import {annotatePointCrowding,pointCrowdingFact,pointSamplingFact} from '../../core/point-plot-inspection.js';
import {limitedPlotLabel,makePublicationPlotStyle,publicationPlotCss,publicationSvgAttributes,SMS3_PLOT_THEME} from '../../core/publication-plot-style.js';
const getD3=()=>globalThis.d3;
const scale=(v,a,b,c,d)=>globalThis.d3.scaleLinear().domain([a,b]).range([c,d])(v);
function niceNumber(value) {
  if (!Number.isFinite(value)) return "";
  const abs = Math.abs(value);
  if (abs >= 1000 || (abs > 0 && abs < 0.01)) return value.toExponential(2);
  return Number(value.toFixed(3)).toString();
}

function makeAxisTicks(min, max, count = 5) {
  const d3 = getD3();
  if (d3?.ticks) {
    const ticks = d3.ticks(min, max, count);
    if (ticks.length > 0) {
      return ticks;
    }
  }
  if (d3?.scaleLinear) {
    const ticks = d3.scaleLinear().domain([min, max]).ticks(count);
    if (ticks.length > 0) {
      return ticks;
    }
  }
  return Array.from({ length: count }, (_, index) => min + ((max - min) * index) / (count - 1));
}

function wrapPlotText(text, width, maxCharacters = Math.max(52, Math.floor((width - 120) / 8))) {
  const words = String(text ?? "").split(/\s+/u).filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxCharacters && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines;
}

function boundedPlotTitle(title, capacity) {
  const lines = [];
  let line = "";
  const words = String(title ?? "").trim().split(/\s+/u);
  const shorten = () => {
    lines[3] = Array.from(lines[3]).slice(0, capacity - 1).join("") + "…";
    return lines;
  };
  for (const word of words) {
    const chars = Array.from(word);
    if (line && Array.from(line).length + 1 + chars.length > capacity) {
      lines.push(line);
      if (lines.length === 4) return shorten();
      line = "";
    }
    let used = 0;
    while (chars.length - used > capacity) {
      lines.push(chars.slice(used, used + capacity).join(""));
      if (lines.length === 4) return shorten();
      used += capacity;
    }
    if (chars.length > used) line += (line ? " " : "") + chars.slice(used).join("");
  }
  if (line) lines.push(line);
  return lines;
}



function plotHeaderLayout(width, subtitle = "", options = {}, title = "") {
  const style = makePublicationPlotStyle(width, width, options);
  const titleY = Math.max(34, style.titleFontSize + 22);
  const titleLineHeight = Math.ceil(style.titleFontSize * 1.22);
  const titleLines = style.showTitle ? boundedPlotTitle(title, Math.max(8, Math.floor((width - 70) / (style.titleFontSize * 1.05)))) : [];
  const lastTitleBaseline = titleY + Math.max(0, titleLines.length - 1) * titleLineHeight;
  const subtitleFirstY = style.showTitle ? lastTitleBaseline + style.bodyFontSize + 12 : Math.max(28, style.bodyFontSize + 18);
  const textLineHeight = Math.max(15, style.bodyFontSize * 1.35);
  const headerGap = Math.max(34, style.axisLabelFontSize * 2.8);
  const subtitleLines = subtitle ? wrapPlotText(subtitle, width) : [];
  const lastHeaderBaseline = subtitleLines.length > 0
    ? subtitleFirstY + (subtitleLines.length - 1) * textLineHeight
    : style.showTitle ? lastTitleBaseline : 0;
  return {
    subtitleLines,
    plotTop: lastHeaderBaseline + headerGap,
    style,
    titleY, titleLines, titleLineHeight,
    subtitleFirstY,
    textLineHeight
  };
}

function applyPlotHeaderLayout({ width, height, margin, subtitle = "", publicationWidthMm, showTitle, title }) {
  const { plotTop } = plotHeaderLayout(width, subtitle, { publicationWidthMm, showTitle }, title);
  const top = Math.max(margin.top, plotTop);
  return {
    height: height + Math.max(0, top - margin.top),
    margin: { ...margin, top }
  };
}

function renderBaseSvg(...args) {
  return isolateSvgStyles(renderBaseSvgUnscoped(...args));
}

function renderBaseSvgUnscoped({ title, width = 900, height = 560, xLabel, yLabel, plot, subtitle = "", notes = [], inspectionHighlight = "", plotKind = "", publicationWidthMm, showTitle = true, showGridLines = false }) {
  const header = plotHeaderLayout(width, subtitle, { publicationWidthMm, showTitle }, title);
  const { subtitleLines, style, titleY, titleLines, titleLineHeight, subtitleFirstY, textLineHeight } = header;
  style.heightMm = Number((style.widthMm * height / width).toFixed(3));
  const noteLines = notes.flatMap((note) => wrapPlotText(note, width));
  const scope = '[data-plot-renderer="sms3-d3"]';
  const inspectionHighlightAttribute = inspectionHighlight
    ? ` data-sms3-inspection-highlight="${escapeXml(inspectionHighlight)}"`
    : "";
  const plotKindAttribute = plotKind ? ` data-sms3-plot-kind="${escapeXml(plotKind)}"` : "";
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" ${publicationSvgAttributes(style)} viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)}" data-plot-foundation="d3" data-plot-renderer="sms3-d3" data-sms3-publication-theme="default" data-grid-lines="${showGridLines ? "shown" : "hidden"}"${inspectionHighlightAttribute}${plotKindAttribute}>`,
    "<style>",
    publicationPlotCss(style, { scope }),
    "</style>",
    `<rect width="${width}" height="${height}" fill="${SMS3_PLOT_THEME.surface}"/>`,
    ...titleLines.map((part, i) => `<text class="title" x="34" y="${titleY + i * titleLineHeight}" aria-label="${escapeXml(title)}">${escapeXml(part)}</text>`),
    ...subtitleLines.map((line, index) => `<text class="legend" x="34" y="${subtitleFirstY + index * textLineHeight}" data-plot-subtitle="true">${escapeXml(line)}</text>`),
    plot,
    ...noteLines.map((line, index) => `<text class="legend" x="34" y="${height - 48 + index * 14}">${escapeXml(line)}</text>`),
    `<text class="label" x="${width / 2}" y="${height - Math.max(14, style.axisLabelFontSize * 0.8)}" text-anchor="middle" aria-label="${escapeXml(xLabel)}">${escapeXml(limitedPlotLabel(xLabel, width - 60, style.axisLabelFontSize))}</text>`,
    `<text class="label" transform="translate(${Math.max(14, style.axisLabelFontSize * 1.25)} ${height / 2}) rotate(-90)" text-anchor="middle" aria-label="${escapeXml(yLabel)}">${escapeXml(limitedPlotLabel(yLabel, height - 92, style.axisLabelFontSize))}</text>`,
    "</svg>"
  ].join("");
}

function renderNumericXTick({ x, plotHeight, label, style }) {
  const grid = style.showGridLines
    ? `<line class="grid" x1="${x}" x2="${x}" y1="0" y2="${plotHeight}"/>`
    : "";
  const labelY = plotHeight + style.tickLength + style.bodyFontSize + 4;
  return `${grid}<line class="axis-tick" x1="${x}" x2="${x}" y1="${plotHeight}" y2="${plotHeight + style.tickLength}"/><text class="tick" x="${x}" y="${labelY}" text-anchor="middle">${escapeXml(label)}</text>`;
}

function renderNumericYTick({ y, plotWidth, label, style }) {
  const grid = style.showGridLines
    ? `<line class="grid" x1="0" x2="${plotWidth}" y1="${y}" y2="${y}"/>`
    : "";
  return `${grid}<line class="axis-tick" x1="0" x2="${-style.tickLength}" y1="${y}" y2="${y}"/><text class="tick" x="${-style.tickLength - 6}" y="${y + style.bodyFontSize * 0.34}" text-anchor="end">${escapeXml(label)}</text>`;
}

export function renderQqPlotSvg(rows, options = {}) {

  const width = 900;
  const style = makePublicationPlotStyle(width, 560, options);
  const subtitle = "Reference line: sample mean + sample SD x theoretical normal quantile.";
  const layout = applyPlotHeaderLayout({
    width,
    height: 560,
    margin: { top: 82, right: 46, bottom: Math.max(76, style.tickLength + style.bodyFontSize * 1.5 + style.axisLabelFontSize * 2 + 20), left: 86 },
    subtitle,
    title: options.title,
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle
  });
  const { height, margin } = layout;
  const plotHeight = height - margin.top - margin.bottom;
  const [xMin, xMax] = applyAxisLimits(options.reference.xDomain, options, "x");
  const {mean,sd,unit,origin,center,sdScaled} = options.reference;
  const lineValue = x => unit ? (origin + (center + sdScaled * x)) * unit : mean + sd * x;
  const lineValues = [lineValue(xMin), lineValue(xMax)];
  const [yMin, yMax] = applyAxisLimits(extent([...options.reference.yExtent, ...lineValues]), options, "y");
  if (![xMin,xMax,yMin,yMax].every(Number.isFinite) || !Number.isFinite(xMax-xMin) || !Number.isFinite(yMax-yMin)) throw Error('The Q-Q display range cannot be represented. Rescale the values.');
  options.onDomains?.({xMin,xMax,yMin,yMax});
  const xTicks = [...new Set(makeAxisTicks(xMin, xMax))];
  const yTicks = [...new Set(makeAxisTicks(yMin, yMax))];
  const tickFormatter = ticks => new Set(ticks.map(niceNumber)).size === ticks.length ? niceNumber : String;
  const formatX = tickFormatter(xTicks), formatY = tickFormatter(yTicks);
  margin.left = Math.max(margin.left, ...yTicks.map(tick => formatY(tick).length * style.bodyFontSize * 0.62 + style.tickLength + style.axisLabelFontSize * 2 + 20));
  margin.right = Math.max(margin.right, ...xTicks.map(tick => formatX(tick).length * style.bodyFontSize * 0.32 + 10));
  const plotWidth = width - margin.left - margin.right;
  // Work relative to the displayed minimum so a large common measurement
  // offset cannot round away the reference intercept before pixel mapping.
  const scaledSpan = yMax / unit - yMin / unit;
  const lineY = (x, value) => unit && Number.isFinite(scaledSpan) && scaledSpan > 0
    ? plotHeight * (1 - ((origin - yMin / unit) + center + sdScaled * x) / scaledSpan)
    : scale(value, yMin, yMax, plotHeight, 0);
  const xTickWidth = Math.max(0, ...xTicks.map(t => formatX(t).length * style.bodyFontSize * 0.7 + 8));
  const xStride = Math.max(1, Math.ceil(xTickWidth * Math.max(1, xTicks.length - 1) / plotWidth));
  const refStartY = lineY(xMin, lineValues[0]);
  const refEndY = lineY(xMax, lineValues[1]);
  const visibleRows = rows.filter(row => row.theoretical_quantile >= xMin && row.theoretical_quantile <= xMax
    && row.sample_quantile >= yMin && row.sample_quantile <= yMax);
  if (visibleRows.length < rows.length) options.warnings?.push(`Display limits exclude ${rows.length - visibleRows.length} plotted point(s); the quantile table retains them.`);
  const pointRows = annotatePointCrowding(visibleRows.map((row) => ({
    ...row,
    plotX: scale(row.theoretical_quantile, xMin, xMax, 0, plotWidth),
    plotY: scale(row.sample_quantile, yMin, yMax, plotHeight, 0)
  })), { getX: (row) => row.plotX, getY: (row) => row.plotY });
  if (pointRows.some(row => !Number.isFinite(row.plotX) || !Number.isFinite(row.plotY)) || !Number.isFinite(refStartY) || !Number.isFinite(refEndY)) throw Error('The Q-Q display coordinates cannot be represented. Rescale the values or widen the axes.');
  const sampleFact = pointSamplingFact({
    displayed: rows.length,
    total: options.totalPointCount,
    method: options.sampleMethod || "quantile-spaced"
  });
  const parts = [
    `<g transform="translate(${margin.left} ${margin.top})">`,
    ...xTicks.filter((tick, i) => i % xStride === 0).map((tick) => {
      const x = scale(tick, xMin, xMax, 0, plotWidth);
      return renderNumericXTick({ x, plotHeight, label: formatX(tick), style });
    }),
    ...yTicks.map((tick) => {
      const y = scale(tick, yMin, yMax, plotHeight, 0);
      return renderNumericYTick({ y, plotWidth, label: formatY(tick), style });
    }),
    `<line class="axis" x1="0" x2="${plotWidth}" y1="${plotHeight}" y2="${plotHeight}"/>`,
    `<line class="axis" x1="0" x2="0" y1="0" y2="${plotHeight}"/>`,
    `<defs><clipPath id="qq-data-clip"><rect width="${plotWidth}" height="${plotHeight}"/></clipPath></defs><g clip-path="url(#qq-data-clip)"><line data-qq-mean="${mean}" data-qq-sd="${sd}" x1="0" x2="${plotWidth}" y1="${refStartY.toFixed(2)}" y2="${refEndY.toFixed(2)}" stroke="${SMS3_PLOT_THEME.reference}" stroke-width="${style.dataStrokeWidth}" stroke-dasharray="6 5"><title>${escapeXml("Reference line based on sample mean and sample standard deviation")}</title></line>`,
    ...pointRows.map((row) => {
      const details = [`${row.label}: normal=${row.theoretical_quantile}, ${options.valueLabel || "value"}=${row.sample_quantile}`];
      const crowdingFact = pointCrowdingFact(row);
      if (crowdingFact) details.push(crowdingFact);
      if (sampleFact) details.push(sampleFact);
      return `<circle data-sms3-nearest-point="true" cx="${row.plotX.toFixed(2)}" cy="${row.plotY.toFixed(2)}" r="4.2" fill="${SMS3_PLOT_THEME.selection}" fill-opacity="0.76" stroke="${SMS3_PLOT_THEME.surface}" stroke-width="0.8"><title>${escapeXml(details.join("; "))}</title></circle>`;
    }),
    "</g></g>"
  ];
  return renderBaseSvg({
    title: options.title,
    width,
    height,
    xLabel: options.xLabel,
    yLabel: options.yLabel,
    subtitle,
    publicationWidthMm: options.publicationWidthMm,
    showTitle: options.showTitle,
    showGridLines: options.showGridLines,
    plot: parts.join("")
  });
}
