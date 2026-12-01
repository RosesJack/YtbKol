const {app,BrowserWindow}=require('electron');
const path=require('node:path');
const fs=require('node:fs');
app.setPath('userData',path.join(__dirname,'.smoke-data',String(Date.now())));
app.on('browser-window-created',(_,win)=>{
  win.webContents.once('did-finish-load',async()=>{
    try{
      await new Promise(r=>setTimeout(r,1500));
      const result=await win.webContents.executeJavaScript(`(async()=>{const s=await window.kol.call('state');return {title:document.title,mode:document.querySelector('#mode').value,empty:!document.querySelector('#empty').hidden,rows:s.rows.length,bodyWidth:document.body.scrollWidth,width:innerWidth};})()`);
      console.log(JSON.stringify(result));
      if(result.mode!=='browser'||!result.empty||result.bodyWidth>result.width)throw Error('UI smoke check failed');
      fs.mkdirSync(path.join(__dirname,'artifacts'),{recursive:true});
      fs.writeFileSync(path.join(__dirname,'artifacts','desktop.png'),(await win.webContents.capturePage()).toPNG());
      console.log('SMOKE PASS');app.exit(0);
    }catch(e){console.error(e);app.exit(1);}
  });
});
require('./main.js');
setTimeout(()=>app.exit(2),30000);
