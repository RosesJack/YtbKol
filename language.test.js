const {test}=require('node:test');
const assert=require('node:assert/strict');
const {searchKeywords,detectLanguage}=require('./language');
const {applyRules}=require('./core');
test('German search localizes defaults and honors custom keywords',()=>{
  const words=searchKeywords({language:'de',audience:'female',topic:'fashion outfit styling',keywords:'outfit ideas\nfashion haul\n日常コーデ\nmeine Kleidung'});
  assert.equal(words.length,3);assert.ok(words.every(w=>w.includes('Deutsch')&&!w.includes('women female')&&!w.includes('日常')));assert.ok(words[2].includes('meine Kleidung'));
  const query=searchKeywords({language:'de',audience:'female',topic:'fashion outfit styling',keywords:'outfit ideas',region:'USA UK Europe'})[0];
  assert.ok(query.includes('deutschsprachig'));assert.ok(!query.includes('USA UK Europe'));assert.ok(!query.includes('fashion outfit styling'));
});
test('language detection distinguishes German and English without using country',async()=>{
  const de=await detectLanguage({country:'US',description:'Hallo und herzlich willkommen auf meinem Kanal! Hier zeige ich euch meine liebsten Outfits und neue Kleidung. Ich freue mich sehr, dass ihr dabei seid. Heute sprechen wir über die schönsten Kleider für den Winter.'});
  const en=await detectLanguage({country:'DE',description:'Welcome to my channel! Today I am sharing my favorite outfits and showing you how to style your clothes for the winter season. Subscribe to see more fashion videos every week and let me know what you think.'});
  assert.equal(de.detectedLanguage,'de');assert.equal(en.detectedLanguage,'en');
  assert.equal(applyRules({...de},{language:'de'}).excluded,false);assert.equal(applyRules({...en},{language:'de'}).excluded,true);
  assert.equal(applyRules({},{language:'de'}).matches,false);assert.equal(applyRules({},{language:'de'}).excluded,true);
  assert.equal(applyRules({...en},{language:''}).excluded,false);
});
test('audio evidence takes precedence and mixed audio is unverified',async()=>{
  assert.equal((await detectLanguage({audioLanguages:['de-DE','de','en'],sampleSize:3})).detectedLanguage,'de');
  assert.equal((await detectLanguage({audioLanguages:['de','en'],sampleSize:2})).detectedLanguage,'');
  assert.equal((await detectLanguage({description:'Hallo'})).detectedLanguage,'');
});
