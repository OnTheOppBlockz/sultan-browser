# Sultan UI handoff

Based on the supplied 9562ae7 archive. The archive had no Git history. The six task commits are local. No version bump, release, engine, credentials, vault, web permissions, blocking or authentication changes.

## A · Interface sounds

- Added sounds.js to the browser and lock window and the package.json file list. Updated renderer.js, styles.css, main.js settings, and the translation sources and output. The English master in this archive is i18n-src/en.txt.
- Reused uiSounds (boolean, default false). Added uiSoundVolume (integer 0–100, default 35). The volume is independent of video limits. The mute button, lost focus, cover and decoy mode suppress cues.
- The lock button and menu leave a one-use local volume and time for the arriving lock window, valid for five seconds. Automatic and panic locks are deliberately silent. Unlock plays in the new browser window. No delay or password code change.
- The Linux host blocks the sockets Electron needs on startup. npm start and node test/smoke.js could not start Sultan, including on the original source. Tested the actual renderer in headless Chromium with substitute Electron methods in English, German and Arabic. Verified default silence, switch, volume, tab, hover, blocked popup, error, download, mute and lock cue events. Translation build passed.
- Claude should check the sound balance, window focus on manual lock and Web Audio on unlock on Windows, then run the native tests.
