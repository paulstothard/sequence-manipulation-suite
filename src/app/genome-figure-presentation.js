// Presentation-only identity; record keys, source data and display order stay intact.
export function genomeFigureChoiceTitles(choices) {
  const count = new Map();
  const identity = choice => JSON.stringify([choice.title, choice.length]);
  for (const choice of choices) count.set(identity(choice), (count.get(identity(choice)) || 0) + 1);
  return choices.map(choice => count.get(identity(choice)) > 1
    ? `${choice.title} (record ${choice.sourceIndex + 1})`
    : choice.title);
}

export function genomeFigureLegendOmission(shown, total) {
  return total > shown
    ? [`${shown} of ${total} groups shown`, `${total - shown} additional groups omitted`]
    : [];
}

// Display rectangles only; no feature coordinates or scientific geometry are changed.
export function genomeFigureLegendCollides(bounds, circle, labels = [], gap = 6) {
  const closestX = Math.max(bounds.left, Math.min(circle.x, bounds.right));
  const closestY = Math.max(bounds.top, Math.min(circle.y, bounds.bottom));
  if (Math.hypot(closestX - circle.x, closestY - circle.y) < circle.radius + gap) return true;
  return labels.some(label => bounds.left < label.right + gap && bounds.right > label.left - gap
    && bounds.top < label.bottom + gap && bounds.bottom > label.top - gap);
}
