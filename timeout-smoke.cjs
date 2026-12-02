const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=path.join(__dirname,'.smoke-data','timeout-'+Date.now());fs.mkdirSync(dir,{recursive:true});app.setPath('userData',dir);
fs.writeFileSync(path.join(dir,'discovery.json'),JSON.stringify({rows:[],logs:[],queueLanguage:'',config:{mode:'browser',language:''},jobs:[{type:'channel',url:'https://www.youtube.com/@hung',name:'Hung channel'}]}));
BrowserWindow.prototype.loadURL=()=>new Promise(()=>{});
const runner=require('./runner'),bounded=runner.bounded;runner.bounded=(p,o)=>bounded(p,{...o,timeout:150,poll:10});
app.on('browser-window-created',(_,w)=>w.webContents.once('did-finish-load',async()=>{if(!w.webContents.getURL().startsWith('file:'))return;try{
await w.webContents.executeJavaScript(`window.kol.call('start',{mode:'browser',language:'',keywords:'outfit',audience:'any',topic:'',region:'',interval:5,scrolls:1,perKeyword:1,minSubs:0,maxSubs:0,minViews:0})`);
await new Promise(r=>setTimeout(r,700));let s=await w.webContents.executeJavaScript(`window.kol.call('state')`);assert.equal(s.active,false);assert.equal(s.jobs.length,0);assert.equal(s.failedJobs.length,1);assert.equal(s.taskStatus,'已完成');assert.equal(await w.webContents.executeJavaScript(`document.querySelector('#retry').disabled`),false);
await w.webContents.executeJavaScript(`window.kol.call('retry')`);await new Promise(r=>setTimeout(r,30));await w.webContents.executeJavaScript(`window.kol.call('stop')`);await new Promise(r=>setTimeout(r,300));s=await w.webContents.executeJavaScript(`window.kol.call('state')`);assert.equal(s.active,false);assert.equal(s.taskStatus,'已停止');assert.equal(s.jobs.length,1);
console.log('TIMEOUT FLOW PASS: hung page skipped, retry enabled, stop interrupts navigation');app.exit(0);
}catch(e){console.error(e);app.exit(1);}}));require('./main');setTimeout(()=>app.exit(2),10000);
