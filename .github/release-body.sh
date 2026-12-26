#!/bin/bash
# Release text: heading, what's new (from release-notes/<version>.md if there is one), how to update or install.
n="$1"; f="$2"
echo "## Sultan $n"
echo
if [ -n "$f" ] && [ -f "$f" ]; then cat "$f"; echo; echo "### Update"; echo; fi
echo "**Already have Sultan?** Nothing to do. It downloads this update by itself and shows *\"Sultan $n is ready\"*. Click **Restart now**, or it installs the next time you close Sultan. Your password, favorites, logins and settings are kept."
echo
echo "**Installing for the first time?**"
echo "1. Under **Assets** below, download **Sultan-Setup-$n.exe** and open it."
echo "2. If Windows says *\"Windows protected your PC\"*, click **More info**, then **Run anyway** (only on the first install)."
echo "3. Start Sultan from the desktop icon, create your password, then make a recovery key in Settings."
echo
echo "Full guide: https://github.com/OnTheOppBlockz/sultan-releases#readme"
