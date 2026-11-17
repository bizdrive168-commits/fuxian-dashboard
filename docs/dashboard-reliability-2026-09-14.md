# Dashboard reliability — 14 September 2026

Deployed to https://shopee-dashboard-delta.vercel.app/dashboard.

- Calendar dates use Asia/Bangkok; daily database keys remain UTC midnight. Actual order timestamps use Thai day boundaries.
- Each period-dependent card has dates and channel labels. No daily product/campaign history exists: cumulative snapshots are excluded instead of being displayed as today's values.
- Weekly comparisons are collapsed and explicitly use their own period.
- Removed browser-upload override of combined marketplace totals. Switching filters aborts old requests and clears old figures. Errors/timeouts release the refresh button.
- Charts aggregate channels by full calendar date. Missing rows are distinguished from zero sales. Profit is labelled as estimated; store revenue/ad spend is MER, not attributed ROAS.
- Sync only replaces dates actually received, transactionally, preserving gaps. Sync logs now record createdAt.
- Shopee and Lazada collectors use logged-in Chrome via dashboard_chrome.py; default browser is fuxianoffice@gmail.com (SHOPEE_SYNC_BROWSER overrides it). No credentials are stored in the helper.
- Those two launchd jobs refresh hourly; recent-success suppression lasts 55 minutes. Shopee's scheduled job collects 30 days of metrics. Browser and Mac must be running.
- All three marketplace collectors now post to delta, replacing the legacy pearl endpoint.

Verified: 12 Node tests, 2 Python regression tests, TypeScript, production build, browser error recovery, and live API date filtering. Recovered Shopee sales/ads and Lazada sales through 14 September. Lazada ads endpoint rejects today's date; latest ads are 13 September, preserved and visibly flagged where missing.

TikTok follow-up completed after the user logged in. The collector now captures signed Compass responses in the logged-in browser and replays daily ads requests from that same session. It synced 30 shop days and 30 ad days through 14 September; installed the hourly metrics job with 55-minute recent-success suppression. Four regression tests cover selected versus comparison intervals, invalid/missing data, preserving ads when unavailable, and refusing to substitute ad revenue for shop sales. The metrics command does not send Telegram messages.
