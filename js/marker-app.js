/* =========================================================
   marker-app.js
   Wires up the two <a-marker> elements to:
     1) live nutrition data (Open Food Facts) — fetched once per
        marker and cached, so re-detections don't re-fetch.
     2) a portion-size slider that scales the 3D model AND
        recalculates the displayed nutrition proportionally
        (a small bonus "complex interaction" on top of the
        Option A live-data requirement).
   ========================================================= */

(function () {
  const FOOD_CARDS = {
    burger: { markerId: "markerBurger", rigId: "burgerRig", searchTerm: "cheeseburger" },
    salad: { markerId: "markerSalad", rigId: "saladRig", searchTerm: "greek salad" },
  };

  const statusPill = document.getElementById("statusPill");
  const hint = document.getElementById("hint");
  const nutriCard = document.getElementById("nutriCard");
  const portionSlider = document.getElementById("portionSlider");
  const portionVal = document.getElementById("portionVal");

  let activeCardKey = null;
  let activeNutrition = null; // normalised OFF data for the currently-shown card
  const nutritionCache = {}; // keyed by card key ("burger" | "salad")

  Object.entries(FOOD_CARDS).forEach(([key, cfg]) => {
    const markerEl = document.getElementById(cfg.markerId);

    markerEl.addEventListener("markerFound", async () => {
      statusPill.textContent = "Tracking: " + key;
      statusPill.classList.add("tracking");
      hint.style.display = "none";
      window.FoodAudio.scanChirp();

      activeCardKey = key;
      portionSlider.value = 100;
      portionVal.textContent = "100%";

      if (nutritionCache[key]) {
        showNutrition(nutritionCache[key]);
        return;
      }

      try {
        const data = await window.OffAPI.bestMatch(cfg.searchTerm);
        if (data) {
          nutritionCache[key] = data;
          if (activeCardKey === key) showNutrition(data);
        }
      } catch (e) {
        console.warn("Nutrition fetch failed for", key, e);
      }
    });

    markerEl.addEventListener("markerLost", () => {
      if (activeCardKey === key) {
        statusPill.textContent = "Point camera at a card";
        statusPill.classList.remove("tracking");
        hint.style.display = "block";
        nutriCard.classList.remove("show");
        activeCardKey = null;
        activeNutrition = null;
      }
    });
  });

  function showNutrition(data) {
    activeNutrition = data;
    document.getElementById("nName").textContent = data.name;
    document.getElementById("nBrand").textContent = data.brand || "Open Food Facts";
    const badge = document.getElementById("nGrade");
    badge.textContent = data.grade === "?" ? "?" : data.grade.toUpperCase();
    badge.style.background = window.OffAPI.gradeColor(data.grade);

    applyPortion(1);

    const maxG = Math.max(data.protein, data.carbs, data.fat, 1);
    document.getElementById("barProtein").style.flex = Math.max(data.protein, 0.2);
    document.getElementById("barCarbs").style.flex = Math.max(data.carbs, 0.2);
    document.getElementById("barFat").style.flex = Math.max(data.fat, 0.2);

    nutriCard.classList.add("show");
  }

  function applyPortion(fraction) {
    if (!activeNutrition) return;
    document.getElementById("nKcal").textContent = Math.round(activeNutrition.kcal * fraction);
    document.getElementById("nProtein").textContent = Math.round(activeNutrition.protein * fraction * 10) / 10 + "g";
    document.getElementById("nCarbs").textContent = Math.round(activeNutrition.carbs * fraction * 10) / 10 + "g";
    document.getElementById("nFat").textContent = Math.round(activeNutrition.fat * fraction * 10) / 10 + "g";
  }

  portionSlider.addEventListener("input", () => {
    const pct = parseInt(portionSlider.value, 10);
    portionVal.textContent = pct + "%";
    applyPortion(pct / 100);

    // scale whichever rig is currently tracked, on top of the marker's own scale
    const rigId = activeCardKey ? FOOD_CARDS[activeCardKey].rigId : null;
    if (rigId) {
      const scale = 0.28 * (pct / 100);
      document.getElementById(rigId).setAttribute("scale", `${scale} ${scale} ${scale}`);
    }
  });
})();
