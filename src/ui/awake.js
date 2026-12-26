// Keeps the screen on while saving a video or recording narration.
// The browser lets go of it when the tab is hidden, so it is asked again when the tab comes back.
export function keepAwake() {
  let lock;
  let over = false;
  async function ask() {
    if (document.visibilityState !== 'visible') return;
    try {
      lock = await navigator.wakeLock?.request('screen');
      if (over) await lock?.release();
    } catch {
      // Not allowed, or the battery is low. The work goes on without it.
    }
  }
  document.addEventListener('visibilitychange', ask);
  ask();
  return function letGo() {
    over = true;
    document.removeEventListener('visibilitychange', ask);
    lock?.release().catch(() => {});
  };
}
