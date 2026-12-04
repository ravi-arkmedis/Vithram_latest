// Self-contained regression tests: run with `node tests/bom-planning-regression.cjs`.
// Does not connect to Supabase or modify application data.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const Module = require('node:module')
const ts = (() => { try { return require('typescript') } catch { return require('/opt/nvm/versions/node/v22.16.0/lib/node_modules/typescript') } })()
const path = require('node:path')
const src = fs.readFileSync(path.join(__dirname, '../lib/order-bom-planning.ts'), 'utf8')
const js = ts.transpileModule(src, {compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText
const m = new Module('bom-planning',module);m.filename=path.join(__dirname,'../lib/order-bom-planning.ts');m.paths=module.paths;m._compile(js,m.filename)
const {resolveBomParts, insertBomPart} = m.exports
function fakeDatabase(masterRows, available=2) {
 const inserted=[]; let touchedInventory=false
 const db={from(table){
  const f={select(){return this},eq(){return this},order(){return this},limit(){return this},
   async maybeSingle(){return {data:table==='bom_master' && masterRows !== null?{id:'revision-00', rows:masterRows}:null,error:null}},
   async insert(row){if(table==='inventory_items')touchedInventory=true;inserted.push(row);return {error:null}},
   async update(){if(table==='inventory_items')touchedInventory=true;return {error:null}}};
  if(table==='product_item_links') f.select=()=>({eq:async()=>({data:[{item_id:'shaft',quantity:1}],error:null})});
  return f
 }};
 return {db,inserted,get touchedInventory(){return touchedInventory}}
}
async function run(){
 const mock=fakeDatabase([{item_id:'shaft',qty:'5'}]);
 const r=await resolveBomParts(mock.db,'pump','revision-00');
 assert.equal(r.source,'bom_master'); assert.deepEqual(r.parts,[{itemId:'shaft',quantity:5}]);
 await insertBomPart(mock.db,'order-bom',{id:'shaft',item_code:'TEST26-SHAFT-001',item_name:'Pump shaft',current_stock:2,available_stock:2,reserved_stock:0,inventory_uoms:{abbreviation:'Nos'},inventory_fulfillment_methods:{name:'Production — Outsourced'}},2,r.parts[0].quantity);
 assert.equal(mock.inserted[0].required_qty,10);
 assert.equal(mock.inserted[0].available_qty,2);
 assert.equal(mock.inserted[0].shortage_qty,8);
 assert.equal(mock.inserted[0].status,'to_be_built');
 assert.equal(mock.touchedInventory,false);
 const noStock=fakeDatabase([{item_id:'shaft',qty:'5'}]);
 await insertBomPart(noStock.db,'b',{id:'shaft',item_code:'shaft',item_name:'shaft',current_stock:0,available_stock:0,reserved_stock:0},2,5);
 assert.equal(noStock.inserted[0].shortage_qty,10);
 await assert.rejects(resolveBomParts(fakeDatabase([{item_id:'shaft',qty:'0'}]).db,'pump','revision-00'),/invalid quantity/);
 const legacy=fakeDatabase(null);const l=await resolveBomParts(legacy.db,'pump',null);
 assert.equal(l.source,'legacy_mapping');assert.equal(l.parts[0].quantity,1);
 for (const file of ['app/api/orders/route.ts','app/api/bom/regenerate/route.ts']) {
   const source=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
   assert.doesNotMatch(source,/\.from\(['"]inventory_items['"]\)[\s\S]{0,250}\.update\(/);
   assert.doesNotMatch(source,/deductMap|newCurrent|totalDeduct/);
 }
 console.log('PASS: master BOM 5 × OC 2 -> required 10, available 2, shortage 8');
 console.log('PASS: no-stock shortage 10, invalid BOM blocked, legacy fallback');
 console.log('PASS: planning does not mutate physical stock in either API');
}
run().catch(e=>{console.error(e);process.exitCode=1})
