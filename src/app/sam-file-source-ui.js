import { streamTextFileChunks } from '../core/compressed-text-reader.js';
import { summarizeSamReferencesFromText } from './indexed-input-summaries.js';

const previews = new WeakMap();
const PREVIEW_CHARACTERS = 262144;

function feedbackFor(text, truncated = false) {
  const summary = summarizeSamReferencesFromText(text);
  const names = summary.references.map(reference => reference.name);
  const parts = [];
  if (names.length) parts.push(`Detected ${names.length} reference${names.length === 1 ? '' : 's'}: ${names.slice(0, 5).join(', ')}${names.length > 5 ? ', ...' : ''}.`);
  else parts.push(text.trim() ? 'No reference names detected in this preview.' : 'Paste SAM text or choose a SAM/SAM.GZ file.');
  if (summary.sortOrder) parts.push(`Sort order: ${summary.sortOrder}.`);
  if (summary.alignmentLines) parts.push(`Preview scanned ${summary.alignmentLines.toLocaleString()} alignment line(s).`);
  if (truncated || summary.truncated) parts.push('Preview is limited; Run scans the selected input.');
  return {text:parts.join(' '), names};
}

// Preview only a bounded prefix. Breaking the stream cancels its reader without
// replacing the user's pasted source or decompressing the entire selected file.
async function previewFile(file) {
  let text = '', truncated = false;
  for await (const chunk of streamTextFileChunks(file)) {
    const remaining = PREVIEW_CHARACTERS - text.length;
    text += chunk.slice(0, remaining);
    if (chunk.length >= remaining) { truncated = true; break; }
  }
  return feedbackFor(text, truncated);
}

export function updateSamFileSourceUi({fileInput, textarea, feedback, onSourceChange, onSuggestions}) {
  if (!fileInput || !textarea || !feedback) return;
  const file = fileInput.files?.[0];
  textarea.hidden = Boolean(file);
  let button = feedback.nextElementSibling;
  if (!button?.hasAttribute('data-use-pasted-sam')) {
    button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary';
    button.dataset.usePastedSam = '';
    button.textContent = 'Use pasted SAM';
    button.addEventListener('click', () => {
      fileInput.value = '';
      onSourceChange();
      textarea.focus({preventScroll:true});
    });
    feedback.after(button);
  }
  button.hidden = !file;
  if (!file) {
    previews.delete(fileInput);
    const summary = feedbackFor(textarea.value);
    feedback.textContent = summary.text;
    onSuggestions(summary.names);
    return;
  }
  let state = previews.get(fileInput);
  if (state?.file !== file) {
    state = {file, text:'Reading selected SAM file preview locally...', names:[]};
    previews.set(fileInput, state);
    const current = state;
    previewFile(file).then(summary => {
      current.text = `${file.name}: ${summary.text}`;
      current.names = summary.names;
    }, error => {
      current.text = `Could not preview ${file.name}: ${error.message}. Run validates the selected file.`;
    }).then(() => {
      if (previews.get(fileInput) !== current || fileInput.files?.[0] !== file || !fileInput.isConnected) return;
      feedback.textContent = current.text;
      onSuggestions(current.names);
    });
  }
  feedback.textContent = state.text;
  onSuggestions(state.names);
}
