# Backup, sync and recovery

A Sultan backup is a selective encrypted export, not an image of your PC or your browser profile. Folder sync copies a smaller, living collection between enrolled PCs, including deletions. A recovery key lets you set a new password for the original vault, if its encrypted data and matching recovery record survive. These three tools are not interchangeable.

## Keep the right credentials

| What you have | What it opens | What else you need |
| --- | --- | --- |
| Password used to export a backup | That `.sultanbackup` file, even after changing your Sultan password | The intact encrypted backup file |
| Recovery key | The original Sultan vault after resetting its password | The surviving vault and a matching recovery record (in the original auth file or its copy); the old password is not required. The key cannot recreate lost or erased data or open a backup export. |
| Sync code | Your encrypted sync files | The intact, copied cloud folder; the code is independent of the Sultan password |

Keep each credential safe, away from the copy it protects. Sultan has no recovery server. Create the recovery key while unlocked; making a new key replaces the old one. Make a new dated backup after changing the password, and keep the passwords needed for older retained copies.

## What comes back?

This table describes a clean replacement PC using an intact, authenticated backup or your copied sync folder with the matching credential. Each transfer restores or syncs supported records and applies the limits of the relevant lists; not every stored field is restored or synchronized. An item in a backup is not a guarantee of byte-for-byte reconstruction.

| Data | Encrypted backup | Folder sync |
| --- | --- | --- |
| Favorites and folders | Links, titles and hierarchy; matches folders by parent, name and occurrence and skips a link already present anywhere in Favorites. Speed-dial images and other local presentation details are not restored. | Links and folders; local extras such as thumbnails and ordering do not travel. |
| Saved logins | Saved site credentials; a matching site and username keeps the local password if it differs. | Saved credentials, including changes and deletions; identifies logins by site and username. |
| Watch later | Saved links and titles, up to 500; not the videos themselves. | Same supported records; full lists defer incoming items. |
| Named collections from **Saved tabs** | Up to 100 sets, each up to 1,000 supported web tabs; same-name local sets are kept. | Named sets on versions supporting saved-tab sync, including updates and deletions. Not live tab sessions. |
| Own ad-block rules and filter-list URLs | Up to 5,000 rules and 20 list addresses. | Same rules and addresses; capacity deferral applies. Downloaded list contents are rebuilt. |
| Saved addresses and cards | Up to 30 of each; saved address fields and cardholder name, card number and expiration, not the card security code. | Not included. |
| Remembered site settings | Missing site entries, including video/zoom/reader preferences and saved site decisions; an existing site entry stays local. Review transferred permission and blocking exceptions. | Not included. |
| Sidebar sites, pinned tabs, workspaces | Up to 8 sidebar sites, 20 pinned tab addresses and 7 workspace names. Newly added workspaces retain their Own sign-ins setting on supported versions; matching local workspaces stay local. Ordinary live tabs, their workspace membership, and workspace-specific pin placement are not restored. | Not included. |
| Ordinary history, cookies, live sign-ins and site storage (including workspaces with Own sign-ins) | Not included. Sign in again in each sign-in space. | Not included. |
| Extensions, extension state, custom wallpaper and general browser settings | Not included. Reinstall trusted extensions and reconfigure UI/privacy/security settings. Your own filter-list addresses are covered above. | Not included. |
| Private videos, titles, thumbnails and viewing positions | Not included. Keep originals or separately export the video files to protected storage. | Not included. |
| Downloaded/exported files, snapshots, PDFs and unfinished transfers | Not included. Copy files independently. | Not included. |
| Password/recovery/decoy records, encryption keys, sync code and setup | Not included. Configure a new profile and new recovery key on a replacement PC. | Rejoin the existing folder using the original code; it does not recreate the old profile or unlock it. |

## Before a planned reset or disk replacement

1. While unlocked, go to **Settings > Lock and wipe > Backup** and choose **Export backup**. Use your current Sultan password and save a dated copy on separate protected storage. Do not overwrite your only verified copy.
2. New exports are limited to 50 MiB (52,428,800 bytes) of finished encrypted data. If a backup is too large, it is refused before replacing the destination. Valid older exports up to 100 MiB (104,857,600 bytes) can still be imported; larger ones cannot open in this version. No entries are silently dropped to make a file fit. Keep older copies until you have verified a replacement. A successful export is not proof of long-term storage-media health.
3. Verify that the backup opens on a separate fresh test profile. Check the restored contents. A restore adds supported records, keeps existing matching entries, normalizes supported fields and may skip invalid or over-capacity entries. It reports restored, already present, kept local, did not fit and invalid counts; check the actual records as well as the counts.
4. Save media and ordinary files separately. Private video exports are ordinary files, sometimes separate video and audio files; they are not protected by Sultan's encrypted vault after export. Erase Sultan attempts to remove Sultan's private video copies; automatic erasure does the same after five counted wrong passwords or recovery keys when enabled (on by default). Check for any remaining local files afterwards. Independent copies, including backups and cloud sync files, can remain.
5. Keep the recovery key safely for the original vault, and keep the sync code if using folder sync. Do not store the code in the sync folder; anyone with both can open the synced records. Check that the cloud app has copied the data. A successful local sync pass is not proof that the cloud service has finished delivery or that every PC is current.

## On a replacement PC

Install Sultan, create a fresh password and recovery key, then choose **Restore from backup**. Enter the password that belonged to the exported file, not necessarily the new profile's password. Restoration preserves existing local records when they differ; capacity and validity rules can leave some items out. Read the reported restored, already-present, kept-local, did-not-fit and invalid counts before considering the transfer complete.

If you use sync, choose the already copied sync folder and **Join with a code** using the original code. Do not set up a new first PC over your only existing sync folder. Allow the cloud app to finish copying peer files. The **Last successful sync** time describes the latest known error-free local folder pass in this running process; after restarting, it is unknown until another pass succeeds. **Waiting for space** counts deferred records because a supported local list is full, not a measure of available disk space. Read any separate sync error. Free a slot in the relevant list to allow deferred items to come through on a later pass.

Sync transfers changes and deletions. An enrolled PC normally honors previously recorded deletions rather than restoring them from an older peer copy. A newly joining PC can retain its own ordinary local entries; named collections from **Saved tabs** instead reconcile by their winning version, including recorded deletions. Keep separate dated backups if you want a recovery point before a deletion. Do not expect sync to be a historical restore service.

Review privacy and site permissions, sign in again, reinstall trusted extensions, reset general settings and reimport needed videos from separately saved originals. If the original drive survived, retain its local encrypted files and auth files before attempting recovery. Use **Forgot password?** on the lock screen with the matching recovery key to set a new password for that vault; a key alone cannot recreate ciphertext. Avoid guessing credentials when **Erase everything after 5 wrong passwords** is enabled.

Return to the [README](../README.md).

