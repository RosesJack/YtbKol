const {app}=require('electron');
const path=require('node:path'),fs=require('node:fs');
const dir=path.join(__dirname,'.smoke-data','api-'+Date.now());app.setPath('userData',dir);
const payloads={search:{items:[{id:{channelId:'UC_TEST'},snippet:{title:'Test Fashion'}}]},channels:{items:[{snippet:{title:'Test Fashion',country:'US',description:'Managed by Example Agency'},statistics:{subscriberCount:'25000',hiddenSubscriberCount:false},contentDetails:{relatedPlaylists:{uploads:'UU_TEST'}}}]},playlistItems:{items:[{contentDetails:{videoId:'v1'}},{contentDetails:{videoId:'v2'}}]},videos:{items:[{snippet:{title:'My favorite outfits',defaultAudioLanguage:'en'},statistics:{viewCount:'10000'}},{snippet:{title:'Winter fashion',defaultAudioLanguage:'en-US'},statistics:{viewCount:'20000'}}]}};
global.fetch=async url=>({ok:true,json:async()=>payloads[url.pathname.split('/').pop()]});
app.on('browser-window-created',(_,win)=>win.webContents.once('did-finish-load',async()=>{
  try{
    await new Promise(r=>setTimeout(r,500));
    await win.webContents.executeJavaScript(`window.kol.call('start',{mode:'api',key:'mock-private-key',keywords:'outfit',audience:'female',topic:'fashion',region:'USA',language:'en',interval:5,scrolls:1,perKeyword:1,minSubs:10000,maxSubs:50000,minViews:10000})`);
    await new Promise(r=>setTimeout(r,500));await win.webContents.executeJavaScript(`window.kol.call('pause')`);
    const paused=await win.webContents.executeJavaScript(`window.kol.call('state')`);if(!paused.paused||!paused.jobs.length)throw Error('Pause failed');
    await win.webContents.executeJavaScript(`window.kol.call('pause')`);
    await new Promise(r=>setTimeout(r,7000));
    const result=await win.webContents.executeJavaScript(`window.kol.call('state')`);
    if(result.active||result.rows.length!==1||result.rows[0].averageViews!==15000||!result.rows[0].matches)throw Error('API queue or metrics failed');
    if(fs.readFileSync(path.join(dir,'discovery.json'),'utf8').includes('mock-private-key'))throw Error('Key persisted');
    await win.webContents.executeJavaScript(`window.kol.call('rules','agency')`);const excluded=await win.webContents.executeJavaScript(`window.kol.call('state')`);if(!excluded.rows[0].excluded||excluded.rows[0].matches)throw Error('Description exclusion failed');const hidden=await win.webContents.executeJavaScript(`document.querySelectorAll('#rows tr').length`);if(hidden!==0)throw Error('Excluded creator visible in default list');await win.webContents.executeJavaScript(`document.querySelector('#filter').value='excluded';document.querySelector('#filter').dispatchEvent(new Event('change'))`);const shown=await win.webContents.executeJavaScript(`document.querySelector('#rows').innerText`);if(!shown.includes('agency'))throw Error('Exclusion reason missing');await win.webContents.executeJavaScript(`window.kol.call('rules','')`);const cleared=await win.webContents.executeJavaScript(`window.kol.call('state')`);if(cleared.rows[0].excluded||!cleared.rows[0].matches)throw Error('Clear rules failed');
    console.log('API FIXTURE PASS: search, metrics, pause/resume, persistence, no persisted key');app.exit(0);
  }catch(e){console.error(e);app.exit(1);}
}));require('./main.js');setTimeout(()=>app.exit(2),25000);
