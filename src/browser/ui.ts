export interface UiActions { onStartSolo(): void }
export interface UiView {
  showTitle(): void;
  showModeSelect(): void;
  showRun(): void;
}

export function mountUi(root: HTMLElement, actions: UiActions): UiView {
  function showTitle() {
    root.innerHTML = '<h1>Midnight Observatory</h1><button type="button">Play</button>';
    root.querySelector('button')!.onclick = showModeSelect;
  }

  function showModeSelect() {
    root.innerHTML = '<h1>Choose a mode</h1><button type="button">Solo Practice</button><button type="button">Back</button>';
    const [solo, back] = root.querySelectorAll('button');
    solo.onclick = () => actions.onStartSolo();
    back.onclick = () => { showTitle(); root.querySelector('button')!.focus(); };
    solo.focus();
  }

  function showRun() {
    root.innerHTML = '<section aria-label="Observatory arena" tabindex="0"><canvas width="960" height="640"></canvas></section>';
    root.querySelector('section')!.focus();
  }

  return { showTitle, showModeSelect, showRun };
}
