import * as THREE from 'https://unpkg.com/three@0.160.0/build/three.module.js';
import { OrbitControls } from 'https://unpkg.com/three@0.160.0/examples/jsm/controls/OrbitControls.js';

const el = (id) => document.getElementById(id);
const promptEl = el('prompt');
const keyEl = el('groqKey');
const modelEl = el('model');
const statusEl = el('status');
const viewer = el('viewer');

const fields = {
  width: el('width'),
  depth: el('depth'),
  height: el('height'),
  floors: el('floors'),
  shape: el('shape'),
  color: el('color'),
};

const DEFAULTS = { width: 24, depth: 18, height: 36, floors: 10, shape: 'box', color: '#8ecae6' };

function setStatus(msg, kind = '') {
  statusEl.textContent = msg;
  statusEl.className = 'status' + (kind ? ' ' + kind : '');
}

function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }
function toNum(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeColor(input, fallback = DEFAULTS.color) {
  if (!input) return fallback;
  const s = String(input).trim().toLowerCase();
  const named = {
    red: '#ef4444', blue: '#60a5fa', lightblue: '#8ecae6', 'light blue': '#8ecae6',
    teal: '#2dd4bf', green: '#4ade80', gray: '#9ca3af', grey: '#9ca3af',
    white: '#e5e7eb', 'warm white': '#f5e7c8', black: '#374151', orange: '#fb923c',
    yellow: '#facc15', purple: '#a78bfa', pink: '#f472b6', beige: '#e7d8b1', brown: '#a16207'
  };
  if (named[s]) return named[s];
  if (/^#[0-9a-f]{6}$/i.test(s)) return s;
  if (/^#[0-9a-f]{3}$/i.test(s)) return s;
  // try to find named color inside text
  for (const [k, v] of Object.entries(named)) {
    if (s.includes(k)) return v;
  }
  return fallback;
}

function readParams() {
  return {
    width: clamp(toNum(fields.width.value, DEFAULTS.width), 1, 500),
    depth: clamp(toNum(fields.depth.value, DEFAULTS.depth), 1, 500),
    height: clamp(toNum(fields.height.value, DEFAULTS.height), 1, 1000),
    floors: Math.round(clamp(toNum(fields.floors.value, DEFAULTS.floors), 1, 300)),
    shape: fields.shape.value === 'cylinder' ? 'cylinder' : 'box',
    color: normalizeColor(fields.color.value, DEFAULTS.color),
  };
}

function writeParams(p) {
  fields.width.value = Math.round(p.width * 100) / 100;
  fields.depth.value = Math.round(p.depth * 100) / 100;
  fields.height.value = Math.round(p.height * 100) / 100;
  fields.floors.value = Math.round(p.floors);
  fields.shape.value = p.shape;
  fields.color.value = p.color;
}

function parsePromptLocal(text) {
  const t = (text || '').toLowerCase();
  const p = { ...DEFAULTS };

  const floorMatch = t.match(/(\d+(?:\.\d+)?)\s*(?:floors?|storeys?|stories?)/);
  if (floorMatch) p.floors = clamp(toNum(floorMatch[1], p.floors), 1, 300);

  const heightMatch = t.match(/(\d+(?:\.\d+)?)\s*(?:m|meter|meters|metres?)\s*(?:tall|high|height)/) || t.match(/height\s*(?:of)?\s*(\d+(?:\.\d+)?)/);
  if (heightMatch) p.height = clamp(toNum(heightMatch[1], p.height), 3, 1000);

  const widthMatch = t.match(/(\d+(?:\.\d+)?)\s*(?:m|meter|meters|metres?)\s*wide/) || t.match(/width\s*(?:of)?\s*(\d+(?:\.\d+)?)/);
  if (widthMatch) p.width = clamp(toNum(widthMatch[1], p.width), 1, 500);

  const depthMatch = t.match(/(\d+(?:\.\d+)?)\s*(?:m|meter|meters|metres?)\s*deep/) || t.match(/depth\s*(?:of)?\s*(\d+(?:\.\d+)?)/);
  if (depthMatch) p.depth = clamp(toNum(depthMatch[1], p.depth), 1, 500);

  const byMatch = t.match(/(\d+(?:\.\d+)?)\s*(?:m)?\s*(?:x|by)\s*(\d+(?:\.\d+)?)\s*(?:m)?/);
  if (byMatch && !widthMatch) p.width = clamp(toNum(byMatch[1], p.width), 1, 500);
  if (byMatch && !depthMatch) p.depth = clamp(toNum(byMatch[2], p.depth), 1, 500);

  const diaMatch = t.match(/(\d+(?:\.\d+)?)\s*(?:m|meter|meters|metres?)\s*(?:diameter|dia)/);
  if (diaMatch) {
    const d = clamp(toNum(diaMatch[1], 20), 1, 500);
    p.width = d; p.depth = d; p.shape = 'cylinder';
  }

  if (/(cylinder|cylindrical|round|circular|tower\s*circle)/.test(t)) p.shape = 'cylinder';
  if (/(box|rectangular|square|podium)/.test(t)) p.shape = 'box';

  // if floors given but no height, estimate 3.2m/floor
  if (floorMatch && !heightMatch) p.height = clamp(p.floors * 3.2, 3, 1000);
  // if height given but no floors, estimate
  if (heightMatch && !floorMatch) p.floors = Math.max(1, Math.round(p.height / 3.2));

  p.color = normalizeColor(text, DEFAULTS.color);
  return p;
}

async function parsePromptWithGroq(text, apiKey, model) {
  const system = `You extract building massing parameters from text. Return ONLY valid JSON with keys: width, depth, height, floors, shape, color. width/depth/height are meters (numbers). floors is integer. shape is "box" or "cylinder". color is hex like "#8ecae6". Use reasonable defaults when missing.`;
  const body = {
    model,
    temperature: 0.1,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: text }
    ],
    response_format: { type: 'json_object' }
  };

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Groq API error ${res.status}: ${errText.slice(0, 180)}`);
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content || '{}';
  const obj = JSON.parse(content);
  return {
    width: clamp(toNum(obj.width, DEFAULTS.width), 1, 500),
    depth: clamp(toNum(obj.depth, DEFAULTS.depth), 1, 500),
    height: clamp(toNum(obj.height, DEFAULTS.height), 1, 1000),
    floors: Math.round(clamp(toNum(obj.floors, DEFAULTS.floors), 1, 300)),
    shape: obj.shape === 'cylinder' ? 'cylinder' : 'box',
    color: normalizeColor(obj.color, DEFAULTS.color),
  };
}

// ---------- Three.js ----------
let renderer, scene, camera, controls, massingGroup, ground;

function initScene() {
  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x111827, 80, 260);

  camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
  camera.position.set(55, 45, 55);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  viewer.innerHTML = '';
  viewer.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.target.set(0, 12, 0);

  const ambient = new THREE.AmbientLight(0xffffff, 0.75);
  scene.add(ambient);
  const dir = new THREE.DirectionalLight(0xffffff, 1.0);
  dir.position.set(40, 70, 30);
  scene.add(dir);
  const fill = new THREE.DirectionalLight(0x93c5fd, 0.35);
  fill.position.set(-40, 20, -20);
  scene.add(fill);

  const grid = new THREE.GridHelper(200, 40, 0x334155, 0x1f2937);
  grid.position.y = 0;
  scene.add(grid);

  const groundGeo = new THREE.PlaneGeometry(200, 200);
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 1, metalness: 0 });
  ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.01;
  scene.add(ground);

  massingGroup = new THREE.Group();
  scene.add(massingGroup);

  resize();
  window.addEventListener('resize', resize);
  animate();
  renderMassing(DEFAULTS);
}

function resize() {
  const w = viewer.clientWidth || 800;
  const h = viewer.clientHeight || 600;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}

function clearMassing() {
  while (massingGroup.children.length) {
    const obj = massingGroup.children.pop();
    obj.traverse?.((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
        else child.material.dispose();
      }
    });
  }
}

function renderMassing(params) {
  clearMassing();
  const p = { ...params };
  p.color = normalizeColor(p.color, DEFAULTS.color);
  const color = new THREE.Color(p.color);

  let geom;
  if (p.shape === 'cylinder') {
    const radius = Math.max(1, Math.min(p.width, p.depth) / 2);
    geom = new THREE.CylinderGeometry(radius, radius, p.height, 48, 1, false);
  } else {
    geom = new THREE.BoxGeometry(p.width, p.height, p.depth);
  }

  const mat = new THREE.MeshPhysicalMaterial({
    color,
    transparent: true,
    opacity: 0.86,
    roughness: 0.25,
    metalness: 0.1,
    clearcoat: 0.2,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.y = p.height / 2;
  massingGroup.add(mesh);

  const edges = new THREE.EdgesGeometry(geom);
  const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }));
  line.position.copy(mesh.position);
  massingGroup.add(line);

  // floor lines
  const floorCount = Math.max(1, Math.round(p.floors));
  const floorStep = p.height / floorCount;
  const lineMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12 });
  for (let i = 1; i < floorCount; i++) {
    const y = i * floorStep;
    if (p.shape === 'cylinder') {
      const r = Math.max(1, Math.min(p.width, p.depth) / 2) + 0.02;
      const curve = new THREE.EllipseCurve(0, 0, r, r, 0, Math.PI * 2);
      const pts = curve.getPoints(64).map(pt => new THREE.Vector3(pt.x, y, pt.y));
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      const loop = new THREE.LineLoop(g, lineMat);
      massingGroup.add(loop);
    } else {
      const hw = p.width / 2, hd = p.depth / 2;
      const pts = [
        new THREE.Vector3(-hw, y, -hd), new THREE.Vector3(hw, y, -hd),
        new THREE.Vector3(hw, y, hd), new THREE.Vector3(-hw, y, hd)
      ];
      const g = new THREE.BufferGeometry().setFromPoints([...pts, pts[0]]);
      const loop = new THREE.Line(g, lineMat);
      massingGroup.add(loop);
    }
  }

  // frame camera target
  const maxDim = Math.max(p.width, p.depth, p.height);
  controls.target.set(0, p.height * 0.45, 0);
  camera.position.set(maxDim * 1.4, Math.max(25, p.height * 0.9), maxDim * 1.4);
  controls.update();
}

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}

// ---------- UI ----------
async function handleGenerate() {
  const text = promptEl.value.trim();
  if (!text) {
    setStatus('Please enter a building prompt first.', 'warn');
    return;
  }

  const key = keyEl.value.trim();
  const model = modelEl.value;
  setStatus(key ? 'Extracting parameters with Groq...' : 'Parsing prompt locally...');
  el('generateBtn').disabled = true;

  try {
    let params;
    let source;
    if (key) {
      try {
        params = await parsePromptWithGroq(text, key, model);
        source = `Groq (${model})`;
      } catch (err) {
        console.warn('Groq failed, falling back to local parser:', err);
        params = parsePromptLocal(text);
        source = 'local fallback (Groq request failed)';
      }
    } else {
      params = parsePromptLocal(text);
      source = 'local parser';
    }
    writeParams(params);
    renderMassing(params);
    setStatus(`Massing generated using ${source}.`, 'ok');
  } catch (err) {
    console.error(err);
    setStatus(`Error: ${err.message || err}`, 'warn');
  } finally {
    el('generateBtn').disabled = false;
  }
}

function handleApply() {
  const params = readParams();
  writeParams(params);
  renderMassing(params);
  setStatus('Parameters applied.', 'ok');
}

function loadExample() {
  promptEl.value = 'A modern 10-floor office tower, 28m wide, 20m deep, light blue glass.';
  writeParams(DEFAULTS);
  setStatus('Example loaded. Click "Generate massing".');
}

function resetView() {
  const p = readParams();
  renderMassing(p);
  setStatus('View reset.');
}

el('generateBtn').addEventListener('click', handleGenerate);
el('applyBtn').addEventListener('click', handleApply);
el('exampleBtn').addEventListener('click', loadExample);
el('resetBtn').addEventListener('click', resetView);

initScene();
loadExample();
