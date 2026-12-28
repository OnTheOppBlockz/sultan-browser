# JOBS-325 #3 — shorter everyday copy

The status key at line 994 now says "List full: {count} queued" (25 English characters, formerly 26). It names the list limit, not disk capacity. The matching call site changes only this literal; the placeholder, status timing, and sync logic are unchanged. Each locale preserves the count token. Review translations before merging.

| HELP-20 row | Outcome |
| --- | --- |
| 1 | Unchanged: the proposed recovery warning is longer and depends on whether recovery exists. |
| 2 | Unchanged: the preservation instructions add length; keep the existing damaged-file and no-overwrite warning. |
| 3 | Unchanged: the proposed backup-password guidance is longer. |
| 6 | Changed: full-list queue rather than ambiguous space. |
| 9 | Unchanged: the explicit no-safety-verdict clause makes the text longer. |
| 10 | Unchanged: the proposed next step is longer and requires testing unavailable-retry context. |
| 12 | Unchanged: the proposed audio-output guidance is longer. |
| 18 | Unchanged: the proposed search/check-file guidance is longer. |

No changes to sync behavior. No release or workflow changes.
