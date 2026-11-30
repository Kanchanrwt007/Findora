// Findora storage: remembers the products you save, inside your own browser.
// Uses chrome.storage.local, so nothing leaves your computer.

const KEY = "findora.saved";
const MAX_ITEMS = 50;

// Returns every saved product, newest first.
export async function listProducts() {
  const data = await chrome.storage.local.get(KEY);
  return Array.isArray(data[KEY]) ? data[KEY] : [];
}

// Saves a product. If the same page was saved before, its copy is replaced.
export async function saveProduct(product) {
  const items = await listProducts();
  const index = items.findIndex((item) => item.url === product.url);

  if (index >= 0) {
    items[index] = product;
  } else {
    items.unshift(product);
  }

  const trimmed = items.slice(0, MAX_ITEMS);
  await chrome.storage.local.set({ [KEY]: trimmed });
  return { items: trimmed, updated: index >= 0 };
}

// Removes one saved product, found by its page address.
export async function removeProduct(url) {
  const items = await listProducts();
  await chrome.storage.local.set({ [KEY]: items.filter((item) => item.url !== url) });
}
