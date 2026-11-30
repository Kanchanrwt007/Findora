// Findora page reader.
// Chrome injects this file into the CURRENT tab only when you click "Detect".
// It reads what is already on the page you are viewing (no extra network requests)
// and hands the result back to the popup.

(() => {
  // Collapse messy whitespace into single spaces.
  const clean = (text) => (text || "").replace(/\s+/g, " ").trim();

  // Turn "34,999." or "₹34,999.00" into the number 34999.
  function parsePrice(value) {
    if (value === null || value === undefined) return null;
    const match = String(value).replace(/,/g, "").match(/\d+(\.\d+)?/);
    return match ? Number(match[0]) : null;
  }

  // Reader 1: Amazon's own page layout (these names were checked on Amazon.in).
  function fromAmazon() {
    if (!/(^|\.)amazon\./.test(location.hostname)) return null;

    const titleEl = document.getElementById("productTitle");
    if (!titleEl) return null;

    const priceEl =
      document.querySelector(".priceToPay .a-price-whole") ||
      document.querySelector(".a-price .a-offscreen");

    return {
      title: clean(titleEl.textContent),
      price: parsePrice(priceEl ? priceEl.textContent : null),
      currency: location.hostname.endsWith("amazon.in") ? "INR" : null,
      source: "amazon",
    };
  }

  // Walk through JSON-LD data, including nested lists and "@graph" blocks.
  function* walk(node) {
    if (Array.isArray(node)) {
      for (const item of node) yield* walk(item);
    } else if (node && typeof node === "object") {
      yield node;
      if (node["@graph"]) yield* walk(node["@graph"]);
    }
  }

  // Reader 2: the structured "Product" data many shops publish for search engines.
  function fromJsonLd() {
    const scripts = document.querySelectorAll('script[type="application/ld+json"]');
    for (const script of scripts) {
      let data;
      try {
        data = JSON.parse(script.textContent);
      } catch {
        continue; // Ignore blocks that are not valid JSON.
      }
      for (const node of walk(data)) {
        const types = [].concat(node["@type"] || []);
        if (!types.includes("Product") || !node.name) continue;

        const offer = [].concat(node.offers || [])[0] || {};
        const rawPrice = offer.price !== undefined ? offer.price : offer.lowPrice;

        return {
          title: clean(node.name),
          price: parsePrice(rawPrice),
          currency: offer.priceCurrency || null,
          source: "json-ld",
        };
      }
    }
    return null;
  }

  function meta(name) {
    const tag = document.querySelector(`meta[property="${name}"], meta[name="${name}"]`);
    return tag ? clean(tag.getAttribute("content")) : null;
  }

  // Reader 3: social-sharing metadata, used only if the page says it is a product.
  function fromMeta() {
    const title = meta("og:title");
    const priceText = meta("product:price:amount") || meta("og:price:amount");
    const looksLikeProduct = /product/i.test(meta("og:type") || "") || priceText;
    if (!title || !looksLikeProduct) return null;

    return {
      title,
      price: parsePrice(priceText),
      currency: meta("product:price:currency") || meta("og:price:currency"),
      source: "meta",
    };
  }

  // The popup calls this after injecting the file.
  window.__findora = {
    extract() {
      const found = fromAmazon() || fromJsonLd() || fromMeta();
      if (!found) return null;

      return {
        ...found,
        site: location.hostname.replace(/^www\./, ""),
        // Origin + path only: drops tracking codes and search terms from the address.
        url: location.origin + location.pathname,
      };
    },
  };
})();
