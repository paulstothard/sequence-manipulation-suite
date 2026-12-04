const SPLIT_DELIMITERS = {
  lines: /\r\n?|\n/u,
  comma: /,/u,
  semicolon: /;/u,
  tab: /\t/u,
  whitespace: /\s+/u
};

const JOIN_DELIMITERS = {
  lines: "\n",
  comma: ", ",
  semicolon: "; ",
  tab: "\t"
};

const CANCELLATION_CHECK_INTERVAL = 4096;

function checkCancellation(context, counter) {
  if (counter % CANCELLATION_CHECK_INTERVAL === 0) {
    context.throwIfCancelled?.();
  }
}

function normalizeForCompare(value, caseSensitive) {
  return caseSensitive ? value : value.toLowerCase();
}

// Compare decimal magnitudes without rounding identifiers or expanding exponents.
function numericKey(value) {
  let text = value.trim();
  if (/^0(?:x[0-9a-f]+|b[01]+|o[0-7]+)$/i.test(text)) text = BigInt(text).toString();
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text);
  if (!match || !(match[2] || match[3])) return null;
  const fraction = match[3] ?? "";
  const digits = (match[2] + fraction).replace(/^0+/, "");
  const sign = !digits ? 0 : match[1] === "-" ? -1 : 1;
  return { sign, power: BigInt(match[4] ?? 0) + BigInt(digits.length - fraction.length), digits: digits.replace(/0+$/, "") };
}

function numericCompare(a, b) {
  if (a.sign !== b.sign) return a.sign - b.sign;
  if (a.sign === 0) return 0;
  if (a.power !== b.power) return a.sign * (a.power < b.power ? -1 : 1);
  return a.sign * (a.digits < b.digits ? -1 : a.digits > b.digits ? 1 : 0);
}

function splitItems(input, splitMode) {
  const delimiter = SPLIT_DELIMITERS[splitMode] ?? SPLIT_DELIMITERS.lines;
  return String(input ?? "").split(delimiter);
}

function normalizeItems(items, options, context = {}) {
  const normalized = [];
  for (const [index, rawItem] of items.entries()) {
    checkCancellation(context, index);
    let item = String(rawItem ?? "");
    if (options.trimItems !== false) {
      item = item.trim();
    }
    if (options.collapseInternalSpaces === true) {
      item = item.replace(/ {2,}/g, " ");
    }
    if (options.removeBlankItems !== false && item === "") {
      continue;
    }
    normalized.push(item);
  }
  return normalized;
}

function uniqueItems(items, caseSensitive, context = {}) {
  const seen = new Set();
  const unique = [];
  for (const [index, item] of items.entries()) {
    checkCancellation(context, index);
    const key = normalizeForCompare(item, caseSensitive);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(item);
    }
  }
  return unique;
}

function countItems(items, caseSensitive, context = {}) {
  const rows = [];
  const indexByKey = new Map();
  for (const [index, item] of items.entries()) {
    checkCancellation(context, index);
    const key = normalizeForCompare(item, caseSensitive);
    const rowIndex = indexByKey.get(key);
    if (rowIndex === undefined) {
      indexByKey.set(key, rows.length);
      rows.push({ item, count: 1 });
    } else {
      rows[rowIndex].count += 1;
    }
  }
  return rows;
}

function makeDelimitedOutput(items, delimiterMode) {
  const delimiter = JOIN_DELIMITERS[delimiterMode] ?? JOIN_DELIMITERS.lines;
  return items.join(delimiter);
}

export const lineListCountColumns = [
  { id: "item", label: "Item", type: "string" },
  { id: "count", label: "Count", type: "number" }
];

export function processLineList(input, options = {}, context = {}) {
  const warnings = [];
  const splitMode = options.splitMode ?? "lines";
  if (options.operation !== undefined) throw new Error("Choose the current duplicate, sort and output settings for Line / List Cleaner.");
  const caseSensitive = options.caseSensitive === true;
  const sortMode = options.sortMode ?? "natural";
  const sortDirection = options.sortDirection === "desc" ? "desc" : "asc";
  const removeDuplicates = options.removeDuplicates !== false;
  const sortItems = options.sortItems !== false;

  context.throwIfCancelled?.();
  const rawItems = splitItems(input, splitMode);
  let items = normalizeItems(rawItems, options, context);
  const originalItemCount = rawItems.length;
  const normalizedItemCount = items.length;
  let sortChecks = 0;
  const collator = new Intl.Collator(undefined, { numeric: sortMode === "natural", sensitivity: caseSensitive ? "variant" : "accent" });
  const keys = new Map();
  const keyFor = value => {
    if (!keys.has(value)) keys.set(value, numericKey(value));
    return keys.get(value);
  };
  const cancellableCompare = (left, right, direction = 1) => {
    checkCancellation(context, ++sortChecks);
    if (sortMode === "numeric") {
      const a = keyFor(left), b = keyFor(right);
      if (a && b) return direction * numericCompare(a, b);
      if (a || b) return a ? -1 : 1;
    }
    return direction * collator.compare(left, right);
  };
  const countRows = countItems(items, caseSensitive, context)
    .sort((left, right) => {
      const countComparison = right.count - left.count;
      return countComparison === 0 ? cancellableCompare(left.item, right.item) : countComparison;
    });

  if (String(input ?? "").length === 0) {
    warnings.push("No list input was provided.");
  }

  if (removeDuplicates) {
    items = uniqueItems(items, caseSensitive, context);
  }

  if (sortItems) {
    items = [...items].sort((left, right) => cancellableCompare(left, right, sortDirection === "desc" ? -1 : 1));
  }

  const output = makeDelimitedOutput(items, options.joinMode ?? "lines");

  return {
    output,
    items,
    countRows,
    warnings,
    stats: {
      originalItemCount,
      normalizedItemCount,
      blankItemsRemoved: originalItemCount - normalizedItemCount,
      outputItemCount: items.length
    },
    settings: {
      removeDuplicates,
      sortItems,
      sortMode,
      sortDirection
    }
  };
}

export function summarizeLineList(result, operationLabel) {
  return [
    "Line / List Cleaner",
    "",
    `Operation: ${operationLabel}`,
    `Remove duplicates: ${result.settings?.removeDuplicates ? "yes, preserving first occurrence" : "no"}`,
    `Sort list output: ${result.settings?.sortItems ? `yes, ${result.settings.sortMode} ${result.settings.sortDirection}` : "no"}`,
    `Original items: ${result.stats.originalItemCount}`,
    `Items after cleanup: ${result.stats.normalizedItemCount}`,
    `Output items: ${result.stats.outputItemCount}`
  ].join("\n");
}
