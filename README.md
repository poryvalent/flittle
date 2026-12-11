# Flittle

The `New` branch opens in an isometric playground. Drive with WASD, arrows, touch controls or a click on the floor. Hold Shift to sprint, or toggle Ã‚Â» on the touch pad. Drive through Flittle and the letters move aside. Park on a folder or select it to enter. The site uses HTML, CSS and ES modules with no build step.

## Local preview

```sh
node tools/dev-server.mjs 4173
```

Open http://localhost:4173. The server also routes the existing Vercel API functions and supports byte-range video seeking. Production remains a static Vercel site (`framework: null`). Publishing requires explicit approval for the current update.

## Destinations

| Route                         | Experience                                                                                         | Main files                                                                        |
| ----------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `/`                           | Interactive tiled floor, moving Flittle lettering, rover and five illustrated folders              | `index.html`, `rover.css`, `lib/rover-hub.js`, `lib/rover-driver.js`              |
| `/studio.html?view=dev-shop`  | Original particle bust, floating dashboard panels and dispersal, with software delivery copy       | `studio.html`, `studio.css`, `lib/studio.js`; existing cloud/frame/scroll modules |
| `/quantitative/`              | Four Northline scenes: flock vortex, moon, frozen dawn and magnifier/flythrough                    | `quantitative/`; `assets/quantitative/`                                           |
| `/synthetic/`                 | GenoTrace film scrubbed by scroll across three synthetic-audience chapters                         | `synthetic/`; `assets/synthetic/`                                                 |
| `/studio.html?view=portfolio` | Lamplit notebook study with seven project books, real screenshots and an accessible project reader | `lib/atlas-*.js`, `portfolio-atlas.css`, `lib/projects.js`                        |
| `/studio.html?view=connect`   | Existing Flittle wordmark, interactive doodle crew and LinkedIn contact                            | `contact.css`, `lib/contact.js`, `lib/contact-art.js`                             |

Rival Watch (`/rival/`) and Dashboard (`/dashboard/`) belong to Quantitative Analysis. Panels (`/panels/`) belongs to Synthetic Customers. Their back links return to the appropriate section. Forecasting is labelled in development; Dashboard and Panels remain demos.

## Loading and motion

- The five catalogue destinations and their three child tools start with an empty canvas and share a ten-cursor entrance with small white pointers. Each cursor has its own queue of placement and writing jobs. Real navigation, media and interface panels settle into place, while headings and copy are written along their measured text lines with a moving caret. Cursors travel between jobs and leave when finished. Unbuilt content stays hidden until its turn. `lib/entry-bootstrap.js`, `lib/destination-entry.js`, `lib/entry-swarm.js` and `destination-entry.css` own this enhancement. Each destination still starts only its own renderer.
- Portfolio uses the shared entrance to assemble seven real 3D book meshes. After assembly, the full room remains visible for one second before the camera moves toward the project shelf over 1.6 seconds. Selecting a book or another view interrupts the automatic camera move. Reduced motion goes directly to the close shelf view. Seven cloth-bound project notebooks with varied dimensions and rotated, spaced spine titles sit on the upper shelf, with each project appearing once. Decorative books fill the lower shelf. Hover a project spine to preview it, then click or tap to open. List view supports wheel scrolling and arrow-key navigation. About, Contact and the lamp toggle are also supported. Each project book opens a scrollable HTML reader on desktop, tablet and phone, with the full screenshot, readable copy and its available links. Previous and next controls at the book edges, plus left and right arrow keys, browse the seven projects in a loop. The room remains paused while switching, and Back to shelf returns the selected book to its own position. Private CRM projects identify their NDA status and omit client names and access links.
- Entrances wait for usable destination content, then assemble it over 3.2 visible seconds with a short final fade. A bounded font-readiness wait keeps the writing paths aligned to actual glyphs. Panels, Rival Watch and Dashboard use DOM readiness without waiting for live API requests. Page navigation appears after assembly. Escape opens the prepared page immediately, and delayed loads offer retry. A failed enhancement releases content automatically. Hidden tabs pause assembly. Resize, actual scrolling or a late font layout change during assembly restores the normal page immediately. Reduced motion skips assembly, and restored pages do not replay it. All temporary animations, visibility gates and interaction locks are cleaned up at handoff.
- Letters move clear of the approaching rover and settle back after it passes. Pointer motion transforms cached lettering. The floor draws transient effects separately from the static room. The SVG folders open and fill as the rover enters.
- The homepage opens with the five-piece robot assembly and landing (about three seconds with cached artwork). Skip intro and direct catalogue returns bypass it. Reduced motion shows the pieces in place.
- Track markets, Model audiences and Engineer solutions sit in three raised rows on the left. Tiles glow beneath the lettering. Nine small letter blocks spell Catalogue above the arrow. They lift independently while in view and stay still with reduced motion.
- Quantitative Analysis uses the supplied models and textures, instanced bird flocks and three scene transitions. All eight assets and all scene shaders prepare before the cursor assembly. A readable static version is available if WebGL fails or reduced motion is requested. Wind sound is opt-in.
- Synthetic Customers maps a 500svh section with eased scrolling to the first 7.5 seconds of the film. The browser selects a fast-start desktop or mobile encode with a keyframe every six frames. The poster and links are usable while the film loads.
- Hidden tabs pause motion. Project, chapter and catalogue navigation support keyboard and touch. Short viewports can scroll to reach every control.

## Assets and content

Source URLs for the new media are recorded beside the assets. The catalogue uses locally served Press Start 2P and Inter, with their OFL licenses in `assets/rover/`. The original rover sprite is served locally alongside the custom SVG folders. The Quantitative and preserved studio routes use their Google Fonts/CDN Three.js imports; their fallbacks keep content usable if those hosts fail.

Project data and images remain in `lib/projects.js` and `assets/work/`. The only configured contact destination is [Flittle on LinkedIn](https://www.linkedin.com/company/flittle/); no unverified email or phone number is introduced.

The previous themed hero, arcade and boot modules remain in the repository for reference, but the rover catalogue does not import or initialize them. The rejected planet prototype is not included in this branch's catalogue update.

## Validation

The browser review checklist covers all five routes, desktop and mobile layouts, eight-direction driving and parking, folder click/navigation and browser Back, touch controls, notebook opening and the desktop/mobile project reader, Quantitative chapter scrolling, Synthetic film scrubbing, reduced motion, and unavailable artwork. Local media checks cover `HEAD`, partial ranges and invalid ranges.

### Notebook portfolio assets and checks

The portfolio uses locally served Three.js 0.160.0, RoundedBoxGeometry and Inter. Book covers and page previews show the actual project screenshots from `assets/work/`, contained in full without cropping. Asset provenance, including the two supplied CRM screenshots, is in `assets/portfolio/SOURCES.txt`. Its controller, camera, image preview and HTML project reader are separate modules for integration with the existing studio routes. Other destinations keep their existing entrance lifecycle.

The shelf has a text-and-links fallback for unavailable WebGL. A shared static image preview displays the selected project. Opening a book transitions into an HTML reader with dark text on a light background, an embedded screenshot, project details, available project links and a Back to shelf control. Screenshots have no image-opening links or controls. This reader works on every screen size and pauses the room renderer while open. Hidden documents also pause rendering. Idle room rendering is capped at 24 fps on desktop and 20 fps in lite mode, while interaction frames have a higher budget. The renderer keeps the same bounded resolution during book opening. Static shadows are cached and moving shadows are throttled. Reduced motion disables room sway, parallax and list bobbing. The porthole remains a decorative part of the room.

Offline verification covers actual Three.js geometry and raycasts for all seven books, camera poses, book flights, list scrolling, responsive project reading and resource disposal. Native OpenGL proofs check room composition. These checks do not replace a live browser rendering check or an on-device frame-rate measurement.

Run `node tools/test-atlas.mjs` from the repository root for the dependency-free geometry and interaction regression suite. It uses real Three.js with stubbed canvas painting and WebGL output, so it checks coordinates and state transitions without claiming GPU or visual validation. Run `node tools/test-atlas-reader.mjs` for project reader content, local screenshot paths, keyboard navigation and private-project links.

Run `node tools/test-destination-entry.mjs` for all eight destination lifecycles, readiness, input restoration, failure recovery and reduced motion. Run `node tools/test-entry-swarm.mjs` for the ten-cursor task queues, measured text writing, blank-start visibility and cleanup.
