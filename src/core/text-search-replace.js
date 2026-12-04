export const textSearchDefaults = {
  searchMode: "regex",
  pattern: "sample_(\\d+)",
  replacement: "SRR$1",
  multiline: true
};

export const textSearchMatchColumns = [
  { id: "match", label: "Match", type: "number" },
  { id: "line", label: "Line", type: "number" },
  { id: "start", label: "Start", type: "number" },
  { id: "end", label: "End", type: "number" },
  { id: "matched_text", label: "Matched text", type: "string" },
  { id: "replacement", label: "Replacement", type: "string" }
];

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function makeRegex(pattern, options, warnings) {
  if (!pattern) {
    warnings.push("No search pattern was provided.");
    return null;
  }
  const flags = `g${options.caseSensitive === true ? "" : "i"}${options.multiline === true ? "m" : ""}`;
  try {
    return new RegExp(options.searchMode === "regex" ? pattern : escapeRegExp(pattern), flags);
  } catch (error) {
    warnings.push(`Invalid regular expression: ${error.message}`);
    return null;
  }
}

// Expand JavaScript replacement tokens against the original match, including
// its captures and surrounding text. Re-matching the isolated substring loses context.
function expandReplacement(template, match, input) {
  const tokens = match.groups ? /\$(\$|&|`|'|<[^>]*>|\d{1,2})/g : /\$(\$|&|`|'|\d{1,2})/g;
  return template.replace(tokens, (token, key) => {
    if (key === '$') return '$';
    if (key === '&') return match[0];
    if (key === '`') return input.slice(0, match.index);
    if (key === "'") return input.slice(match.index + match[0].length);
    if (key.startsWith('<')) return match.groups[key.slice(1, -1)] ?? '';
    const index = Number(key);
    if (index > 0 && index < match.length) return match[index] ?? '';
    const first = Number(key[0]);
    if (key.length === 2 && first > 0 && first < match.length) return (match[first] ?? '') + key[1];
    return token;
  });
}

function collectMatches(text, regex, replacementText, searchMode, operation) {
  const rows = [], parts = [];
  const breaks = /\r\n|[\n\r\u2028\u2029]/g;
  let nextBreak = breaks.exec(text);
  let cursor = 0, line = 1, lineStart = 0;
  const removed = new Set();
  function advanceLine(index) {
    while (nextBreak && nextBreak.index + nextBreak[0].length <= index) {
      line++;
      lineStart = breaks.lastIndex;
      nextBreak = breaks.exec(text);
    }
  }
  let ignoredZeroLength = 0;
  for (const match of text.matchAll(regex)) {
    const index = match.index;
    const replacement = searchMode === 'regex' ? expandReplacement(replacementText, match, text) : replacementText;
    if (operation === 'replace') {
      parts.push(text.slice(cursor, index), replacement);
      cursor = index + match[0].length;
    }
    advanceLine(index);
    const firstLine = line, column = index - lineStart + 1;
    if (operation === 'remove-lines') {
      advanceLine(index + Math.max(0, match[0].length - 1));
      for (let n = firstLine; n <= line; n++) removed.add(n);
    }
    if (match[0] === '') {
      ignoredZeroLength++;
      continue;
    }
    rows.push({
      match: rows.length + 1, line:firstLine, start:column,
      end: column + match[0].length - 1,
      matched_text: match[0], replacement
    });
  }
  if (operation === 'replace') parts.push(text.slice(cursor));
  return { rows, ignoredZeroLength, removed, replaced:parts.join('') };
}

function extractMatches(rows, joinMode) {
  const delimiter = joinMode === "comma" ? ", " : joinMode === "tab" ? "\t" : "\n";
  return rows.map((row) => row.matched_text).join(delimiter);
}

function removeMatchingLines(text, removed) {
  if (!removed.size) return text;
  const fields = text.split(/(\r\n|[\n\r\u2028\u2029])/);
  const kept = [];
  let separator = '';
  for (let i = 0; i < fields.length; i += 2) {
    if (removed.has(i / 2 + 1)) continue;
    kept.push(separator, fields[i]);
    separator = fields[i + 1] ?? '';
  }
  return kept.join('');
}

export function runTextSearchReplaceCore(input, options = {}) {
  const text = String(input ?? "");
  const warnings = [];
  const notes = [];
  const pattern = String(options.pattern ?? textSearchDefaults.pattern);
  const replacementText = String(options.replacement ?? textSearchDefaults.replacement);
  const searchMode = options.searchMode ?? textSearchDefaults.searchMode;
  const operation = options.operation ?? "replace";
  const regex = makeRegex(pattern, { ...textSearchDefaults, ...options, searchMode }, warnings);

  if (text.length === 0) {
    warnings.push("No text input was provided.");
  }
  if (!regex) {
    return {
      output: "",
      rows: [],
      warnings,
      stats: { inputCharacters: text.length, matches: 0, outputCharacters: 0 },
      operation
    };
  }

  const { rows, ignoredZeroLength, removed, replaced } = collectMatches(text, regex, replacementText, searchMode, operation);
  let output = text;
  if (operation === "replace") {
    output = replaced;
  } else if (operation === "extract") {
    output = extractMatches(rows, options.joinMode ?? "lines");
  } else if (operation === "remove-lines") {
    output = removeMatchingLines(text, removed);
  }

  if (ignoredZeroLength > 0) {
    warnings.push(`${ignoredZeroLength} zero-length match${ignoredZeroLength === 1 ? "" : "es"} ignored in the match table.`);
  }
  if (text.length > 0 && rows.length === 0 && ignoredZeroLength === 0) {
    notes.push("No matches were found.");
  }

  return {
    output,
    rows,
    warnings,
    notes,
    stats: {
      inputCharacters: text.length,
      matches: rows.length + ignoredZeroLength,
      outputCharacters: output.length
    },
    operation
  };
}

export function summarizeTextSearchReplace(result, operationLabel, searchMode) {
  return [
    "Text Search / Replace",
    "",
    `Operation: ${operationLabel}`,
    `Search mode: ${searchMode === "regex" ? "JavaScript regex" : "Plain text"}`,
    `Input characters: ${result.stats.inputCharacters}`,
    `Matches: ${result.stats.matches}`,
    `Output characters: ${result.stats.outputCharacters}`
  ].join("\n");
}
