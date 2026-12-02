const profiles={
  de:['Deutsch deutschsprachig','Damen','Mode Kleidung kombinieren','Schminken Kosmetik','Alltag','Kleidung kombinieren','Mode Einkauf Ausbeute'],
  en:['English','women female','fashion outfit styling','beauty makeup','lifestyle','outfit ideas','fashion haul'],
  fr:['français','femmes','mode tenues style','beauté maquillage','vie quotidienne','idées de tenues','haul mode'],
  ja:['日本語','女性','ファッション コーデ','美容 メイク','暮らし','日常コーデ','購入品 ファッション'],
  ko:['한국어','여성','패션 코디','뷰티 메이크업','일상','데일리룩','패션 하울']
};
function searchKeywords(config){
  const p=profiles[config.language];
  const topic={'fashion outfit styling':p?.[2],'beauty makeup':p?.[3],lifestyle:p?.[4]}[config.topic]||config.topic||'';
  const defaults=['outfit ideas','fashion haul','日常コーデ','데일리룩'];
  return [...new Set(config.keywords.split('\n').map(x=>x.trim()).filter(Boolean).map(word=>{
    if(p&&defaults.includes(word))word=word==='fashion haul'?p[6]:p[5];
    const region=config.language==='de'?({'USA UK Europe':'Europa',Europe:'Europa','Germany Deutschland':'Deutschland',UK:'Großbritannien',USA:'USA'}[config.region]||config.region):config.region;
    return [word,config.audience==='female'?(p?.[1]||'women female'):'',topic,region||'',p?.[0]||''].filter(Boolean).join(' ');
  }))];
}
async function detectLanguage(row){
  const audio=row.audioLanguages||[];
  if(audio.length>=2){
    const counts={};for(const code of audio){const base=code.toLowerCase().split('-')[0];counts[base]=(counts[base]||0)+1;}
    const [code,count]=Object.entries(counts).sort((a,b)=>b[1]-a[1])[0];
    if(count>audio.length/2&&count>=Math.ceil((row.sampleSize||audio.length)/2))return {detectedLanguage:code,languageEvidence:'近期视频音频语言'};
    return {detectedLanguage:'',languageEvidence:'近期视频语言混合或样本不足'};
  }
  const text=[...(row.videoTitles||[]),row.description||''].join('\n').replace(/https?:\/\/\S+|\S+@\S+/g,' ');
  if(text.length<80)return {detectedLanguage:'',languageEvidence:'语言文本样本不足'};
  const {franc}=await import('franc-min');
  const code=franc(text,{minLength:80});
  const mapped={deu:'de',eng:'en',fra:'fr',jpn:'ja',kor:'ko'}[code];
  return {detectedLanguage:mapped|| (code==='und'?'':code),languageEvidence:'简介及近期视频标题推测（需人工核实口语）'};
}
module.exports={searchKeywords,detectLanguage,profiles};
