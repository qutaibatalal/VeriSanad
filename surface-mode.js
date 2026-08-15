(() => {
  const surface = new URLSearchParams(globalThis.location.search).get('surface');
  const isSidePanel = surface === 'sidepanel';
  globalThis.VERISANAD_SURFACE = isSidePanel ? 'sidepanel' : 'popup';
  document.documentElement.classList.toggle('side-panel', isSidePanel);
})();
