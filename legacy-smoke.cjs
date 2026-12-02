const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=path.join(__dirname,'.smoke-data','legacy-'+Date.now());fs.mkdirSync(dir,{recursive:true});app.setPath('userData',dir);
fs.writeFileSync(path.join(dir,'discovery.json'),JSON.stringify({rows:[{id:'legacy',name:'Legacy Creator',url:'https://www.youtube.com/@legacy',keyword:'fashion',notes:'Keep my notes',status:'已收藏',viewLabels:[]}],jobs:[{type:'search',keyword:'old English query'}],logs:[],config:{mode:'browser',interval:5,excludeTerms:''}}));
const load=BrowserWindow.prototype.loadURL;
BrowserWindow.prototype.loadURL=function(url,...args){return load.call(this,url.startsWith('https://www.youtube.com/')?'data:text/html,'+encodeURIComponent('<script>window.ytInitialData={metadata:{channelMetadataRenderer:{description:"Managed by Example AGENCY"}}}</script>'):url,...args);};
app.on('browser-window-created',(_,win)=>{if(win.webContents.getURL())return;win.webContents.once('did-finish-load',async()=>{
 if(!win.webContents.getURL().startsWith('file:'))return;
 try{
 await win.webContents.executeJavaScript("window.kol.call('rules','agency')");
 const deadline=Date.now()+18000;let s;
 do{await new Promise(r=>setTimeout(r,250));s=await win.webContents.executeJavaScript("window.kol.call('state')");}while(s.active&&Date.now()<deadline);
 assert.equal(s.active,false);assert.equal(s.rows.length,1);assert.equal(s.rows[0].excluded,true);assert.equal(s.rows[0].descriptionStatus,'已读取');assert.equal(s.rows[0].notes,'Keep my notes');assert.equal(s.rows[0].status,'已收藏');assert.equal(s.jobs.length,1);assert.equal(s.jobs[0].keyword,'old English query');assert.equal(s.taskStatus,'补查完成，搜索待继续');
 assert.equal(await win.webContents.executeJavaScript("document.querySelectorAll('#rows tr').length"),0);
 console.log('LEGACY DESCRIPTION REFRESH PASS');app.exit(0);
 }catch(e){console.error(e);app.exit(1);}
 });});
require('./main');setTimeout(()=>app.exit(2),25000);
