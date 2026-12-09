# Flittle / Quantitative Analysis

Standalone destination at `/quantitative/`, built from the supplied **Northline Migration** reference. It keeps the four 3D environments, exported camera paths, exact bird models, winter textures, instanced wing animation, circle reveal, tilted wipe, crystal magnifier, fluid cursor field and final chromatic/grain pass. Copy is adapted to Flittle’s existing products.

- `/rival/`: the live public-store snapshot tool.
- `/dashboard/`: the existing interactive demo, explicitly labelled as example data.
- Forecasting: explicitly described as in development; no invented performance claims.
- Connect: `/studio.html?view=connect`.
- Catalogue: `/?destination=quantitative`.

The provided camera journey uses native scrolling with an eased camera driver, instead of replacing touch and keyboard scrolling with Lenis. The four sections use 240 / 340 / 380 / 480 viewport heights, keeping all scene changes and camera paths while reducing empty travel from the reference’s 2,600 viewport heights. Only the current scene, or the two scenes involved in a transition, render on each frame.

The loader measures the eight model/texture requests and compiles the scene shaders before setting `document.documentElement.dataset.pageReady = 'true'`. Rendering pauses in hidden tabs. DPR is capped at 1.5 desktop / 1.25 touch. Touch uses the reference’s reduced flock and particle counts without cursor-fluid passes. Reduced-motion preference uses a static, readable version with all product links. The loader’s “Continue without animation” also opens this version; failed WebGL or asset requests do the same with an explanatory message. A 25-second readiness deadline also handles stalled module-CDN or media requests; the loader button remains functional even before Three.js arrives.

Exact source URLs are recorded in `../assets/quantitative/sources.json`. All four supplied GLBs are local, unchanged. The four reference images are locally resized and encoded as WebP for a combined transfer of about 0.94 MB, with no replacement art. Exported creature positions, quaternions and scales are in `instances.js`.

Validation: JS syntax checks; full desktop and 390×844 / 320×568 phone journeys; menu navigation; all four environments and scene transitions; no horizontal overflow; all eight assets present; reduced-motion static route; no browser or shader errors after correction. Full product API functionality remains the responsibility of the existing `/rival/` and `/dashboard/` routes.
