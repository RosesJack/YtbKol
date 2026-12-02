const MANIFEST_URL='https://raw.githubusercontent.com/RosesJack/YtbKol/main/update.json';
const FALLBACK_URL='https://api.github.com/repos/RosesJack/YtbKol/contents/update.json?ref=main';
function versionParts(value){
  const match=/^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(String(value));
  if(!match)throw Error('无效版本号');
  return match.slice(1).map(Number);
}
function isNewer(latest,current){const a=versionParts(latest),b=versionParts(current);for(let i=0;i<3;i++){if(a[i]!==b[i])return a[i]>b[i];}return false;}
function validateManifest(data){
  versionParts(data.version);
  const url=new URL(data.url);
  if(url.protocol!=='https:'||url.hostname!=='github.com'||!url.pathname.startsWith('/RosesJack/YtbKol/')||url.username||url.password)throw Error('无效更新地址');
  return {version:data.version,url:url.href,notes:String(data.notes||'').slice(0,2000)};
}
function localDay(now=new Date()){return [now.getFullYear(),now.getMonth()+1,now.getDate()].join('-');}
function shouldNotify(lastDay,now=new Date()){return lastDay!==localDay(now);}
async function fetchUpdate(current,fetcher=fetch){
  const errors=[];
  // Prefer GitHub API: the raw file domain is unreachable on some networks.
  for(const url of [FALLBACK_URL,MANIFEST_URL]){
    try{
      const response=await fetcher(url,{signal:AbortSignal.timeout(10000),cache:'no-store',headers:{'Accept':'application/vnd.github+json','User-Agent':'KOL-Finder'}});
      if(!response.ok)throw Error(response.status===404?'更新清单尚未发布（HTTP 404）':response.status===403?'更新服务访问受限（HTTP 403）':'更新服务返回 HTTP '+response.status);
      let data=await response.json();
      if(data.encoding==='base64'&&typeof data.content==='string')data=JSON.parse(Buffer.from(data.content,'base64').toString('utf8'));
      const latest=validateManifest(data);
      return {...latest,available:isNewer(latest.version,current)};
    }catch(e){errors.push(e.message==='fetch failed'?'网络连接失败，请检查网络或系统代理':e.message);}
  }
  throw Error([...new Set(errors)].join('；'));
}
module.exports={fetchUpdate,isNewer,validateManifest,localDay,shouldNotify};
