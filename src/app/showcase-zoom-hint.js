import { observeViewerInput } from "./viewer-input-guidance.js";
import { setUiText } from './set-ui-text.js';

// Always-visible guidance never changes gesture ownership or enables scroll zoom.
export function installShowcaseZoomHint(preview, hint) {
  const title = document.createElement('strong');
  title.className = 'showcase-guidance-title';
  title.textContent = 'In this Showcase';
  const actions = document.createElement('div');
  actions.className = 'showcase-guidance-actions';
  const instruction = label => {
    const item = document.createElement('div');
    item.className = 'showcase-guidance-action';
    const heading = document.createElement('strong');
    heading.textContent = label;
    const text = document.createElement('span');
    item.append(heading, ' ', text);
    actions.append(item, ' ');
    return text;
  };
  const scrollInstruction = instruction('Scrolling');
  const zoomInstruction = instruction('Zooming');
  hint.replaceChildren(title, ' ', actions);

  return observeViewerInput(preview, ({ touch, mouse, pinchOnly, modifier }) => {
    setUiText(scrollInstruction, touch
      ? mouse ? 'Scroll normally, or swipe outside the viewer.' : 'Swipe outside the viewer.'
      : 'Use your mouse wheel or two-finger trackpad scroll.');
    const modifierName = modifier === '⌘' ? 'Command' : modifier;
    setUiText(zoomInstruction, pinchOnly
      ? 'Pinch with two fingers inside the viewer.'
      : `Pinch, or hold ${modifierName} and scroll over the viewer.`);
  });
}
