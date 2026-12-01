const {app,BrowserWindow}=require('electron');
app.setPath('userData',require('node:path').join(__dirname,'.probe-data'));
app.whenReady().then(async()=>{
  const w=new BrowserWindow({show:false,webPreferences:{sandbox:true}});
  try{
    await w.loadURL('https://www.youtube.com/results?search_query=fashion+outfit+women');
    await new Promise(r=>setTimeout(r,6000));
    console.log(JSON.stringify(await w.webContents.executeJavaScript(`({title:document.title,renderers:document.querySelectorAll('ytd-video-renderer,ytd-channel-renderer').length,channelLinks:document.querySelectorAll('ytd-channel-name a[href]').length,notice:document.body.innerText.slice(0,300)})`)));
    const channel=await w.webContents.executeJavaScript(`document.querySelector('ytd-channel-name a[href]').href`);
    await w.loadURL(channel+'/videos');await new Promise(r=>setTimeout(r,5000));
    const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'main.js'),'utf8');
    const script=Function('return '+source.match(/^const extractChannel = (.*);$/m)[1])();
    const result=await w.webContents.executeJavaScript(script);
    console.log(JSON.stringify(result));if(!result.subscriberLabel||!result.viewLabels.length)throw Error('Channel extraction failed');
    await w.loadURL(channel+'/about');await new Promise(r=>setTimeout(r,4000));await w.webContents.executeJavaScript(`document.querySelector('yt-description-preview-view-model button:not([disabled])')?.click()`);await new Promise(r=>setTimeout(r,2000));const description=await w.webContents.executeJavaScript(`document.querySelector('ytd-about-channel-renderer #description-container')?.innerText`);console.log(JSON.stringify({description}));if(!description)throw Error('Description extraction failed');
    console.log('LIVE EXTRACTION PASS');
    app.exit(0);
  }catch(e){console.error('LIVE PROBE FAILED: '+e.message);app.exit(1);}
});setTimeout(()=>{console.error('LIVE PROBE TIMEOUT');app.exit(2);},70000);
