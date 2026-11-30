// Findora search layer.
//
// Today Findora searches only the products YOU saved. When you later connect an
// authorized data source (affiliate feed or your own Python backend), set
// LIVE_API_BASE_URL below. The popup needs no other change.
//
// The server must answer GET {LIVE_API_BASE_URL}/v1/products/search?q=... with JSON:
//   [{ "title": "...", "price": 34999, "currency": "INR", "site": "example.in", "url": "https://..." }]
//
// If you set it, also add the server address to "host_permissions" in manifest.json.

import { listProducts } from "./storage.js";

export const LIVE_API_BASE_URL = "";

export function isLiveSearchAvailable() {
  return LIVE_API_BASE_URL !== "";
}

// Search the products saved in this browser. Every word typed must appear in the title.
async function searchSaved(query) {
  const items = await listProducts();
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return items;
  return items.filter((item) => words.every((word) => item.title.toLowerCase().includes(word)));
}

// Ask the connected data source for products (only used when it is configured).
async function searchLive(query) {
  const url = new URL("/v1/products/search", LIVE_API_BASE_URL);
  url.searchParams.set("q", query);

  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("data source returned status " + response.status);

  const rows = await response.json();
  return rows.map((row) => ({
    title: String(row.title),
    price: typeof row.price === "number" ? row.price : null,
    currency: row.currency || "INR",
    site: String(row.site || ""),
    url: String(row.url || ""),
    savedAt: null,
    source: "api",
  }));
}

// Main entry point used by the popup.
export async function searchProducts(query) {
  const items = await searchSaved(query);
  const liveConnected = isLiveSearchAvailable();
  let liveError = null;

  if (liveConnected && query.trim()) {
    try {
      items.push(...(await searchLive(query)));
    } catch (error) {
      liveError = error.message;
    }
  }

  return { items, liveConnected, liveError };
}
