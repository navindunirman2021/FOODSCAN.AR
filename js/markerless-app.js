/* =========================================================
   markerless-app.js  (ES module)
   Markerless AR using the raw WebXR Device API (not a framework
   wrapper) so hit-testing is fully visible for the report:
     - navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test'], ... })
     - XRHitTestSource against the viewer reference space
     - a reticle mesh placed at the latest hit pose each frame

   Advanced requirement covered: Option A (live REST data from
   Open Food Facts dynamically alters the 3D content: macro bar
   heights + nutrition panel) PLUS a bonus Option B interaction
   (tap-to-place / tap-to-relocate + two-finger drag to rotate +
   a portion slider that rescales the model and recalculates the
   displayed nutrition proportionally).
   ========================================================= */

import * as THREE from "three";
import { ARButton } from "three/addons/webxr/ARButton.js";
import { buildBurger, buildSalad, buildMacroBars } from "./models.js";

let renderer, scene, camera;
let reticle, controller;
let hitTestSource = null;
let hitTestSourceRequested = false;
let placedGroup = null;
let currentModelType = "burger";
let currentNutrition = null;
let portionFraction = 1;

const statusPill = document.getElementById("statusPill");
const placeHint = document.getElementById("placeHint");
const overlay = document.getElementById("overlay");
const gestureLayer = document.getElementById("gestureLayer");

init();

async function init() {
  const supported = navigator.xr && (await navigator.xr.isSessionSupported("immersive-ar"));
  if (!supported) {
    document.getElementById("unsupported").style.display = "flex";
    return;
  }

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 20);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x445544, 1.1));
  const dir = new THREE.DirectionalLight(0xffffff, 0.9);
  dir.position.set(1, 2, 1);
  scene.add(dir);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.xr.enabled = true;
  document.getElementById("arCanvasWrap").appendChild(renderer.domElement);

  const arButton = ARButton.createButton(renderer, {
    requiredFeatures: ["hit-test"],
    optionalFeatures: ["dom-overlay"],
    domOverlay: { root: overlay },
  });
  skinArButton(arButton);
  document.body.appendChild(arButton);

  renderer.xr.addEventListener("sessionstart", () => overlay.classList.add("live"));
  renderer.xr.addEventListener("sessionend", () => {
    overlay.classList.remove("live");
    resetPlacement();
  });

  reticle = new THREE.Mesh(
    new THREE.RingGeometry(0.08, 0.1, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xff3b30 })
  );
  reticle.matrixAutoUpdate = false;
  reticle.visible = false;
  scene.add(reticle);

  controller = renderer.xr.getController(0);
  controller.addEventListener("select", onSelect);
  scene.add(controller);

  window.addEventListener("resize", onResize);
  renderer.setAnimationLoop(render);

  setupGestures();
  setupUI();
}

function skinArButton(btn) {
  btn.id = "arButton";
  Object.assign(btn.style, {
    fontFamily: "var(--mono)",
    fontWeight: "700",
    letterSpacing: "0.04em",
    textTransform: "uppercase",
    background: "#ff3b30",
    color: "#0a0b08",
    border: "none",
    borderRadius: "2px",
  });
}

function onSelect() {
  if (!reticle.visible) return;
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scaleV = new THREE.Vector3();
  reticle.matrix.decompose(pos, quat, scaleV);

  if (!placedGroup) {
    spawnModel(pos);
    placeHint.textContent = "Tap again to move it · two-finger drag to rotate";
  } else {
    placedGroup.position.copy(pos);
  }
  window.FoodAudio.scanChirp();
}

function spawnModel(pos) {
  placedGroup = new THREE.Group();
  const model = currentModelType === "burger" ? buildBurger(THREE) : buildSalad(THREE);
  model.scale.setScalar(0.16 * portionFraction);
  placedGroup.add(model);
  placedGroup.userData.model = model;
  placedGroup.position.copy(pos);
  scene.add(placedGroup);
  rebuildMacroBars();
}

function resetPlacement() {
  if (placedGroup) scene.remove(placedGroup);
  placedGroup = null;
}

function rebuildMacroBars() {
  if (!placedGroup) return;
  if (placedGroup.userData.bars) placedGroup.remove(placedGroup.userData.bars);
  if (!currentNutrition) return;
  const bars = buildMacroBars(THREE, {
    protein: currentNutrition.protein * portionFraction,
    carbs: currentNutrition.carbs * portionFraction,
    fat: currentNutrition.fat * portionFraction,
  });
  bars.position.set(0.26, 0, 0);
  placedGroup.add(bars);
  placedGroup.userData.bars = bars;
}

/* ---------------- render / hit-test loop ---------------- */

function render(timestamp, frame) {
  if (frame) {
    const session = renderer.xr.getSession();
    const refSpace = renderer.xr.getReferenceSpace();

    if (!hitTestSourceRequested) {
      session.requestReferenceSpace("viewer").then((viewerSpace) => {
        session.requestHitTestSource({ space: viewerSpace }).then((source) => {
          hitTestSource = source;
        });
      });
      session.addEventListener("end", () => {
        hitTestSourceRequested = false;
        hitTestSource = null;
      });
      hitTestSourceRequested = true;
    }

    if (hitTestSource) {
      const hits = frame.getHitTestResults(hitTestSource);
      if (hits.length > 0) {
        const pose = hits[0].getPose(refSpace);
        reticle.visible = true;
        reticle.matrix.fromArray(pose.transform.matrix);
        statusPill.textContent = placedGroup ? "Surface locked" : "Surface found — tap to place";
        statusPill.classList.add("tracking");
      } else {
        reticle.visible = false;
        statusPill.textContent = "Find a surface…";
        statusPill.classList.remove("tracking");
      }
    }
  }
  renderer.render(scene, camera);
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

/* ---------------- two-finger rotate gesture ---------------- */
/* Runs on the gesture layer (below the HUD panel in the DOM overlay
   stack) so it never steals taps from buttons/inputs, but still
   receives real touch events during the immersive-ar session
   because the dom-overlay feature routes normal DOM input to it. */

function setupGestures() {
  let lastX = null;

  gestureLayer.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length === 2) {
        lastX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      }
    },
    { passive: true }
  );

  gestureLayer.addEventListener(
    "touchmove",
    (e) => {
      if (e.touches.length === 2 && placedGroup && lastX !== null) {
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        placedGroup.rotation.y += (midX - lastX) * 0.012;
        lastX = midX;
      }
    },
    { passive: true }
  );

  gestureLayer.addEventListener(
    "touchend",
    (e) => {
      if (e.touches.length < 2) lastX = null;
    },
    { passive: true }
  );
}

/* ---------------- HUD wiring (model toggle, search, portion) ---------------- */

function setupUI() {
  const btnBurger = document.getElementById("btnBurger");
  const btnSalad = document.getElementById("btnSalad");
  const searchInput = document.getElementById("searchInput");
  const searchBtn = document.getElementById("searchBtn");
  const resultList = document.getElementById("resultList");
  const portionSlider = document.getElementById("portionSlider");
  const portionVal = document.getElementById("portionVal");
  const nutriCard = document.getElementById("nutriCard");

  btnBurger.addEventListener("click", () => selectModelType("burger", btnBurger, btnSalad));
  btnSalad.addEventListener("click", () => selectModelType("salad", btnSalad, btnBurger));

  async function selectModelType(type, activeBtn, otherBtn) {
    currentModelType = type;
    activeBtn.classList.add("active");
    otherBtn.classList.remove("active");
    if (placedGroup) {
      // swap the mesh in place, keep same position/rotation
      const oldModel = placedGroup.userData.model;
      placedGroup.remove(oldModel);
      const model = type === "burger" ? buildBurger(THREE) : buildSalad(THREE);
      model.scale.setScalar(0.16 * portionFraction);
      placedGroup.add(model);
      placedGroup.userData.model = model;
    }
    // default search term matches the chosen model, unless user already searched
    if (!currentNutrition) {
      const term = type === "burger" ? "cheeseburger" : "greek salad";
      const data = await window.OffAPI.bestMatch(term);
      if (data) applyNutrition(data);
    }
  }

  searchBtn.addEventListener("click", runSearch);
  searchInput.addEventListener("keydown", (e) => { if (e.key === "Enter") runSearch(); });

  async function runSearch() {
    const term = searchInput.value.trim();
    if (!term) return;
    resultList.innerHTML = `<div class="result-item"><span class="name">Searching…</span></div>`;
    try {
      const results = await window.OffAPI.searchByName(term, 6);
      if (!results.length) {
        resultList.innerHTML = `<div class="result-item"><span class="name">No matches — try a simpler term</span></div>`;
        return;
      }
      resultList.innerHTML = "";
      results.slice(0, 6).forEach((p) => {
        const data = window.OffAPI.extractNutrition(p);
        const item = document.createElement("div");
        item.className = "result-item";
        item.innerHTML = `<span class="name">${escapeHtml(data.name)}</span><span class="kcal">${data.kcal} kcal</span>`;
        item.addEventListener("click", () => {
          applyNutrition(data);
          resultList.innerHTML = "";
        });
        resultList.appendChild(item);
      });
    } catch (e) {
      resultList.innerHTML = `<div class="result-item"><span class="name">Search failed — check connection</span></div>`;
    }
  }

  function applyNutrition(data) {
    currentNutrition = data;
    document.getElementById("nName").textContent = data.name;
    document.getElementById("nBrand").textContent = data.brand || "Open Food Facts";
    const badge = document.getElementById("nGrade");
    badge.textContent = data.grade === "?" ? "?" : data.grade.toUpperCase();
    badge.style.background = window.OffAPI.gradeColor(data.grade);
    document.getElementById("barProtein").style.flex = Math.max(data.protein, 0.2);
    document.getElementById("barCarbs").style.flex = Math.max(data.carbs, 0.2);
    document.getElementById("barFat").style.flex = Math.max(data.fat, 0.2);
    nutriCard.classList.add("show");
    renderPortionValues();
    rebuildMacroBars();
    window.FoodAudio.beep(1040, 0.07);
  }

  function renderPortionValues() {
    if (!currentNutrition) return;
    document.getElementById("nKcal").textContent = Math.round(currentNutrition.kcal * portionFraction);
    document.getElementById("nProtein").textContent = Math.round(currentNutrition.protein * portionFraction * 10) / 10 + "g";
    document.getElementById("nCarbs").textContent = Math.round(currentNutrition.carbs * portionFraction * 10) / 10 + "g";
    document.getElementById("nFat").textContent = Math.round(currentNutrition.fat * portionFraction * 10) / 10 + "g";
  }

  portionSlider.addEventListener("input", () => {
    portionFraction = parseInt(portionSlider.value, 10) / 100;
    portionVal.textContent = portionSlider.value + "%";
    renderPortionValues();
    rebuildMacroBars();
    if (placedGroup && placedGroup.userData.model) {
      placedGroup.userData.model.scale.setScalar(0.16 * portionFraction);
    }
  });

  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
}
