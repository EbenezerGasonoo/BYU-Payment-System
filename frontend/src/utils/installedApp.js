// True when the page runs as an installed app (home-screen icon), not in a browser tab
export const isInstalledApp = () =>
  (typeof window !== 'undefined') &&
  (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true);
