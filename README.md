# Sultan

Sultan is a desktop web browser for Windows, based on Chromium through Electron. It is for people who manage many tabs and want more control over what browsing data stays on their PC.

**[Download the newest version for Windows](https://github.com/OnTheOppBlockz/sultan-browser/releases/latest)**. Installed copies check for updates by default.

## What you can do

- Lock the browser with a password and keep favorites, retained history and saved logins in an encrypted local vault.
- Filter ads and trackers, use HTTPS-first browsing and manage site permissions. Sultan has no built-in usage analytics; sites, search and DNS services still receive requests.
- Organize many tabs with groups, workspaces, split screen and tab search. Customize the sidebar, toolbar, wallpaper and interface; choose from 55 languages.
- Use reader mode, page snapshots, translation and encrypted backups. See [what backups and sync actually restore](docs/backup-and-recovery.md).

## Before you install

- The packaged browser is Windows-only. Chromium security fixes arrive through new Sultan releases, so they can reach you later than in Chrome.
- Video and protected streaming depend on the service and its player; compatibility is not guaranteed. Filtering can also break some pages.

![Sultan's start page with a clock, a search field and speed dials](docs/images/start-page.png)

This picture shows an earlier layout. Now open [Downloads](docs/downloads.md) at the top right or press Ctrl+J.

## Guides

| I want to… | Start here |
| --- | --- |
| [Save favorites or import bookmarks](docs/bookmarks.md) | Press **Ctrl+D** or open **Favorites** |
| [Group tabs and restore them later](docs/tabs.md) | Right-click an unpinned tab |
| [Find a setting, change sounds or reduce motion](docs/settings.md) | Open **Settings** and type in the search box |
| [Check a site, change permissions or zoom](docs/site-info.md) | Select the icon to the left of the address |
| [Find a visit or remove matching results](docs/history.md) | **Ctrl+H** |
| [Check progress or retry a download](docs/downloads.md) | **Downloads** at the top right or **Ctrl+J** |
| [Show, hide and reorder buttons](docs/toolbar.md) | Right-click the toolbar |
| [Capture and mark up a page](docs/snapshot.md) | **Ctrl+Shift+S** |
| [Run a command or switch tabs](docs/toolbar.md#command-palette) | **Ctrl+K** from the browser toolbar, or use the Sultan menu |
| Mute one tab | Click the speaker on the tab playing audio |
| Find a whole word on the current page | Press **Ctrl+F** and turn on **Whole words** |

## What’s new

**Version 3.4.1** in short. The [Releases page](https://github.com/OnTheOppBlockz/sultan-browser/releases) has the full list.

- **3.4.1** lets you choose the sites and permissions of each extension, stops more ads that keep changing their address and over 2,000 more fake download sites, and takes more tracking tags off links.
- **3.4.0** lets the violet light follow your pointer on the start page and in lists, offers a start without extensions and tabs after trouble, finds more with Ctrl+K, shows when you last made a backup, and asks fewer repeated questions.
- **3.3.1** reports when an earlier vault copy was opened, handles unreadable password and settings files more carefully, checks backups, reports logins left out of imports, and improves download status and update reliability.
- **3.3.0** lets a workspace have its own sign-ins, so you can use two accounts on the same site at once.
- **3.2.0** adds the Trace look in white, closes a gap in the fingerprint protection, stops embedded players when headphones are unplugged, copies saved passwords without showing them, and prints whole articles from the reader.
- **3.1.9** takes you to videos on other sites with one click, gives pages back their scrolling after a hidden cookie window, clears just the last hour of your history, and tells you when something could not be saved.
- **3.1.8** lets download buttons that fetch their file from another address work, keeps the decoy browser neutral on every error page, and makes updates and the lock screen safer.
- **3.1.7** stops far more pop-ups and ads, lets you open a stopped page with one click, checks every backup after writing it, and explains errors in plain words.
- **3.1.6** only installs updates signed by its maker, adds a strict mode for websites, ignores accidental "Allow" clicks, marks reused and short passwords, and polishes all three looks.
- **3.1.5** keeps saved web pages away from the other files on your PC, makes backups you can rely on, renames saved tabs, understands everyday words in the settings search, and lets panels and menus fade out softly.
- **3.1.4** saves your open tabs under a name, fills in logins on many more kinds of sign-in pages, keeps downloads going while Sultan is locked, and closes several security gaps.
- **3.1.3** keeps you signed in on sites that use Firebase, finds your logins on more sites and for each of your accounts, and keeps paused blocking to the site you paused it for.
- **3.1.2** fills in your saved login on pages that never stand still, and checks every internal channel for who is asking.
- **3.1.1** always locks, even when the disk is full, keeps websites away from your home network, protects pop-up windows like tabs, opens faster after your password, and imports passwords from more programs.
- **3.1.0** makes ad blocking work on sites that hide their address and inside video players, only fills in passwords when you use the form, keeps the key file twice, and lets you select several tabs at once.
- **2.8.5** moves Downloads to the top right, saves files to Downloads by default and adds checks with Microsoft Defender when available. Extensions ask before gaining supported optional permissions.
- **2.8.4:** safer address bar, saved logins and extensions, and much less work in the background with many tabs.
- **2.8.3:** every tab keeps its name however many are open, and a dragged tab scrolls the strip.
- **2.8.2:** tabs on the side, strength of the light, a font for Sultan's menus, colours that follow Windows, and fuller backups. Pop-out video and saving videos from pages are gone.
- **2.8.1:** snapshots that work like the Snipping Tool, your own filter lists and rules in backups and sync, and less memory use.
- **2.8.0:** the sword animation at startup, light that follows your mouse, much stronger ad blocking with lists for your languages, and your own lists and rules.

**Version 2.7** adds the black and violet Trace look and opens links behind the page you're reading, in the order you clicked them.

**Version 2.6** adds Chrome extensions (off by default), sync between your PCs, protection against scam sites and adult ads, and stricter pop-up blocking.

**Version 2.5** adds tab groups, folders for favorites, searchable history and downloads, a command palette, page snapshots, QR codes, a customisable toolbar, a light theme and new Settings categories.

**Version 2.4** added 55 interface languages, site permissions, fingerprint protection, HTTPS-first browsing, a PDF viewer, printing, spell check, page translation, reader mode, and saved addresses and cards.

---

## 1. Install Sultan

1. Go to the **[Releases page](https://github.com/OnTheOppBlockz/sultan-browser/releases/latest)**.
2. Under **Assets**, click **Sultan-Setup-x.y.z.exe** to download it (x.y.z is the newest version number).
3. Open the downloaded file.
4. If Windows displays an unexpected publisher warning, stop and check the download source before continuing.
5. Click through the installer. You can keep all the defaults.
6. Start Sultan from the **desktop icon** or the **Start menu**.

## 2. First start

1. **Create your password.** Use at least 10 characters. You'll need it each time you open Sultan.
2. **Create a recovery key.** Open **Settings > Lock and wipe** > Recovery key > Create recovery key. Store the key somewhere safe away from this PC. You'll need it to reset a forgotten password.
3. Optional: set a **decoy password** in Settings. Typing it on the lock screen opens a plain, harmless-looking browser instead of the real one.
4. To bring bookmarks from another browser into your favorites, open **Favorites** in the sidebar. Choose a browser or an exported file under **Import bookmarks**.

On the first start a short **welcome guide** shows the panic key, boss key, privacy protection and recovery key. You can open it again any time from **Settings > About > Help**.

## 3. Updates (automatic)

You don't need to do anything.

- With automatic updates on, the installed app first checks about 15 seconds after startup, then every four hours. It downloads available updates in the background.
- Chromium fixes reach you through new Sultan releases. A daily check for new engine builds and Windows smoke tests are part of the release process. The timing depends on when a compatible build passes testing and a release is published.
- When you see Sultan x.y.z is ready, choose **Restart now** or let the update install the next time you quit.
- Since 3.1.6, the installed app refuses updates that don't carry the maker's signature.
- Updates normally keep your profile. Keep a separate encrypted backup of important data.
- Find **Update Sultan automatically** under **Settings > About**. If you turn it off, use **Check for updates** there so you get security fixes.
- Compare the version in **Settings > About** with the [latest release](https://github.com/OnTheOppBlockz/sultan-browser/releases/latest).

## Tabs, sidebar and video tools

- **Sidebar setup:** the **…** button in the sidebar chooses which buttons show there.
- **Saved tabs**: Sultan menu (the logo) > *Saved tabs* keeps the open tabs of this workspace under a name, and closes them if you like. One click opens them again beside your other tabs; each page loads when you go to it. Pinned and empty tabs are left out. Encrypted with your password, included in backups and synced between PCs running versions that support saved-tab sync. This does not sync your ordinary open tabs.
- **Workspaces**: in the sidebar's **…** menu, add a workspace (e.g. *Work*). Use the workspace buttons at the top of the sidebar to switch between their tabs. Removing a workspace moves its tabs to *Main*; if the sign-ins differ, the pages reopen. Save unfinished work first.
- **Two accounts on one site**: turn on *Own sign-ins* under a workspace in that menu. Its cookies, site data and pinned tabs are separate from Main; ordinary workspaces share Main's sign-ins and pins. Favorites, saved logins, history and settings are shared. Sidebar sites use Main's sign-ins; extensions do not run in workspaces with their own sign-ins. Ad blocking, permission and download checks apply there too. Pages reopen when moved between different sign-in spaces. If *Stay signed in to sites* is on, eligible sign-ins can return after unlocking, but sites may expire them. Turning off *Own sign-ins* or removing such a workspace asks for confirmation, forgets its sign-ins and uses Main's account instead. See [Workspaces and tabs](docs/tabs.md#workspaces-and-sign-ins).
- Click the **Sultan logo** in the sidebar for new tab, history, Control, settings, lock and close. On a page with a video it also has the video tools (theater).
- Sultan applies blocking rules inside embedded players on supported pages.
- Video tools can also work in embedded players and web components. Their availability depends on the site and player.
- **Mini player** lets you cycle through available media sources and pause or resume the selected one. Select the title to return to its source.
- **Page shaders**: Quick setup > *Page shader* lays a look over web pages: Night (warmer, dimmer), Mono, Vivid or Retro. Sultan's own pages stay as they are.
- **Your own wallpaper:** Quick setup > *Your picture…* puts a picture from your PC behind the start page (kept encrypted with your password).
- **Sites in the sidebar**: in the **…** menu, type an address (e.g. discord.com/app or web.telegram.org) or click *Add this page*. The site gets its own sidebar button and opens in a panel beside the page; it keeps running while you browse, until you lock. Right-click its button to remove it; drag the edge nearest the page to resize it. One-click picks for Discord, Telegram, WhatsApp, Spotify, Twitch and Instagram are in the same menu. Unread messages show as a number on the site's button, and the pin in the panel's header keeps it beside the page instead of over it. The list is kept encrypted with your password.
- **Pinned tabs** stay at the start of the tab strip, whether it runs across the top or down the side. Right-click a tab and choose Pin tab. It shrinks to its icon and survives Close other tabs. Sultan saves pinned web tabs separately from ordinary session restore in your real profile.
- **Several tabs at once:** **Ctrl+click** or **Shift+click** tabs, then right-click one of them to close, group, pin, mute or move them together, or drag them. See [Tabs](docs/tabs.md).
- **Link to selected text:** select text on a page, right-click it and choose *Copy link to selected text*. The link opens the page at that place.
- **Split screen:** drag a tab down onto the right half of the page, or right-click a tab > *Split screen with this tab*: it shows beside the tab you're on. Click a side to use it (the address bar follows), drag the divider to resize, double-click the divider or right-click a tab > *Exit split screen* to go back.
- **Link tabs open next to their page, as tab islands:** a link that opens a new tab opens it behind the page you're reading, right after that page's tab and in the order you clicked. A coloured line under them shows which tabs belong together. Right-click one > *Fold tab island into one tab* tidies them away; the *+N* badge unfolds them again.
- **Search in open tabs:** Ctrl+Space or the magnifier next to the + opens a search box over your open tabs: type part of a title or address, arrow keys, Enter.
- **Tab previews:** hover a tab to see a small picture of its page (how it looked when you last had it in front), its title and site. Pictures stay in memory only. Switch: Quick setup > *Tab previews when you hover*.
- **Tab sleep**: on by default. Tabs you haven't looked at for 30 minutes give back their memory and come back where you left them. Sound, calls, downloads, pinned tabs, half-written text and the ten tabs you used last stay awake. Change the time or switch it off in Sultan Control.
- **CPU limiter**: in Sultan Control, off by default. When you enable it and Sultan keeps using more of the processor than you allow, the busiest tab in the background goes to sleep (never the one you're watching or one playing sound). Next to it are the RAM and network limiters. Automatic tab sleep also starts off.
- **Cleaner**: at the bottom of Sultan Control, tick what to clear (cache, cookies and sign-ins, site storage, history, recently closed tabs) and click *Clean*. Favorites, saved logins and private videos are never touched.
- **Hot tabs:** Sultan Control (gauge icon) lists every tab with its CPU and memory, hungriest first, highlighted when it's hot, with *Sleep* and *Close*.
- **Translucent panels:** side panels let the page show through, softly blurred.
- Open **Quick setup** and choose the swatch with a rainbow border to pick any accent colour.
- **Dark pages:** Quick setup (palette icon) > *Dark pages* asks websites for their dark design.
- The **Sultan start page** has a search field, tiles for your favorites and a **+ Add a site** tile. A clock can be switched on in Quick setup.
- **Speed-dial pictures:** once you've had a favorite's site in front for a moment, its start-page tile shows a picture of the site instead of a letter. The pictures are kept with your favorites in the encrypted vault (never in the decoy browser). Settings > *Pictures of the sites on speed dials* turns this off and deletes them.
- **Tab icons:** every tab shows an icon: the site's own, a letter badge if the site has none, or the Sultan mark on Sultan's own pages.
- **Mouse side buttons:** the back/forward buttons on the side of your mouse go back and forward.

## Netflix, Disney+, Prime Video and other protected streaming

Sultan uses the castLabs build of Electron. With protected streaming enabled, it tries to set up Google's Widevine module. Check its status in **Settings > About**. You can turn protected streaming off in **Settings > Video and sound**.

Some services also check the build's production signature (VMP). Even with Widevine ready, playback depends on the service, account and build.

### For the repository owner · Widevine signing
1. Install Python 3 on your PC (python.org, tick *Add python.exe to PATH*).
2. In a command prompt: `python -m pip install castlabs-evs`
3. Then: `python -m castlabs_evs.account signup` and answer the questions (e-mail, name, an account name and a password). Type the code castLabs e-mails you.
4. On GitHub, open the repository > *Settings* > *Secrets and variables* > *Actions* > *New repository secret*, and add two secrets: `EVS_ACCOUNT_NAME` (your account name) and `EVS_PASSWD` (your password).
5. Check the Windows build log for the signing result. The signing step needs both credentials. A completed build alone does not confirm that signing took place.

## 4. The keys worth remembering

| Key | What it does |
|---|---|
| **Ctrl+Shift+X** | **Panic key:** hides and locks Sultan and skips ordinary tab restore |
| **Ctrl+Shift+B** | **Boss key:** swaps to a harmless-looking document and mutes sound. Press again to come back |
| Ctrl+T / Ctrl+W or Ctrl+F4 | New tab / close tab |
| Ctrl+D | Add the page to favorites |
| Ctrl+Shift+T | Reopen the last closed tab or group in this session |
| Ctrl+− / Ctrl++ / Ctrl+0 | Zoom out, zoom in or reset |
| Ctrl+F | Find in the current page |
| Ctrl+K | Open the command palette if the focused web page does not use this key |
| Ctrl+H / Ctrl+J | History / Downloads |
| Ctrl+Shift+S | Select part of a web page to copy as an image |
| Ctrl+Space | Search in your open tabs (or the magnifier in the tab bar) |
| Alt+W | Save the page to Watch later |
| Alt+T | Theater mode (Esc leaves it) |
| Alt+J / Alt+L | Video back / forward 10 seconds |
| Ctrl+Shift+R / Ctrl+F5 | Reload the current page without using the cache |
| F3 or Ctrl+G / Shift+F3 or Ctrl+Shift+G | Next / previous match on the page |
| F6 | Address bar |
| Ctrl+S | Save the page if the focused web page does not use this key |
| Ctrl+U / F12 | Page source / developer tools |
| Alt+Home | Start page |
| F11 | Full screen; move the mouse to the top or sidebar edge to reveal the bars |
| Alt+O | Open the pop-up or redirect Sultan just blocked (if you wanted it) |

Change the panic and boss keys in **Settings > Shortcuts**. Test them with another application in front. Windows may already have assigned a shortcut elsewhere. A focused page can handle **Ctrl+K** or **Ctrl+S** first. Use the Sultan menu to open the command palette if the page uses **Ctrl+K**.

## 5. If something goes wrong

- **A site won't play a video or log in:** if you trust the site, click the **shield** and choose **Try this site without blocking**. Sultan reloads the page. Choose **Turn blocking back on here** in the same menu afterwards.
- **"Sign in with Google" says the browser isn't secure** ("Couldn't sign you in"): close the sign-in window and try once more. If it keeps happening, open **Settings > Privacy and blocking > Google sign-in shows Sultan as**, switch it (Google Chrome / Firefox), and try again. As a last resort, sign in to that site with email and password.
- **A pop-up you wanted was blocked:** press **Alt+O**.
- **An empty gap where an ad was:** most are folded away automatically. If one stays, it does no harm; send a screenshot of the site so it can be added.
- **Theater mode doesn't fit a player well:** press **Esc** and use the player's own fullscreen button instead.
- **The update bar never appears:** check that **Settings > About > Update Sultan automatically** is on, and that you installed Sultan from the Releases page (a copy started with `npm start` doesn't update itself).
- **Protected video won't play** — check the Widevine status under **Settings > About**. If setup failed, check your connection and restart Sultan. A service may still decline playback.
- **Forgot your password?** Select the recovery option on the lock screen, enter the recovery key you created earlier and choose a new password. The key resets the password of your surviving original vault; it cannot recreate erased or lost files or open a separate backup. Without the key or the original password, Sultan cannot restore access to your vault.
- If **sound is missing**, check the speaker on the tab. For videos, check **Volume limit**. For browser controls, check **Settings > Look and feel > Interface sounds** and **Sound volume**.
- **A site has no secure connection** — Sultan couldn't establish HTTPS for this visit. Check the address and try again later. Avoid entering passwords or payment details on HTTP pages.
- **A site can't use your camera or microphone:** you may have clicked Block. Reset it in **Settings > Privacy and blocking > Site permissions**.
- **A site looks wrong or a captcha keeps failing:** filtering can affect some sites. If you trust the site, try **Try this site without blocking** in the shield menu and restore blocking afterwards. The separate **Block fingerprinting** setting is under **Settings > Privacy and blocking** and affects browsing more broadly.
- **Signed out after locking?** Check **Settings > Privacy and blocking** > **Stay signed in to sites**. Sultan keeps cookies, simple site storage and Firebase sign-ins; a few sites, such as WhatsApp Web, tie you to a database that can't be kept. Sites can expire a session or require a new sign-in. Fresh start clears site data.
- **Your saved favorites and logins couldn't be opened** — Sultan tries a previous copy when available. Keep your existing files and encrypted backups while you investigate the problem.
- **This page isn't responding** — choose Wait to give it more time or Reload page to try again. Reloading can lose unsaved changes.

## 6. Uninstalling

Windows Settings > Apps > Sultan > Uninstall.

Uninstalling normally leaves the profile in `%APPDATA%\Sultan`. It includes encrypted vault data and separate files such as preferences. To remove local browser data, use **Erase Sultan** before uninstalling. Check for any remaining profile files afterwards. Files you downloaded, exported or copied to another folder, including backups and sync copies, can remain there.

---

## Look and feel

Open **Settings** with the sliders in the sidebar. Click **Look and feel** under the search box, or type the name of a setting. Changes are saved automatically.

Sultan's own look is called **Trace**: everything is black, and a thin violet line lights up corners and edges. A light runs round the address bar while a page loads, and the glow behind the sidebar and the top bar follows your mouse. It rests when nothing happens, and **Animations** switches the movement off. Under **Settings > Look and feel > Colours**, select **Trace**, **Trace · Light**, **Dark** or **Light**. Dark and Light change the browser interface rather than forcing every website into that colour scheme; Quick setup changes the accent colour.

| Setting | What it changes |
| --- | --- |
| **Startup animation** | **On** by default. Two of the logo's swords clash, with sparks and sound, when Sultan starts. Any key or click ends it, and you can type your password straight away. It uses **Sound volume** (0% is silent) and stays away after locking, with **Animations** on Reduced or Off, and while Sultan shows as “Documents”. |
| **Interface sounds** | **Off** by default. Enable quiet cues for tabs, controls, completed downloads, loading errors, blocked pop-ups and manual locking from the button or menu. |
| **Sound volume** | **35%** by default. Choose 0–100% independently of the video volume limit. Invalid updates leave the previous level in place. |
| **Animations** | **Full** by default. **Reduced** keeps short fades and stills the living wallpapers. **Off** removes motion. The system’s reduced-motion preference takes priority even in Full. |
| **Size of buttons and menus** | Choose 90%, 100%, 110%, 125% or 150% for the browser controls, not the zoom of the web page. |
| **Size of site shortcuts on the start page** | Choose **Default**, **Compact**, **Normal** or **Roomy** for your start-page tiles. |
| **Corner shape** | **Sharp** by default. **Soft** and **Round** smooth the corners of tabs, controls and cards. |
| **Spacing between controls** | **Normal** by default. **Compact** fits more controls and **Roomy** gives you larger targets. The optional **Bookmarks bar** for your favorites follows this choice. |
| **Sidebar position** | **Left** by default. Choose **Right** to move the menu, drawers and pinned sites to the opposite edge. |
| **Tab position** | **At the top** by default. **On the side** puts the tabs in a column beside the page, so titles stay readable with many tabs open. Drag the column's edge to make it wider. With **Compact tabs** it becomes a slim column of icons. |
| **Colours** | **Trace**, **Trace · Light** (the same violet light on white), **Dark** or **Light**. **Same as Windows** switches between Light and Trace together with Windows. |
| **Glow brightness** | How bright the moving light in the Trace look is, from 100% down to off. |
| **Font** | The font of Sultan's own menus and panels, from nine Windows fonts. Web pages keep theirs. |
| **Start page wallpaper** | **Neon grid** by default on the Sultan page. Choose a design or a personal picture in **Quick setup**. The picture stays in your encrypted vault. |

Sultan generates interface cues locally. The browser suppresses them when it loses focus, is covered, is in boss mode or is using the decoy profile. A manual lock can play one short cue. Panic and automatic locks skip it. The startup animation has its own sound.

### Set up your start page

1. Open **Quick setup** with the palette button in the toolbar.
2. Set **New tabs open** to **Sultan page**. Your search engine’s home page uses its own background.
3. Pick **Orbit** for concentric arcs, **Weave** for a crossed pattern or **Dunes** for layered curves. These three designs stay still and follow your accent colour. **Neon grid**, **Particles**, **Aurora**, **Data rain**, **Plain** and **Your picture…** are also available.
4. Open a new tab. Type in the search box and change the clock or accent in Quick setup. Open Sultan pages update in place and keep your search. External pages receive no preview. Open a new Sultan page to load a personal picture.
5. The first 12 favorite links become speed dials. Drag a tile or focus it and press **Ctrl+Shift+Left/Right** to move it. **Add a site** adds a favorite. Watch later and recently closed tabs or groups appear when available. The recently closed list lasts only for this unlocked session.

### Use the keyboard

- Press **Tab** or **Shift+Tab** to move between controls. **Enter** or **Space** activates a focused button. **Esc** closes a menu, drawer or dialog.
- Press **Ctrl+J** to open **Downloads** or **Ctrl+H** to open **History**. Both open with the search box focused.
- Focus the sidebar logo and press **Enter**. Use **Up** and **Down** to browse the menu.
- Focus a tab and use **Left** or **Right** to move focus, then **Enter** to switch. **Ctrl+Shift+Left/Right** reorders tabs. **Ctrl+Shift+Up/Down** reorders favorites and Watch later items when the list is unfiltered.
- Focus the divider nearest the page to resize a pinned site. With the sidebar on the **Right**, **Left** widens the panel by 20 pixels and **Right** narrows it by 20, within the available space. The directions reverse on the left. Drag the same edge with the mouse.
- Use **Left** and **Right** on the split-screen divider. **Enter** returns to one page.
- Press **Ctrl+Space** to search across workspaces. Use **Up**, **Down** and **Enter** to choose a result. The tab strip’s chevron lists the current workspace in strip order, including folded tabs.
- In a confirmation dialog, use **Tab** and **Shift+Tab** to cycle between actions. **Esc** cancels and returns focus to the control that opened it when that control still exists.

## Features

- Press **Ctrl+Shift+S** on a web page and drag to copy an area. Select the thumbnail to draw on the image or save it. If copying fails, retry Copy or choose **Save** in the editor. See [Capture a page](docs/snapshot.md) for keyboard controls and full-page limits.
- Open the command palette with **Ctrl+K** (if the page does not use it) or the Sultan menu. Search commands, settings, tabs, web favorites and the 100 most recent visits. Toggles keep focus in the search box. Selecting a tab closes the palette and focuses its tab button.
- Click a tab’s speaker to mute it without pausing playback. Right-click a tab to mute its exact hostname across tabs and later visits until Fresh start or lock. Sibling hosts keep their own sound settings.

**Privacy protection**
- **Block fingerprinting** under **Settings > Privacy and blocking** limits information sites can collect from graphics, audio and device details. Sites may still recognize you.
- **HTTPS-first browsing** tries to upgrade public HTTP pages. If the secure connection fails, you can go back or choose to continue over HTTP.
- **Site permissions** let you allow or block camera, microphone, location, notifications, clipboard reading and MIDI on eligible HTTPS or local pages. Review saved choices under **Settings > Privacy and blocking > Site permissions**.
- The **Scam sites and adult ads** setting uses local matches from [HaGeZi's DNS Blocklists](https://github.com/hagezi/dns-blocklists) (GPL-3.0). Sultan can warn about listed scam and malware sites and stop unwanted redirects to adult sites. These checks can miss new or unlisted sites.
- **Chrome extensions** are off by default. Change **Settings > Tabs and interface > Extensions** and restart Sultan. Install only trusted `.zip` or `.crx` files. If an extension asks for supported optional access, review the request and choose **Allow** or **Block**. Some features, including extension side panels, are unsupported. See [Manage extension access](docs/settings.md#manage-extension-access) for storage and permission details.
- Sync favorites, saved logins, Watch later, named collections from **Saved tabs** and your own filter lists and rules through a folder managed by your cloud app. Choose the folder in **Settings > Lock and wipe**. Sultan encrypts the sync files locally. Your cloud provider handles transfer and retention. Keep the original sync code safely outside that folder. Changes and deletions follow between enrolled PCs; sync is not a dated backup. The status shows the last known successful local folder pass and entries waiting for room in a full list, not confirmation that the cloud provider has delivered every file.
- Address lookups (DNS) use Cloudflare over HTTPS by default. Choose Quad9 or Windows under **Settings > Privacy and blocking** to change the provider or use the system settings.
- Sultan removes recognised tracking parameters such as `fbclid`, `gclid` and `msclkid` from eligible links. Sites can still use other ways to recognise a visit.
- For WebRTC calls, Sultan limits which network interfaces the browser uses and restricts direct UDP when it detects a proxy. A call may still reveal your public IP address.
- Ad and tracker blocking with the EasyList, EasyPrivacy and uBlock lists, disguised (CNAME) trackers unmasked, third-party cookies blocked.

**Lock and privacy**
- New passwords require at least 10 characters. Sultan uses a salted password verifier and encrypts the vault separately.
- **Panic key (Ctrl+Shift+X)** hides and locks Sultan and skips ordinary session restore. The **Lock now** button and **Lock Sultan** menu item perform an ordinary lock instead. Saved favorites, retained history, pinned tabs and files on disk can remain.
- Choose 5, 10, 20 or 60 minutes of inactivity, or disable idle lock. The default is 10 minutes. A warning appears about 15 seconds before locking. Full screen and audible pages delay idle lock.
- When enabled, Sultan locks when Windows locks or the PC enters sleep. Closing a laptop lid depends on the Windows power settings.
- **Stay signed in to sites** is on by default. Sultan can restore eligible cookies and some HTTPS site storage from the encrypted vault when you unlock. It cannot keep every site sign-in active; this is separate from your saved logins. Turn it off to clear remembered sign-ins on lock, or choose **Forget me on this site** in the shield menu to exclude that site from remembered sign-ins across workspaces.
- **Fresh start** (Ctrl+Shift+Delete): closes every tab and clears cookies, cache and history right away, without locking. Favorites, saved logins and Watch later stay.
- Decoy password: set one in Settings > Lock and wipe. Entering it on the lock screen opens a plain browser with none of your favorites or settings.
- Sultan encrypts favorites with AES-256-GCM using a key derived from your password. The first 12 saved links appear as speed dials on the Sultan start page. Links inside folders count too. Folders themselves take up no slots.
- Open **Favorites** and choose **New folder**, enter a name, choose a parent folder and save. Open a folder and choose **Add this page** to save the current page there. Use the pencil to change a name, web address or parent folder. Deleting a folder moves its contents up one level.
- Search looks through names and web addresses across all folders. Clear the search to reorder items in the current folder by dragging or with **Ctrl+Shift+Up/Down**.
- **Settings > Bookmarks > Bookmarks bar** shows top-level links and folders under the address bar. It starts off and follows the selected UI density.
- **Import bookmarks** accepts a Chrome or Edge `Bookmarks` file or a bookmarks HTML export up to 64 MiB. You can also choose a detected browser. **Browser (O)** means Opera and **Browser (OG)** means Opera GX.
- New links go under **Imported**. Sultan skips duplicate addresses and keeps your existing titles and order. If you delete the automatic **Imported** folder, future imports go to the top level and keep their own subfolders. Sultan remembers this choice across restarts while you have favorites or folders saved.
- **Export bookmarks** saves a standard **unencrypted HTML file** with folder names, titles and addresses. Use **Encrypted backup** for a protected copy.
- Change your password in Settings at any time.
- The lock screen has a show-password eye, warns you when Caps Lock is on, and rates a new password's strength while you create it.
- **Erase Sultan** under **Settings > Lock and wipe** asks for your password and confirmation before resetting local data. Make and verify a separate backup, and preserve originals or export needed private videos separately before erasing. Check external backups, sync folders, exported files and downloads separately; ordinary files saved outside its profile can remain.
- **Encrypted backup** under **Settings > Lock and wipe** > Backup saves favorites, saved logins, Watch later, named collections from **Saved tabs**, remembered per-site settings, your own filter lists and rules, saved addresses and cards, workspace names and their Own sign-ins setting, pinned tab addresses and sidebar sites in a `.sultanbackup` file. Workspace-specific pin placement and remembered sign-ins are not restored by backup. Store it separately. The backup excludes history, ordinary open tabs and workspace membership, cookies and live sign-ins, general settings, extensions and their data, downloads and private videos.
  Restoring requires the password used when the backup was made, even if you have changed it. New exports are limited to 50 MiB of finished encrypted data; restore accepts valid legacy backups up to 100 MiB. Oversized exports are refused before replacing an older backup. Restoration merges supported entries, preserving differing local records and respecting list limits. Stay unlocked until it finishes. See [Backup, sync and recovery](docs/backup-and-recovery.md) for what each method can restore and what you must save separately.
- With pause on unplug enabled, Sultan pauses videos when Windows reports a headphone disconnect, in every tab and also in players embedded in a page. See **Honest limits** for devices that share an audio output.
- **Clear the clipboard when locking** tries to clear the current clipboard if Sultan detects a change while in front. Check clipboard history separately.
- Optional: lock when the window is minimised (off by default, switch in Settings).
- Recovery key is under **Settings > Lock and wipe**. Store the key safely when it appears, then select **I’ve saved it**. Creating a new one replaces the previous key. Use Forgot password? on the lock screen to set a new password for the original vault with it. The recovery key does not open exported backups and cannot recover erased files. Keep the password from the time of each backup safely, and make a fresh backup after a password change.
- **Know if someone tried to get in:** if wrong passwords were typed on the lock screen while you were away, Sultan tells you after you unlock: how many, and when the last one was. (A typo you make yourself right before unlocking isn't reported.)
- **Erase everything after 5 wrong passwords** starts on. Five consecutive failed password or recovery key checks trigger a local reset. An incomplete recovery key is rejected before that check. The count survives restarts. Store your recovery key and an encrypted backup separately.
- Sultan writes replacement data before swapping files. Keep an encrypted backup in case of disk failure or interrupted updates.
- Screen capture protection can hide the Sultan window from supported Windows capture tools. Check it with the tools you use.
- The browser denies direct device permission requests such as USB access. Site permissions for the camera and microphone are managed separately.
- Browsing uses an in-memory session by default. Enabling extensions switches to a disk-backed session. Sultan clears website data on lock and at startup in that mode. Extensions can retain their own data. Saved items and downloads can also outlast a session.
- While a tab plays media, Sultan tries to register the keyboard's playback controls for the most recently playing tab. Other apps may already have them. Try **Alt+K** on a supported player.
- Sultan uses Chrome-compatible identification on many sites. Sites can still recognise differences and may decline a sign-in.
- Only one Sultan can run at a time.

**Saved logins**
- After a sign-in, Sultan can offer to save your login. Choose **Save** or **Not now**.
- Sultan looks for signs that the login succeeded, including the password field disappearing. A site may skip the prompt or trigger one too early. Check the account before saving.
- Sultan encrypts saved logins in the vault and leaves them out of the decoy browser.
- Open the key icon in the sidebar to search, show, add or delete logins. Turn the feature off in Settings.
- **Import your logins** from Chrome, Edge or Brave: export passwords there, then choose **Import from a CSV file…** in **Saved logins** (the key icon). Check the imported and not-imported counts. If anything was left out, keep the CSV securely until you have added or verified those records. Sultan offers **Delete the file** only when nothing was left out; the CSV contains passwords in plain text.
- Automatic filling requires HTTPS and the same origin (scheme, host and port) as the saved login. Some forms need manual entry.

**Quick hide**
- Boss key (Ctrl+Shift+B): swaps to a fake budget document, mutes sound and renames the window. Press again to return.
- Blur on focus loss: switch to another app and the page is replaced by a blurred snapshot. Sound keeps playing.
- Disguise mode: shows as "Documents" with a document icon in the taskbar.

**Blocking**
- Sultan uses EasyList, EasyPrivacy, uBlock filters, Peter Lowe’s list and other lists. What it blocks depends on the loaded rules and your settings.
- Supported scriptlets can stop some ad loaders, pop-unders and anti-blocking checks on matching pages.
- **Hide this element:** if an ad still gets through, right-click it > *Hide this element*. Sultan hides that box and keeps hiding it on that site (kept encrypted with your site settings). The shield menu's *Show the elements you hid* undoes it.
- **Unmask disguised trackers** can check whether an address on the site points to a listed tracker through a DNS alias. The result depends on the lookup and available rules.
- Sultan can hide some prompts to switch browsers. Hiding a prompt does not select an option.
- EasyList Cookie rules can hide known cookie banners. A site may still ask you to make a choice.
- **Pop-up rules** can stop a listed destination even when a click opened it.
- Cleaning a link removes known tracking tags. It cannot stop all tracking.
- **Extended hiding rules** can use text and nearby elements to find ads, including some added after loading. A page may notice the effects of hiding an element.
- If the destination itself matches a blocking rule, Sultan can show **Sultan stopped an ad page**. Choose **Go back** if you did not intend to visit it.
- Sultan tries to collapse empty ad boxes. Some gaps may remain.
- The number on the shield shows how many ads and trackers were stopped on the page you're looking at.
- The shield button opens a small menu: **Block ads and trackers everywhere**, **Try this site without blocking**, or **Turn blocking back on here** when paused. Paused sites are remembered in the encrypted vault ("Forget" in Settings clears them).
- If Sultan blocks a pop-up you expected, check the address in the notice. **Alt+O** opens the last available blocked address.
- Supported sign-in windows stay linked to the requesting site and close when Sultan locks. The sign-in provider can still refuse a request.
- For Google sign-in problems, check **Settings > Privacy and blocking > Google sign-in shows Sultan as**.
- The redirect guard looks for unexpected navigation to another site. Some legitimate redirects may also be stopped.
- **Ask before risky downloads** can prompt before saving a program or script. See [Manage downloads](docs/downloads.md) for the separate file check after saving.

**Video tools**
- Theater mode (Alt+T: the site's whole player fills the window with its own buttons, including players embedded from another site; Esc leaves it).
- On supported players, use **Alt+J** and **Alt+L** to skip 10 seconds, **Alt+K** to play or pause.
- **Remembers your speed, volume and zoom per site**: each site opens at the zoom, and its videos at the speed and volume, you last used there (never above the volume limit). Stored encrypted; "Forget" in Settings clears them, and there's a switch to turn it off.
- The volume limit starts at 60%. Switching tabs can leave music playing. The boss key mutes sound while the cover is active.

**Watch later**
- Right-click any link and choose "Save link to Watch later" to save it without opening it, or press Alt+W to save the page you're on (also in the page's right-click menu).
- The play-circle icon in the sidebar opens the list: click to watch (Ctrl+click for a new tab), drag to reorder, X when you're done, Clear all.
- Kept separately from your favorites and encrypted with your password. The decoy browser has its own empty list that's never saved.

**Everyday browsing (like Chrome)**
- **PDFs** open right in the tab, with Chrome's own viewer.
- **Print** with Ctrl+P or the Sultan menu. Leave **Pages** empty for all pages or enter a list such as `1, 3-5, 8`. Select **Margins** and choose **Print** to confirm in the system dialog. Check the final settings there because printer drivers may override requested values.
- **Save a web page** from Ctrl+P in your unlocked profile. **Save PDF** uses the selected pages and margins. **Save HTML** saves the whole HTML document without bundling its resources. Opening it can run scripts and contact websites. Choose a destination with the matching extension. Both formats remain on disk outside Sultan’s encrypted storage after locking.
- **Spell check** while you type, in your language and English. Right-click a word for suggestions.
- **Translate pages**: on a page in another language a translate button appears in the address bar. One click translates it (text the page adds later too); click again for the original. For a different language, open the Sultan menu, choose **Translate page**, pick a language and confirm. The picker remembers your choice for that source language until you close the window or change the default translation language. The address bar still uses your default. The page's text goes to Google Translate only when you click.
- **Reader mode** (Sultan menu): adjust the font, text size, column width, line spacing and colours. Printing in it gives you just the article. The per-site setting under Video and sound controls whether Sultan remembers these choices.
- Under **Settings > Privacy and blocking > Addresses and cards**, save details for supported forms. The card list shows the last four digits. Filling a card can put the full number into the site’s form. Sultan does not save the security code.
- **55 interface languages**. Sultan starts in English. Choose a language or **Windows language** under **Settings > Language and writing**. Arabic, Persian, Hebrew and Urdu use right-to-left text. Choose the sidebar side independently.
- When available, **Search image with Google Lens** in the image menu sends the image’s address to Google.

**Private videos**
- Sultan encrypts its private video copies and titles. The original files on your PC and any copies you export remain outside that protection.
- The film icon in the sidebar lists them: click to play (with seeking; it carries on where you stopped), pencil to rename, arrow to export a normal copy (for example to a USB stick), X twice to delete.
- The search box finds videos by title.
- **Add from your PC…** copies videos you already have (MP4, M4V, WebM, MOV) into Private videos. The originals stay where they were, so delete them yourself if you only want the private copy.
- Exporting a video whose sound came separately gives two files, the picture and the sound (VLC can play them together).
- Private video files, their metadata and playback positions are not included in backup or sync. **Erase Sultan** and automatic erasure after five counted wrong password or recovery key attempts delete Sultan's private copies. Preserve the originals or export the videos separately to storage you protect; exported media is no longer protected by Sultan's vault.

**Downloads**
- Open **Downloads** at the top right or press **Ctrl+J**. Ordinary files save directly to the Windows Downloads folder. Change the folder or turn on **Ask each time** in **Settings > Downloads**.
- **Ask before risky downloads** and **Check downloads for viruses** start on. The first can prompt before saving a program. The second asks Microsoft Defender to check completed files when available. Wait for the result. A missing status or **Not checked for viruses** gives no assurance about the file.
- If Defender reports a threat, Sultan blocks opening and dragging the file. **Delete** removes it. **Keep at my own risk** lets you open it despite the warning. It does not remove a threat.
- Search this session’s transfers by file name or browse by day. Pause, resume, cancel or retry when available. Clearing the list leaves downloaded files on disk. See [Manage downloads](docs/downloads.md) for image opening, progress and retry limits.

**Browsing**
- Under **Settings > Tabs and interface**, choose Google (the default), DuckDuckGo, Brave Search, Bing, Startpage, Ecosia or a custom HTTPS search address. Add up to 20 [site search shortcuts](docs/settings.md#search-a-site-from-the-address-bar) to search with `@name`.
- New tabs and the Home button open your search engine's home page (google.com by default). In **Quick setup**, choose **Sultan page** to use Sultan's own start page instead.
- Address-bar suggestions can include a search, open tabs, favorites, Watch later and retained history. Use the arrow keys and **Enter** to choose one.
- Favorites searches across folders. Watch later offers a search box for longer lists.
- **Ctrl+H** opens History. Search titles and addresses or filter by local date. Confirm before deleting a visit or matching results. **Keep history** starts on and stores up to 2,000 visits encrypted between unlocks. With it off, locking forgets this session’s history.
- Every tab keeps its name, however many are open. When they no longer fit, the mouse wheel scrolls the strip. Drag tabs to reorder them, and hold one at either end to scroll to places out of view. **Settings > Look and feel > Tab position** puts them in a column on the side.
- Right-click an unpinned tab to group it. Name, colour, fold or reopen the tab group. A tab group is a named collection within one workspace; a tab island instead links related tabs opened from a page. Use **Compact tabs** in Settings to show icons only. Right-click a tab to close duplicates or tabs to its left or right in the current workspace.
- **Ctrl+F** offers case matching, whole words and highlighting. The icon beside the address opens site information, permissions and zoom.
- **Reopen my tabs after unlocking** is off by default under **Settings > Tabs and interface**. When enabled, Sultan periodically saves up to 500 web tabs and saves on normal lock. A crash or power cut can lose the latest changes. The selected tab loads and the rest wait until needed. Pinned tabs are stored separately. The panic key skips ordinary session restore.
- Right-click a tab to reload, duplicate, sleep, save it to Watch later, add it to favorites, or close it (and others).
- Find in page, zoom, tab icons, right-click menus for pages and tabs, reopen closed tab, and Sultan remembers its window size.
- Settings remembers the last of eleven categories you opened. Search for a word such as “clipboard” or “backup” across categories and press Enter to reach the first match.
- Use Ctrl+T / Ctrl+W or Ctrl+F4 to open and close tabs, Ctrl+Shift+T to reopen, Ctrl+Tab and Ctrl+1–9 to switch tabs, Ctrl+L or F6 for the address bar, F5 to reload and F11 for full screen. Other shortcuts may be used by the focused website first. The full list is in Settings.
- Rest the mouse on a link to see its destination along the bottom of the browser. The indicator can move aside when it would cover a link. Right-click a link or image for **Save link…** or **Save image…**; editable fields offer **Paste as plain text** where supported.
- On a loading error, Back returns to the previous page, Reload retries and Sultan can retry failed connections after connectivity returns. A tab displaying an error can still be saved for session restore. If a reload would resubmit a form, Sultan asks first: resubmission may repeat an order or payment.

## Customize

- Right-click the toolbar outside the address field. Drag buttons or use the arrows, then choose **Save**. **Cancel** discards your edits. To restore the original positions, choose **Reset to default** and save. You can hide every optional button and still use the address field and keyboard shortcuts.

- **Your own filter lists and rules:** Settings > Privacy and blocking takes addresses of extra lists (https only) and rules written as for uBlock Origin. Rules are kept in your encrypted vault. Scripts that uBlock Origin reserves for its own lists are left out.
- **Lists for your languages** (the regional lists uBlock Origin offers) load by themselves, following the languages of Windows and of Sultan.
- How Sultan compares with the other browsers on your PC, in start, memory, page speed and blocking: `node test/scoreboard.js`.
- Your own blocked domains: create `blocklist.txt` in `%APPDATA%\Sultan` (one domain per line).
- Edit colours in `theme.js`, the Trace look in `trace.css`, sound cues in `sounds.js`, living wallpapers in `start.js` and static patterns in `start.html`.
- Search engines: `search-engines.js`.
- Filter lists: `filter-lists.js`.
- Fake boss-key page: the `#boss` block in `index.html`.

## Honest limits

- A scrolling snapshot can repeat a sticky header in each tile.
- Pages that shift while loading can leave gaps or repeated content between tiles. Full-page capture stops at 20,000 page pixels and limits the image to 2,000 pixels wide and 20,000 pixels high. A warning appears when the height limit cuts off content.
- Find normally uses Electron search. If the page gives no result, the bar can show **Not available**. Whole words and single highlighting search visible text in the top-level HTTP or HTTPS document. They skip frames, shadow trees and input values, and accept a query of up to 4,096 characters. **Esc** returns to the previous focus.

- The ad blocker stops ads loading, hides the boxes the filter lists know about, and folds away the empty space a blocked ad frame or picture leaves behind. A site that builds ads in an unusual way can still leave a gap now and then.
- Theater mode enlarges the site's whole player, keeping its own buttons, including players embedded from another site. Press Esc or Alt+T to leave. A very unusual player may still not fit perfectly.
- The blurred cover and screenshot protection deter casual snooping; they don't stop someone watching your screen in person.
- Sultan uses the castLabs build of Electron. Check **Settings > About** to see your installed engine version, and choose **Open-source licenses** to read the bundled notices offline.
- Pause on unplug depends on Windows reporting a separate audio device disconnecting. Headphones that share a device with the speakers may not trigger it.
- The lock protects access to your vault. Websites can still see your public IP address and recognise accounts you use. Files saved outside Sultan have their own access controls.
- Sultan’s interface translations were machine-assisted. Native speakers are welcome to suggest corrections.

---

## For developers

### Check the interface on Windows

Close Sultan first. In a clean checkout, open PowerShell with Node.js 22 installed. Set `$chrome` to the location of Chrome or Chromium on your PC. Run each command in order and check its result before continuing.

```powershell
$chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
npm ci
node node_modules/electron/install.js
node tools/i18n-build.js
node test/i18n-completeness.js
node test/sounds.js
node test/appearance.js "$chrome"
node test/bookmarks.js
node test/bookmarks-ui.js "$chrome"
node test/downloads.js
node test/download-states.js "$chrome"
node test/history.js "$chrome"
node test/toolbar.js "$chrome"
node test/snapshot.js "$chrome"
node test/palette.js "$chrome"
node test/tab-audio.js "$chrome"
node test/find.js "$chrome"
node test/tab-groups.js "$chrome"
node test/settings-layout.js "$chrome" --all-languages
node test/site-info.js "$chrome"
node test/site-zoom.js "$chrome"
node test/restore.js "$chrome"
node test/settings-validation.js
node test/smoke.js
```

The language build should report no missing lines. The catalogue check covers all 55 languages. Appearance uses simulated Electron services in English, German and Arabic. Append `--all-languages` to the appearance command for the full language run. The smoke test starts the actual app with a temporary profile. See [the Windows checklist](WINDOWS-CHECKLIST.md) for manual checks and pass criteria, and [the restore benchmark](test/PERFORMANCE.md) for the comparison checkout.

For a manual check, start Sultan with a fresh test profile. Keep the printed folder path so you can remove the test data after closing Sultan.

```powershell
$profileDir = Join-Path $env:TEMP "sultan-ui-$(New-Guid)"
Write-Output $profileDir
npm start -- "--user-data-dir=$profileDir"
```

Use this profile for [the manual checks](WINDOWS-CHECKLIST.md#checks). Start with sounds off. After enabling them, listen for a single manual lock cue and a silent unlock. Record failures before moving on to the release decision.

### Running and packaging Sultan

**How releases work.** The release workflow checks whether the package version already has a tag. A new version triggers the Windows build and smoke test. Check the workflow result and the published release assets, including `latest.yml`, before expecting installed copies to update.

**Run from source.** In a clean checkout with Node.js 22, run `npm ci`, `node node_modules/electron/install.js` and `node tools/i18n-build.js` in order. Then use `npm start` with the temporary profile shown above to keep tests separate from your normal profile. Automatic updates apply to packaged builds.

**Engine checks.** The daily workflow in `.github/workflows/engine-update.yml` checks for eligible castLabs builds. Review its smoke test result and any follow-up issue if an update stalls.

**Build an installer locally.** `npm run dist` creates `dist\Sultan-Setup-x.y.z.exe`. If it fails with "Cannot create symbolic link", turn on Developer Mode in Windows Settings or use an Administrator terminal.
