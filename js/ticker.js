/* =========================================================
   ticker.js
   Populates the landing page's scrolling strip with real,
   live-fetched nutrition facts — a small proof, right on the
   homepage, that this project talks to a genuine external API
   rather than showing static/mock data.
   ========================================================= */

(async function () {
  const el = document.getElementById("ticker");
  const terms = ["cheddar cheese", "banana", "greek yogurt", "orange juice", "olive oil", "brown rice"];

  try {
    const results = await Promise.allSettled(terms.map((t) => window.OffAPI.bestMatch(t)));
    const items = results
      .filter((r) => r.status === "fulfilled" && r.value)
      .map((r) => r.value);

    if (!items.length) throw new Error("no items");

    const html = items
      .map(
        (p) =>
          `<span><b>${escapeHtml(p.name)}</b> · ${p.kcal} kcal/100g · Nutri-Score ${p.grade.toUpperCase()}</span>`
      )
      .join("");

    // duplicate the content so the CSS marquee (-50%) loops seamlessly
    el.innerHTML = html + html;
  } catch (e) {
    el.innerHTML = "<span>Live feed unavailable right now — Open Food Facts may be rate-limiting this network. The AR pages fetch data independently and will still work.</span>";
  }

  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
})();
