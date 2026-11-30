import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { MAIN_WGSL, PLANET_WGSL } from './shaders.js';
import { MAX_BONES } from './gpu.js';
const dir = new URL('../shaders/', import.meta.url);
test('src/shaders.ts holds shaders/*.wgsl as they are', () => {
    assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith('.wgsl')).sort(), ['main.wgsl', 'planet.wgsl']);
    assert.equal(MAIN_WGSL, readFileSync(new URL('main.wgsl', dir), 'utf8'));
    assert.equal(PLANET_WGSL, readFileSync(new URL('planet.wgsl', dir), 'utf8'));
});
test('the shaders have their entry points', () => {
    for (const e of ['vs', 'vss', 'vsi', 'vsq', 'vsl', 'vsm'])
        assert.match(MAIN_WGSL, new RegExp(`@vertex\\s+fn ${e}\\b`), e);
    for (const e of ['fs', 'fsq', 'fsh', 'fsl', 'fsm'])
        assert.match(MAIN_WGSL, new RegExp(`@fragment\\s+fn ${e}\\b`), e);
    assert.match(PLANET_WGSL, /@vertex\s+fn vsp\b/);
    assert.match(PLANET_WGSL, /@fragment\s+fn fsp\b/);
});
test('the bones uniform has three rows for each of MAX_BONES joints', () => {
    const n = Number(/r : array<vec4<f32>, (\d+)>/.exec(MAIN_WGSL)?.[1]);
    assert.equal(n, 3 * MAX_BONES);
});
