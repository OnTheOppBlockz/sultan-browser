# Organize tab groups

1. Right-click an unpinned tab and choose **Add to new group**. Type a name, pick one of eight colours and choose **Save**.
2. Drag another tab onto the label or a tab inside the group. You can also right-click the tab and choose **Add to existing group**.
3. Click the group label to hide its tabs. Click it again to see them. Collapsing a group keeps an open page or split view running.
4. Right-click the label to change its name or colour.

To take one tab out of a group, right-click it and choose **Remove from group**, or drag it onto a tab outside any group. Taking out the last tab removes the label. The pages stay open.

## Where did my group go?

A tab group is a named collection of tabs in one workspace. A workspace is a separate set of tabs that can contain groups. Pinned tabs appear in every workspace (one with its own sign-ins has its own pinned tabs) and cannot join a group. Unpin a tab first. An automatic line under tabs opened from a link is a separate feature called a tab island.

To restore groups after unlocking, turn on **Settings > Tabs and interface > Reopen my tabs after unlocking**. Sultan periodically saves up to 500 regular web tabs. After an unexpected shutdown, the latest changes may be missing. Pinned tabs are saved separately. The selected page opens first. Background pages load when you select them. Local start pages do not count as saved web pages. Tabs displaying loading errors remain eligible for restore. The panic key skips session restore. To keep a collection for later, use Saved tabs instead.

## Save a collection by name

Open **Sultan menu > Saved tabs**, enter a name, then choose **Save** or **Save and close tabs**. This saves the regular web tabs of your current workspace, including their groups. Pinned tabs and empty start pages are left out. A set contains addresses and titles, not page copies, site sign-ins or unsaved form edits.

Select a saved set to open it beside your current tabs. The selected page loads first; the others load as you visit them. Use **Rename** to change the set's name. If the name is already in use, Sultan asks for confirmation before replacing the existing set.

You can keep up to 100 sets, each with up to 1,000 web tabs. Sets are encrypted with your password and included in encrypted backups. Folder sync on supported versions also shares their changes and deletions. Ordinary open tabs and workspace membership do not sync. See [Backup, sync and recovery](backup-and-recovery.md).

## Keyboard

After switching to a loaded page, it receives keyboard focus. Ctrl+T, Ctrl+W or Ctrl+F4, Ctrl+Tab, Ctrl+1–9, Ctrl+L or F6, reload and F11 remain browser shortcuts even if a page has focus. Other shortcuts can belong to the site first.

Use **Ctrl+Space** to search open tabs by title or address. Selecting a result in a folded group opens it. With a tab focused, use **Ctrl+Shift+Left** or **Ctrl+Shift+Right** to move it. Moving onto another group’s tab joins that group.

## Work with a crowded tab strip

Tabs stop shrinking while the start of their name is still readable. After that, the mouse wheel scrolls the strip, and a dragged tab held at either end scrolls it too. To see more names at once, choose **Settings > Look and feel > Tab position > On the side** and drag the column's edge to make it wider.

When tabs overflow, open **Search in open tabs** at the end of the strip. Use the arrow keys to select a result and press **Enter** to switch. To fit more tabs, turn on **Settings > Tabs and interface > Compact tabs**. This changes the strip without shrinking web pages.

- Right-click a tab and choose **Duplicate tab** to open its address again. A sleeping source stays asleep. Unsaved form edits are not copied.
- Use **Close tabs to the left** or **Close duplicate tabs** to clean up the current workspace. Pins and other workspaces stay open. Duplicate matching includes the query and the part after `#`.
- Use **Close group**, then **Ctrl+Shift+T** to reopen the last closed group. For an older group, press **Ctrl+Space** and search for the group or one of its pages. Locking Sultan or using Fresh start clears this list.
- To keep your current page in front, hold **Ctrl** while clicking a favorite or history entry, or use the middle mouse button. Both gestures also work on matching links in the command palette.

## Check a background tab

Hover over the tab or focus it and press **Down**. Press **Esc** to dismiss the card. The memory reading comes from the tab’s renderer process. Tabs sharing a process can show the same number. If no reading is available, the card omits it.

Choose **Sleep** to unload a background page. Reopening it reloads the address, so save any work first. Playing media and split views are protected from this action. Previewing a sleeping tab leaves it asleep.

## Several tabs at once

- **Ctrl+click** adds a tab to the one you are on, or takes it away again. **Shift+click** takes every tab in between. With the keyboard, move to a tab and press **Shift** with the arrow keys.
- Right-click one of the selected tabs to reload, mute, pin, group, save, move to another workspace, put to sleep or close all of them.
- Drag one of them and the others come along, in the same order.
- A normal click or **Esc** ends the selection. Closed tabs come back with **Ctrl+Shift+T**.

## Memory of tabs you left

Soon after you leave a tab, it gives back memory it only keeps in case, such as pictures of pages you opened there before. The tab does not go to sleep: nothing reloads, and it is there at once when you return. A tab that plays something is left alone.

[Back to the guide](../README.md)
