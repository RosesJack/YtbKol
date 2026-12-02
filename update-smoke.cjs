const {app,dialog,net}=require('electron');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=path.join(__dirname,'.smoke-data','updates-'+Date.now());app.setPath('userData',dir);
app.getVersion=()=>require('./package.json').version;
const suppressed=process.env.UPDATE_SAME_DAY==='1';
if(suppressed){fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'discovery.json'),JSON.stringify({lastUpdateNoticeDay:require('./updates').localDay()}));}
const notices=[];dialog.showMessageBox=async(_win,options)=>{notices.push(options);return {response:options.title==='关于 KOL Finder'?0:1};};
global.fetch=async()=>({ok:true,json:async()=>({version:'0.3.0',url:'https://github.com/RosesJack/YtbKol/releases/tag/v0.3.0',notes:'Fixture release'})});
net.fetch=(...args)=>global.fetch(...args);
app.on('browser-window-created',(_,win)=>win.webContents.once('did-finish-load',async()=>{
 try{
 await new Promise(r=>setTimeout(r,700));
 const count=suppressed?0:1;assert.equal(notices.length,count);if(count)assert.equal(notices[0].title,'发现新版本');
 const persisted=JSON.parse(fs.readFileSync(path.join(dir,'discovery.json'),'utf8'));assert.ok(persisted.lastUpdateNoticeDay);
 await win.webContents.executeJavaScript("document.querySelector('#about').click()");await new Promise(r=>setTimeout(r,100));
 assert.ok(notices[count].detail.includes('v'+require('./package.json').version));
 await win.webContents.executeJavaScript("window.kol.call('checkUpdate')");assert.equal(notices.length,count+2);
 console.log('UPDATE UI PASS: startup notice, persisted day, about version, manual check');app.exit(0);
 }catch(e){console.error(e);app.exit(1);}
}));require('./main');setTimeout(()=>app.exit(2),15000);
