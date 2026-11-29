import { observeViewerInput } from './viewer-input-guidance.js';
import { setUiText } from './set-ui-text.js';

const pan = {
  linear: 'Drag sideways to pan.',
  circular: 'In the overview, drag the ring to rotate. Drag the empty center to move the map.',
  trace: 'Drag sideways to pan.',
  tree: 'Drag to pan.',
  structure: 'Drag to rotate the structure.',
  image: 'Drag empty canvas space to pan.'
};

let nextId = 0;
export function installViewerGestureHint(surface, kind, before = surface) {
  if (surface.closest('.showcase-preview')) return () => {};
  const hint = document.createElement('p');
  hint.className = 'viewer-gesture-hint';
  hint.id = `viewer-gesture-hint-${++nextId}`;
  before.before(hint);
  const description = surface.getAttribute('aria-describedby');
  surface.setAttribute('aria-describedby', [description, hint.id].filter(Boolean).join(' '));
  const stop = observeViewerInput(surface, ({ pinchOnly, modifier }) => {
    let zoom = 'Pinch with two fingers to zoom.';
    if (!pinchOnly) {
      zoom = 'Pinch, use the mouse wheel, or scroll with two fingers to zoom.';
      if (kind === 'linear') {
        zoom += ` When tracks extend below the view, scroll through them or hold ${modifier} and scroll to zoom.`;
      } else if (kind === 'image') {
        zoom = `Pinch to zoom, or hold ${modifier} and use the mouse wheel or two-finger trackpad scroll.`;
      }
    }
    setUiText(hint, `${zoom} ${pan[kind]}`);
  });
  return () => {
    stop();
    const ids = (surface.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== hint.id);
    if (ids.length) surface.setAttribute('aria-describedby', ids.join(' '));
    else surface.removeAttribute('aria-describedby');
    hint.remove();
  };
}
