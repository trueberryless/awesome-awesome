---
"awesome-awesome": patch
---

Fixes entries of `awesome import` losing their title, description and section, or leaving the list because of the thresholds. Entries imported with an earlier version aren't marked in `data/state.json`, so add `"imported": true` to those you want to keep as they are.
