/* =========================================================
   off-api.js
   Thin wrapper around the free, keyless Open Food Facts REST API.
   Docs: https://openfoodfacts.github.io/openfoodfacts-server/api/
   No API key or auth is required for read operations.

   This file is a plain (non-module) script so it can be shared,
   unchanged, by marker.html (classic scripts) and markerless.html
   (ES module page) alike — it just attaches window.OffAPI.
   ========================================================= */

window.OffAPI = (function () {
  const BASE = "https://world.openfoodfacts.org";

  // simple in-memory cache so repeated marker detections / re-searches
  // don't hammer the API (also avoids the 429/503 rate limits OFF applies).
  const cache = new Map();

  /**
   * Free-text search by product name. Uses the legacy but still-supported
   * cgi/search.pl endpoint, since the newer /api/v2/search endpoint only
   * supports structured tag filters, not free-text search.
   */
  async function searchByName(term, pageSize = 6) {
    const key = "search:" + term.toLowerCase();
    if (cache.has(key)) return cache.get(key);

    const url =
      `${BASE}/cgi/search.pl?search_terms=${encodeURIComponent(term)}` +
      `&search_simple=1&action=process&json=1&page_size=${pageSize}` +
      `&fields=product_name,brands,nutriments,nutriscore_grade,code`;

    const res = await fetch(url);
    if (!res.ok) throw new Error("Open Food Facts search failed: " + res.status);
    const data = await res.json();
    const products = (data.products || []).filter(
      (p) => p.product_name && p.nutriments && p.nutriments["energy-kcal_100g"] != null
    );
    cache.set(key, products);
    return products;
  }

  /** Direct barcode lookup — precise, used for known/curated products. */
  async function getByBarcode(code) {
    const key = "code:" + code;
    if (cache.has(key)) return cache.get(key);

    const url = `${BASE}/api/v2/product/${code}.json?fields=product_name,brands,nutriments,nutriscore_grade,code`;
    const res = await fetch(url);
    if (!res.ok) throw new Error("Open Food Facts lookup failed: " + res.status);
    const data = await res.json();
    const product = data.status === 1 ? data.product : null;
    cache.set(key, product);
    return product;
  }

  /** Normalise the (fairly messy) OFF nutriment payload into what the UI needs. */
  function extractNutrition(product) {
    if (!product) return null;
    const n = product.nutriments || {};
    return {
      name: product.product_name || "Unknown item",
      brand: (product.brands || "").split(",")[0].trim(),
      kcal: round(n["energy-kcal_100g"]),
      protein: round(n["proteins_100g"]),
      carbs: round(n["carbohydrates_100g"]),
      fat: round(n["fat_100g"]),
      grade: (product.nutriscore_grade || "?").toLowerCase(),
      code: product.code || null,
    };
  }

  function round(v) {
    return typeof v === "number" ? Math.round(v * 10) / 10 : 0;
  }

  function gradeColor(grade) {
    const map = { a: "#2e7d32", b: "#8bc34a", c: "#f2a93b", d: "#e8672c", e: "#ff3b30" };
    return map[grade] || "#5b5d52";
  }

  /** Convenience: search then return the first usable normalised result. */
  async function bestMatch(term) {
    const list = await searchByName(term, 8);
    if (!list.length) return null;
    return extractNutrition(list[0]);
  }

  return { searchByName, getByBarcode, extractNutrition, gradeColor, bestMatch };
})();
