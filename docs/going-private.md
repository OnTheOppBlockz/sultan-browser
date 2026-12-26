# Going private

Installed copies download updates without signing in, so they need a public place. That place is `OnTheOppBlockz/sultan-releases`: installers, `latest.yml` and a README, no code.

Order. Don't skip a step, and don't change this repository's visibility before step 5.

1. The owner creates `sultan-releases` as a **public** repository. It needs one commit (its README), or no release can be made there.
2. The owner saves a fine-grained token (only `sultan-releases`, Contents: read and write) in this repository's Actions secrets as `SULTAN_RELEASES_TOKEN`. When it runs out, releases stop before anything is tagged; make a new one and run "Build and release" again.
3. The branch `going-private` is merged, with the owner's two public update keys in `updateKeys` (package.json). Not before 1 and 2: the daily engine update would have nowhere to publish.
4. That version is released to both places. Copies up to 3.1.3 find it here, and look in the new place from then on. Then a second version is released, and has to arrive on an updated PC: that proves the new place works.
5. When every PC has the version from step 4, the owner makes this repository private. A copy that missed it no longer updates and needs the installer from `sultan-releases`.

After that: anyone can still have a copy of what was public. GitHub's free plan limits the Windows test minutes of private repositories, so runs should be grouped. Required reviewers and similar protections may need a paid plan.
