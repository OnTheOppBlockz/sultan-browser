# Sultan

Sultan is a private, password-locked browser for Windows. It blocks ads and trackers, opens sites over HTTPS where available, and asks before a site can use your camera, microphone or location. Your favorites, history and logins are encrypted with your password. Sultan has no server and no telemetry.

**[Download the newest version](https://github.com/OnTheOppBlockz/sultan-browser/releases/latest)** for Windows. It updates itself.

![Sultan's start page with a clock, a search field and speed dials](docs/images/start-page.png)

## Highlights

- **Locked and encrypted.** A password at every start, a panic key that locks from any app, a boss key, a decoy password, and encrypted backups.
- **Strong blocking.** The EasyList, EasyPrivacy and uBlock Origin lists, lists for your languages, your own lists and rules, and protection against scam sites.
- **Made for many tabs.** Every tab keeps its name, at the top or in a column on the side. Add groups, workspaces, split screen and search across tabs.
- **Yours to shape.** The black and violet Trace look, light and dark themes, any accent colour, your own font, wallpaper and toolbar.
- **Everyday tools.** Snapshots you drag, copy and paste, reader mode, page translation, PDFs, printing, saved logins, addresses and cards, and sync through your own cloud folder.
- **55 interface languages**, including right-to-left ones.

![Sultan with its tabs in a column on the side](docs/images/tabs-on-the-side.png)

## Guides

| I want to… | Start here |
| --- | --- |
| [Save a page or import bookmarks](docs/bookmarks.md) | Press **Ctrl+D** or open **Favorites** |
| [Group tabs and restore them later](docs/tabs.md) | Right-click an unpinned tab |
| [Find a setting, change sounds or reduce motion](docs/settings.md) | Open **Settings** and type in the search box |
| [Check a site, change permissions or zoom](docs/site-info.md) | Select the icon to the left of the address |
| [Find a visit or remove matching results](docs/history.md) | **Ctrl+H** |
| [Check progress or retry a download](docs/downloads.md) | **Ctrl+J** |
| [Show, hide and reorder buttons](docs/toolbar.md) | Right-click the toolbar |
| [Capture and mark up a page](docs/snapshot.md) | **Ctrl+Shift+S** |
| [Run a command or switch tabs](docs/toolbar.md#command-palette) | **Ctrl+K** from the browser toolbar, or use the Sultan menu |
| Mute one tab | Click the speaker on the tab playing audio |
| Find a whole word on the current page | Press **Ctrl+F** and turn on **Whole words** |

## What’s new

**Version 2.8** in short. The [Releases page](https://github.com/OnTheOppBlockz/sultan-browser/releases) has the full list.

- **2.8.5:** downloads at the top right that save by themselves and are checked for viruses, and safer backups.
- **2.8.4:** safer address bar, saved logins and extensions, and much less work in the background with many tabs.
- **2.8.3:** every tab keeps its name however many are open, and a dragged tab scrolls the strip.
- **2.8.2:** tabs on the side, strength of the light, a font for Sultan's menus, colours that follow Windows, and fuller backups. Pop-out video and saving videos from pages are gone.
- **2.8.1:** snapshots that work like the Snipping Tool, your own filter lists and rules in backups and sync, and less memory use.
- **2.8.0:** the sword animation at startup, light that follows your mouse, much stronger ad blocking with lists for your languages, and your own lists and rules.

**Version 2.7** adds the black and violet Trace look, opens links behind the page you're reading, keeps tabs in the order you clicked and never mutes by itself.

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

1. **Create your password.** You need it every time you open Sultan, so pick one you won't forget.
2. **Create your recovery key right away.** Open **Settings** (the sliders in the sidebar) > **Lock and wipe** > **Recovery key** > **Create recovery key**. Write the key on paper and keep it away from the PC. It is the only way back in if you forget your password.
3. Optional: set a **decoy password** in Settings. Typing it on the lock screen opens a plain, harmless-looking browser instead of the real one.
4. To bring over bookmarks, open **Favorites** in the sidebar. Choose a browser or an exported file under **Import bookmarks**.

On the first start a short **welcome guide** shows the panic key, boss key, privacy protection and recovery key. You can open it again any time from **Settings > About > Help**.

## 3. Updates (automatic)

You don't need to do anything.

- Every few hours Sultan checks for a new version and downloads it quietly in the background.
- Security fixes for Sultan's built-in Chromium engine come the same way: GitHub checks for a newer engine **every day** (security patches straight away, new major versions once they've had their first fixes). Each new engine first has to pass Sultan's smoke test, where the real app is started and checked; only then is a new Sultan version published. If the test fails, nothing is published and an issue on the repository says why. Every release is also smoke-tested on Windows before it goes out.
- When it's ready, a bar appears: **"Sultan x.y.z is ready"**. Click **Restart now**, or just keep going: it installs by itself the next time you close Sultan.
- Your password, favorites, logins, Watch later list and settings are always kept.
- To turn it off: **Settings > About > Update Sultan automatically**. (Not recommended: you would also miss the security fixes.)
- To see which version you have: **Settings**, scroll to the bottom (About). The newest version is always on the [Releases page](https://github.com/OnTheOppBlockz/sultan-browser/releases/latest).

## Tabs, sidebar and video tools

- **Sidebar setup:** the **…** button in the sidebar chooses which buttons show there.
- **Workspaces**: in the sidebar's **…** menu, add a workspace (e.g. *Private*). The sidebar then shows workspace buttons at the top; each workspace keeps its own tabs, and switching hides the others. The number on a button says how many tabs it holds. Removing a workspace closes nothing: its tabs move to *Main*. Kept encrypted with your password.
- Click the **Sultan logo** in the sidebar for new tab, history, Control, settings, lock and close. On a page with a video it also has the video tools (theater).
- Sultan applies blocking rules inside embedded players on supported pages.
- Video tools can also work in embedded players and web components. Their availability depends on the site and player.
- **Mini player** lets you cycle through available media sources and pause or resume the selected one. Select the title to return to its source.
- **Page shaders**: Quick setup > *Page shader* lays a look over web pages: Night (warmer, dimmer), Mono, Vivid or Retro. Sultan's own pages stay as they are.
- **Your own wallpaper:** Quick setup > *Your picture…* puts a picture from your PC behind the start page (kept encrypted with your password).
- **Sites in the sidebar**: in the **…** menu, type an address (e.g. discord.com/app or web.telegram.org) or click *Add this page*. The site gets its own sidebar button and opens in a panel beside the page; it keeps running while you browse, until you lock. Right-click its button to remove it; drag the edge nearest the page to resize it. One-click picks for Discord, Telegram, WhatsApp, Spotify, Twitch and Instagram are in the same menu. Unread messages show as a number on the site's button, and the pin in the panel's header keeps it beside the page instead of over it. The list is kept encrypted with your password.
- **Pinned tabs:** right-click a tab > *Pin tab*. It shrinks to its icon, stays on the left, survives *Close other tabs*, and reopens (asleep) every time you unlock. Stored encrypted with your favorites; the decoy browser never keeps any.
- **Several tabs at once:** **Ctrl+click** or **Shift+click** tabs, then right-click one of them to close, group, pin, mute or move them together, or drag them. See [Tabs](docs/tabs.md).
- **Link to selected text:** select text on a page, right-click it and choose *Copy link to selected text*. The link opens the page at that place.
- **Split screen:** drag a tab down onto the right half of the page, or right-click a tab > *Split screen with this tab*: it shows beside the tab you're on. Click a side to use it (the address bar follows), drag the divider to resize, double-click the divider or right-click a tab > *Exit split screen* to go back.
- **Link tabs open next to their page, as tab islands:** a link that opens a new tab opens it behind the page you're reading, right after that page's tab and in the order you clicked. A coloured line under them shows which tabs belong together. Right-click one > *Fold tab island into one tab* tidies them away; the *+N* badge unfolds them again.
- **Search in tabs:** Ctrl+Space or the magnifier next to the + opens a search box over your open tabs: type part of a title or address, arrow keys, Enter.
- **Tab previews:** hover a tab to see a small picture of its page (how it looked when you last had it in front), its title and site. Pictures stay in memory only. Switch: Quick setup > *Tab previews when you hover*.
- **CPU limiter**: in Sultan Control. While Sultan keeps using more of the processor than you allow, the busiest tab in the background goes to sleep (never the one you're watching or one playing sound). Next to it are the RAM and network limiters.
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

Sultan runs on castLabs' build of Electron, which can use Google's **Widevine** module that these services need. On the first start Sultan downloads the module once (a few MB) and keeps it up to date; Settings > *About* shows whether it's ready. Settings > *Netflix, Disney+ and other protected streaming* turns it off.

Strict services only play in apps that castLabs has signed for production ("VMP signing"). Sultan's releases are signed that way when the repository has an EVS account set up (see *For the repository owner* below); without it, some services may still refuse to play.

### For the repository owner: setting up Widevine signing (once, free)
1. Install Python 3 on your PC (python.org, tick *Add python.exe to PATH*).
2. In a command prompt: `python -m pip install castlabs-evs`
3. Then: `python -m castlabs_evs.account signup` and answer the questions (e-mail, name, an account name and a password). Type the code castLabs e-mails you.
4. On GitHub, open the repository > *Settings* > *Secrets and variables* > *Actions* > *New repository secret*, and add two secrets: `EVS_ACCOUNT_NAME` (your account name) and `EVS_PASSWD` (your password).
5. That's it: every release from then on is signed for production automatically.

## 4. The keys worth remembering

| Key | What it does |
|---|---|
| **Ctrl+Shift+X** | **Panic:** locks Sultan and wipes the session instantly, from any app |
| **Ctrl+Shift+B** | **Boss key:** swaps to a harmless-looking document and mutes sound. Press again to come back |
| Ctrl+T / Ctrl+W or Ctrl+F4 | New tab / close tab |
| Ctrl+D | Add the page to favorites |
| Ctrl+Shift+T | Reopen the last closed tab or group in this session |
| Ctrl+− / Ctrl++ / Ctrl+0 | Zoom out, zoom in or reset |
| Ctrl+F | Find in the current page |
| Ctrl+K | Open the command palette if the focused web page does not use this key |
| Ctrl+H / Ctrl+J | History / Downloads |
| Ctrl+Shift+S | Copy part of the page as a picture |
| Ctrl+Space | Search in your open tabs (or the magnifier in the tab bar) |
| Alt+W | Save the page to Watch later |
| Alt+T | Theater mode (Esc leaves it) |
| Alt+J / Alt+L | Video back / forward 10 seconds |
| Ctrl+Shift+R / Ctrl+F5 | Reload everything, ignoring stored files |
| F3 or Ctrl+G / Shift+F3 or Ctrl+Shift+G | Next / previous match on the page |
| F6 | Address bar |
| Ctrl+S | Save the page if the focused web page does not use this key |
| Ctrl+U / F12 | Page source / developer tools |
| Alt+Home | Start page |
| F11 | Full screen; move the mouse to the top or sidebar edge to reveal the bars |
| Alt+O | Open the popup or redirect Sultan just blocked (if you wanted it) |

The panic and boss keys can be changed in **Settings > Shortcuts**, where you'll also find the full list. While a page is focused, its own shortcuts get first use of keys such as Ctrl+K and Ctrl+S. Tab navigation, the address bar, reload and full screen remain browser shortcuts. To open Sultan's command palette even when a page uses Ctrl+K, use the Sultan menu.

## 5. If something goes wrong

- **A site won't play a video or log in:** click the **shield** in the address bar and choose to pause blocking for that site, then reload.
- **"Sign in with Google" says the browser isn't secure** ("Couldn't sign you in"): close the sign-in window and try once more. If it keeps happening, open **Settings > Privacy and blocking > Google sign-in shows Sultan as**, switch it (Google Chrome / Firefox), and try again. As a last resort, sign in to that site with email and password.
- **A popup you wanted was blocked:** press **Alt+O**.
- **An empty gap where an ad was:** most are folded away automatically. If one stays, it does no harm; send a screenshot of the site so it can be added.
- **Theater mode doesn't fit a player well:** press **Esc** and use the player's own fullscreen button instead.
- **The update bar never appears:** check that **Settings > About > Update Sultan automatically** is on, and that you installed Sultan from the Releases page (a copy started with `npm start` doesn't update itself).
- **Netflix, Disney+ or other DRM-protected video won't play:** check Settings > About says *Protected streaming (Widevine): ready*. If it says it couldn't be set up, check the internet connection and restart Sultan (it downloads the module once).
- **Forgot your password:** click **Forgot password?** on the lock screen and enter your recovery key.
- If **sound is missing**, check the speaker on the tab. For videos, check **Volume limit**. For browser controls, check **Settings > Look and feel > Interface sounds** and **Sound volume**.
- **A site says it has no secure connection:** the site only works over plain http. Click **Continue to the insecure site** if you trust it; Sultan remembers that until it locks. Your router and other devices at home always open normally.
- **A site can't use your camera or microphone:** you may have clicked Block. Reset it in **Settings > Privacy and blocking > Site permissions**.
- **A site looks wrong or a captcha keeps failing:** fingerprinting protection very rarely confuses a site. Pause blocking for that site with the shield, or switch off **Settings > Privacy and blocking > Block fingerprinting**.
- **Signed out after locking:** check **Settings > Privacy and blocking > Stay signed in to sites** is on. A *Fresh start* (Ctrl+Shift+Delete) signs you out everywhere on purpose.
- **"Your saved favorites and logins couldn't be opened":** the vault file was damaged (e.g. a power cut while saving). Sultan keeps the previous copy and opens it automatically when it can; if neither opens, it leaves both untouched and never saves over them.
- **A page froze:** after a few seconds a bar says *"This page isn't responding"*. Click **Reload page** (or **Wait** if it's just slow). The rest of Sultan keeps working either way.

## 6. Uninstalling

Windows Settings > Apps > Sultan > Uninstall.

Uninstalling (or installing Sultan again over itself) keeps your data: password, favorites, logins, sign-ins, history and private videos, all encrypted. To remove it as well, delete the folder `%APPDATA%\Sultan` afterwards (type that into the Explorer address bar).

---

## Look and feel

Open **Settings** with the sliders in the sidebar. Click **Look and feel** under the search box, or type the name of a setting. Changes are saved automatically.

Sultan's own look is called **Trace**: everything is black, and a thin violet line lights up corners and edges. A light runs round the address bar while a page loads, and the glow behind the sidebar and the top bar follows your mouse. It rests when nothing happens, and **Animations** switches the movement off. Under **Settings > Look and feel > Colours**, select **Trace**, **Dark** or **Light**. Dark and Light change the browser interface rather than forcing every website into that colour scheme; Quick setup changes the accent colour.

| Setting | What it changes |
| --- | --- |
| **Startup animation** | **On** by default. Two of the logo's swords clash, with sparks and sound, when Sultan starts. Any key or click ends it, and you can type your password straight away. It uses **Sound volume** (0% is silent) and stays away after locking, with **Animations** on Reduced or Off, and while Sultan shows as “Documents”. |
| **Interface sounds** | **Off** by default. Enable quiet cues for tabs, controls, completed downloads, loading errors, blocked popups and manual locking from the button or menu. |
| **Sound volume** | **35%** by default. Choose 0–100% independently of the video volume limit. Invalid updates leave the previous level in place. |
| **Animations** | **Full** by default. **Reduced** keeps short fades and stills the living wallpapers. **Off** removes motion. The system’s reduced-motion preference takes priority even in Full. |
| **Size of buttons and menus** | Choose 90%, 100%, 110%, 125% or 150% for the browser controls, not the zoom of the web page. |
| **Size of site shortcuts on the start page** | Choose **Default**, **Compact**, **Normal** or **Roomy** for your start-page tiles. |
| **Corner shape** | **Sharp** by default. **Soft** and **Round** smooth the corners of tabs, controls and cards. |
| **Spacing between controls** | **Normal** by default. **Compact** fits more controls and **Roomy** gives you larger targets. The optional bookmarks bar follows this choice. |
| **Sidebar position** | **Left** by default. Choose **Right** to move the menu, drawers and pinned sites to the opposite edge. |
| **Tab position** | **At the top** by default. **On the side** puts the tabs in a column beside the page, so titles stay readable with many tabs open. Drag the column's edge to make it wider. With **Compact tabs** it becomes a slim column of icons. |
| **Colours** | **Trace**, **Dark** or **Light**. **Same as Windows** switches between Light and Trace together with Windows. |
| **Glow brightness** | How bright the moving light in the Trace look is, from 100% down to off. |
| **Font** | The font of Sultan's own menus and panels, from nine Windows fonts. Web pages keep theirs. |
| **Start page wallpaper** | **Neon grid** by default on the Sultan page. Choose a design or a personal picture in **Quick setup**. The picture stays in your encrypted vault. |

Sultan generates these cues locally with Web Audio. Loss of focus, the privacy cover, boss mode and decoy mode suppress them. Automatic locks, the panic key and unlocking into a fresh window stay silent.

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

- The snapshot button or **Ctrl+Shift+S** works like the Snipping Tool: the page stands still, you drag over what you want, and it's copied, ready to paste. **Visible area** and **Full page** are one click away. Click the small picture afterwards to draw on it or save it. Sultan never uploads snapshots.
- Open the command palette with **Ctrl+K** (if the page does not use it) or the Sultan menu. Search commands, settings, tabs, web favorites and the 100 most recent visits. Toggles keep focus in the search box. Selecting a tab closes the palette and focuses its tab button.
- Click a tab’s speaker to mute it without pausing playback. Right-click a tab to mute its exact hostname across tabs and later visits until Fresh start or lock. Sibling hosts keep their own sound settings.

**Privacy protection**
- **Block fingerprinting** under **Settings > Privacy and blocking** limits information sites can collect from graphics, audio and device details. Sites may still recognize you.
- **HTTPS-first browsing** tries to upgrade public HTTP pages. If the secure connection fails, you can go back or choose to continue over HTTP.
- **Site permissions** let you allow or block camera, microphone, location, notifications, clipboard reading and MIDI on eligible HTTPS or local pages. Review saved choices under **Settings > Privacy and blocking > Site permissions**.
- **Scam sites and adult ads** are stopped even where ad blocking is paused: scam, phishing and malware sites with a warning, adult sites whenever a page, pop-up or redirect brings you there. An adult site you type yourself or pick from search results opens. The lists come from [HaGeZi's DNS Blocklists](https://github.com/hagezi/dns-blocklists) (GPL-3.0) and are checked on your PC.
- **Chrome extensions** are off by default. Turn them on under **Settings > Tabs and interface > Extensions**, restart, and add the .zip or .crx file from the extension maker's own page. If an extension wants more access later, Sultan asks you first. While they are on, website data is on the disk instead of only in memory; it is erased when Sultan locks, and the last traces at the next start. Tested with uBlock Origin Lite, Dark Reader and Bitwarden (up to its login screen). Not every extension works: rules that change headers, side panels and keyboard shortcuts of extensions are not supported.
- **Sync** favorites, logins, Watch later and your own filter lists and rules between your PCs through a folder of your own cloud app (**Settings > Lock and wipe**). The files are encrypted on your PC. Sultan has no server.
- **Address lookups (DNS)** go to Cloudflare over an encrypted connection. Choose Quad9 or the setting of your PC under **Settings > Privacy and blocking**. Whoever answers these lookups can see which sites you visit.
- **Tracking tags** (fbclid, gclid, msclkid and others) are taken off links before the page opens.
- Calls (WebRTC) connect directly but never tell a site the addresses of your home network. If Windows uses a proxy, nothing goes past it. Websites can still see the address used to connect to them.
- Ad and tracker blocking with the EasyList, EasyPrivacy and uBlock lists, disguised (CNAME) trackers unmasked, third-party cookies blocked.

**Lock and privacy**
- Password stored only as a salted scrypt hash that needs 128 MB of memory per guess. New passwords need at least 10 characters. Older records are upgraded at the next unlock.
- Ctrl+Shift+X locks Sultan and wipes the current session from any app, even when Sultan isn't focused. You can change this panic key and the boss key in Settings > Shortcuts (handy if another app or game uses them).
- Choose 5, 10, 20 or 60 minutes of inactivity, or disable idle lock. The default is 10 minutes. A warning appears about 15 seconds before locking. Fullscreen and audible pages delay idle lock.
- When enabled, Sultan locks when Windows locks or the PC enters sleep. Closing a laptop lid depends on the Windows power settings.
- **Stay signed in** (on by default): the browsing session lives in memory, but your sites' sign-ins (cookies) are copied into your encrypted vault a few seconds after you sign in, and put back when you unlock. So locking or closing Sultan doesn't sign you out. Sites that keep the sign-in in their own storage instead (Discord, for one) are covered too: that storage is kept the same way for secure (https) sites. Settings > *Stay signed in to sites* off: every lock signs you out everywhere, as in older versions. Cache and site storage are still wiped on every lock. For sites you'd rather leave no trace of, the shield menu has *Forget me on this site* (like Brave's): its sign-in and history are never kept.
- **Fresh start** (Ctrl+Shift+Delete): closes every tab and clears cookies, cache and history right away, without locking. Favorites, logins and Watch later stay.
- Decoy password: set one in Settings > Lock and wipe. Entering it on the lock screen opens a plain browser with none of your favorites or settings.
- Sultan encrypts favorites with AES-256-GCM using a key derived from your password. The first 12 saved links appear as speed dials on the Sultan start page. Links inside folders count too. Folders themselves take up no slots.
- Open **Favorites** and choose **New folder**, enter a name, choose a parent folder and save. Open a folder and choose **Add this page** to save the current page there. Use the pencil to change a name, web address or parent folder. Deleting a folder moves its contents up one level.
- Search looks through names and web addresses across all folders. Clear the search to reorder items in the current folder by dragging or with **Ctrl+Shift+Up/Down**.
- **Settings > Bookmarks > Bookmarks bar** shows top-level links and folders under the address bar. It starts off and follows the selected UI density.
- **Import bookmarks** accepts a Chrome or Edge `Bookmarks` file or a bookmarks HTML export up to 64 MiB. You can also choose a detected browser. **Browser (O)** and **Browser (OG)** are the two abbreviated browser names.
- New links go under **Imported**. Sultan skips duplicate addresses and keeps your existing titles and order. If you delete the automatic **Imported** folder, future imports go to the top level and keep their own subfolders. Sultan remembers this choice across restarts while you have bookmarks or folders saved.
- **Export bookmarks** saves a standard **unencrypted HTML file** with folder names, titles and addresses. Use **Encrypted backup** for a protected copy.
- Change your password in Settings at any time.
- The lock screen has a show-password eye, warns you when Caps Lock is on, and rates a new password's strength while you create it.
- **Erase Sultan** (Settings): deletes everything on purpose, after your password and a second click.
- **Encrypted backup** (Settings > Lock and wipe > Backup): exports your favorites, logins, Watch later list, remembered video settings, your own filter lists and rules, saved addresses and cards, workspaces, pinned tabs and sidebar sites to one `.sultanbackup` file, encrypted with your Sultan password. Restoring needs the password the backup was made with, adds to what you already have and never overwrites anything. Keep the file off this PC (a USB stick, for example).
- With pause on unplug enabled, Sultan pauses videos when Windows reports a headphone disconnect. See **Honest limits** for devices that share an audio output.
- Clears the clipboard when Sultan locks, if you copied something in Sultan (text you copied in other apps is left alone). Switch in Settings.
- Optional: lock when the window is minimised (off by default, switch in Settings).
- **Recovery key:** create one in Settings > Lock and wipe > Recovery key and write it down (it's shown once and never saved by Sultan). If you forget your password, click "Forgot password?" on the lock screen, enter the key and choose a new password. Your favorites and logins stay. Without a recovery key, a forgotten password can't be recovered, so until you make one, a bar after unlocking reminds you ("Don't ask again" stops it).
- **Know if someone tried to get in:** if wrong passwords were typed on the lock screen while you were away, Sultan tells you after you unlock: how many, and when the last one was. (A typo you make yourself right before unlocking isn't reported.)
- **Erase after 5 wrong attempts** (on by default, switch in Settings): 5 wrong passwords or recovery keys in a row erase your password, favorites, logins, private videos, settings and recovery key, and Sultan starts fresh. The count survives restarts, the lock screen warns you from the third wrong attempt, and the decoy password never counts as wrong.
- Sultan writes replacement data before swapping files. Keep an encrypted backup in case of disk failure or interrupted updates.
- Screen capture protection can hide the Sultan window from supported Windows capture tools. Check it with the tools you use.
- The browser denies direct device permission requests such as USB access. Site permissions for the camera and microphone are managed separately.
- Browsing uses an in-memory session. Saved history, bookmarks, sign-ins, downloaded files and other retained data can remain after you close Sultan.
- Videos are kept out of Windows' media pop-up (the box that appears when you press the volume keys, which would show the video's title and picture, even on the Windows lock screen). Because of that, your keyboard's play/pause media keys don't control Sultan; use Alt+K.
- Websites see an ordinary Chrome. Sultan's name (and the engine's) is removed from what the browser tells sites, so it doesn't appear in their logs, doesn't make you stand out, and sites that refuse unusual browsers (such as Google sign-in) work normally.
- Only one Sultan can run at a time.

**Saved logins**
- Every time you sign in somewhere, Sultan asks whether to save it (Save / Not now), and fills it in next time you visit that exact site.
- It only asks once the sign-in has worked, so a wrong password is never offered. It also handles two-step sign-ins (email first, password on the next page) and sites that sign you in without reloading, and offers to update a saved login when your password changes.
- Logins are encrypted with your Sultan password (AES-256-GCM), only held in memory while unlocked, and never filled in decoy mode.
- Open the key icon in the sidebar to search, show, add or delete logins. Turn the feature off in Settings.
- **Import your logins** from Chrome, Edge, Opera GX or Brave: export your passwords there (Settings > Passwords > Export), then choose "Import from a CSV file" in the key panel. Afterwards Sultan offers to delete that file, since it holds your passwords in plain text.
- Only https sites are filled, and only on the exact site the login was saved for.

**Quick hide**
- Boss key (Ctrl+Shift+B): swaps to a fake budget document, mutes sound and renames the window. Press again to return.
- Blur on focus loss: switch to another app and the page is replaced by a blurred snapshot. Sound keeps playing.
- Disguise mode: shows as "Documents" with a document icon in the taskbar.

**Blocking**
- The same filter lists Brave uses by default: EasyList, EasyPrivacy, uBlock filters, uBlock Badware, uBlock Privacy, uBlock Unbreak and uBlock Quick fixes, plus Peter Lowe's list, EasyList Cookie and your own domains (via Ghostery's maintained blocker engine). They refresh weekly.
- **uBlock Origin's anti-ad scripts ("scriptlets")**, as in Brave and uBlock: for the sites the lists name, small scripts from uBlock's own library run before the page's own code and switch off pop-under and redirect scripts, ad loaders and anti-adblock checks.
- **Hide this element:** if an ad still gets through, right-click it > *Hide this element*. Sultan hides that box and keeps hiding it on that site (kept encrypted with your site settings). The shield menu's *Show the elements you hid* undoes it.
- **Disguised trackers are unmasked** (Brave's "CNAME uncloaking"): some sites hide a tracker behind an address of their own, like *metrics.site.com*, that really points to the tracker's server. Sultan looks up where such addresses really go (through the DNS provider you chose) and blocks the tracker. Settings > *Unmask disguised trackers*.
- **No "use Chrome instead" prompts:** Google's sites push their own browser with pop-overs ("Switch to Chrome", "Try Chrome"). Sultan hides them; nothing is clicked or sent.
- **Cookie banners are hidden** ("We use cookies…" pop-overs), with the EasyList Cookie list, as Brave does by default.
- **Pop-up ad rules**, as in Brave and uBlock: the lists name thousands of pop-up ad sites. A new tab or window to one of them stays shut even when you really clicked, which stops the see-through ad link laid over a video player.
- **Tracking tags come off links** (fbclid, gclid, msclkid and the rest of Brave's list) before the page opens, so the site can't tie your visit to the ad or post you came from.
- **Extended hiding rules**, as Brave and uBlock support: the lists' rules plain CSS can't express (e.g. "hide the post that contains *Sponsored*", "hide the box two levels above this ad label") are applied too, also to content a page adds later. They run in Sultan's own isolated world, so the site can't see them.
- **Whole ad pages are stopped** ("strict blocking", like uBlock and Brave): if a click, redirect or script sends the tab to a site the lists block as a whole, you get *"Sultan stopped an ad page"* with **Go back** and **Open anyway**, instead of the ad taking over the tab. Sites that are only blocked when embedded elsewhere still open normally when you visit them.
- Ad boxes are hidden too, not just emptied, using the lists' hiding rules. When an ad frame, picture or video is blocked, the empty space it leaves (and wrappers that held only the ad) is folded away, so the page closes up.
- The number on the shield shows how many ads and trackers were stopped on the page you're looking at.
- The shield button opens a small menu: switch blocking off everywhere, or **pause it on just this site** when a player won't work. Paused sites are remembered encrypted ("Forget" in Settings clears them).
- Popups to other sites are blocked (you get a notice; Alt+O opens the last one if you wanted it).
- Sign-in windows are the exception: "Sign in with Google" (and Apple, Microsoft, Facebook, Discord, X and GitHub) opens as a small window that stays linked to the site, so the login completes. It uses Sultan's private session, hides with the boss key, and closes when Sultan locks. Being sent to these sign-in pages and back is never treated as a hijack by the redirect guard.
- Google refuses to sign in browsers it takes for an "embedded" app browser ("This browser or app may not be secure"). Sultan therefore shows every site a complete, ordinary Google Chrome: the brand name, the `window.chrome` details and the request headers a real Chrome has (the engine underneath really is Chrome's). If Google still refuses, Settings > "Google sign-in shows Sultan as" can switch Google's sign-in pages to an ordinary Firefox instead.
- Redirect guard: a page can only send you to another site if you clicked a link (or submitted a form) going there. Stops "click anywhere" ads and tab-under tricks that swap your tab for an ad. Alt+O opens a stopped address. Switch it off in Settings if a site misbehaves.
- Download guard asks before .exe, .msi, .bat, .scr and other program files are kept.

**Video tools**
- Theater mode (Alt+T: the site's whole player fills the window with its own buttons, including players embedded from another site; Esc leaves it).
- On supported players, use **Alt+J** and **Alt+L** to skip 10 seconds, **Alt+K** to play or pause.
- **Remembers your speed, volume and zoom per site**: each site opens at the zoom, and its videos at the speed and volume, you last used there (never above the volume limit). Stored encrypted; "Forget" in Settings clears them, and there's a switch to turn it off.
- A volume limit (default 60%). Sultan never mutes by itself: music keeps playing when you switch tabs or programs. A video in a tab you opened behind waits until you first look at it.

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
- **Reader mode** (Sultan menu): adjust the font, text size, column width, line spacing and colours. The per-site setting under Video and sound controls whether Sultan remembers these choices.
- **Addresses and cards**: fill in order forms with one click. Saved encrypted; only the last 4 digits of a card are ever shown, and the security code (CVC) is never saved. Settings > Privacy and blocking > *Addresses and cards*.
- **55 interface languages**. Sultan starts in English. Choose a language or **Windows language** under **Settings > Language and writing**. Arabic, Persian, Hebrew and Urdu use right-to-left text. Choose the sidebar side independently.
- When available, **Search image with Google Lens** in the image menu sends the image’s address to Google.

**Private videos**
- Private videos are encrypted with your password (AES-256-GCM, in 1 MB pieces) and kept in Sultan's own folder. Other people using your PC can see that there are files, but can't play them, not even with another video player: they only play inside Sultan, and only while it's unlocked. The list of titles is encrypted too.
- The film icon in the sidebar lists them: click to play (with seeking; it carries on where you stopped), pencil to rename, arrow to export a normal copy (for example to a USB stick), X twice to delete.
- The search box finds videos by title.
- **Add from your PC…** copies videos you already have (MP4, M4V, WebM, MOV) into Private videos. The originals stay where they were, so delete them yourself if you only want the private copy.
- Exporting a video whose sound came separately gives two files, the picture and the sound (VLC can play them together).
- They're not in the backup file (they'd make it huge). Erase Sultan and the 5-wrong-passwords wipe delete them too.

**Downloads**
- Files go straight to your Downloads folder; choose another one under **Settings > Downloads**. Microsoft Defender checks every finished file, and Sultan won't open one with a threat unless you decide to keep it at your own risk.
- Press **Ctrl+J** or the button at the top right to search this session’s transfers by filename or browse by day. Check speed and estimated time when available, pause, resume or cancel. Retry supported failed or cancelled web downloads. Custom streams, private videos and blob links cannot be retried this way.
- Open a completed file, reveal it in its folder or drag it to the desktop. Cleaner can remove completed entries from the list while transfers continue.
- Sultan asks before keeping risky program files when **Settings > Downloads > Ask before risky downloads** is on. The Windows taskbar shows download progress; closing Sultan during a transfer asks first. See [Manage downloads](docs/downloads.md).

**Browsing**
- Pick your search engine under Settings > Tabs and interface from Google (the default), DuckDuckGo, Brave Search, Bing or Startpage. The address bar, the Sultan page and right-click searches all follow it.
- New tabs and the Home button open your search engine's home page (google.com by default). Quick setup switches new tabs to the Sultan page instead.
- Address-bar suggestions as you type: a search, open tabs ("Switch to tab"), favorites, Watch later, and pages from this session. Arrow keys and Enter pick one.
- Favorites searches across folders. Watch later offers a search box for longer lists.
- **Ctrl+H** opens History. Search titles and addresses or filter by local date. Confirm before deleting a visit or matching results. **Keep history** starts on and stores visits encrypted between unlocks. With it off, locking forgets this session’s history.
- Every tab keeps its name, however many are open. When they no longer fit, the mouse wheel scrolls the strip. Drag tabs to reorder them, and hold one at either end to scroll to places out of view. **Settings > Look and feel > Tab position** puts them in a column on the side.
- Right-click an unpinned tab to group it. Name, colour, fold or reopen the group. Use **Compact tabs** in Settings to show icons only. Right-click a tab to close duplicates or tabs to its left or right in the current workspace.
- **Ctrl+F** offers case matching, whole words and highlighting. The icon beside the address opens site information, permissions and zoom.
- **Reopen my tabs after unlocking** is off by default under **Settings > Tabs and interface**. When enabled, Sultan saves a list of up to 500 web tabs while you browse and on lock, so a crash or power cut doesn't lose them. The selected tab loads and the rest wait until needed. Pinned tabs are stored separately. Panic skips regular session recovery.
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
- Find normally uses Electron search. On protected pages that never return a result, the bar displays “Not available.” Whole words and single highlighting search visible top-level HTTP(S) text, excluding frames, form fields and shadow trees. Press **Esc** to return to the previous focus.

- The ad blocker stops ads loading, hides the boxes the filter lists know about, and folds away the empty space a blocked ad frame or picture leaves behind. A site that builds ads in an unusual way can still leave a gap now and then.
- Theater mode enlarges the site's whole player, keeping its own buttons, including players embedded from another site. Press Esc or Alt+T to leave. A very unusual player may still not fit perfectly.
- The blurred cover and screenshot protection deter casual snooping; they don't stop someone watching your screen in person.
- Sultan uses the castLabs build of Electron. Check **Settings > About** to see your installed engine version.
- Pause-on-unplug needs Windows to list your headphones as their own audio device. Bluetooth and USB headphones always are; on some laptops, wired headphones in the headphone jack share the speakers' device and won't trigger it.
- Sultan keeps your browsing private from other people using your PC and makes you much harder for sites and trackers to follow. It doesn't hide your IP address from the sites you visit or your internet provider: use a VPN or Tor for that.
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

The language build should report no missing lines. The catalogue check covers all 55 languages. Appearance uses simulated Electron services in English, German and Arabic. Append `--all-languages` to the appearance command for the full language run. The smoke test starts the actual app with a temporary profile. See [the Windows checklist](WINDOWS-CHECKLIST.md) for all suites, manual checks and pass criteria, and [the restore benchmark](test/PERFORMANCE.md) for the comparison checkout.

For a manual check, start Sultan with a fresh test profile. Keep the printed folder path so you can remove the test data after closing Sultan.

```powershell
$profileDir = Join-Path $env:TEMP "sultan-ui-$(New-Guid)"
Write-Output $profileDir
npm start -- "--user-data-dir=$profileDir"
```

Use this profile for [the manual checks](WINDOWS-CHECKLIST.md#manual-checks). Start with sounds off. After enabling them, listen for a single manual lock cue and a silent unlock. Record failures before moving on to the release decision.

### Running and packaging Sultan

**How releases work.** Every push to `main` runs `.github/workflows/release.yml` on GitHub's Windows machines. If the version in `package.json` is new, it tags it, builds the installer, uploads it with `latest.yml` to a new release, and publishes it. Installed copies (`electron-updater`) find it from there. A push without a new version number builds nothing. The release text says what's new when there is a file `release-notes/<version>.md` (for example `release-notes/2.5.0.md`): write it before raising the version. Without one, the release only has the install instructions.

**Run from source.** Install Node.js LTS, then in this folder run `npm install` and `npm start` (the first start downloads the Electron engine, about 100 MB). On Windows, `Start Sultan.bat` does the same with a double-click. Data is stored in `%APPDATA%\Sultan`, the same place the installed app uses. A copy run from source never updates itself; only the installed app does.

**Engine checks.** The daily workflow in `.github/workflows/engine-update.yml` checks for new castLabs builds. It runs the native smoke test before updating the engine. A failed check opens an issue.

**Build an installer locally.** `npm run dist` creates `dist\Sultan-Setup-x.y.z.exe`. If it fails with "Cannot create symbolic link", turn on Developer Mode in Windows Settings or use an Administrator terminal.
