# Work in progress: Sultan 2.4 (not released yet)

Branch `wip-2.4` holds unreleased work. `main` is unchanged (still 2.3.4). Releasing = merge into main,
bump version in package.json to 2.4.0, push; the release workflow builds, smoke-tests and publishes.

## Done (all tested, full regression green)
- Repositioned as a privacy browser: performer lookup ("Who's in this") removed, sound is on by default
  (no forced mute), headphone unplug only pauses.
- Privacy: fingerprinting protection (canvas/WebGL/audio/cores/memory, per site, reset on lock),
  HTTPS for every site with a "Continue to the insecure site" page, local devices exempt,
  site permissions (camera, mic, location, notifications) asked once per site and kept encrypted,
  listed/resettable in Settings. Tracking tags and WebRTC protection were already there.
- Chrome basics: PDF viewer, printing, spell check, translation, reader mode, address/card autofill.
- Sultan UI in all 55 Chromium languages; right-to-left languages read right to left.
- README updated. Tests: drive116 (basics), drive117 (German UI), drive118 (privacy).

## Ideas for later
- Original UI sounds and more animations, extensions, sync, accessibility, code signing (user buys certificate).
