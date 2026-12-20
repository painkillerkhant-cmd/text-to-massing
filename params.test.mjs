// Run with: node params.test.mjs
import assert from 'node:assert/strict';
import { parsePromptLocal, normalizeColor, validateParams, DEFAULTS } from './params.js';

// floors + width/depth + named color
const p1 = parsePromptLocal('A modern 10-floor office tower, 28m wide, 20m deep, light blue glass');
assert.equal(p1.width, 28);
assert.equal(p1.depth, 20);
assert.equal(p1.floors, 10);
assert.equal(p1.height, 32); // 10 floors * 3.2m
assert.equal(p1.color, '#8ecae6'); // "light blue" beats "blue"

// feet are converted to meters
const p2 = parsePromptLocal('80 feet tall warehouse');
assert.ok(Math.abs(p2.height - 24.4) < 0.1, `height ${p2.height}`);

// "20m x 15m" sets width and depth
const p3 = parsePromptLocal('retail box 20m x 15m');
assert.equal(p3.width, 20);
assert.equal(p3.depth, 15);

// ranges keep the lower bound
const p4 = parsePromptLocal('tower 24-30m wide');
assert.equal(p4.width, 24);

// explicit floor-to-floor height
const p5 = parsePromptLocal('5 floors at 4m per floor');
assert.equal(p5.floors, 5);
assert.equal(p5.height, 20);

// cylinder from diameter
const p6 = parsePromptLocal('cylindrical hotel, 20m diameter, teal');
assert.equal(p6.shape, 'cylinder');
assert.equal(p6.width, 20);
assert.equal(p6.depth, 20);
assert.equal(p6.color, '#2dd4bf');

// hex colors pass through
assert.equal(normalizeColor('#abc'), '#abc');
assert.equal(normalizeColor('unknown', DEFAULTS.color), DEFAULTS.color);

// validation warns on implausible floor heights
assert.ok(validateParams({ ...DEFAULTS, height: 5, floors: 10 }).length > 0);
assert.ok(validateParams({ ...DEFAULTS, height: 70, floors: 10 }).length > 0);
assert.equal(validateParams({ ...DEFAULTS, height: 32, floors: 10 }).length, 0);

console.log('params.test: all assertions passed');
