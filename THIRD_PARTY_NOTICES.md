# Third-party notices and provenance

## Bundled runtime code

- **Three.js 0.187.0** — MIT; copyright © 2010–2026 three.js authors. The unmodified installed package license is copied to `dist/licenses/three.txt` by the build.
- **Anime.js 4.5.0** — MIT; copyright (c) 2025 Julian Garnier. The unmodified installed package license is copied to `dist/licenses/animejs.txt` by the build.
- Esbuild 0.28.2 is a build dependency, not a runtime service. Its installed package contains `LICENSE.md`; the lockfile pins the dependency graph.

The build retains linked legal comments from bundled dependencies. FALLLINE's own source is provided under the root `LICENSE`; third-party material retains its own terms.

## Fonts

The interface uses locally packaged font assets and their accompanying notices under `public/`. Preserve the font notices when redistributing the built site. Font packaging and exact filenames are documented in `docs/INTERFACE.md`. A local static HTTP runtime must not fetch remote fonts.

## Visual references, not shipped media

The recovery-folio interface is original procedural work. MotionSites Honey Bee and Shelf Hero/Vasari VHS and Motion Primitives were studied for object continuity, selection/disclosure and shared-state comparison principles. Their recipe/prompt collections, sample images, videos, brand identities and proprietary media are not part of this distribution. Source/provenance and the difference between inspiration and implementation are recorded in `docs/INTERFACE.md`.

## Scientific methods

Capture-point analysis, LIPM dynamics, polynomial swing trajectories, actuator-envelope sizing and planar inverse dynamics are established methods, not claimed inventions of this project. Scientific references and the project decision are recorded in `docs/RESEARCH_DECISION.md` and the model/study documentation. Numerical scripts and the browser implementation were authored for this project; imported dependencies remain attributed as above.

No private resume document, contact information, credentials or cancelled token-study artifacts belong in the source package. Local simulation, screening or a study result is not hardware validation or a safety certification.
