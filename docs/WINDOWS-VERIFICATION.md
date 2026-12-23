# Native Windows verification (candidate only)

The normal release workflow only runs smoke when a new release version is
created. This verification workflow does not modify it or change the version.

1. Make a separate branch with a name under `verify/windows/` from the exact
   candidate commit. Apply the verification workflow and smoke harness changes
   to that branch only; do not merge to main or modify release.yml.
2. Push the verification branch and open Actions → Native Windows verification.
   Record the exact run URL, SHA, job result and evidence artifact. A dispatch
   is possible only once the workflow is on the default branch. Never dispatch
   the release or engine-update workflow to obtain verification.
3. The workflow launches the real castLabs Electron source app and then the
   unpacked Windows app, each with a separate temporary profile and local test
   server. Both smoke runs must pass. It builds with `--publish never`,
   read-only contents permissions, no persisted checkout credential and no
   EVS signing secrets. Only logs are uploaded, no installable artifact.
4. This is native Windows CI smoke, not release sign-off. No retries conceal a
   failure; inspect both logs and rerun after isolating its cause.

## Manual acceptance gates (record separately)
Use a fresh throwaway profile or VM; never use a real user's browser data.
Record app commit, Windows build, display scale, keyboard locale, expected and
observed result, and whether each check passed, failed or was blocked.

- Install/uninstall and launch a reviewed candidate installer; check startup,
  lock/unlock, exit/relaunch, and securely persisted synthetic bookmarks/history.
- Verify Narrator announces tabs, menus, status and focused controls; keyboard
  only traversal; IME composition in searches; Windows High Contrast/forced
  colors; 90–150% shell scaling and 200% zoom without unintended guest scaling.
- Check download save/cancel/retry/overwrite and safe open-on-completion on
  local harmless fixtures, page export/physical PDF margins, and permission
  denial feedback. Never use private pages or files.
- Native clipboard, audio/volume limiting, media pause/resume, PiP size and
  screen-edge snapping across monitor configurations; disable any auto-update
  in this throwaway environment.
- Measure cold/warm 1/10/30-tab startup and renderer/total memory, 50 panel
  cycles, native guest count and heap, as a separate performance job.

Do not label synthetic Chromium or Node checks as native Electron, or claim
manual acceptance from CI smoke. An unsigned unpacked build does not verify
installer signing, DRM/EVS, or release publication.
