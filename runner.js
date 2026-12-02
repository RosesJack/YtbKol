const {searchKeywords}=require('./language');
function migrateQueue(state){
  if(state.queueLanguage===(state.config.language||''))return false;
  const refresh=state.jobs.filter(j=>j.rowId);
  const hadSearch=state.jobs.some(j=>!j.rowId);
  state.jobs=[...refresh,...(hadSearch?searchKeywords(state.config).map(keyword=>({type:'search',keyword})):[])];
  state.queueLanguage=state.config.language||'';
  return hadSearch;
}
async function bounded(promise,{checkpoint=async()=>{},timeout=30000,onTimeout=()=>{},poll=100}={}){
  let settled=false,value,error;
  Promise.resolve(promise).then(v=>{value=v;settled=true;},e=>{error=e;settled=true;});
  let deadline=Date.now()+timeout;
  while(!settled){
    const before=Date.now();await checkpoint();deadline+=Date.now()-before;
    if(Date.now()>=deadline){onTimeout();const e=Error('页面操作超时，已跳过，可稍后重试');e.code='STEP_TIMEOUT';throw e;}
    await new Promise(r=>setTimeout(r,poll));
  }
  await checkpoint();if(error)throw error;return value;
}
module.exports={migrateQueue,bounded};
