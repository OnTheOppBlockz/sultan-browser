# Find a setting

Open **Settings** using the sliders in the sidebar. Type a word in **Search settings**. Matches appear across all categories. Press **Enter** to move to the first matching control. Clearing the search returns to the category you selected.

To browse with the keyboard, press **Tab** from the search box. Press **Up** or **Down** to switch categories and **Home** or **End** to jump to the first or last one. Press **Tab** to move into the controls. Sultan remembers your last category. Search words are temporary.

| Category | What you can change |
| --- | --- |
| Look and feel | Interface sounds, sound volume, colours, animations, control and tile size, corners, spacing, sidebar side, tab position, strength of the light, font and wallpaper |
| Privacy and blocking | Site permissions, ad blocking, sign-ins, saved history, addresses and cards |
| Lock and wipe | Automatic lock, passwords, [recovery key, backup, sync and erase options](backup-and-recovery.md) |
| Hiding | Screen capture protection, disguise and what happens when you switch apps |
| Tabs and interface | Restored tabs, compact tabs, start page, search engines, search shortcuts and extensions |
| Shortcuts | Search keyboard commands and change the panic and boss keys |
| Language and writing | App language, translation, spelling and filling in forms |
| Video and sound | Protected streaming, headphone behaviour, volume limit, saved zoom and reader settings |
| [Downloads](downloads.md) | Destination folder, Ask each time, Ask before risky downloads and Check downloads for viruses |
| Bookmarks | The **Bookmarks bar** for your favorites under the address bar |
| About | Updates, welcome guide, browser version, streaming status and **Open-source licenses** |

## Keep Sultan up to date

Under **Settings > About**, leave **Update Sultan automatically** on to receive fixes. The installed browser checks for new releases in the background. It checks the maker's signature on an update before installing it and refuses an unsigned or invalid update. If a check or download fails, Sultan may simply try again later.

Choose **Check for updates** for a manual check. When a new version is ready, choose **Restart now** or let it install when you quit. Keep a separate encrypted backup of important data. A signed update confirms its origin and integrity, not that it is free of bugs.

## Search a site from the address bar

In **Tabs and interface > My search shortcuts**, choose **Add**. Give the site a unique name such as `docs` and enter its HTTPS search address with one `%s` in a query value, for example `https://example.org/search?q=%s`. Choose **Save**, then type `@docs maps` in the address bar to search that site for “maps”. You can save up to 20 shortcuts. Type `@@` at the start to search for a literal @ with your default provider.

## Manage extension access

Each extension has a **Permissions** button. Choose whether it may work on every site it asks for or only on sites you list, and turn off single abilities such as reading cookies. The browser engine itself gets the smaller permissions. Save, then reload open pages. Blocking rules of an ad-blocking extension keep working on all sites.

**Chrome extensions** starts off. Change it in **Tabs and interface > Extensions** and restart Sultan. Enabling extensions uses a disk-backed browsing session. Extension data can persist between sessions.

If an extension requests supported optional permissions, Sultan shows its name and the access it wants. Choose **Allow** only if you trust it. **Block** refuses the request and prevents repeated prompts from that running extension.

## Look up a shortcut

Choose **Shortcuts** and type a command, category or combination such as **Ctrl+P**. You can change the panic and boss keys. Select the current combination, then press the new keys. **Esc** cancels. **Default** restores the original combination.

Focus a tab or speed-dial tile before pressing **Ctrl+Shift+Left** or **Ctrl+Shift+Right** to move it. In a reorderable list, use **Ctrl+Shift+Up** or **Ctrl+Shift+Down**. **Ctrl+9** selects the last tab.

## Read an article

On a web article, open the Sultan menu and choose **Reader mode**. Use **A−** or **A+** to adjust the type size. Choose Georgia, Arial or Consolas, change the text width and line spacing, or choose **Light**, **Sepia**, **Dark** or **Trace**. Sultan uses local fonts and falls back to the corresponding system font if one is missing. **Esc** returns to the page.

In **Settings > Video and sound**, **Remember video, zoom and reader settings per site** applies to the reader as well. When it is on, changing the controls saves your preferences for that site. Turning it off uses the defaults on the next article. **Forget** in **Saved site settings** clears the saved choices for all sites, including video speed, volume and zoom.

## Choose the look and size of the interface

In **Look and feel > Colours**, choose **Trace** for the black and violet shell, **Trace · Light** for violet lighting on a light shell, **Dark** for dark surfaces or **Light** for light surfaces. **Same as Windows** switches between Light and Trace together with Windows. The accent changes separately in Quick setup. These options style the browser, not the sites themselves.

Use **Size of buttons and menus** to choose 90%, 100%, 110%, 125% or 150% without changing the zoom of the web page. **Size of site shortcuts on the start page** controls the tiles on Sultan's own start page. **Spacing between controls**, **Corner shape**, **Sidebar position**, **Tab position**, **Glow brightness** and **Font** are separate controls.

## Make Sultan quieter or easier to follow

**Interface sounds** starts off. Turn it on and move **Sound volume** to hear a sample. This slider changes button and tab sounds. Use **Video and sound > Volume limit** for videos.

Under **Animations**, **Full** allows the Trace lighting and other interface effects; they rest when the browser is idle. Choose **Reduced** for shorter motion and stationary living wallpapers, or **Off** to stop interface animation. The Windows animation-effects preference also applies; Reduced or Off is useful if motion distracts you. For more space between controls, set **Spacing between controls** to **Roomy**.

[Back to the guide](../README.md)
