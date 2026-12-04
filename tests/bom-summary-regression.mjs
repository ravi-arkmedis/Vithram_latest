import assert from 'node:assert/strict'
import { bomSummary } from '../lib/bom-summary.ts'
const shaft = { item_code:'TEST26-SHAFT-001', uom_abbr:'Nos', required_qty:10, available_qty:2, shortage_qty:8, preferred_method:'Production — Outsourced', status:'to_be_built' }
const s = bomSummary([shaft])
assert.deepEqual(s.required,[{uom:'Nos',quantity:10}])
assert.deepEqual(s.available,[{uom:'Nos',quantity:2}])
assert.deepEqual(s.shortage,[{uom:'Nos',quantity:8}])
assert.deepEqual(s.make,[{uom:'Nos',quantity:8}])
assert.equal(s.componentTypes,1)
assert.equal(s.buyTypes,0)
const mix = bomSummary([shaft, {item_code:'RM2',uom_abbr:'Kg',required_qty:4,available_qty:1,shortage_qty:3,preferred_method:'Purchase / Buy',status:'to_be_procured'}])
assert.equal(mix.required.length,2)
assert.deepEqual(mix.buy,[{uom:'Kg',quantity:3}])
assert.deepEqual(mix.make,[{uom:'Nos',quantity:8}])
const empty = bomSummary([])
assert.deepEqual(empty.shortage,[])
console.log('BOM summary checks passed: single UOM, mixed UOM, manufacture/purchase, empty.')
