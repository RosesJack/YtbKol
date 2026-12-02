const {app,BrowserWindow,ipcMain,shell,dialog,net} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const {numberFromLabel,csv,applyRules} = require('./core');
const {searchKeywords,detectLanguage,profiles}=require('./language');
const {migrateQueue,bounded}=require('./runner');
const {fetchUpdate,localDay,shouldNotify}=require('./updates');
let checkingUpdate,latestUpdate;
async function checkUpdate(manual=false){
  if(checkingUpdate)return checkingUpdate;
  checkingUpdate=(async()=>{
    try{
      latestUpdate=await fetchUpdate(app.getVersion(),(url,options)=>net.fetch(url,options));
      if(win.isDestroyed())return;
      if(latestUpdate.available&&(manual||shouldNotify(state.lastUpdateNoticeDay))){
        state.lastUpdateNoticeDay=localDay();save();
        const result=await dialog.showMessageBox(win,{type:'info',title:'发现新版本',message:'KOL Finder v'+latestUpdate.version+' 可更新',detail:'当前版本：v'+app.getVersion()+'\n'+latestUpdate.notes+'\n下载后退出当前程序，运行新版即可，本机名单会保留。',buttons:['下载新版','稍后再说'],defaultId:0,cancelId:1});
        if(result.response===0)await shell.openExternal(latestUpdate.url);
      }else if(manual)await dialog.showMessageBox(win,{type:'info',title:'检查更新',message:'当前已是最新版本',detail:'当前版本：v'+app.getVersion()});
    }catch(e){
      if(manual&&!win.isDestroyed())await dialog.showMessageBox(win,{type:'warning',title:'检查更新',message:'暂时无法检查更新',detail:e.message+'\n请稍后重试。'});
    }
  })().finally(()=>{checkingUpdate=null;});
  return checkingUpdate;
}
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
async function readPage(script){return bounded(browser.webContents.executeJavaScript(script),{checkpoint,timeout:10000});}
async function page(url){await checkpoint();state.phase='正在加载页面（最长30秒）';emit();await bounded(browser.loadURL(url),{checkpoint,timeout:30000,onTimeout:()=>browser.webContents.stop()});await wait(3500);const body=await readPage('document.body.innerText');if(/unusual traffic|不是机器人|确认您不是|Sign in to confirm|consent.youtube.com/i.test(body+' '+browser.webContents.getURL())){paused=true;log('页面需要人工确认，请在浏览器处理后点击继续');await checkpoint();}}
async function delay(){await wait(state.config.interval*1000);}
async function readDescription(url){
  await delay();await page(url.replace(/\/$/,'')+'/about');
  const extract=`(()=>{const metadata=window.ytInitialData?.metadata?.channelMetadataRenderer;if(typeof metadata?.description==='string')return metadata.description;const root=document.querySelector('ytd-about-channel-renderer');const node=root?.querySelector('#description-container,#description');return node?node.innerText:null;})()`;
  let description=await readPage(extract);
  if(description===null){
    await readPage(`document.querySelector('yt-description-preview-view-model button:not([disabled]),yt-description-preview-view-model, #channel-header-container #description')?.click()`);
    await wait(2000);description=await readPage(extract);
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
  if(uploads){const list=await api('playlistItems',{part:'contentDetails',playlistId:uploads,maxResults:10});const ids=list.items.map(x=>x.contentDetails.videoId).join(',');if(ids)videos=(await api('videos',{part:'snippet,statistics',id:ids})).items;}
  const counts=videos.filter(x=>x.statistics?.viewCount!=null).map(x=>Number(x.statistics.viewCount));
  const row={id:require('node:crypto').randomUUID(),name:info.snippet.title,url:job.url,keyword:job.keyword,country:info.snippet.country||'',subscribers:info.statistics.hiddenSubscriberCount?null:Number(info.statistics.subscriberCount),subscriberLabel:info.statistics.hiddenSubscriberCount?'隐藏':info.statistics.subscriberCount,averageViews:counts.length?Math.round(counts.reduce((a,b)=>a+b,0)/counts.length):null,sampleSize:counts.length,viewLabels:counts,status:'待评估',notes:'',checkedAt:new Date().toISOString()};
  row.description=info.snippet.description||'';row.descriptionStatus='已读取';
  row.videoTitles=videos.map(v=>v.snippet?.title).filter(Boolean);row.audioLanguages=videos.map(v=>v.snippet?.defaultAudioLanguage).filter(Boolean);
  Object.assign(row,await detectLanguage(row));
  applyRules(row,state.config);state.rows.push(row);state.jobs.shift();
}
async function run(onlyRefresh=false){
  active=true;stopping=false;paused=false;state.taskStatus='运行中';emit();
  try{
    if(!onlyRefresh&&migrateQueue(state))log('已迁移旧队列，按当前语言重新搜索');
    if(state.config.mode!=='api')getBrowser();
    while(state.jobs.length&&(!onlyRefresh||state.jobs[0].rowId)){
      const job=state.jobs[0];await checkpoint();
      try{
      if(state.config.mode==='api'){await apiJob(job);}
      else if(job.type==='search'){
        log('搜索：'+job.keyword);await page('https://www.youtube.com/results?search_query='+encodeURIComponent(job.keyword)+(state.config.language?'&hl='+encodeURIComponent(state.config.language):''));
        let found=[];
        for(let i=0;i<state.config.scrolls;i++){await checkpoint();found.push(...await readPage(extractSearch));await readPage('window.scrollBy(0,850)');await wait(2200);}
        if(!found.length)throw Error('搜索页没有识别到频道，请在浏览器检查同意提示、网络或页面结构后续跑');
        const seen=new Set([...state.rows.map(x=>x.url),...state.jobs.filter(x=>x.url).map(x=>x.url)]);
        const channels=found.filter(x=>{if(!/^https:\/\/www\.youtube\.com\/(?:@|channel\/)/.test(x.url)||seen.has(x.url))return false;seen.add(x.url);return true;}).slice(0,state.config.perKeyword);
        state.jobs.splice(0,1,...channels.map(c=>({...c,type:'channel',keyword:job.keyword})));log('发现 '+channels.length+' 个新频道');
      }else if(job.rowId){
        const row=state.rows.find(r=>r.id===job.rowId);
        if(row){log('补查简介：'+row.name);Object.assign(row,await readDescription(row.url));Object.assign(row,await detectLanguage(row));applyRules(row,state.config);log(row.excluded?'已排除 '+row.name+'：'+row.exclusionReason:row.descriptionStatus==='已读取'?'简介已核实：'+row.name:'简介仍待核实：'+row.name);}
        state.jobs.shift();
      }else{
        log('查看频道：'+job.name);await page(job.url.replace(/\/$/,'')+'/videos');
        let info=await readPage(extractChannel);
        if(!info.subscriberLabel&&!info.viewLabels.length){await wait(5000);info=await readPage(extractChannel);}
        const views=info.viewLabels.map(numberFromLabel).filter(x=>x!=null);
        const row={id:require('node:crypto').randomUUID(),name:info.title||job.name,url:job.url,keyword:job.keyword,subscriberLabel:info.subscriberLabel,subscribers:numberFromLabel(info.subscriberLabel),viewLabels:info.viewLabels,averageViews:views.length?Math.round(views.reduce((a,b)=>a+b,0)/views.length):null,sampleSize:views.length,status:'待评估',notes:'',checkedAt:new Date().toISOString()};
        row.videoTitles=await readPage(`(()=>{const titles=Array.from(document.querySelectorAll('ytd-rich-item-renderer #video-title,ytd-rich-item-renderer .yt-lockup-metadata-view-model__title,yt-lockup-view-model h3')).slice(0,10).map(x=>x.textContent.trim()).filter(Boolean);if(titles.length)return titles;const found=[];function visit(x){if(!x||typeof x!=='object'||found.length>=10)return;const title=x.videoRenderer?.title;const content=title?.simpleText||title?.runs?.map(r=>r.text).join('')||x.lockupViewModel?.metadata?.lockupMetadataViewModel?.title?.content;if(content)found.push(content);for(const child of Object.values(x))visit(child);}visit(window.ytInitialData);return [...new Set(found)];})()`);
        Object.assign(row,await readDescription(job.url));Object.assign(row,await detectLanguage(row));applyRules(row,state.config);state.rows.push(row);state.jobs.shift();
        if(row.excluded)log('已排除 '+row.name+'：'+row.exclusionReason);
        else if(row.descriptionStatus==='待核实')log('简介未读取完整：'+row.name+'，需人工核实');
        if(!row.subscriberLabel&&!views.length)log('未识别到公开指标，已保存为待人工核实');
      }
      }catch(e){
        if(e.code!=='STEP_TIMEOUT')throw e;
        state.failedJobs=state.failedJobs||[];state.failedJobs.push({...job,error:e.message});state.jobs.shift();
        log('已跳过超时任务：'+(job.name||job.keyword)+'；点击「重试失败任务」可重试');
      }
      save();emit();if(state.jobs.length&&(!onlyRefresh||state.jobs[0].rowId)){state.phase='等待访问间隔 '+state.config.interval+' 秒';emit();await delay();}
    }
    state.taskStatus=state.jobs.length?'补查完成，搜索待继续':'已完成';
    log(state.taskStatus+'：候选 '+state.rows.filter(r=>!r.excluded).length+'，已排除 '+state.rows.filter(r=>r.excluded).length+'，失败 '+(state.failedJobs||[]).length);
  }catch(e){state.taskStatus=stopping?'已停止':'任务中断，可继续';log(e.message.startsWith('任务已停止')?e.message:'任务暂停：'+e.message.replace(/https?:\/\/\S+/g,'[页面]'));}
  finally{active=false;paused=false;stopping=false;state.phase='';save();emit();}
}
app.whenReady().then(async()=>{
  file=path.join(app.getPath('userData'),'discovery.json');
  state={rows:[],jobs:[],logs:[],config:{mode:'browser',audience:'female',topic:'fashion outfit styling',region:'USA UK Europe',language:'',keywords:'outfit ideas\nfashion haul\n日常コーデ\n데일리룩',interval:15,scrolls:3,perKeyword:15,minSubs:10000,maxSubs:500000,minViews:0}};
  if(fs.existsSync(file)){try{state={...state,...JSON.parse(fs.readFileSync(file,'utf8'))};}catch{dialog.showErrorBox('数据读取失败','请备份并检查 '+file);app.quit();return;}}
  for(const row of state.rows){Object.assign(row,await detectLanguage(row));applyRules(row,state.config);}
  win=new BrowserWindow({width:1440,height:960,minWidth:1100,minHeight:740,backgroundColor:'#101218',webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());win.loadFile('ui/index.html');
  win.webContents.once('did-finish-load',()=>{void checkUpdate();});
  ipcMain.handle('action',async(event,name,data)=>{
    if(event.sender!==win.webContents)throw Error('Invalid sender');
    if(name==='checkUpdate')return checkUpdate(true);
    if(name==='about')return dialog.showMessageBox(win,{type:'info',title:'关于 KOL Finder',message:'KOL Finder',detail:'版本：v'+app.getVersion()+'\nYouTube 红人合作工作台\n启动时自动检查更新，有新版每天最多自动提醒一次。\n更新方式：下载新版便携程序后运行。',buttons:['确定','检查更新'],defaultId:0,cancelId:0}).then(result=>result.response===1?checkUpdate(true):undefined);
    if(name==='state')return {...state,active,paused};
    if(name==='browser'){getBrowser();if(browser.webContents.getURL()==='')browser.loadURL('https://www.youtube.com');}
    if(name==='start'&&!active){
      const {key,...cfg}=data;apiKey=key||'';if(cfg.mode==='api'&&!apiKey)throw Error('API 模式需要填写 YouTube Data API 密钥');if(cfg.mode==='api'&&cfg.perKeyword>50)throw Error('API 模式每个关键词最多50个频道');if(state.jobs.length&&cfg.mode!==state.config.mode)throw Error('切换模式前请先清空待处理队列');for(const k of ['interval','scrolls','perKeyword','minSubs','maxSubs','minViews'])if(!Number.isFinite(cfg[k])||cfg[k]<0)throw Error('请填写有效的非负数值');
      if(cfg.interval<5||cfg.scrolls<1||cfg.scrolls>10||cfg.perKeyword<1||cfg.perKeyword>100)throw Error('间隔至少5秒；滚动1–10次；频道数1–100');
      if(cfg.maxSubs&&cfg.maxSubs<cfg.minSubs)throw Error('订阅上限不能低于下限');
      if(cfg.language&&!profiles[cfg.language])throw Error('请选择有效语言');
      const words=searchKeywords(cfg);if(!words.length)throw Error('请填写关键词');
      if((state.config.language||'')!==(cfg.language||'')){state.jobs=[];state.queueLanguage=undefined;log('语言已修改，重新建立搜索队列');}
      state.config=cfg;for(const row of state.rows){Object.assign(row,await detectLanguage(row));applyRules(row,cfg);}
      if(!state.jobs.length)state.jobs=words.map(keyword=>({type:'search',keyword}));save();void run();
    }
    if(name==='pause'&&active){paused=!paused;emit();}
    if(name==='rules'&&!active){
      state.config.excludeTerms=String(data||'');state.rows.forEach(row=>applyRules(row,state.config));
      const missing=state.config.excludeTerms.trim()?state.rows.filter(r=>r.descriptionStatus!=='已读取'&&!state.jobs.some(j=>j.rowId===r.id)):[];
      const refresh=state.config.mode==='api'?[]:missing;
      state.jobs.unshift(...refresh.map(r=>({type:'channel',rowId:r.id,name:r.name,url:r.url})));
      log('规则已保存：排除 '+state.rows.filter(r=>r.excluded).length+' 个频道；简介待核实 '+missing.length+' 个，安排浏览器补查 '+refresh.length+' 个');
      save();emit();if(refresh.length)void run(true);
    }
    if(name==='stop'){stopping=true;paused=false;if(browser&&!browser.isDestroyed())browser.webContents.stop();emit();}
    if(name==='retry'&&!active){state.jobs.unshift(...(state.failedJobs||[]));state.failedJobs=[];save();void run();}
    if(name==='reset'&&!active){state.jobs=[];save();emit();}
    if(name==='update'){const row=state.rows.find(r=>r.id===data.id);if(row){row.status=String(data.status);row.notes=String(data.notes);save();emit();}}
    if(name==='open'&&/^https:\/\/www\.youtube\.com\/(?:@|channel\/)/.test(data))await shell.openExternal(data);
    if(name==='export'){const rows=state.rows.filter(r=>!r.excluded);const target=await dialog.showSaveDialog(win,{defaultPath:'YouTube-KOL.csv',filters:[{name:'CSV',extensions:['csv']}]});if(!target.canceled){fs.writeFileSync(target.filePath,csv(rows));log('已导出 '+rows.length+' 个频道（已排除简介命中、语言不匹配及语言待核实的频道）');}}
    if(name==='folder')await shell.openPath(path.dirname(file));
  });
});
app.on('window-all-closed',()=>app.quit());
app.on('before-quit',()=>{stopping=true;});

