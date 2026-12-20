// Pure parameter parsing and validation.
// No DOM or Three.js here, so it runs in the browser and in node tests.

export const DEFAULTS = { width: 24, depth: 18, height: 36, floors: 10, shape: 'box', color: '#8ecae6' };

const NAMED_COLORS = {
  red: '#ef4444', blue: '#60a5fa', lightblue: '#8ecae6', 'light blue': '#8ecae6',
  teal: '#2dd4bf', green: '#4ade80', gray: '#9ca3af', grey: '#9ca3af',
  white: '#e5e7eb', 'warm white': '#f5e7c8', black: '#374151', orange: '#fb923c',
  yellow: '#facc15', purple: '#a78bfa', pink: '#f472b6', beige: '#e7d8b1', brown: '#a16207'
};

export function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }

export function toNum(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizeColor(input, fallback = DEFAULTS.color) {
  if (!input) return fallback;
  const s = String(input).trim().toLowerCase();
  if (NAMED_COLORS[s]) return NAMED_COLORS[s];
  if (/^#[0-9a-f]{6}$/i.test(s)) return s;
  if (/^#[0-9a-f]{3}$/i.test(s)) return s;
  // longest name first so "light blue" wins over "blue"
  const entries = Object.entries(NAMED_COLORS).sort((a, b) => b[0].length - a[0].length);
  for (const [k, v] of entries) {
    if (s.includes(k)) return v;
  }
  return fallback;
}

export function parsePromptLocal(text) {
  const FT = 0.3048;
  const t = (text || '')
    .toLowerCase()
    // feet -> meters so the meter-based patterns below apply
    .replace(/(\d+(?:\.\d+)?)\s*(?:ft|feet|foot)\b/g, (_, n) => `${(parseFloat(n) * FT).toFixed(1)} m`)
    // "24-30m" ranges: keep the lower bound
    .replace(/(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)/g, '$1');

  const p = { ...DEFAULTS };

  const floorMatch = t.match(/(\d+(?:\.\d+)?)[\s-]*(?:floors?|storeys?|stories?)/);
  if (floorMatch) p.floors = clamp(toNum(floorMatch[1], p.floors), 1, 300);

  const heightMatch = t.match(/(\d+(?:\.\d+)?)\s*(?:m|meter|meters|metres?)\s*(?:tall|high|height)/) || t.match(/height\s*(?:of)?\s*(\d+(?:\.\d+)?)/);
  if (heightMatch) p.height = clamp(toNum(heightMatch[1], p.height), 3, 1000);

  const widthMatch = t.match(/(\d+(?:\.\d+)?)\s*(?:m|meter|meters|metres?)?\s*wide/) || t.match(/width\s*(?:of)?\s*(\d+(?:\.\d+)?)/);
  if (widthMatch) p.width = clamp(toNum(widthMatch[1], p.width), 1, 500);

  const depthMatch = t.match(/(\d+(?:\.\d+)?)\s*(?:m|meter|meters|metres?)?\s*deep/) || t.match(/depth\s*(?:of)?\s*(\d+(?:\.\d+)?)/);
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

  // explicit floor-to-floor height, e.g. "5 floors at 4m per floor"
  const perFloor = t.match(/(\d+(?:\.\d+)?)\s*(?:m|meter|meters|metres?)\s*(?:per|each|a|at)\s*(?:floor|storey|story)/);
  if (perFloor && !heightMatch) {
    p.height = clamp(p.floors * clamp(toNum(perFloor[1], 3.2), 2, 10), 3, 1000);
  } else if (floorMatch && !heightMatch) {
    // assume 3.2m per floor when only the floor count is given
    p.height = clamp(p.floors * 3.2, 3, 1000);
  }
  // if height given but no floors, estimate
  if (heightMatch && !floorMatch) p.floors = Math.max(1, Math.round(p.height / 3.2));

  p.color = normalizeColor(text, DEFAULTS.color);
  return p;
}

// Returns human-readable warnings for implausible combinations.
export function validateParams(p) {
  const warnings = [];
  const floors = Math.max(1, Math.round(p.floors));
  const floorH = p.height / floors;
  if (floorH < 2.4) warnings.push(`Average floor height is only ${floorH.toFixed(1)}m (${p.height}m over ${floors} floors).`);
  else if (floorH > 6) warnings.push(`Average floor height is ${floorH.toFixed(1)}m - unusually tall floors.`);
  if (p.shape === 'cylinder' && Math.abs(p.width - p.depth) > 0.5) {
    warnings.push('Cylinder uses the smaller of width/depth as its diameter.');
  }
  return warnings;
}
