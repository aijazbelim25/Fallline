export function createPresentationMotion({ animate, isReduced = () => false, documentRef = document }) {
  const active = new Map();
  let disposed = false;

  function canAnimate() {
    return !disposed && !documentRef?.hidden && !isReduced();
  }

  function interrupt(key) {
    const current = active.get(key);
    if (!current) return;
    active.delete(key);
    current.cancel?.();
  }

  function play(key, target, parameters) {
    interrupt(key);
    if (!canAnimate()) return null;
    const originalComplete = parameters.onComplete;
    let instance;
    instance = animate(target, {
      ...parameters,
      onComplete: (...args) => {
        if (active.get(key) === instance) active.delete(key);
        originalComplete?.(...args);
      },
    });
    active.set(key, instance);
    return instance;
  }

  function complete(key) {
    const current = active.get(key);
    if (!current) return;
    active.delete(key);
    current.complete?.();
  }

  function completeAll() {
    const running = [...active.values()];
    active.clear();
    for (const animation of running) animation.complete?.();
  }

  function dispose() {
    completeAll();
    disposed = true;
  }

  return Object.freeze({
    canAnimate,
    play,
    interrupt,
    complete,
    completeAll,
    dispose,
    get activeCount() { return active.size; },
  });
}
