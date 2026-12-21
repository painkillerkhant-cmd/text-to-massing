import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { DEFAULTS, clamp, toNum, normalizeColor, parsePromptLocal, validateParams } from './params.js';

const el = (id) => document.getElementById(id);
const promptEl = el('prompt');
const modelEl = el('model');
const statusEl = el('status');
const viewer = el('viewer');
const viewerStats = el('viewerStats');

const fields = {
  width: el('width'),
  depth: el('depth'),
  height: el('height'),
  floors: el('floors'),
  shape: el('shape'),
  color: el('color'),
};

const blockSelect = el('blockSelect');
let blocks = [{ ...DEFAULTS }];
let selectedBlock = 0;

function currentBlock() { return blocks[selectedBlock]; }

function syncBlockSelect() {
  blockSelect.innerHTML = blocks.map((b, i) =>
    `<option value="${i}">Block ${i + 1} · ${Math.round(b.width)}×${Math.round(b.depth)}m · ${Math.round(b.height)}m · ${Math.round(b.floors)}F</option>`
  ).join('');
  blockSelect.value = String(selectedBlock);
  el('removeBlockBtn').disabled = blocks.length === 1;
  el('moveUpBtn').disabled = selectedBlock === 0;
  el('moveDownBtn').disabled = selectedBlock === blocks.length - 1;
}

function setStatus(msg, kind = '') {
  statusEl.textContent = msg;
  statusEl.className = 'status' + (kind ? ' ' + kind : '');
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

function sanitizeBlock(b) {
  return {
    width: clamp(toNum(b.width, DEFAULTS.width), 1, 500),
    depth: clamp(toNum(b.depth, DEFAULTS.depth), 1, 500),
    height: clamp(toNum(b.height, DEFAULTS.height), 1, 1000),
    floors: Math.round(clamp(toNum(b.floors, DEFAULTS.floors), 1, 300)),
    shape: b.shape === 'cylinder' ? 'cylinder' : 'box',
    color: normalizeColor(b.color, DEFAULTS.color),
  };
}

function extractJSON(text) {
  const cleaned = String(text).replace(/```(?:json)?/gi, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('No JSON object in Groq response');
  return JSON.parse(cleaned.slice(start, end + 1));
}

async function parsePromptWithGroq(text, model) {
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

  // the API key lives on the server (see server.mjs), never in the browser
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  let res;
  try {
    res = await fetch('/api/groq', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal
    });
  } catch (err) {
    throw new Error(err.name === 'AbortError' ? 'Groq request timed out' : `Groq request failed: ${err.message}`);
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Groq API error ${res.status}: ${errText.slice(0, 180)}`);
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content || '{}';
  const obj = extractJSON(content);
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
let renderer, scene, camera, controls, massingGroup, ground, grid;

function initScene() {
  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x111827, 80, 260);

  camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
  camera.position.set(55, 45, 55);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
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

  grid = new THREE.GridHelper(200, 40, 0x334155, 0x1f2937);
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
  renderBlocks();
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

function addBlockMesh(params, baseY) {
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
  // tiny overlap hides the coplanar face between stacked blocks (z-fighting)
  mesh.position.y = baseY + p.height / 2 - (baseY > 0 ? 0.01 : 0);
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
    const y = baseY + i * floorStep;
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
}

function renderBlocks() {
  clearMassing();
  let baseY = 0;
  let maxW = 0, maxD = 0;
  for (const b of blocks) {
    addBlockMesh(b, baseY);
    baseY += b.height;
    maxW = Math.max(maxW, b.width);
    maxD = Math.max(maxD, b.depth);
  }

  // frame camera on the whole stack
  const totalH = Math.max(baseY, 1);
  const maxDim = Math.max(maxW, maxD, totalH);
  viewerStats.textContent = `${blocks.length} block${blocks.length > 1 ? 's' : ''} · ${Math.round(totalH)} m tall`;

  // keep the ground plane and grid under large models
  const scale = Math.max(1, maxDim / 100);
  grid.scale.setScalar(scale);
  ground.scale.setScalar(scale);

  controls.target.set(0, totalH * 0.45, 0);
  camera.position.set(maxDim * 1.15, Math.max(25, totalH * 0.8), maxDim * 1.15);
  if (scene.fog) {
    // keep the fog subtle at any building size
    const dist = camera.position.distanceTo(controls.target);
    scene.fog.near = dist * 0.9;
    scene.fog.far = dist * 3.5;
  }
  controls.update();
  autoSaveBlocks();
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

  const model = modelEl.value;
  setStatus('Extracting parameters with Groq...');
  el('generateBtn').disabled = true;

  try {
    let params;
    let source;
    try {
      params = await parsePromptWithGroq(text, model);
      source = `Groq (${model})`;
    } catch (err) {
      console.warn('Groq failed, falling back to local parser:', err);
      params = parsePromptLocal(text);
      // a 404 means no /api/groq proxy here (e.g. static hosting) - not a real failure
      source = /Groq API error 404/.test(err.message || '') ? 'local parser' : 'local fallback (Groq request failed)';
    }
    blocks[selectedBlock] = params;
    writeParams(params);
    syncBlockSelect();
    renderBlocks();
    const warnings = validateParams(params);
    if (warnings.length) setStatus(`Massing generated using ${source}. Warnings: ${warnings.join(' ')}`, 'warn');
    else setStatus(`Massing generated using ${source}.`, 'ok');
  } catch (err) {
    console.error(err);
    setStatus(`Error: ${err.message || err}`, 'warn');
  } finally {
    el('generateBtn').disabled = false;
  }
}

function handleApply() {
  const params = readParams();
  writeParams(params); // reflect clamping in the inputs
  blocks[selectedBlock] = params;
  syncBlockSelect();
  renderBlocks();
  const warnings = validateParams(params);
  if (warnings.length) setStatus(`Parameters applied. Warnings: ${warnings.join(' ')}`, 'warn');
  else setStatus('Parameters applied.', 'ok');
}

function handleBlockSelect() {
  selectedBlock = Number(blockSelect.value) || 0;
  writeParams(currentBlock());
  setStatus(`Editing block ${selectedBlock + 1} of ${blocks.length}.`);
}

function handleAddBlock() {
  blocks.push({ ...currentBlock() });
  selectedBlock = blocks.length - 1;
  writeParams(currentBlock());
  syncBlockSelect();
  renderBlocks();
  setStatus(`Block ${selectedBlock + 1} added (stacked on top).`);
}

function handleRemoveBlock() {
  if (blocks.length === 1) {
    setStatus('At least one block is required.', 'warn');
    return;
  }
  blocks.splice(selectedBlock, 1);
  selectedBlock = Math.min(selectedBlock, blocks.length - 1);
  writeParams(currentBlock());
  syncBlockSelect();
  renderBlocks();
  setStatus(`Block removed. Editing block ${selectedBlock + 1} of ${blocks.length}.`);
}

function handleMoveBlock(delta) {
  const to = selectedBlock + delta;
  if (to < 0 || to >= blocks.length) return;
  [blocks[selectedBlock], blocks[to]] = [blocks[to], blocks[selectedBlock]];
  selectedBlock = to;
  syncBlockSelect();
  renderBlocks();
  setStatus(`Block moved to position ${selectedBlock + 1} of ${blocks.length} (bottom to top).`);
}

// ---------- Blocks persistence / sharing ----------
const BLOCKS_KEY = 't2m-blocks';

function encodeBlocks(list) {
  return btoa(JSON.stringify(list.map(sanitizeBlock)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBlocks(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(atob(b64));
}

function autoSaveBlocks() {
  try { localStorage.setItem(BLOCKS_KEY, JSON.stringify(blocks)); } catch { /* storage unavailable */ }
}

// URL hash wins over the last session, so shared links open exactly as sent.
function restoreBlocks() {
  const m = location.hash.match(/^#b=(.+)$/);
  if (m) {
    try {
      const list = decodeBlocks(m[1]);
      if (Array.isArray(list) && list.length) { blocks = list.map(sanitizeBlock); return 'link'; }
    } catch { /* fall through */ }
  }
  try {
    const saved = JSON.parse(localStorage.getItem(BLOCKS_KEY) || 'null');
    if (Array.isArray(saved) && saved.length) { blocks = saved.map(sanitizeBlock); return 'session'; }
  } catch { /* fall through */ }
  return null;
}

async function handleShare() {
  const hash = `#b=${encodeBlocks(blocks)}`;
  const url = `${location.origin}${location.pathname}${hash}`;
  try {
    await navigator.clipboard.writeText(url);
    setStatus('Share link copied to clipboard.', 'ok');
  } catch {
    history.replaceState(null, '', hash);
    setStatus('Clipboard unavailable - the share link is now in the address bar.');
  }
}

// ---------- Presets ----------
const PRESETS_KEY = 't2m-presets';
const presetName = el('presetName');
const presetSelect = el('presetSelect');
let presets = [];

function loadPresetsFromStorage() {
  try {
    const raw = JSON.parse(localStorage.getItem(PRESETS_KEY) || '[]');
    presets = Array.isArray(raw) ? raw : [];
  } catch {
    presets = [];
  }
}

function persistPresets() {
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
    return true;
  } catch {
    return false;
  }
}

function syncPresetSelect() {
  presetSelect.replaceChildren(...(presets.length
    ? presets.map((p, i) => new Option(p.name, String(i)))
    : [new Option('No presets', '')]));
  el('loadPresetBtn').disabled = presets.length === 0;
  el('deletePresetBtn').disabled = presets.length === 0;
}

function handleSavePreset() {
  const name = presetName.value.trim() || `Preset ${presets.length + 1}`;
  presets.push({ name, blocks: blocks.map(b => ({ ...b })) });
  syncPresetSelect();
  presetSelect.value = String(presets.length - 1);
  presetName.value = '';
  if (persistPresets()) setStatus(`Preset "${name}" saved (${blocks.length} block${blocks.length > 1 ? 's' : ''}).`);
  else setStatus(`Preset "${name}" kept for this session only (browser storage unavailable).`, 'warn');
}

function handleLoadPreset() {
  const preset = presets[Number(presetSelect.value)];
  if (!preset) { setStatus('No preset selected.', 'warn'); return; }
  if (!Array.isArray(preset.blocks) || preset.blocks.length === 0) {
    setStatus('Preset is empty or invalid.', 'warn');
    return;
  }
  blocks = preset.blocks.map(sanitizeBlock);
  selectedBlock = 0;
  writeParams(currentBlock());
  syncBlockSelect();
  renderBlocks();
  setStatus(`Preset "${preset.name}" loaded (${blocks.length} block${blocks.length > 1 ? 's' : ''}).`);
}

function handleDeletePreset() {
  const i = Number(presetSelect.value);
  const preset = presets[i];
  if (!preset) { setStatus('No preset selected.', 'warn'); return; }
  presets.splice(i, 1);
  syncPresetSelect();
  if (persistPresets()) setStatus(`Preset "${preset.name}" deleted.`);
  else setStatus(`Preset "${preset.name}" removed for this session only (browser storage unavailable).`, 'warn');
}

function loadExample() {
  promptEl.value = 'A modern 10-floor office tower, 28m wide, 20m deep, light blue glass.';
  writeParams(currentBlock());
  setStatus('Example loaded. Click "Generate massing".');
}

function resetView() {
  renderBlocks();
  setStatus('View reset.');
}

function handleExport() {
  renderer.render(scene, camera); // make sure the buffer has the latest frame
  // composite over the viewer's dark background so the PNG is not transparent
  const src = renderer.domElement;
  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(src, 0, 0);
  const a = document.createElement('a');
  a.href = out.toDataURL('image/png');
  a.download = 'massing.png';
  a.click();
  setStatus('Screenshot exported as massing.png.');
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function handleExportModel() {
  el('exportModelBtn').disabled = true;
  try {
    const exporter = new GLTFExporter();
    const glb = await new Promise((resolve, reject) =>
      exporter.parse(massingGroup, resolve, reject, { binary: true })
    );
    downloadBlob(new Blob([glb], { type: 'model/gltf-binary' }), 'massing.glb');
    setStatus('3D model exported as massing.glb.');
  } catch (err) {
    console.error(err);
    setStatus(`Model export failed: ${err.message || err}`, 'warn');
  } finally {
    el('exportModelBtn').disabled = false;
  }
}

function handleExportOBJ() {
  const obj = new OBJExporter().parse(massingGroup);
  downloadBlob(new Blob([obj], { type: 'text/plain' }), 'massing.obj');
  setStatus('3D model exported as massing.obj.');
}

el('generateBtn').addEventListener('click', handleGenerate);
el('applyBtn').addEventListener('click', handleApply);
el('exampleBtn').addEventListener('click', loadExample);
el('resetBtn').addEventListener('click', resetView);
el('exportBtn').addEventListener('click', handleExport);
blockSelect.addEventListener('change', handleBlockSelect);
el('addBlockBtn').addEventListener('click', handleAddBlock);
el('removeBlockBtn').addEventListener('click', handleRemoveBlock);
el('moveUpBtn').addEventListener('click', () => handleMoveBlock(-1));
el('moveDownBtn').addEventListener('click', () => handleMoveBlock(1));
el('shareBtn').addEventListener('click', handleShare);
el('exportModelBtn').addEventListener('click', handleExportModel);
el('exportObjBtn').addEventListener('click', handleExportOBJ);
el('savePresetBtn').addEventListener('click', handleSavePreset);
el('loadPresetBtn').addEventListener('click', handleLoadPreset);
el('deletePresetBtn').addEventListener('click', handleDeletePreset);

promptEl.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    handleGenerate();
  }
});

const restored = restoreBlocks();
initScene();
if (restored) {
  writeParams(currentBlock());
  setStatus(restored === 'link'
    ? 'Massing restored from the shared link.'
    : 'Last session restored. Use example to start fresh.');
} else {
  loadExample();
}
syncBlockSelect();
loadPresetsFromStorage();
syncPresetSelect();
