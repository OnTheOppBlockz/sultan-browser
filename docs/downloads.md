# Manage downloads

Press **Ctrl+J** or select **Downloads** at the top right. Search by file name or browse by day. The list covers this unlocked session. Locking Sultan clears the finished ones from the list and leaves saved files on disk. A download that is still running goes on while Sultan is locked and is in the list again when you unlock; the decoy browser never shows it. Closing Sultan or confirming **Erase everything** in **Erase Sultan** ends it.

## Where files go

Sultan saves ordinary downloads directly to your Windows **Downloads** folder by default. If a name is taken, automatic saving tries a numbered name such as `report (1).pdf`. An unusual file name or an unavailable folder can bring up the save dialog instead.

Under **Settings > Downloads**, choose **Folder…** to change the destination or **Reset to default** to use the Windows folder again. **Ask each time** is a separate choice. Clear it to go back to automatic saving.

## Before and after a download

**Ask before risky downloads** is on by default. For programs, scripts and disc images such as `.exe`, `.bat` and `.iso`, Sultan may ask **Keep this program?** before saving. Choose **Cancel** if you do not trust the source. **Keep** lets the download proceed.

**Check downloads for viruses** is also on by default. After a download finishes, Sultan asks Microsoft Defender on this PC to check the file if Defender is available. The file may already be on disk while the check runs. Sultan does not upload the file for this check.

| What the list shows | What it means |
| --- | --- |
| **Checking for viruses…** | Wait for the result. Sultan disables opening and dragging the file while it checks. |
| **No threats found** | Defender reported no threat. Only open files you trust. |
| **Microsoft Defender found a threat** | Do not open the file. Sultan blocks opening and dragging it and offers **Delete**. **Keep at my own risk** permits opening the file despite the warning; it does not remove or fix a threat. Leave it unopened. |
| **Not checked for viruses** | Defender was unavailable or the check did not produce a verdict. |

If checks are off, there may be **no status**. Neither an absent verdict nor **No threats found** proves that a file is safe. **Show in folder** can still reveal the file; leave suspicious files unopened.

## Manage transfers

- Use **Pause**, **Resume** or **Cancel** when available. Sultan shows speed and estimated time when it has enough information. Windows also shows progress on the taskbar.
- **Try again** starts a new transfer for a supported failed or cancelled web download. Private videos, custom streams and blob links cannot be retried this way.
- Use **Open** or drag the completed file by its name when those actions are available.
- **Remove from list** forgets one entry. **Clear finished** removes finished entries in the current results. Clear the search first to include all finished entries. These actions leave the files on disk and active transfers running.
- If **A download is still running** appears when closing Sultan, choose **Cancel** to stay open or **Close Sultan** to stop the transfer and close.

## Open an image when it finishes

For an eligible HTTPS PNG or JPEG with a known save path, select **Open when finished** on the active row. Clear the checkbox to cancel. This choice applies once and does not carry over to retries. Sultan checks the name, reported type and image signature. A reported threat stops automatic opening, but an unavailable scan does not. Use this option only for images you trust.

[Back to the guide](../README.md)
