// Findora popup logic.
// Page text is always shown with textContent (never innerHTML), so a website
// cannot sneak code into the popup through a product title.

import { listProducts, saveProduct, removeProduct } from "./storage.js";
import { searchProducts } from "./api.js";

const MAX_COMPARE = 3;

const SOURCE_LABELS = {
  amazon: "the Amazon page layout",
  "json-ld": "the page's product data",
  meta: "the page's metadata",
};

const $ = (id) => document.getElementById(id);

const state = {
  detected: null, // the product just detected on the current page
  query: "", // text in the search box
  selected: new Set(), // page addresses ticked for comparison
  visible: [], // products currently listed in the Compare tab
};

/* ---------- Small helpers ---------- */

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatPrice(product) {
  if (product.price === null || product.price === undefined) return "Price not found";
  const symbol = product.currency === "INR" ? "₹" : product.currency ? product.currency + " " : "";
  return symbol + new Intl.NumberFormat("en-IN").format(product.price);
}

function formatDate(iso) {
  if (!iso) return "Live result";
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

// Only allow normal web links in the popup.
function safeUrl(url) {
  return /^https?:\/\//i.test(url) ? url : "#";
}

function showNotice(node, kind, text) {
  node.className = "notice " + kind;
  node.textContent = text;
}

async function updateBadge() {
  const items = await listProducts();
  $("countBadge").textContent = String(items.length);
}

/* ---------- Tabs ---------- */

function showView(name) {
  const isDetect = name === "detect";
  $("viewDetect").classList.toggle("hidden", !isDetect);
  $("viewCompare").classList.toggle("hidden", isDetect);
  $("tabDetect").classList.toggle("active", isDetect);
  $("tabCompare").classList.toggle("active", !isDetect);
  $("tabDetect").setAttribute("aria-selected", String(isDetect));
  $("tabCompare").setAttribute("aria-selected", String(!isDetect));
  if (!isDetect) renderCompare();
}

/* ---------- Detect ---------- */

function setLoading(isLoading) {
  $("detectBtn").disabled = isLoading;
  $("spinner").classList.toggle("hidden", !isLoading);
  $("detectLabel").textContent = isLoading ? "Reading page…" : "Detect Current Product";
}

function renderDetected(product) {
  const card = $("detectCard");
  card.replaceChildren();

  card.append(el("h2", "card-title", product.title));
  card.append(el("p", "card-price", formatPrice(product)));
  card.append(
    el("p", "card-meta", `${product.site} · read from ${SOURCE_LABELS[product.source] || "the page"}`)
  );

  const saveBtn = el("button", "btn small", "Save to compare");
  saveBtn.type = "button";
  saveBtn.addEventListener("click", onSave);
  card.append(saveBtn);

  card.classList.remove("hidden");
}

async function detectProduct() {
  const notice = $("detectNotice");
  notice.classList.add("hidden");
  $("detectCard").classList.add("hidden");
  $("detectEmpty").classList.add("hidden");
  state.detected = null;
  setLoading(true);

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id || !/^https?:/.test(tab.url || "")) {
      throw new Error("Open a shopping product page first. Findora cannot read browser pages like this one.");
    }

    // Step 1: inject the reader. Step 2: ask it for the product.
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["extractor.js"] });
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => window.__findora.extract(),
    });

    if (!result || !result.title) {
      showNotice(notice, "info", "No product details found on this page. Try an individual product page.");
      $("detectEmpty").classList.remove("hidden");
      return;
    }

    state.detected = result;
    renderDetected(result);
  } catch (error) {
    showNotice(notice, "error", error.message || "Something went wrong. Please try again.");
    $("detectEmpty").classList.remove("hidden");
  } finally {
    setLoading(false);
  }
}

async function onSave() {
  if (!state.detected) return;
  try {
    const product = { ...state.detected, savedAt: new Date().toISOString() };
    const { updated } = await saveProduct(product);
    showNotice(
      $("detectNotice"),
      "success",
      updated ? "Updated your saved copy of this product." : "Saved. Open the Compare tab to see it."
    );
    updateBadge();
  } catch (error) {
    showNotice($("detectNotice"), "error", "Could not save: " + error.message);
  }
}

/* ---------- Compare ---------- */

function productRow(item) {
  const row = el("label", "row");

  const box = document.createElement("input");
  box.type = "checkbox";
  box.checked = state.selected.has(item.url);
  box.addEventListener("change", () => {
    if (box.checked && state.selected.size >= MAX_COMPARE) {
      box.checked = false;
      showNotice($("compareNotice"), "info", `You can compare up to ${MAX_COMPARE} products at once.`);
      return;
    }
    if (box.checked) state.selected.add(item.url);
    else state.selected.delete(item.url);
    renderComparePanel();
  });

  const body = el("div", "row-body");
  body.append(el("div", "row-title", item.title));
  body.append(el("div", "row-meta", `${item.site} · ${formatDate(item.savedAt)}`));

  row.append(box, body, el("div", "row-price", formatPrice(item)));

  if (item.source !== "api") {
    const remove = el("button", "remove", "×");
    remove.type = "button";
    remove.title = "Remove from saved";
    remove.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      await removeProduct(item.url);
      state.selected.delete(item.url);
      updateBadge();
      renderCompare();
    });
    row.append(remove);
  }

  return row;
}

function renderComparePanel() {
  const panel = $("comparePanel");
  panel.replaceChildren();

  if (state.visible.length === 0) return;

  const chosen = state.visible.filter((item) => state.selected.has(item.url));
  if (chosen.length < 2) {
    panel.append(el("p", "hint", "Select 2 or 3 products above to compare them side by side."));
    return;
  }

  // Highlight the lowest price only when the prices share one currency.
  const priced = chosen.filter((item) => item.price !== null && item.price !== undefined);
  const sameCurrency = new Set(priced.map((item) => item.currency || "")).size === 1;
  const lowest = sameCurrency && priced.length > 1 ? Math.min(...priced.map((item) => item.price)) : null;

  const table = el("table");

  const head = el("tr");
  head.append(el("th"));
  for (const item of chosen) {
    const th = el("th");
    th.scope = "col";
    const link = el("a", "", item.title);
    link.href = safeUrl(item.url);
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.title = item.title;
    th.append(link);
    head.append(th);
  }
  const thead = el("thead");
  thead.append(head);

  const priceRow = el("tr");
  priceRow.append(Object.assign(el("th", "", "Price"), { scope: "row" }));
  for (const item of chosen) {
    const isBest = lowest !== null && item.price === lowest;
    const td = el("td", isBest ? "best" : "", formatPrice(item));
    if (isBest) td.append(el("span", "tag", "Lowest saved"));
    priceRow.append(td);
  }

  const siteRow = el("tr");
  siteRow.append(Object.assign(el("th", "", "Site"), { scope: "row" }));
  for (const item of chosen) siteRow.append(el("td", "", item.site || "—"));

  const dateRow = el("tr");
  dateRow.append(Object.assign(el("th", "", "Saved"), { scope: "row" }));
  for (const item of chosen) dateRow.append(el("td", "", formatDate(item.savedAt)));

  const tbody = el("tbody");
  tbody.append(priceRow, siteRow, dateRow);
  table.append(thead, tbody);

  const wrap = el("div", "table-wrap");
  wrap.append(table);
  panel.append(wrap);

  panel.append(
    el(
      "p",
      "hint",
      "Compared on price only, using the price Findora read on each date. Specs, reviews, delivery and seller details need an authorized data source."
    )
  );
}

async function renderCompare() {
  const list = $("productList");
  const notice = $("compareNotice");
  list.replaceChildren();

  let result;
  try {
    result = await searchProducts(state.query);
  } catch (error) {
    showNotice(notice, "error", "Could not load products: " + error.message);
    return;
  }

  const { items, liveConnected, liveError } = result;
  state.visible = items;
  state.selected = new Set([...state.selected].filter((url) => items.some((item) => item.url === url)));

  if (liveError) {
    showNotice(notice, "error", "The live data source failed (" + liveError + "). Showing saved products only.");
  } else if (liveConnected) {
    showNotice(notice, "info", "Showing your saved products and results from the connected data source.");
  } else {
    showNotice(
      notice,
      "info",
      "Live cross-site search isn't connected yet, so Findora searches only the products you've saved."
    );
  }

  if (items.length === 0) {
    const empty = el("div", "empty");
    if (state.query.trim()) {
      empty.append(el("p", "empty-title", "No saved products match your search"));
      empty.append(el("p", "", "Try fewer words, or clear the search box."));
    } else {
      empty.append(el("p", "empty-title", "Nothing saved yet"));
      empty.append(el("p", "", "Detect a product on a shopping page, then choose Save to compare."));
    }
    list.append(empty);
  } else {
    for (const item of items) list.append(productRow(item));
  }

  renderComparePanel();
}

/* ---------- Start-up ---------- */

$("detectBtn").addEventListener("click", detectProduct);
$("tabDetect").addEventListener("click", () => showView("detect"));
$("tabCompare").addEventListener("click", () => showView("compare"));

$("searchForm").addEventListener("submit", (event) => {
  event.preventDefault();
  state.query = $("searchInput").value;
  showView("compare");
});

$("searchInput").addEventListener("input", () => {
  state.query = $("searchInput").value;
  if (!$("viewCompare").classList.contains("hidden")) renderCompare();
});

updateBadge();
