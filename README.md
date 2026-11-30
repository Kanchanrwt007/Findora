# Findora — Find Better. Buy Smarter.

A Chrome extension (Manifest V3, plain HTML/CSS/JavaScript, no Node.js) that helps you compare products you find while shopping online in India.

## What version 1.0 does

- **Detect** the product on the page you are viewing: title, price, site.
- **Save** detected products inside your own browser.
- **Search** your saved products.
- **Compare** 2–3 saved products side by side, with the lowest saved price highlighted.

## What it does not do (yet)

- It does **not** fetch live prices from other shops. No data source is connected, so the Compare tab says so.
- It does **not** show ratings, reviews, sellers, delivery or return policies. Those need authorized data sources.
- It does **not** scrape websites. It only reads the page you are looking at, when you click Detect.

## Folder structure

```
Findora/
├── README.md              This file
└── extension/             Load THIS folder into Chrome
    ├── manifest.json      Extension ID card: name, version, permissions
    ├── popup.html         Structure of the popup window
    ├── popup.css          Colours and layout (change colours at the top)
    ├── popup.js           Popup behaviour: detect, save, search, compare
    ├── extractor.js       Reads title and price from the current page
    ├── storage.js         Saves products in the browser (chrome.storage)
    ├── api.js             Search layer; the place to plug in a real data source
    └── assets/            Toolbar icons
```

## Install in Chrome (Windows)

1. Open VS Code → **File → Open Folder** → choose the `Findora` folder.
2. Open Chrome and go to `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the **extension** folder (not `Findora`).
5. Click the puzzle-piece icon in the toolbar and **pin** Findora.
6. Open a product page (for example on Amazon.in) and click the Findora icon → **Detect Current Product**.

After changing any file: go to `chrome://extensions`, click the reload arrow on the Findora card, then reopen the popup.

## How detection works

`extractor.js` tries three readers in order and uses the first that finds a product:

1. **Amazon page layout** (checked on Amazon.in).
2. **JSON-LD product data**, which many shops publish for search engines.
3. **Page metadata**, used only when the page declares itself a product.

If a shop shows "No product details found", open DevTools (right-click the title → Inspect), find the title and price labels, and add a reader for that shop in `extractor.js`.

## Privacy and security

- Permissions: `activeTab` (read the tab you click on), `scripting` (inject the reader on click), `storage` (save your products). No host permissions, no always-on scripts.
- Saved products stay in your browser. Nothing is sent anywhere.
- Website text is shown with `textContent`, never `innerHTML`.
- Saved addresses drop tracking codes and search terms (origin + path only).

## Planned growth

- **Data sources:** use authorized APIs or affiliate product feeds. Set `LIVE_API_BASE_URL` in `api.js` and add the server to `host_permissions`.
- **Python backend (FastAPI):** serve `GET /v1/products/search?q=...` returning JSON; the format is documented at the top of `api.js`.
- **MySQL:** store products and price history behind the backend.
- **Later:** product matching, review analysis, price tracking, value score.

## Common errors

| Problem | Fix |
| --- | --- |
| "Manifest file is missing or unreadable" | You selected `Findora` instead of `extension`. |
| Red **Errors** button on the card | Click it, read the message, and check the named file. |
| Detect says it cannot read this page | Open a normal `https://` shopping page, not a `chrome://` page. |
| "No product details found" | You may be on a search or home page. Open one product. |
| Changes do not appear | Click the reload arrow on `chrome://extensions`. |
