# Manage downloads

1. Press **Ctrl+J** or the downloads button at the top right. Search by file name or browse by day.
2. For a running download, use **Pause**, **Resume** or **Cancel**. Speed and time remaining appear when Sultan has enough information.
3. If an ordinary web download fails or you cancel it, choose **Try again** when available.
4. For a completed file, choose **Open** or **Show in folder**. You can also drag a completed file to the desktop.

**Remove from list** forgets an entry. **Clear finished** leaves active transfers running. Files you saved stay on disk when the list is cleared or Sultan locks.

**Ctrl+J** shows the list.

## Download confirmations

**Ask before risky downloads** is on by default under **Settings > Downloads**. Downloads of program files such as .exe, .msi, .bat and .scr, and disc images such as .iso, may show **Keep this program?** with the file and site. Choose **Cancel** if you do not trust the source. **Keep** allows the download; it does not mean the file was certified safe.

The Windows taskbar button shows download progress. If you try to close Sultan during an active transfer, **A download is still running** appears. Choose **Cancel** to keep Sultan open, or **Close Sultan** to close it and stop the transfer.

## Where files are saved

Files go straight to your Windows **Downloads** folder, without a file window. If a name is already taken, the new file gets a number, such as `report (1).pdf`; nothing is overwritten.

To use another folder, open **Settings > Downloads** and choose **Folder**. Sultan remembers it. Turn on **Ask each time** to pick a place for every file, or choose **Reset to default** for the Windows folder again. Sultan still opens the file window for unusual file names, or when the folder is missing or can't be written to.

## Virus check

When a file is finished, Microsoft Defender on your PC checks it and the list shows the result:

- **No threats found:** Defender knows nothing bad about the file. No scanner recognises everything, so still only open files you trust.
- **Microsoft Defender found a threat:** Sultan won't open the file. Choose **Delete** to remove it. If you are sure it is a false alarm, choose **Keep at my own risk**; then **Open** appears. Windows itself may still block or remove the file.
- **Not checked for viruses:** Defender could not check it, for example because another antivirus program is in charge.

Sultan does not upload your files anywhere. Defender itself may contact Microsoft, depending on your Windows settings. Turn the check off under **Settings > Downloads > Check downloads for viruses**.

## Open an image when it finishes

For an HTTPS PNG or JPEG download, select **Open when finished** on that row after selecting a save destination. Clear the checkbox to cancel opening. The choice applies once and does not carry over to retries. Sultan checks the file extension, reported type and image signature before asking the operating system to open it. Only select this option for images you trust.

[Back to the guide](../README.md)
