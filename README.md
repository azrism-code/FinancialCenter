# Financial Center — PWA v1.13.0

Live app: https://azrism-code.github.io/FinancialCenter/

The deployed app is in `docs/` (GitHub Pages), with Firebase Google authentication and Firestore portfolios per user. `worker/` is the Cloudflare market-data relay, deployed by GitHub Actions. The older framework prototype outside `docs/` is not the deployed PWA.

- Open a portfolio or watchlist card to add symbols, import files or reorder by handle. Swipe elsewhere to scroll.
- In סידור מניות, tap a checkbox or a stock name. Selections survive reordering and quote updates. Select all, clear or confirm removal of the selected entries and their alerts in the current list. Leaving sorting or switching portfolios clears the selection.
- Settings imports files into the named portfolio. The file picker allows any MIME type. The app checks the selected file locally, previews it, and only applies changes after confirmation. Use one visible worksheet per import. Excel imports use stored values and dates. Password-protected files are unsupported. Plain symbol lists add missing securities without changing existing quantities or costs.
- Inside a watchlist use ייבוא to paste a column from Excel, paste comma-separated tickers, or load XLSX, XLS, CSV, TXT or JSON. The dialog previews additions, duplicates and skipped entries before applying. It accepts numeric Israeli security IDs and US symbols. CSV can contain a Symbol, Ticker, סימול or מספר נייר column. JSON accepts an array of tickers, an array of instrument records, or an object containing symbols or items.
- Choose מיזוג תאריכי קנייה בלבד to update only purchase dates of existing entries in the selected list. This is preselected for matching dated rows in Excel or CSV. Preview dates before applying. Empty, invalid or future dates, sales, ambiguous matches and conflicting dates are skipped. Multiple lots require a unique quantity match with cost when provided. The merge never adds, removes or reorders instruments. Watchlist dates are visible in details and excluded from public watchlist exports.
- Other list imports default to appending new instruments. Select replacement to follow the incoming order and remove missing instruments and their alerts after a separate confirmation. Existing entries keep their positions on append. Invalid rows block replacement. Imported position fields are ignored. An app snapshot can also create a separate portfolio. The watchlist CSV and JSON buttons export the entire list, including names, native currencies, security numbers and last known prices when available.
- The import preview shows additions, matching entries and removals. A list of symbols preserves position data for matching securities. For holdings tables choose הוספה ועדכון אחזקות to also update existing quantities and costs. Replacement applies incoming position fields as well. Full investment JSON backups still restore into a separate portfolio.
- `js/listings.js` interprets exchange and trading currency columns, local security numbers and symbols. US listings use their ticker on Yahoo in automatic mode. A broker serial alongside a US ticker is ignored. US rows without an identifiable ticker are skipped. Loading a portfolio repairs recognized legacy misclassifications, discarding mismatched cached quotes.
- Settings exports the selected portfolio as UTF-8 CSV with a BOM for Excel or as a version 1 JSON snapshot. Tables merge by symbol in the selected portfolio. An investment snapshot creates a separate portfolio with alerts. Neither export contains provider credentials or cached charts.
- Portfolio open dates and purchase dates are optional. Enter them in Edit portfolio or the holding editor. Additional purchases use a quantity-weighted cost. The app tracks current holdings, not a tax ledger. CSV supports Purchase Date, Trade Date, Portfolio Open Date, ISO dates, DD/MM/YYYY and YYYYMMDD. Date or Price Date is the quote date only. Multiple buys are preserved in Purchase Lots. Sales reduce quantity and leave the date blank if the remaining lots are ambiguous.
- Prices and average costs use native quote units (ILA for agorot). CSV reports value and gain in Value Currency (ILS or USD). Only display totals are rounded. Quote prices and percentages retain their decimals.
- When available, Yahoo US premarket and after-hours moves appear below the daily change relative to the regular close. They do not change valuations. The display toggle in Settings applies to this device.
- Use the dashboard order button to reorder investments and watchlists within their groups. Stock rows and portfolio rows support arrow controls and drag handles. Each order syncs with the account.
- In automatic mode the app recovers US tickers embedded in supported broker names on load and import. Israeli and US flags reflect the trading market. If a repaired ticker is already present both entries remain and the alias is flagged for review. A matching date import skips ambiguous duplicates.
- Israeli securities show the name above the local security number. Gains, losses and unchanged values have consistent colors in light and dark modes.
- A local holding draft can prefill the add form via a URL fragment containing holding, qty and avg. The user chooses the investment portfolio and saves explicitly. Do not publish private links.
- One account-wide ILS/USD selector for summaries and charts. Position rows retain native values, with Israeli agorot shown as shekels.
- Each investment card displays unrealized gain and percentage for current holdings. Market value and cost use the same USD/ILS rate. Historical FX effects, realized trades, fees and dividends are excluded. Missing quotes, unsupported currencies or missing cost cannot produce a partial return.
- The Worker supplies the USD/ILS rate. Cached fallback is labelled and expires after seven days.
- Account provider preference: automatic (Yahoo first), Yahoo, or Tiingo.
- Connection comparison in Settings; Tiingo keys remain device-local.
- Daily change uses the previous session from the same provider; extended-hours prices appear separately.
- Intraday stock/portfolio charts with time and price ticks. Charts load for visible stocks and holdings.
- Reimport preserves provider prices. Failed updates retain the last value with its source/date and an error.
- Yahoo index and exchange-suffixed symbols are accepted. Different holding currencies are not silently summed.

## PWA source layout

GitHub Pages serves `docs/` directly. Editing a single file needs no bundling or compilation. The HTML shell orders classic scripts, which share the existing application state. Firebase uses a module for its SDK imports.

- `css/` contains base styles, themes, portfolio layout and transfer controls.
- `js/state.js` holds application state and persistence. `js/app.js` handles navigation and rendering. `js/portfolios.js`, `js/lists.js`, `js/stock.js`, `js/editor.js` and `js/alerts.js` provide the views.
- `js/transfers.js` handles import dialogs and downloads. `js/watchlists.js` normalizes symbols and handles watchlist files. `portfolio-io.js` handles investment snapshots and shared CSV helpers.
- `js/import-files.js` reads tables and delegates Excel parsing to `js/excel-reader.js`. The worker loads the local [SheetJS CE 0.20.3 browser distribution](https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js) from `vendor/` under the included Apache 2.0 license (SHA-256 `cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41`). No runtime CDN dependency.
- `js/metrics.js`, `js/charts.js` and `valuation.js` calculate and display values. `quotes.js` calls the market data relay.
- `sw.js` revalidates static assets individually with HTTP validators and caches the shell for offline loading. Sign-in, synchronization and live quotes require connectivity. When adding or removing a static asset, update the shell list and cache version in `sw.js` and run the shell test.

## Local verification

Serve `docs/` locally with `python -m http.server 8765 --directory docs`. Market requests require the deployed origin, so use the mocked UI test locally. Run core checks with `node --test tests/*.test.*`.

Run each `tests/ui-*.cjs` script using Node and Playwright while the local server is running. See `worker/README.md` for API behavior, deployment and UI checks. Do not commit portfolio exports or API keys. Background alerts and push notifications are not implemented.
