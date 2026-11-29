// Observe capabilities only for instructional text. Each viewer owns its gestures.
export function observeViewerInput(surface, update) {
  const controller = new AbortController();
  const options = { signal: controller.signal, passive: true };
  const fine = window.matchMedia('(any-hover: hover) and (any-pointer: fine)');
  const coarse = window.matchMedia('(any-pointer: coarse)');
  const platform = navigator.userAgentData?.platform || navigator.platform || '';
  let touch = navigator.maxTouchPoints > 0 || coarse.matches;
  let mouseObserved = false;
  function refresh() {
    const mouse = fine.matches || mouseObserved;
    // iPadOS can identify itself as a Mac in desktop browsing mode.
    const appleMobile = /iPad|iPhone|iPod|iOS/i.test(platform) || (/Mac/i.test(platform) && touch);
    update({ touch, mouse, pinchOnly: appleMobile || (touch && !mouse), modifier: /Mac/i.test(platform) ? '⌘' : 'Ctrl' });
  }
  surface.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || mouseObserved) return;
    mouseObserved = true;
    refresh();
  }, options);
  surface.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || touch) return;
    touch = true;
    refresh();
  }, options);
  const capabilitiesChanged = () => {
    touch = navigator.maxTouchPoints > 0 || coarse.matches;
    refresh();
  };
  fine.addEventListener('change', capabilitiesChanged, options);
  coarse.addEventListener('change', capabilitiesChanged, options);
  refresh();
  return () => controller.abort();
}
