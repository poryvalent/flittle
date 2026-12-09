# Flittle

The `New` branch opens with a pixel-rover catalogue based on the supplied Ren Halloway reference. Drive the robot with WASD, arrow keys or the touch D-pad; park on a folder to fill it orange and enter. Every folder is also a normal clickable link. Plain HTML, CSS and ES modules; no install or build step.

## Local preview

```sh
node tools/dev-server.mjs 4173
```

Open http://localhost:4173. The server also routes the existing Vercel API functions and supports byte-range video seeking. Production remains a static Vercel site (`framework: null`). Publishing requires explicit approval for the current update.

## Destinations

| Route | Experience | Main files |
| --- | --- | --- |
| `/` | Pale blue dotted hub, animated robot and five pixel folders | `index.html`, `rover.css`, `lib/rover-hub.js`, `lib/rover-driver.js` |
| `/studio.html?view=dev-shop` | Original particle bust, floating dashboard panels and dispersal, with software delivery copy | `studio.html`, `studio.css`, `lib/studio.js`; existing cloud/frame/scroll modules |
| `/quantitative/` | Four Northline scenes: flock vortex, moon, frozen dawn and magnifier/flythrough | `quantitative/`; `assets/quantitative/` |
| `/synthetic/` | GenoTrace film scrubbed by scroll across three synthetic-audience chapters | `synthetic/`; `assets/synthetic/` |
| `/studio.html?view=portfolio` | Existing desktop 3D orbit and project details; existing native gallery on phones | `lib/orbit.js`, `lib/focus.js`, `lib/projects.js`, `lib/portfolio-mobile.js` |
| `/studio.html?view=connect` | Existing Flittle wordmark, interactive doodle crew and LinkedIn contact | `contact.css`, `lib/contact.js`, `lib/contact-art.js` |

Rival Watch (`/rival/`) and Dashboard (`/dashboard/`) belong to Quantitative Analysis. Panels (`/panels/`) belongs to Synthetic Customers. Their back links return to the appropriate section. Forecasting is labelled in development; Dashboard and Panels remain demos.

## Loading and motion

- Destinations use native navigation. Each starts only its own renderer; the contact view loads no Three.js. Each folder has a distinct fullscreen entrance: assembling particles (Dev Shop), orbital project cards (Portfolio), a resolving signal (Quantitative), a paired helix (Synthetic), and a waving mascot with doodles (Connect). `lib/entry-bootstrap.js`, `lib/destination-entry.js`, `lib/entry-art.js` and `destination-entry.css` provide the lightweight shared lifecycle and separate visual treatments.
- Entrances wait for the destination's real readiness signal plus a short 900 ms minimum presentation, then reveal in about 650 ms. Content stays inert while loading, the catalogue link remains available, and delayed loads offer retry. Reduced motion uses a brief fade. Restored pages do not replay completed entrances. Dev Shop ends at the existing handover panel; there is no extra end CTA screen.
- The catalogue uses the exact remote robot and folder sprite sheets from the supplied reference. Its eight-direction rover has six walking frames per direction, frame-rate-independent movement, foot-based folder detection, rising orange fill and a 300 ms entry hold. Modified clicks retain native new-tab behavior. Catalogue return links focus the destination folder.
- The pixel loader tracks settled artwork/font requests, with a turning robot and a skip control. Artwork waits are bounded; simple shapes and working links remain if the remote images fail. Reduced motion disables sprite cycling and visual transitions. The rover sleeps when idle and clears held inputs when the tab loses focus.
- Quantitative Analysis uses the supplied models and textures, instanced bird flocks and three scene transitions. All eight assets and all scene shaders prepare behind its signal animation. A readable static version is available if WebGL fails or reduced motion is requested. Wind sound is opt-in.
- Synthetic Customers maps a 500vh scroll to 0–7.5 seconds. The video never loops or autoplays. A bounded WebCodecs frame bank uses at most eight decoded bitmaps on desktop or four on mobile. Unsupported browsers use native paused-video seeking. Media failure offers retry without hiding the copy.
- Hidden tabs pause motion. Project, chapter and catalogue navigation support keyboard and touch. Short viewports can scroll to reach every control.

## Assets and content

Source URLs for the new media are recorded beside the assets. The catalogue uses locally served Press Start 2P and Inter, with their OFL licenses in `assets/rover/`. Robot and folder sheets use the original `images.higgs.ai` URLs without rehosting or altering the files. The Quantitative and preserved studio routes use their Google Fonts/CDN Three.js imports; their fallbacks keep content usable if those hosts fail.

Project data and images remain in `lib/projects.js` and `assets/work/`. The only configured contact destination is [Flittle on LinkedIn](https://www.linkedin.com/company/flittle/); no unverified email or phone number is introduced.

The previous themed hero, arcade and boot modules remain in the repository for reference, but the rover catalogue does not import or initialize them. The rejected planet prototype is not included in this branch's catalogue update.

## Validation

Browser checks cover all five routes, desktop and mobile layouts, eight-direction driving and parking, folder click/navigation and browser Back, touch controls, project focus and the mobile gallery, Quantitative chapter scrolling, Synthetic film scrubbing, reduced motion, and unavailable artwork. Local media serving is checked for `HEAD`, partial ranges and invalid ranges.
