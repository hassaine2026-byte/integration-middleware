const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
// Integration test: keep the adp-payroll checkout beside this middleware repo.
const root = path.resolve(__dirname, '../..');
const ts = require('typescript');
const clone = v => JSON.parse(JSON.stringify(v));
const stores = { adp: { employees: [{associateId:'A-1001',payRate:10}],paycodes:[{code:'REG'},{code:'OT'}],batches:[],timeEntries:[],imports:[],approvals:[],settings:[] }, mw: { settings:[{deltekBaseUrl:'https://deltek.test',adpBaseUrl:'https://adp.test'}],mappings:[{deltekPaycode:'REG',adpPaycode:'REG'},{deltekPaycode:'OT',adpPaycode:'OT'}],xrefs:[{deltekId:'E-1001',adpAssociateId:'A-1001'}],runs:[],deliveries:[] } };
const counts={post:0,put:0};let loseCorrectionResponse=false;
function loader(app, store) {
 const cache = new Map();
 function load(name) {
  name = name.replace(/\.ts$/,'');
  if(name==='lib/db')return {readTable:async n=>clone(stores[store][n]||[]),writeTable:async(n,v)=>{stores[store][n]=clone(v)}};
  if(name==='lib/auth')return {requireAuth:()=>true,unauthorized:()=>new Response('',{status:401})};
  if(cache.has(name))return cache.get(name);
  const filename=path.join(root,app,name+'.ts');const out={};cache.set(name,out);
  const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  vm.runInNewContext(code,{exports:out,require:n=>load(n.startsWith('@/')?n.slice(2):path.posix.normalize(path.posix.join(path.posix.dirname(name),n))),Response,Request,URL,Date,JSON,console,setTimeout,clearTimeout,AbortController,fetch:(...args)=>route(...args),process:{env:{}}});
  return out;
 }return load;
}
const a=loader('adp-payroll','adp'), m=loader('integration-middleware','mw');
const imp=a('lib/importEntries'), cor=a('lib/correctEntry');
let current={sourceRef:'DEL-2026W49-L02',employeeId:'E-1001',workDate:'2026-12-01',startTime:'09:00',endTime:'17:30',mealHours:0.5,paycode:'REG',hours:8};
async function route(url,init={}) {
 const u=new URL(url);const req=new Request(url,init);
 if(u.hostname==='deltek.test'){
  if(u.pathname==='/auth/token')return Response.json({token:'deltek-token'});
  if(u.pathname==='/api/time-entries')return Response.json([current]);
  if(u.pathname==='/api/timesheets')return Response.json([]);
 }
 if(u.pathname==='/auth/login')return Response.json({token:'adp-token'});
 if(u.pathname==='/api/batches'){
  let batch=stores.adp.batches[0];if(!batch){const body=await req.json();batch={id:'B-2026-11-30',...body,status:'open'};stores.adp.batches.push(batch);}
  return Response.json({batch});
 }
 if(u.pathname==='/payroll/v1/time-entries'){counts.post++;return imp.importTimeEntries(req);}
 if(u.pathname.startsWith('/payroll/v1/time-entries/')){
  const ref=decodeURIComponent(u.pathname.split('/').at(-1));
  if(req.method==='PUT'){counts.put++;const result=await cor.correctEntry(req,ref);if(loseCorrectionResponse){loseCorrectionResponse=false;throw new Error('response lost after commit');}return result;}
  return cor.getEntry(req,ref);
 }
 throw Error('unexpected URL '+url);
}
(async()=>{
 const sync=m('lib/sync').runSync;
 let r=await sync('sync');assert.equal(r.sent,1);assert.equal(counts.post,1);assert.equal(stores.adp.timeEntries[0].hours,8);
 r=await sync('sync');assert.equal(r.lines[0].action,'unchanged');assert.equal(counts.post,1);
 current={...current,paycode:'OT',hours:2,endTime:'11:30'};
 r=await sync('sync');assert.equal(r.lines[0].action,'corrected');assert.equal(counts.put,1);assert.equal(stores.adp.timeEntries.length,1);assert.equal(stores.adp.timeEntries[0].hours,2);assert.equal(stores.adp.timeEntries[0].paycode,'OT');assert.equal(stores.adp.timeEntries[0].corrections.length,1);
 const batch={payPeriodStart:'2026-11-30',payPeriodEnd:'2026-12-13'};
 const dup=await route('https://adp.test/payroll/v1/time-entries',{method:'POST',body:JSON.stringify({batch,entries:[stores.adp.timeEntries[0]]})});assert.equal(dup.status,409);assert.equal(stores.adp.timeEntries.length,1);
 // Missing pre-upgrade ledger must reconcile against actual ADP content.
 stores.mw.deliveries=[];current={...current,hours:3,endTime:'12:30'};
 r=await sync('sync');assert.equal(r.lines[0].action,'corrected');assert.equal(stores.adp.timeEntries[0].hours,3);
 // A successful correction with a lost response remains recoverable.
 current={...current,hours:4,endTime:'13:30'};loseCorrectionResponse=true;
 r=await sync('sync');assert.equal(r.waiting,1);assert.equal(stores.adp.timeEntries[0].hours,4);
 r=await sync('resend');assert.equal(r.sent,1);assert.equal(stores.adp.timeEntries[0].corrections.length,3);
 // Validation, stale prior content and identical PUT are explicit failures.
 const existing=clone(stores.adp.timeEntries[0]);
 const put=entry=>route('https://adp.test/payroll/v1/time-entries/'+entry.sourceRef,{method:'PUT',body:JSON.stringify({batch,entry,expected:existing})});
 assert.equal((await put(existing)).status,409);
 assert.equal((await put({...existing,hours:0})).status,400);
 assert.equal((await put({...existing,startTime:123})).status,400);
 assert.equal((await put({...existing,paycode:'UNKNOWN'})).status,400);
 assert.equal((await put({...existing,workDate:'2027-01-01'})).status,400);
 const stale=await route('https://adp.test/payroll/v1/time-entries/'+existing.sourceRef,{method:'PUT',body:JSON.stringify({batch,entry:{...existing,hours:6},expected:{...existing,hours:1}})});
 assert.equal(stale.status,409);assert.equal(stores.adp.timeEntries[0].hours,4);
 // Closed batches reject changed content, and middleware must not mark it sent.
 stores.adp.batches[0].status='closed';current={...current,hours:5,endTime:'14:30'};
 r=await sync('sync');assert.equal(r.failed,1);assert.equal(r.sent,0);assert.equal(stores.adp.timeEntries[0].hours,4);
 console.log('PASS: real sync + ADP handlers: import, unchanged skip, correction, duplicate 409, legacy reconciliation, lost-response retry, closed-batch failure');
})().catch(e=>{console.error(e);process.exitCode=1});
