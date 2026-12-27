# Backup, sync and recovery

A Sultan backup is a selective encrypted export, not an image of your PC or your browser profile. Folder sync copies a smaller, living collection between enrolled PCs, including deletions. A recovery key resets the password of the original surviving vault. These three tools are not interchangeable.

## Keep the right credentials

| What you have | What it opens | What else you need |
| --- | --- | --- |
| Password used to export a backup | That `.sultanbackup` file, even after changing your Sultan password | The intact encrypted backup file |
| Recovery key | The original Sultan vault after resetting its password | The surviving original vault and password/recovery information; the key cannot recreate lost or erased files or decrypt an export |
| Sync code | Your encrypted sync files | The intact, copied cloud folder; the code is independent of the Sultan password |

Keep each credential safe, away from the copy it protects. Sultan has no recovery server. Make a new dated backup after changing the password, and keep the passwords needed for older retained copies.

## What comes back?

This table describes a clean replacement PC using an intact, authenticated backup or your copied sync folder with the matching credential. Each transfer validates records and respects local list capacity. An item in a backup is not a guarantee of byte-for-byte reconstruction.

| Data | Encrypted backup | Folder sync |
| --- | --- | --- |
| Favorites and folders | Links, titles and hierarchy; merges by matching entries. Some local presentation details such as speed-dial images are not restored. | Links and folders; local extras such as thumbnails and ordering do not travel. |
| Saved logins | Saved site credentials; a differing local record is kept. | Saved credentials, including changes and deletions. |
| Watch later | Saved links and titles, up to 500; not the videos themselves. | Same supported records; full lists defer incoming items. |
| Named saved-tab sets | Up to 100 sets, each up to 1,000 supported web tabs; same-name local sets are kept. | Named sets on versions supporting saved-tab sync, including updates and deletions. Not live tab sessions. |
| Own ad-block rules and filter-list URLs | Up to 5,000 rules and 20 list addresses. | Same rules and addresses; capacity deferral applies. Downloaded list contents are rebuilt. |
| Saved addresses and cards | Supported saved fields, up to 30 of each; no card security code. | Not included. |
| Remembered site settings | Missing site entries, including video/zoom/reader preferences and saved site decisions; an existing site entry stays local. Review transferred permission and blocking exceptions. | Not included. |
| Sidebar sites, pinned tabs, workspace names | Up to 8 sidebar sites, 20 pinned tabs and 7 workspace names. No ordinary live tabs or workspace membership. | Not included. |
| Ordinary history, cookies, live sign-ins and site storage | Not included. Sign in again. | Not included. |
| Extensions, extension state and general browser settings | Not included. Reinstall trusted extensions and reconfigure UI/privacy/security settings. Your own filter-list addresses are covered above. | Not included. |
| Private videos, titles, thumbnails and viewing positions | Not included. Keep originals or separately export the video files to protected storage. | Not included. |
| Downloaded/exported files, snapshots, PDFs and unfinished transfers | Not included. Copy files independently. | Not included. |
| Password/recovery/decoy records, encryption keys, sync code and setup | Not included. Configure a new profile and new recovery key on a replacement PC. | Rejoin the existing folder using the original code; it does not recreate the old profile or unlock it. |

## Before a planned reset or disk replacement

1. While unlocked, go to **Settings > Lock and wipe > Backup** and choose **Export backup**. Use your current Sultan password and save a dated copy on separate protected storage. Do not overwrite your only verified copy.
2. New exports are limited to 50 MiB (52,428,800 bytes) of finished encrypted data. If a backup is too large, it is refused before replacing the destination. Valid older exports up to 100 MiB (104,857,600 bytes) can still be imported; larger ones cannot open in this version. No entries are silently dropped to make a file fit. Keep older copies until you have verified a replacement.
3. Verify that the backup opens on a separate fresh test profile. Check the restored contents. A restore adds supported records; duplicates, conflicts, invalid records and entries beyond list limits are not added or silently substituted. Review the result.
4. Save media and ordinary files separately. Private video exports are ordinary files, sometimes separate video and audio files; they are not protected by Sultan's encrypted vault after export. Erase Sultan and the five-failure wipe delete Sultan's private video copies. Independent copies can remain.
5. Keep the recovery key safely for the original vault, and keep the sync code if using folder sync. Check that the cloud app has copied the data. A successful local sync pass is not proof that the cloud service has finished delivery or that every PC is current.

## On a replacement PC

Install Sultan, create a fresh password and recovery key, then choose **Restore from backup**. Enter the password that belonged to the exported file, not necessarily the new profile's password. Restoration preserves existing local records when they differ; capacity and validity rules can leave some items out.

If you use sync, choose the already copied sync folder and **Join with a code** using the original code. Do not set up a new first PC over your only existing sync folder. Allow the cloud app to finish copying peer files. The last successful sync time describes the latest known complete local folder pass in this running process; after restarting, it is unknown until another pass succeeds. A pending count means items waiting because a supported local list is full, not necessarily that the disk is full. Free a slot in the relevant list to allow deferred items to come through on a later pass.

Sync transfers changes and deletions. An enrolled PC will not generally resurrect deleted records from an older peer copy; a new enrollment can retain its ordinary local entries when joining. Keep separate dated backups if you want a recovery point before a deletion. Do not expect sync to be a historical restore service.

Review privacy and site permissions, sign in again, reinstall trusted extensions, reset general settings and reimport needed videos from separately saved originals. If the original drive survived, retain its local encrypted files before attempting recovery; a recovery key alone cannot recreate ciphertext.

Return to the [README](../README.md).
