import assert from 'node:assert/strict';
import { parseLayout } from '../src/ui/WorkspaceWindows.js';
import { tuningValue, TUNING_BY_KEY } from '../src/core/TuningRegistry.js';

globalThis.innerWidth = 1440;
globalThis.innerHeight = 900;
const parse = record => parseLayout(record, ['pilot','camera'], ['dps']);
const record = { kind:'rift-workspace',version:1,layout:{ tab:'pilot',reserved:true, windows:{
  main:{ x:Infinity,y:-70,opacity:0,dock:'javascript:invalid',w:90000,h:NaN },
  camera:{ pin:true },unused:{},pilot:{},
}, favorites:['playerDamage','playerDamage','__proto__','<b>'],pins:['dps','bad'],font:200,scale:-1 } };
for (const invalid of [null, [], {}, { ...record,version:2 }, { ...record,kind:'other' },
  {...record, layout:{tab:'camera',windows:{}}}]) assert.equal(parse(invalid),null);
const state = parse(record);
assert.deepEqual(Object.keys(state.windows),['main','camera']);
assert.ok(state.windows.camera.pin && state.reserved && Number.isFinite(state.windows.main.x));
assert.equal(state.windows.main.opacity,.35);
assert.equal(state.windows.main.dock,'');
assert.equal(state.font,18);
assert.equal(state.scale,.8);
assert.deepEqual(state.pins,['dps']);
assert.deepEqual(state.favorites,['playerDamage']);
assert.deepEqual(parse({...record,layout:state}),state);
assert.equal(tuningValue(TUNING_BY_KEY.playerDamage,2222,true),1000);
assert.equal(tuningValue(TUNING_BY_KEY.playerDamage,2222),20);
assert.equal(tuningValue(TUNING_BY_KEY.playerDamage,1.015,false,true),1.015);
assert.equal(tuningValue(TUNING_BY_KEY.projectileCount,2222,true),24);
console.log('PASS: version, key allowlists, safe layout bounds, precise and experimental tuning.');
