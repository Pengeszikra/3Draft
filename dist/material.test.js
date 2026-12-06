import test from 'node:test';
import assert from 'node:assert/strict';
import { surfaceOf, procOf, PROCEDURALS, PROCEDURAL_DEFAULTS } from './material.js';
import { buildVertices } from './gpu.js';
import { box } from './index.js';
test('surfaceOf: palette entry, defaults, clamping, fallback', () => {
    const palette = { steel: { color: '#8899aa', metal: 1, rough: 0.3 }, odd: { color: '#000000', alpha: 7, emit: -2 } };
    assert.deepEqual(surfaceOf({ mat: 'steel', color: '#ff0000' }, palette), { color: '#8899aa', metal: 1, rough: 0.3, alpha: 1, emit: 0, soft: 0, proc: [0, 0, 0, 0], edge: 0, volume: false });
    assert.deepEqual(surfaceOf({ color: '#ff0000' }, palette), { color: '#ff0000', metal: 0, rough: 0.7, alpha: 1, emit: 0, soft: 0, proc: [0, 0, 0, 0], edge: 0, volume: false }, 'no mat: the face color');
    assert.equal(surfaceOf({ mat: 'missing', color: '#123456' }, palette).color, '#123456', 'unknown name: the face color');
    assert.equal(surfaceOf({}, palette).color, '#c8c8c8');
    const odd = surfaceOf({ mat: 'odd' }, palette);
    assert.equal(odd.alpha, 1);
    assert.equal(odd.emit, 0);
    assert.equal(surfaceOf({ mat: 'lamp' }, { lamp: { color: '#ffd36b', emit: 3 } }).emit, 3, 'emit goes above 1');
    assert.equal(surfaceOf({ mat: 'lamp' }, { lamp: { color: '#ffd36b', emit: 50 } }).emit, 5, 'but stops at 5');
});
test('buildVertices carries the material of every face', () => {
    const m = box({ color: '#ff0000' });
    m.faces[0].mat = 'glass';
    const v = buildVertices(m, { glass: { color: '#00ff00', alpha: 0.5, metal: 0.25, rough: 0.1, emit: 0.75, soft: 0.5 } });
    assert.deepEqual([...v.slice(6, 14)], [0, 1, 0, 0.25, 0.10000000149011612, 0.5, 0.75, 0.5]);
    assert.deepEqual([...v.slice(24 * 6 + 9, 24 * 6 + 14)], [0, 0.699999988079071, 1, 0, 0], 'the other faces: defaults');
    assert.equal(surfaceOf({ mat: 'skin' }, { skin: { color: '#e0a080', soft: 9 } }).soft, 1, 'soft stops at 1');
});
test('a procedural: by name, its seed, scale and amount (unknown kinds and none: zeros), carried after soft', () => {
    assert.deepEqual(procOf({ kind: 'rust', seed: 7, scale: 0.4, amount: 0.45 }), [1, 7, 0.4, 0.45]);
    assert.deepEqual(procOf({ kind: 'patina' }), [5, PROCEDURAL_DEFAULTS.seed, PROCEDURAL_DEFAULTS.scale, PROCEDURAL_DEFAULTS.amount]);
    assert.deepEqual(procOf({ kind: 'plaid' }), [0, 0, 0, 0]);
    assert.deepEqual(procOf(undefined), [0, 0, 0, 0]);
    assert.equal(procOf({ kind: 'wood', amount: 3 })[3], 1, 'amount stops at 1');
    assert.deepEqual(PROCEDURALS, ['rust', 'marble', 'wood', 'granite', 'patina', 'worn', 'cloud', 'foliage']);
    const m = box({ color: '#ff0000' });
    m.faces[0].mat = 'iron';
    const v = buildVertices(m, { iron: { color: '#5a5d60', metal: 0.9, procedural: { kind: 'rust', seed: 3, scale: 0.5, amount: 0.25 } } });
    assert.deepEqual([...v.slice(14, 18)], [1, 3, 0.5, 0.25]);
    assert.deepEqual([...v.slice(24 * 6 + 14, 24 * 6 + 18)], [0, 0, 0, 0], 'the other faces: none');
});
