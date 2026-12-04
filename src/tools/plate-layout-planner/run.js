import { buildPlateLayout, plateColumns, plateAssignmentRows, plateAssignmentText } from "../../core/plate-layout.js";
import { makeToolResult, makeTextStream, makeTableStream } from "../../core/workflow.js";
export async function runPlateLayout(input, options = {}, context = {}) {
  const { requestedOutputStreams = [], ...settings } = options;
  const requested = new Set(Array.isArray(requestedOutputStreams) ? requestedOutputStreams : []);
  const layout = await buildPlateLayout(input, settings, context);
  const source = { input: String(input), options: settings, layout };
  const document = { format: "sms3-editor-document", version: 1, tool: "plate-layout-planner", source, state: { layout } };
  const isTable = layout.settings.outputFormat === "table";
  context.throwIfCancelled?.();
  context.reportProgress?.({ phase: "finishing-layout", progress: 1 });
  const documentText = !isTable || requested.has("document") ? JSON.stringify(document) : "";
  const output = isTable ? plateAssignmentText(layout) : documentText;
  return makeToolResult({ output,
    download: { filename: isTable ? "plate-assignments.tsv" : "plate-layout-planner.sms3.json", mimeType: isTable ? "text/tab-separated-values" : "application/json" },
    recordsProcessed: new Set(layout.items.map(item => item.id.split("-R")[0])).size,
    basesProcessed: layout.items.length, processedUnitLabel: "assignment",
    streams: {
      ...(isTable || requested.has("table") ? { table: makeTableStream(plateColumns, plateAssignmentRows(layout), "plate-assignments") } : {}),
      ...(!isTable || requested.has("document") ? { document: makeTextStream(documentText, "application/json") } : {})
    },
    visual: isTable ? undefined : { plateLayout: source }, optionsUsed: { ...settings, seed: layout.settings.seed }
  });
}
