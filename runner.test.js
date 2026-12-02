const {test}=require('node:test');const assert=require('node:assert/strict');
const {bounded,migrateQueue}=require('./runner');
test('legacy queue migrates even when saved config already says German',()=>{
 const s={config:{language:'de',keywords:'outfit ideas',audience:'female'},jobs:[{type:'channel',url:'old'},{type:'search',keyword:'English'},{rowId:'keep'}]};
 assert.equal(migrateQueue(s),true);assert.equal(s.jobs[0].rowId,'keep');assert.ok(s.jobs[1].keyword.includes('Deutsch'));assert.equal(s.jobs.length,2);assert.equal(migrateQueue(s),false);
});
test('hung page times out, and stop interrupts pending operations',async()=>{
 let stopped=false;await assert.rejects(bounded(new Promise(()=>{}),{timeout:30,poll:5,onTimeout:()=>{stopped=true;}}),e=>e.code==='STEP_TIMEOUT');assert.equal(stopped,true);
 await assert.rejects(bounded(new Promise(()=>{}),{checkpoint:async()=>{throw Error('任务已停止');}}),/任务已停止/);
 assert.equal(await bounded(Promise.resolve('ok')),'ok');
});
