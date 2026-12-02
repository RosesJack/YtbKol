const {app}=require('electron');const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=path.join(__dirname,'.smoke-data','language-'+Date.now());app.setPath('userData',dir);fs.mkdirSync(dir,{recursive:true});
fs.writeFileSync(path.join(dir,'discovery.json'),JSON.stringify({config:{mode:'api',language:'de'},rows:[],jobs:[{type:'search',keyword:'old English query'}],logs:[]}));
let query;
global.fetch=async url=>{if(typeof url==='string')throw Error('skip update');const endpoint=url.pathname.split('/').pop();let body;
 if(endpoint==='search'){query=url.searchParams.get('q');assert.equal(url.searchParams.get('relevanceLanguage'),'de');body={items:['DE','EN'].map(id=>({id:{channelId:id},snippet:{title:id}}))};}
 if(endpoint==='channels'){const id=url.searchParams.get('id');body={items:[{snippet:{title:id,description:'',country:id==='DE'?'US':'DE'},statistics:{subscriberCount:'25000'},contentDetails:{relatedPlaylists:{uploads:id}}}]};}
 if(endpoint==='playlistItems')body={items:[1,2].map(n=>({contentDetails:{videoId:url.searchParams.get('playlistId')+n}}))};
 if(endpoint==='videos'){assert.ok(url.searchParams.get('part').includes('snippet'));body={items:url.searchParams.get('id').split(',').map(id=>({snippet:{defaultAudioLanguage:id.startsWith('DE')?'de-DE':'en'},statistics:{viewCount:'10000'}}))};}
 return {ok:true,json:async()=>body};};
app.on('browser-window-created',(_,win)=>win.webContents.once('did-finish-load',async()=>{try{
 await win.webContents.executeJavaScript(`window.kol.call('start',{mode:'api',key:'test',language:'de',keywords:'outfit ideas',audience:'female',topic:'fashion outfit styling',region:'',interval:5,scrolls:1,perKeyword:2,minSubs:0,maxSubs:0,minViews:0})`);
 let state;const until=Date.now()+22000;do{await new Promise(r=>setTimeout(r,250));state=await win.webContents.executeJavaScript(`window.kol.call('state')`);}while(state.active&&Date.now()<until);
 assert.equal(state.active,false);assert.ok(query.includes('Deutsch'));assert.ok(!query.includes('old English'));assert.equal(state.rows.length,2);
 assert.equal(state.rows[0].detectedLanguage,'de');assert.equal(state.rows[0].excluded,false);assert.equal(state.rows[1].detectedLanguage,'en');assert.equal(state.rows[1].excluded,true);
 assert.equal(await win.webContents.executeJavaScript(`document.querySelectorAll('#rows tr').length`),1);
 console.log('LANGUAGE FLOW PASS: German search, replaced queue, audio filtering, default list');app.exit(0);
 }catch(e){console.error(e);app.exit(1);}}));require('./main');setTimeout(()=>app.exit(2),28000);
