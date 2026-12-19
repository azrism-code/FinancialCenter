# Financial Center — PWA v1.8.1

Live app: https://azrism-code.github.io/FinancialCenter/

The deployed app is in `docs/` (GitHub Pages), with Firebase Google authentication and Firestore portfolios per user. `worker/` is the Cloudflare market-data relay, deployed by GitHub Actions. The older framework prototype outside `docs/` is not the deployed PWA.

- Open a portfolio or watchlist card to add symbols, import CSV or reorder by handle. Swipe elsewhere to scroll. JSON snapshots create new portfolios.
- Use the dashboard order button to reorder investments and watchlists within their groups. Stock rows and portfolio rows support arrow controls and drag handles. Each order syncs with the account.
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

Serve `docs/` locally with `python -m http.server 8765 --directory docs`. Market requests require the deployed origin, so use the mocked UI test locally. Run core checks with `node --test tests/*.test.*`.

Run `node tests/ui-market-data.cjs`, `node tests/ui-portfolios.cjs` and `node tests/ui-order.cjs` with the local server running and Playwright available. See `worker/README.md` for API behavior, deployment and UI checks. Do not commit portfolio exports or API keys. Background alerts and push notifications are not implemented.
