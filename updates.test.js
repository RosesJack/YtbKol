const {test}=require('node:test');
const assert=require('node:assert/strict');
const {isNewer,validateManifest,localDay,shouldNotify,fetchUpdate}=require('./updates');
test('versions compare numerically and reject invalid releases',()=>{
  assert.equal(isNewer('0.10.0','0.2.2'),true);assert.equal(isNewer('0.2.2','0.2.2'),false);assert.equal(isNewer('0.2.1','0.2.2'),false);assert.throws(()=>isNewer('oops','0.2.2'));
});
test('notification budget persists across restarts and versions until local next day',()=>{
  const today=new Date(2026,11,2,23,59),tomorrow=new Date(2026,11,3,0,0);
  const persisted=JSON.parse(JSON.stringify({day:localDay(today)}));
  assert.equal(shouldNotify(undefined,today),true);assert.equal(shouldNotify(persisted.day,today),false);assert.equal(shouldNotify(persisted.day,tomorrow),true);
});
test('only project download URLs accepted',()=>{
  for(const url of ['https://evil.test/a','javascript:alert(1)','https://github.com/other/project','https://user@github.com/RosesJack/YtbKol/a'])assert.throws(()=>validateManifest({version:'0.2.3',url}));
});
test('update service detects release and handles offline and invalid data',async()=>{
  const manifest={version:'0.2.3',url:'https://github.com/RosesJack/YtbKol/releases/tag/v0.2.3'};
  assert.equal((await fetchUpdate('0.2.2',async()=>({ok:true,json:async()=>manifest}))).available,true);
  await assert.rejects(fetchUpdate('0.2.2',async()=>({ok:false})));
  await assert.rejects(fetchUpdate('0.2.2',async()=>{throw Error('offline');}));
});
test('GitHub contents response decodes and raw address is used after primary failure',async()=>{
  const manifest={version:'0.2.4',url:'https://github.com/RosesJack/YtbKol/releases/tag/v0.2.4'};
  const result=await fetchUpdate('0.2.3',async()=>({ok:true,json:async()=>({encoding:'base64',content:Buffer.from(JSON.stringify(manifest)).toString('base64')})}));
  assert.equal(result.available,true);
  let calls=0;
  const fallback=await fetchUpdate('0.2.4',async()=>{if(++calls===1)throw Error('network reset');return {ok:true,json:async()=>manifest};});
  assert.equal(calls,2);assert.equal(fallback.available,false);
  await assert.rejects(fetchUpdate('0.2.4',async()=>({ok:false,status:404})),/尚未发布/);
});
