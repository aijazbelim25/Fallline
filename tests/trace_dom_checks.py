"""Real-browser regression checks for the native recovery trace controller."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):  # noqa: A002 - stdlib hook name
        pass


def main():
    server = ThreadingHTTPServer(
        ("127.0.0.1", 0),
        lambda *args, **kwargs: QuietHandler(*args, directory=str(ROOT), **kwargs),
    )
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    port = server.server_address[1]
    module_url = f"http://127.0.0.1:{port}/src/ui/recovery-trace.mjs"

    browser = None
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 900, "height": 700})
            page.goto(f"http://127.0.0.1:{port}/", wait_until="load")
            result = page.evaluate(
                """
                async (moduleUrl) => {
                  const { createRecoveryTrace } = await import(moduleUrl);
                  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                  svg.style.width = '640px';
                  svg.style.height = '364px';
                  document.body.append(svg);
                  const seeks = [];
                  const trace = createRecoveryTrace(svg, {
                    onSeek: (time) => seeks.push(time),
                    reducedMotion: () => true,
                  });
                  const makeRun = (id, offset, eventId) => ({
                    id,
                    terminalTime: 0.8,
                    samples: [
                      { t: 0.8, x: offset + 0.2 },
                      { t: 0, x: offset },
                      { t: 0.4, x: offset - 0.3 },
                    ],
                    events: [{ id: eventId, t: 0.4, label: `${id} event` }],
                  });

                  const firstBaseline = makeRun('baseline-1', 0, 'event-a');
                  const firstTrial = makeRun('trial-1', 0.1, 'event-b');
                  trace.setRuns({ baseline: firstBaseline, trial: firstTrial });
                  const staticNodes = {
                    layer: svg.querySelector('[data-trace-layer]'),
                    grid: svg.querySelector('[data-trace-grid]'),
                    path: svg.querySelector('[data-trace-path="baseline"]'),
                    event: svg.querySelector('[data-trace-event="event-a"]'),
                    cursor: svg.querySelector('[data-trace-cursor]'),
                    preview: svg.querySelector('[data-trace-preview]'),
                    readout: svg.querySelector('[data-trace-readout]'),
                  };
                  if (!staticNodes.path || staticNodes.path.getAttribute('d').includes('C')) {
                    throw new Error('expected a native linear recorded path');
                  }
                  const touchAction = svg.style.touchAction;
                  if (!svg.getAttribute('aria-labelledby') || !svg.querySelector('title')) {
                    throw new Error('accessible title wiring is missing');
                  }

                  trace.setTime(0.37);
                  for (const [name, node] of Object.entries(staticNodes)) {
                    if (name !== 'preview' && node !== svg.querySelector(
                      name === 'path' ? '[data-trace-path="baseline"]' :
                      name === 'event' ? '[data-trace-event="event-a"]' :
                      `[data-trace-${name}]`
                    )) {
                      throw new Error(`${name} was replaced by setTime`);
                    }
                  }
                  if (staticNodes.readout.textContent.indexOf('t 0.40 s') < 0) {
                    throw new Error('readout did not use the nearest recorded sample');
                  }
                  const previewBefore = staticNodes.preview;
                  svg.dispatchEvent(new PointerEvent('pointermove', {
                    bubbles: true,
                    clientX: svg.getBoundingClientRect().left + 42 + 135,
                    clientY: svg.getBoundingClientRect().top + 80,
                    pointerType: 'mouse',
                  }));
                  if (svg.querySelector('[data-trace-preview]') !== previewBefore) {
                    throw new Error('hover replaced the preview node');
                  }
                  svg.dispatchEvent(new Event('pointerleave', { bubbles: true }));
                  if (svg.querySelector('[data-trace-preview]') !== previewBefore) {
                    throw new Error('pointerleave replaced the preview node');
                  }

                  trace.setTime(0);
                  svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
                  if (seeks.at(-1) !== 0.4) throw new Error(`keyboard seek was ${seeks.at(-1)}`);
                  const rect = svg.getBoundingClientRect();
                  svg.dispatchEvent(new MouseEvent('click', {
                    bubbles: true,
                    clientX: rect.left + (42 + 270 * 0.8) * rect.width / 320,
                    clientY: rect.top + 80,
                  }));
                  if (seeks.at(-1) !== 0.8) throw new Error(`click seek was ${seeks.at(-1)}`);

                  // Use the real screen CTM as the independent browser oracle.
                  // The wide endpoint reproduces B1: old code seeks 0.4, not 0.8.
                  const pointerCases = [];
                  const pointerGeometry = (await import(moduleUrl)).buildTraceGeometry({
                    baseline: firstBaseline, trial: firstTrial,
                  });
                  for (const [width, height, transform] of [
                    [640, 206, 'none'], [240, 500, 'none'],
                    [475, 173, 'rotate(8deg) scale(.9, 1.1)'],
                  ]) {
                    svg.style.width = `${width}px`;
                    svg.style.height = `${height}px`;
                    svg.style.transform = transform;
                    for (const point of pointerGeometry.runs[0].points) {
                      const local = svg.createSVGPoint();
                      local.x = point.px;
                      local.y = point.py;
                      const screen = local.matrixTransform(svg.getScreenCTM());
                      const coordinates = { bubbles: true, clientX: screen.x, clientY: screen.y };
                      svg.dispatchEvent(new MouseEvent('click', coordinates));
                      const actual = seeks.at(-1);
                      if (actual !== point.t) {
                        throw new Error(`letterboxed recorded sample: expected ${point.t}, actual ${actual}, size ${width}x${height}`);
                      }
                      const seekCount = seeks.length;
                      svg.dispatchEvent(new PointerEvent('pointermove', coordinates));
                      if (staticNodes.preview.style.display === 'none' ||
                          staticNodes.preview.querySelector('text').textContent !== `preview ${point.t.toFixed(2)} s` ||
                          seeks.length !== seekCount) {
                        throw new Error(`letterboxed preview mismatch at ${point.t}`);
                      }
                      pointerCases.push({ width, height, expected: point.t, actual });
                    }
                  }
                  svg.style.transform = 'none';

                  const secondBaseline = makeRun('baseline-2', -0.2, 'event-c');
                  const secondTrial = makeRun('trial-2', 0.3, 'event-d');
                  trace.setRuns({ baseline: secondBaseline, trial: secondTrial });
                  if (svg.querySelector('[data-trace-preview]').style.display !== 'none') {
                    throw new Error('changed runs retained a stale preview');
                  }
                  const changedPath = svg.querySelector('[data-trace-path="baseline"]');
                  const changedGrid = svg.querySelector('[data-trace-grid]');
                  const changedEvent = svg.querySelector('[data-trace-event="event-c"]');
                  trace.setRuns({ baseline: secondBaseline, trial: secondTrial });
                  if (svg.querySelector('[data-trace-path="baseline"]') !== changedPath) {
                    throw new Error('same-run setRuns rebuilt the path');
                  }
                  if (svg.querySelector('[data-trace-grid]') !== changedGrid) {
                    throw new Error('same-run setRuns rebuilt the axis/grid');
                  }
                  if (svg.querySelector('[data-trace-event="event-c"]') !== changedEvent) {
                    throw new Error('same-run setRuns rebuilt the event marker');
                  }
                  trace.destroy();
                  return {
                    'touchAction': touchAction,
                    'staticPersistence': true,
                    sortedKeyboardSeek: seeks.includes(0.4),
                    clickSeek: seeks.includes(0.8),
                    finalSeekCount: seeks.length,
                    pointerCases,
                  };
                }
                """,
                module_url,
            )
            print(result)
            if result["touchAction"] != "pan-y":
                raise AssertionError(f"vertical touch scrolling disabled: {result['touchAction']}")
            if "--pointer-only" in sys.argv:
                return
            presentation = page.evaluate(
                """
                async (moduleUrl) => {
                  const { createRecoveryTrace } = await import(moduleUrl);
                  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                  document.body.append(svg);
                  const seeks = [];
                  let reduced = false;
                  const trace = createRecoveryTrace(svg, {
                    onSeek: (time) => seeks.push(time), reducedMotion: () => reduced,
                  });
                  const deepFreeze = (value) => {
                    if (value && typeof value === 'object') {
                      Object.values(value).forEach(deepFreeze);
                      Object.freeze(value);
                    }
                    return value;
                  };
                  const run = deepFreeze({ id: 'motion', terminalTime: 1,
                    config: { immutable: true },
                    samples: [{ t: 0, x: 0 }, { t: .5, x: .5 }, { t: 1, x: 1 }],
                    events: [{ id: 'motion-event', t: .5, label: 'Recorded' }],
                  });
                  const before = JSON.stringify(run);
                  trace.setRuns({ baseline: run });
                  trace.setTime(.5);
                  const nodes = [...svg.querySelectorAll('*')];
                  const path = svg.querySelector('[data-trace-path]');
                  const readout = svg.querySelector('[data-trace-readout]').textContent;
                  const initialOffset = parseFloat(getComputedStyle(path).strokeDashoffset);
                  await new Promise(requestAnimationFrame);
                  await new Promise((resolve) => setTimeout(resolve, 40));
                  const activeOffset = parseFloat(getComputedStyle(path).strokeDashoffset);
                  if (!(initialOffset > 0 && activeOffset > 0 && activeOffset < initialOffset)) {
                    throw new Error(`expected an active native reveal: ${initialOffset}, ${activeOffset}`);
                  }
                  reduced = true; // Parent calls the API when manual reduction/visibility changes.
                  trace.finishPresentation();
                  trace.finishPresentation(); // Idempotent.
                  if (path.style.transition || path.style.strokeDasharray || path.style.strokeDashoffset ||
                      getComputedStyle(path).strokeDasharray !== 'none' ||
                      parseFloat(getComputedStyle(path).strokeDashoffset) !== 0 ||
                      getComputedStyle(path).transitionDuration !== '0s') {
                    throw new Error('finishPresentation did not immediately expose the full path');
                  }
                  if (nodes.some((node, index) => node !== svg.querySelectorAll('*')[index]) ||
                      svg.querySelector('[data-trace-readout]').textContent !== readout ||
                      JSON.stringify(run) !== before || seeks.length) {
                    throw new Error('presentation finish changed nodes, recorded data, or replay time');
                  }
                  await new Promise((resolve) => setTimeout(resolve, 80));
                  if (parseFloat(getComputedStyle(path).strokeDashoffset) !== 0) {
                    throw new Error('reveal resumed after finishPresentation');
                  }
                  trace.destroy();
                  trace.finishPresentation();
                  return { activeOffset, initialOffset, immediateFinish: true,
                    staticPersistence: true, runAndTimeUnchanged: true };
                }
                """,
                module_url,
            )
            print(presentation)
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=2)


if __name__ == "__main__":
    main()
