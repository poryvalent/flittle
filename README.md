# Flittle

The `New` branch opens in an isometric playground. Drive with WASD, arrows, touch controls or a click on the floor. Hold Shift to sprint, or toggle Ã‚Â» on the touch pad. Drive through Flittle and the letters move aside. Park on a folder or select it to enter. The site uses HTML, CSS and ES modules with no build step.

## Local preview

```sh
node tools/dev-server.mjs 4173
```

Open http://localhost:4173. The server also routes the existing Vercel API functions and supports byte-range video seeking. Production remains a static Vercel site (`framework: null`). Publishing requires explicit approval for the current update.

## Destinations

| Route | Experience | Main files |
| --- | --- | --- |
| `/` | Interactive tiled floor, moving Flittle lettering, rover and five illustrated folders | `index.html`, `rover.css`, `lib/rover-hub.js`, `lib/rover-driver.js` |
| `/studio.html?view=dev-shop` | Original particle bust, floating dashboard panels and dispersal, with software delivery copy | `studio.html`, `studio.css`, `lib/studio.js`; existing cloud/frame/scroll modules |
| `/quantitative/` | Four Northline scenes: flock vortex, moon, frozen dawn and magnifier/flythrough | `quantitative/`; `assets/quantitative/` |
| `/synthetic/` | GenoTrace film scrubbed by scroll across three synthetic-audience chapters | `synthetic/`; `assets/synthetic/` |
| `/studio.html?view=portfolio` | Existing desktop 3D orbit and project details; existing native gallery on phones | `lib/orbit.js`, `lib/focus.js`, `lib/projects.js`, `lib/portfolio-mobile.js` |
| `/studio.html?view=connect` | Existing Flittle wordmark, interactive doodle crew and LinkedIn contact | `contact.css`, `lib/contact.js`, `lib/contact-art.js` |

Rival Watch (`/rival/`) and Dashboard (`/dashboard/`) belong to Quantitative Analysis. Panels (`/panels/`) belongs to Synthetic Customers. Their back links return to the appropriate section. Forecasting is labelled in development; Dashboard and Panels remain demos.

## Loading and motion

- Destinations use native navigation. Each starts only its own renderer; the contact view loads no Three.js. Each folder has a distinct fullscreen entrance: assembling particles (Dev Shop), orbital project cards (Portfolio), a resolving signal (Quantitative), a paired helix (Synthetic), and a waving mascot with doodles (Connect). `lib/entry-bootstrap.js`, `lib/destination-entry.js`, `lib/entry-art.js` and `destination-entry.css` provide the lightweight shared lifecycle and separate visual treatments.
- Entrances wait for the destination's real readiness signal plus a short 250 ms minimum presentation, then reveal in about 320 ms. Content stays inert while loading, the catalogue link remains available, and delayed loads offer retry. Reduced motion uses a brief fade. Restored pages do not replay completed entrances. Dev Shop ends at the existing handover panel; there is no extra end CTA screen.
- Letters move clear of the approaching rover and settle back after it passes. Pointer motion transforms cached lettering. The floor draws transient effects separately from the static room. The SVG folders open and fill as the rover enters.
- The homepage opens with the five-piece robot assembly and landing (about three seconds with cached artwork). Skip intro and direct catalogue returns bypass it. Reduced motion shows the pieces in place.
- Track markets, Model audiences and Build softwares sit in three raised rows on the left. Tiles glow beneath the lettering. Nine small letter blocks spell Catalogue above the arrow. They lift independently while in view and stay still with reduced motion.
- Quantitative Analysis uses the supplied models and textures, instanced bird flocks and three scene transitions. All eight assets and all scene shaders prepare behind its signal animation. A readable static version is available if WebGL fails or reduced motion is requested. Wind sound is opt-in.
- Synthetic Customers maps a 500svh section with eased scrolling to the first 7.5 seconds of the film. The browser selects a fast-start desktop or mobile encode with a keyframe every six frames. The poster and links are usable while the film loads.
- Hidden tabs pause motion. Project, chapter and catalogue navigation support keyboard and touch. Short viewports can scroll to reach every control.

## Assets and content

Source URLs for the new media are recorded beside the assets. The catalogue uses locally served Press Start 2P and Inter, with their OFL licenses in `assets/rover/`. The original rover sprite is served locally alongside the custom SVG folders. The Quantitative and preserved studio routes use their Google Fonts/CDN Three.js imports; their fallbacks keep content usable if those hosts fail.

Project data and images remain in `lib/projects.js` and `assets/work/`. The only configured contact destination is [Flittle on LinkedIn](https://www.linkedin.com/company/flittle/); no unverified email or phone number is introduced.

The previous themed hero, arcade and boot modules remain in the repository for reference, but the rover catalogue does not import or initialize them. The rejected planet prototype is not included in this branch's catalogue update.

## Validation

Browser checks cover all five routes, desktop and mobile layouts, eight-direction driving and parking, folder click/navigation and browser Back, touch controls, project focus and the mobile gallery, Quantitative chapter scrolling, Synthetic film scrubbing, reduced motion, and unavailable artwork. Local media serving is checked for `HEAD`, partial ranges and invalid ranges.
