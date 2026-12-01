# FALLLINE motion references — source and license note

**Scope:** research and adaptation guidance only. This note does not add a dependency, copy a component, or change the frozen numerical core. The current UI is plain browser ESM: `src/ui/app.mjs` imports Anime.js 4.5.0 and Three.js 0.187.0, owns DOM state, and schedules scene work with `requestAnimationFrame`. Keep scientific replay state separate from presentation motion. The numerical core remains `fallline-rom-1.0.1`; the articulated screen was subsequently corrected to `1.0.3` for touchdown branch continuity and resolved-foot/grounded-contact inference, as recorded in `reports/mechanics-touchdown-fix.md` and `reports/mechanics-foot-identity-fix.md`. The screen's source-convention inference does not establish persistent physical limb identity.

## Bottom line

Use the references as a vocabulary for **quiet, state-connected motion** rather than as a visual template. The best fit for FALLLINE is:

1. a coordinated but restrained on-entry reveal;
2. a clear, interruptible run/change transition;
3. tactile controls with short settle motion;
4. a bounded camera/view spring;
5. a comparison reveal that stays tied to the shared recorded time;
6. an explicit disclosure animation; and
7. a chart crosshair/tooltip that reads the recorded sample row rather than inventing a simulated value.

Do not copy third-party prompts, source files, images, videos, brand language, or layouts. Do not add React, Tailwind, Motion, shadcn, a chart package, or a paid service. The adaptations below are original implementation guidance for the existing ESM code.

## Source and license findings

### MotionSites — prompt and visual reference library

- **Exact official site:** [motionsites.ai](https://motionsites.ai/).[1] The current catalogue is generic and changes over time; the named query pages previously associated with examples were not treated as inspected prompt records. The public lesson pages describe a prompt-driven React/TypeScript/Tailwind/Framer Motion workflow, including staggered reveals, scroll-linked media, and focused refinement passes.[3][4]
- **What is reusable:** the *principles* of layered depth, restrained scroll progress, per-element reveal delays, and small follow-up refinements. For FALLLINE, translate those into a technical folio: reveal the case band, evidence margin, timeline, and specimen in reading order; do not create a marketing hero, video background, or card wall.
- **License/provenance:** **terms-controlled, not an open-source code license**. MotionSites’ terms say that a customer may copy prompt text and source code into projects, modify it, and publish or sell the resulting websites/apps, but may not resell, redistribute, or republish the prompt text/source itself; the site’s own text, design, branding, and media remain protected.[2] No purchase or paid access is authorized for this project.
- **Decision:** inspiration only. Do not lift prompt wording, source, remote media, or named visual assets. Treat third-party preview media as **license unknown** unless separately cleared.

### Motion Primitives — React motion patterns, not a vanilla dependency

- **Official docs:** [Disclosure](https://www.motion-primitives.com/docs/disclosure), [Animated Group](https://www.motion-primitives.com/docs/animated-group), and [Image Comparison](https://www.motion-primitives.com/docs/image-comparison).[5][6][9]
- The companion [Text Effect](https://www.motion-primitives.com/docs/text-effect) and [Sliding Number](https://www.motion-primitives.com/docs/sliding-number) pages were also checked.[7][8]
- **Useful patterns:** `AnimatedGroup` supplies container/item staggering and presets; `Disclosure` exposes controlled open state and custom transitions; `TextEffect` segments text by character, word, or line; `Image Comparison` uses a draggable reveal with configurable spring behavior.[5][6][9]
- **Important boundary:** the official `Sliding Number` page documents a component that slides displayed numbers and exposes string/padding/separator options; it is not documentation for tweening scientific values or for preserving a scientific data series.[8] For FALLLINE, animate presentation-only labels only when the transition communicates a deliberate UI state change. Never manufacture intermediate physics values between recorded samples.
- **License/provenance:** the public repository is MIT licensed.[10][11] A copied source fragment would require preserving the MIT notice and checking its own asset/dependency provenance. The docs’ demo imagery/credits are separate from the component license; do not copy demo media without clearing it.
- **Decision:** do not install or port the React components. Re-express the ideas with existing DOM nodes, `IntersectionObserver`, CSS classes, Anime.js, and the current native controls. The project’s existing A/B split comparison is a better fit than a draggable image wipe because both views represent recorded runs at one shared time.

### Watermelon UI — animated React registry and source-backed examples

- **Official resources:** [free collections](https://ui.watermelon.sh/free), [animated components](https://ui.watermelon.sh/animated-components), and the [about page](https://ui.watermelon.sh/about).[12][13]
- The official repositories are the [registry](https://github.com/WatermelonCorp/watermellon-registry) and [platform](https://github.com/WatermelonCorp/watermelon-platform); the registry is the installable/source catalog.[15][16]
- **Useful patterns:** browse the interaction categories for disclosure, sliders, tabs, tooltips, filters, and micro-interactions. The value is the discipline of giving each interaction a visible state and a source-backed example, not adopting the platform’s React/Tailwind composition.
- **License/provenance:** the registry and platform repositories publish MIT licenses.[15][16] The site terms still direct adopters to the relevant repository licenses and make the adopter responsible for dependency, accessibility, and security review.[14] A catalog item may have its own attribution or inspired-by metadata; verify the item’s source before copying any code or asset.
- **Decision:** no registry install, CLI, MCP connection, or React migration. Use the site as a pattern index only. Prefer FALLLINE-authored markup, original mineral/chrome styling, and the existing local data/state model.

### Kokonut UI — the intended interpretation of “Coconut UI”

- **Working interpretation of the user's spelling:** [Kokonut UI](https://kokonutui.com/) is the matching cards/buttons resource used for this research; the user's intent was not separately confirmed.[17]
- **Official resources:** [Agents](https://kokonutui.com/docs/agents), [buttons](https://kokonutui.com/docs/buttons), and [cards](https://kokonutui.com/docs/cards).[18][19][20]
- It is a shadcn registry of React components built around Tailwind CSS and Motion; the agents page documents registry/MCP setup, which is explicitly not needed here.[18]
- **Useful patterns:** buttons can express pending/success/error/undo states; cards can make a drag/flick or metric change feel tactile. Adapt that to a native button: pressed feedback, a short confirmation state, and an announcement for async local computation. Do not add particle effects or playful card physics to the scientific stage.
- **License/provenance:** the public repository publishes an MIT license.[21] If source is ever copied, retain the notice and audit dependencies. This note does not copy it.
- **Decision:** pattern reference only. No `@kokonutui` registry, MCP server, Motion package, or Tailwind setup.

### Bklit — the intended interpretation of “Backlit UI interactivecharts”

- **Working interpretation of the user's spelling:** [Bklit](https://bklit.com/docs/components/line-chart) is the matching interactive-chart resource used for this research; the user's intent was not separately confirmed.[22]
- **Useful patterns:** the line-chart docs describe composable markers/tooltips, smooth y-domain updates when the dataset changes, hover highlighting, crosshair/dots, and a date/value panel tied to the active point.[22] The heatmap docs keep chart and legend hover state synchronized through a shared interaction boundary.[23] The changelog adds practical constraints: tooltip exit should remain readable, panels should move with the mark, labels should hide rather than collide or clip, and reduced motion should use a short fade or an immediate placement.[24]
- **FALLLINE adaptation:** use the already recorded `run.samples` and `sampleIndexAt()` as the single source of truth. On pointer or keyboard movement, select the nearest recorded index, move one crosshair, and render the exact sample values in a compact tooltip or adjacent live region. Keep the sample table as the non-hover alternative. If a comparison is active, both traces use the same replay time; never smooth a tooltip into a value that is not in the run data.
- **License/provenance:** Bklit chart components in `packages/ui`/the registry are MIT licensed.[25] **Bklit Studio is not MIT**: its separate license prohibits reusing, copying, incorporating, modifying, or redistributing Studio source without permission.[26] Use docs and the MIT chart source boundary only; do not copy Studio output, hosted UI, or Studio source.

### Anime.js — existing runtime, not a new dependency

- **Official docs:** [animation](https://animejs.com/documentation/animation), [spring easing](https://animejs.com/documentation/easings/spring), and [`complete()`](https://animejs.com/documentation/animation/animation-methods/complete/).[27][28][29]
- The official repository is MIT licensed and documents the v4 ESM API.[30][31]
- **Suitable uses already aligned with FALLLINE:** animate plain JS objects for comparison-mask/camera progress, animate DOM height/opacity for disclosure, and use `onUpdate` to schedule the existing Three.js draw. Anime.js `complete()` finishes an animation immediately; this is useful for interruption so a new state cannot leave a stale reveal or camera tween running.[27]
- **Spring guardrails:** Anime.js’ spring docs expose perceived duration and bounce as well as physics parameters.[28] Use a bounded, low-bounce spring only for view/camera or tactile control feedback; do not use an unbounded spring for scientific values, event timestamps, certificate status, or model outputs.
- **Decision:** stay on the existing `animejs@4.5.0` import. No new library or CDN.

## Adaptation recipes for FALLLINE

| Interaction | Original adaptation | Starting budget | Correctness/accessibility rule |
|---|---|---:|---|
| Initial on-entry | Reveal the masterbar/case band, then evidence margin and specimen; use opacity plus 8–12 px translation, not a hero sweep. | 480–650 ms; 45–65 ms stagger | Trigger once with `IntersectionObserver`; content and focus order exist before motion. |
| Run/case change | Keep the shell stable; fade/slide only the changed status, evidence rows, timeline markers, and specimen emphasis. | 240–360 ms | Announce the new case/status; stale computation results must not win the visual transition. |
| Comparison reveal | Preserve the existing split/A-B presentation and animate only the mask/visibility handoff. | Existing 320 ms outCubic | Both runs remain at the same replay time; reduced motion lands immediately. |
| Disclosure leaf | Animate height and opacity, then settle height to `auto`; reverse cleanly on close. | Existing 220 ms; 220–280 ms target | Keep `aria-expanded`/`aria-controls`; complete the prior animation before a new intent. |
| Camera/view switch | Animate a scalar mix from side to inspect; keep the camera target and framing bounded. | Existing 400 ms; 280–420 ms spring option | Respect reduced motion and keep an explicit Side/Inspect control; no pointer-only camera meaning. |
| Tactile controls | Use a small pressed/selected offset or color change; success/error states should remain readable. | 120–180 ms feedback; 1.0–1.6 s success | Native button semantics, visible focus, `aria-pressed`/`aria-busy` where applicable, and live status text. |
| Trace crosshair | Snap to the nearest actual sample index; move the marker and exact tooltip together. | 100–160 ms follow, or instant while scrubbing | Keyboard/focus and the sample table provide an equivalent path; tooltip is not the only data channel. |
| Numeric change | Animate only a clearly labeled presentation change, or update instantly. | 180–320 ms maximum | Do not imply that interpolated digits are measured/simulated output; preserve units, precision, and “Unavailable”. |

### Interruption model

Treat each motion as a presentation layer over an already-decided state. Before starting a new reveal, disclosure, camera transition, or comparison handoff: settle/complete the previous Anime.js handle, discard its stale callback, set the new target state, and schedule one draw. A rapid sequence such as **open → close → open** must end open, with no hidden content, stuck height, or callback from the first intent changing the final state. This is especially important because the current UI already exposes `cancelMotion()` and uses Anime.js handles for comparison, disclosure, mechanism emphasis, and camera movement.

### Reduced motion and assistive technology

- Combine the existing user toggle with `prefers-reduced-motion: reduce`; the reduced path should skip translation, spring, stagger, and mask travel, while retaining state change and a short fade only where it helps orientation.
- Keep semantic HTML and the current keyboard/focus behavior. A moving canvas is explanatory only: expose the selected mechanism, replay time, event list, and sample table in text/native controls.
- Do not make hover the only trigger. Pointer movement may enhance a chart, but focus, keyboard stepping, explicit buttons, and the recorded table must work without it.
- Keep tooltips inside the stage bounds, avoid collision/overflow, and do not flash color as the sole status signal. Pair status color with a label, icon, or text.
- Respect touch scrolling: chart scrubbing should not trap vertical page scroll, and controls should remain usable without fine pointer precision.

## Provenance and implementation guardrails

- This is an adaptation note, not a claim that FALLLINE imports MotionSites, Motion Primitives, Watermelon UI, Kokonut UI, or Bklit components.
- Keep all media local and original; no remote runtime requests, scraped third-party media, or copied demo imagery.
- If a future change copies MIT code, preserve the applicable copyright/license notice and update the project’s third-party notice. MIT does not cover third-party images, fonts, demos, or proprietary Studio code.
- Do not treat a permissive component license as permission to reproduce a site’s overall composition or brand identity. The FALLLINE direction remains a precision instrument: warm mineral chrome, dark calibrated stage, restrained evidence motion—not a hero/card/SaaS clone.

## Sources

[1] MotionSites catalogue — https://motionsites.ai/
[2] MotionSites Terms of Use — https://motionsites.ai/terms
[3] MotionSites animated website lesson — https://motionsites.ai/lesson/build-animated-website-with-ai
[4] MotionSites scroll-animated website lesson — https://motionsites.ai/lesson/build-scroll-animated-website-with-ai
[5] Motion Primitives Disclosure — https://www.motion-primitives.com/docs/disclosure
[6] Motion Primitives Animated Group — https://www.motion-primitives.com/docs/animated-group
[7] Motion Primitives Text Effect — https://www.motion-primitives.com/docs/text-effect
[8] Motion Primitives Sliding Number — https://www.motion-primitives.com/docs/sliding-number
[9] Motion Primitives Image Comparison — https://www.motion-primitives.com/docs/image-comparison
[10] Motion Primitives repository license — https://github.com/ibelick/motion-primitives/blob/main/LICENCE.md
[11] Motion Primitives repository — https://github.com/ibelick/motion-primitives
[12] Watermelon UI free collections — https://ui.watermelon.sh/free
[13] Watermelon UI animated components — https://ui.watermelon.sh/animated-components
[14] Watermelon UI Terms of Use — https://ui.watermelon.sh/terms
[15] Watermelon UI registry license — https://github.com/WatermelonCorp/watermellon-registry/blob/main/LICENSE
[16] Watermelon UI platform license — https://github.com/WatermelonCorp/watermelon-platform/blob/main/LICENSE
[17] Kokonut UI official site — https://kokonutui.com/
[18] Kokonut UI agents — https://kokonutui.com/docs/agents
[19] Kokonut UI buttons — https://kokonutui.com/docs/buttons
[20] Kokonut UI cards — https://kokonutui.com/docs/cards
[21] Kokonut UI repository license — https://github.com/kokonut-labs/kokonutui/blob/main/LICENSE
[22] Bklit line chart — https://bklit.com/docs/components/line-chart
[23] Bklit heatmap chart — https://bklit.com/docs/components/heatmap-chart
[24] Bklit smart value labels and tooltip changelog — https://bklit.com/changelog/2026-10-22-smart-value-labels
[25] Bklit UI repository license — https://github.com/bklit/bklit-ui/blob/main/LICENSE
[26] Bklit Studio license — https://github.com/bklit/bklit-ui/blob/main/LICENSE-STUDIO.md
[27] Anime.js `complete()` — https://animejs.com/documentation/animation/animation-methods/complete/
[28] Anime.js spring easing — https://animejs.com/documentation/easings/spring
[29] Anime.js animation API — https://animejs.com/documentation/animation
[30] Anime.js repository — https://github.com/juliangarnier/anime
[31] Anime.js license — https://github.com/juliangarnier/anime/blob/master/LICENSE.md
