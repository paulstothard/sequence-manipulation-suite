import { exportDelimitedTable } from '../../core/table.js';
import { qqPlotColumns } from '../../core/plot-tools.js';
import { makeTableStream, makeToolResult } from '../../core/workflow.js';
import { QQ_LIMITS } from './limits.js';
import { qqPlotMetadata } from './metadata.js';
import { makeQqPlot } from './plot.js';

function defaults(options) {
  return Object.fromEntries(options.flatMap(option => option.type === 'group'
    ? Object.entries(defaults(option.options ?? []))
    : Object.hasOwn(option, 'defaultValue') ? [[option.id, option.defaultValue]] : []));
}

export async function runQqPlot(input, options = {}, context = {}) {
  const currentOptions = options;
  const explicit = {
    valueColumn: currentOptions.valueColumn !== undefined,
    labelColumn: currentOptions.labelColumn !== undefined
  };
  options = {
    ...defaults(qqPlotMetadata.options),
    ...Object.fromEntries(Object.entries(currentOptions).filter(([, value]) => value !== undefined))
  };
  if (!['svg', 'quantile-tsv'].includes(options.outputFormat)) {
    throw new Error('Choose Q-Q plot or Quantile table output.');
  }
  if (!['auto', 'tab', 'comma', 'semicolon', 'pipe'].includes(options.delimiter)) {
    throw new Error('Choose a supported delimiter.');
  }
  if (options.outputFormat === 'svg') {
    const limit = Number(options.maxPointsDrawn);
    if (!Number.isSafeInteger(limit) || limit < QQ_LIMITS.minPlotted || limit > QQ_LIMITS.maxPlotted) {
      throw new Error(`Max plotted points must be an integer from ${QQ_LIMITS.minPlotted} to ${QQ_LIMITS.maxPlotted}.`);
    }
    options.maxPointsDrawn = limit;
  }
  context.reportProgress?.({ phase: 'plotting-table', progress: 0.1 });
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();
  context.throwIfCancelled?.();

  const result = await makeQqPlot(input, options, context, explicit);
  const isTable = options.outputFormat === 'quantile-tsv';
  const output = isTable
    ? exportDelimitedTable(qqPlotColumns.map(column => ({ ...column, label: column.id })), result.rows, '\t')
    : result.svg;
  context.throwIfCancelled?.();
  await context.yieldIfNeeded?.();
  context.throwIfCancelled?.();
  context.reportProgress?.({ phase: 'finished', progress: 1 });

  return makeToolResult({
    output,
    download: {
      filename: isTable ? 'qq-plot-quantiles.tsv' : 'qq-plot.svg',
      mimeType: isTable ? 'text/tab-separated-values;charset=utf-8' : 'image/svg+xml;charset=utf-8'
    },
    warnings: result.warnings,
    recordsProcessed: result.table.rows.length,
    basesProcessed: result.rows.length,
    processedUnitLabel: 'value',
    optionsUsed: { ...options, ...result.axisLimits, valueColumn: result.valueColumn, labelColumn: result.labelColumn },
    optionsUsedIsComplete: true,
    notes: ['Standard normal theoretical quantiles use plotting positions (rank − 0.5) / n. The reference line uses the mean and sample standard deviation of every usable value.'],
    streams: { quantileTable: makeTableStream(qqPlotColumns, result.rows, 'qq-plot-quantiles') },
    visual: isTable ? undefined : { svg: result.svg, pngDownload: true }
  });
}
