const {app,BrowserWindow,ipcMain,shell,dialog} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const {numberFromLabel,csv,applyRules} = require('./core');
let win, browser, file, state, active=false, paused=false, stopping=false;
let apiKey='';
const sleep = ms => new Promise(r=>setTimeout(r,ms));
function save(){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(state,null,2));fs.renameSync(file+'.tmp',file);}
function emit(){if(win&&!win.isDestroyed())win.webContents.send('state',{...state,active,paused});}
function log(message){state.logs.unshift(new Date().toLocaleTimeString()+'  '+message);state.logs=state.logs.slice(0,150);emit();}
function getBrowser(){
  if(browser&&!browser.isDestroyed()){browser.show();return browser;}
  browser=new BrowserWindow({width:1100,height:820,title:'YouTube · 可见查找窗口',webPreferences:{partition:'persist:youtube',nodeIntegration:false,contextIsolation:true,sandbox:true}});
  browser.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  browser.webContents.on('will-navigate',(e,url)=>{try{if(!['www.youtube.com','youtube.com','consent.youtube.com','accounts.google.com','consent.google.com'].includes(new URL(url).hostname))e.preventDefault();}catch{e.preventDefault();}});
  return browser;
}
async function checkpoint(){while(paused&&!stopping)await sleep(300);if(stopping)throw new Error('任务已停止');if(state.config.mode!=='api'&&(!browser||browser.isDestroyed()))throw new Error('浏览器已关闭，任务停止');}
async function wait(ms){for(let t=0;t<ms;t+=250){await checkpoint();await sleep(Math.min(250,ms-t));}}
async function page(url){await checkpoint();await browser.loadURL(url);await wait(3500);const body=await browser.webContents.executeJavaScript('document.body.innerText');if(/unusual traffic|不是机器人|确认您不是|Sign in to confirm|consent.youtube.com/i.test(body+' '+browser.webContents.getURL())){paused=true;log('页面需要人工确认，请在浏览器处理后点击继续');await checkpoint();}}
async function delay(){await wait(state.config.interval*1000);}
async function readDescription(url){
  await delay();await page(url.replace(/\/$/,'')+'/about');
  const extract=`(()=>{const root=document.querySelector('ytd-about-channel-renderer');const node=root?.querySelector('#description-container,#description');return node?node.innerText:null;})()`;
  let description=await browser.webContents.executeJavaScript(extract);
  if(description===null){
    await browser.webContents.executeJavaScript(`document.querySelector('yt-description-preview-view-model button:not([disabled]),yt-description-preview-view-model, #channel-header-container #description')?.click()`);
    await wait(2000);description=await browser.webContents.executeJavaScript(extract);
  }
  return {description:description||'',descriptionStatus:description===null?'待核实':'已读取'};
}
const extractSearch = `Array.from(document.querySelectorAll('ytd-video-renderer,ytd-channel-renderer')).map(el=>{const a=el.querySelector('ytd-channel-name a[href],a#main-link[href],a.yt-simple-endpoint[href^="/@"]');return a?{name:a.innerText.trim()||el.querySelector('#text')?.textContent?.trim(),url:a.href.split('?')[0]}:null}).filter(Boolean)`;
const extractChannel = `(()=>{const text=document.body.innerText;const sub=text.split('\\n').find(x=>/subscribers|位订阅者|位訂閱者|订阅人数|訂閱人數/i.test(x));const cards=Array.from(document.querySelectorAll('ytd-rich-item-renderer ytd-rich-grid-media,ytd-rich-item-renderer yt-lockup-view-model')).slice(0,10);return {title:document.querySelector('h1')?.innerText||document.title.replace(/ - YouTube$/,''),subscriberLabel:sub||'',viewLabels:cards.map(x=>x.innerText.split('\\n').reverse().find(t=>/views|次观看|次觀看|观看次数|觀看次數/i.test(t)||/^[0-9,.]+\\s*[万亿千KMB]?$/i.test(t.trim()))).filter(Boolean),raw:text.slice(0,500)}})()`;
async function api(endpoint,params){
  await checkpoint();const url=new URL('https://www.googleapis.com/youtube/v3/'+endpoint);url.search=new URLSearchParams({...params,key:apiKey});
  let response;try{response=await fetch(url,{signal:AbortSignal.timeout(30000)});}catch{throw Error('API 网络连接失败，请检查网络后续跑');}
  const body=await response.json();if(!response.ok)throw Error('YouTube API 请求失败：'+(body.error?.errors?.[0]?.reason||response.status)+'，请检查密钥或配额');return body;
}
async function apiJob(job){
  if(job.type==='search'){
    log('API 搜索：'+job.keyword);
    const result=await api('search',{part:'snippet',type:'channel',q:job.keyword,maxResults:Math.min(50,state.config.perKeyword),...(state.config.language?{relevanceLanguage:state.config.language}:{})});
    const seen=new Set([...state.rows.map(x=>x.url),...state.jobs.filter(x=>x.url).map(x=>x.url)]);
    const channels=result.items.map(x=>({type:'channel',name:x.snippet.title,url:'https://www.youtube.com/channel/'+x.id.channelId,channelId:x.id.channelId,keyword:job.keyword})).filter(x=>!seen.has(x.url));
    state.jobs.splice(0,1,...channels);log('发现 '+channels.length+' 个新频道');return;
  }
  const id=job.channelId||job.url.split('/channel/')[1];if(!id)throw Error('待处理队列属于浏览器模式，请清空队列后再切换模式');
  log('API 查看：'+job.name);const info=(await api('channels',{part:'snippet,statistics,contentDetails',id})).items[0];
  if(!info){state.jobs.shift();return;}
  const uploads=info.contentDetails?.relatedPlaylists?.uploads;let videos=[];
  if(uploads){const list=await api('playlistItems',{part:'contentDetails',playlistId:uploads,maxResults:10});const ids=list.items.map(x=>x.contentDetails.videoId).join(',');if(ids)videos=(await api('videos',{part:'statistics',id:ids})).items;}
  const counts=videos.filter(x=>x.statistics?.viewCount!=null).map(x=>Number(x.statistics.viewCount));
  const row={id:require('node:crypto').randomUUID(),name:info.snippet.title,url:job.url,keyword:job.keyword,country:info.snippet.country||'',subscribers:info.statistics.hiddenSubscriberCount?null:Number(info.statistics.subscriberCount),subscriberLabel:info.statistics.hiddenSubscriberCount?'隐藏':info.statistics.subscriberCount,averageViews:counts.length?Math.round(counts.reduce((a,b)=>a+b,0)/counts.length):null,sampleSize:counts.length,viewLabels:counts,status:'待评估',notes:'',checkedAt:new Date().toISOString()};
  row.description=info.snippet.description||'';row.descriptionStatus='已读取';
  applyRules(row,state.config);state.rows.push(row);state.jobs.shift();
}
async function run(){
  active=true;stopping=false;paused=false;if(state.config.mode!=='api')getBrowser();emit();
  try{
    while(state.jobs.length){
      const job=state.jobs[0];await checkpoint();
      if(state.config.mode==='api'){await apiJob(job);}
      else if(job.type==='search'){
        log('搜索：'+job.keyword);await page('https://www.youtube.com/results?search_query='+encodeURIComponent(job.keyword));
        let found=[];
        for(let i=0;i<state.config.scrolls;i++){await checkpoint();found.push(...await browser.webContents.executeJavaScript(extractSearch));await browser.webContents.executeJavaScript('window.scrollBy(0,850)');await wait(2200);}
        if(!found.length)throw Error('搜索页没有识别到频道，请在浏览器检查同意提示、网络或页面结构后续跑');
        const seen=new Set([...state.rows.map(x=>x.url),...state.jobs.filter(x=>x.url).map(x=>x.url)]);
        const channels=found.filter(x=>{if(!/^https:\/\/www\.youtube\.com\/(?:@|channel\/)/.test(x.url)||seen.has(x.url))return false;seen.add(x.url);return true;}).slice(0,state.config.perKeyword);
        state.jobs.splice(0,1,...channels.map(c=>({...c,type:'channel',keyword:job.keyword})));log('发现 '+channels.length+' 个新频道');
      }else{
        log('查看频道：'+job.name);await page(job.url.replace(/\/$/,'')+'/videos');
        let info=await browser.webContents.executeJavaScript(extractChannel);
        if(!info.subscriberLabel&&!info.viewLabels.length){await wait(5000);info=await browser.webContents.executeJavaScript(extractChannel);}
        const views=info.viewLabels.map(numberFromLabel).filter(x=>x!=null);
        const row={id:require('node:crypto').randomUUID(),name:info.title||job.name,url:job.url,keyword:job.keyword,subscriberLabel:info.subscriberLabel,subscribers:numberFromLabel(info.subscriberLabel),viewLabels:info.viewLabels,averageViews:views.length?Math.round(views.reduce((a,b)=>a+b,0)/views.length):null,sampleSize:views.length,status:'待评估',notes:'',checkedAt:new Date().toISOString()};
        Object.assign(row,await readDescription(job.url));applyRules(row,state.config);state.rows.push(row);state.jobs.shift();
        if(row.excluded)log('已排除 '+row.name+'：简介命中 '+row.excludedTerms.join('、'));
        else if(row.descriptionStatus==='待核实')log('简介未读取完整：'+row.name+'，需人工核实');
        if(!row.subscriberLabel&&!views.length)log('未识别到公开指标，已保存为待人工核实');
      }
      save();emit();if(state.jobs.length)await delay();
    }
    log('本轮任务完成');
  }catch(e){log(e.message.startsWith('任务已停止')?e.message:'任务暂停：'+e.message.replace(/https?:\/\/\S+/g,'[页面]'));}
  finally{active=false;paused=false;stopping=false;save();emit();}
}
app.whenReady().then(()=>{
  file=path.join(app.getPath('userData'),'discovery.json');
  state={rows:[],jobs:[],logs:[],config:{mode:'browser',audience:'female',topic:'fashion outfit styling',region:'USA UK Europe',language:'',keywords:'outfit ideas\nfashion haul\n日常コーデ\n데일리룩',interval:15,scrolls:3,perKeyword:15,minSubs:10000,maxSubs:500000,minViews:0}};
  if(fs.existsSync(file)){try{state={...state,...JSON.parse(fs.readFileSync(file,'utf8'))};}catch{dialog.showErrorBox('数据读取失败','请备份并检查 '+file);app.quit();return;}}
  win=new BrowserWindow({width:1440,height:960,minWidth:1100,minHeight:740,backgroundColor:'#101218',webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());win.loadFile('ui/index.html');
  ipcMain.handle('action',async(event,name,data)=>{
    if(event.sender!==win.webContents)throw Error('Invalid sender');
    if(name==='state')return {...state,active,paused};
    if(name==='browser'){getBrowser();if(browser.webContents.getURL()==='')browser.loadURL('https://www.youtube.com');}
    if(name==='start'&&!active){
      const {key,...cfg}=data;apiKey=key||'';if(cfg.mode==='api'&&!apiKey)throw Error('API 模式需要填写 YouTube Data API 密钥');if(cfg.mode==='api'&&cfg.perKeyword>50)throw Error('API 模式每个关键词最多50个频道');if(state.jobs.length&&cfg.mode!==state.config.mode)throw Error('切换模式前请先清空待处理队列');for(const k of ['interval','scrolls','perKeyword','minSubs','maxSubs','minViews'])if(!Number.isFinite(cfg[k])||cfg[k]<0)throw Error('请填写有效的非负数值');
      if(cfg.interval<5||cfg.scrolls<1||cfg.scrolls>10||cfg.perKeyword<1||cfg.perKeyword>100)throw Error('间隔至少5秒；滚动1–10次；频道数1–100');
      if(cfg.maxSubs&&cfg.maxSubs<cfg.minSubs)throw Error('订阅上限不能低于下限');
      const words=cfg.keywords.split('\n').map(x=>x.trim()).filter(Boolean);if(!words.length)throw Error('请填写关键词');state.config=cfg;state.rows.forEach(row=>applyRules(row,cfg));
      const hints=[cfg.audience==='female'?'women female':'',cfg.topic||'',cfg.region||''].filter(Boolean).join(' ');
      if(!state.jobs.length)state.jobs=[...new Set(words)].map(keyword=>({type:'search',keyword:(keyword+' '+hints).trim()}));save();void run();
    }
    if(name==='pause'&&active){paused=!paused;emit();}
    if(name==='rules'&&!active){state.config.excludeTerms=String(data||'');state.rows.forEach(row=>applyRules(row,state.config));save();emit();}
    if(name==='stop'){stopping=true;paused=false;emit();}
    if(name==='reset'&&!active){state.jobs=[];save();emit();}
    if(name==='update'){const row=state.rows.find(r=>r.id===data.id);if(row){row.status=String(data.status);row.notes=String(data.notes);save();emit();}}
    if(name==='open'&&/^https:\/\/www\.youtube\.com\/(?:@|channel\/)/.test(data))await shell.openExternal(data);
    if(name==='export'){const rows=state.rows.filter(r=>!r.excluded);const target=await dialog.showSaveDialog(win,{defaultPath:'YouTube-KOL.csv',filters:[{name:'CSV',extensions:['csv']}]});if(!target.canceled){fs.writeFileSync(target.filePath,csv(rows));log('已导出 '+rows.length+' 个频道（已排除命中简介规则的频道）');}}
    if(name==='folder')await shell.openPath(path.dirname(file));
  });
});
app.on('window-all-closed',()=>app.quit());
app.on('before-quit',()=>{stopping=true;});

