const {test}=require('node:test');
const assert=require('node:assert/strict');
const {numberFromLabel,qualifies,csv}=require('./core');
const {excludedTerms,applyRules}=require('./core');
test('description rules match literal Unicode text, any term, and case insensitive',()=>{
  assert.deepEqual(excludedTerms('Contact MY AGENCY，品牌Ａ合作','agency\n品牌A\n\nagency'),['agency','品牌A']);
  assert.deepEqual(excludedTerms('hello','a.*'),[]);
  assert.equal(applyRules({description:'No sponsors',descriptionStatus:'已读取'},{excludeTerms:'sponsors'}).excluded,true);
  assert.equal(qualifies({description:'',descriptionStatus:'待核实'},{excludeTerms:'agency'}),false);
  assert.equal(qualifies({description:'',descriptionStatus:'已读取'},{excludeTerms:'agency'}),true);
  const row={description:'agency',descriptionStatus:'已读取'};applyRules(row,{excludeTerms:'agency'});applyRules(row,{excludeTerms:''});assert.equal(row.excluded,false);assert.equal(row.matches,true);
});
test('public counters parse English and Chinese and preserve unknown',()=>{
  for(const [text,n] of [['1.25M subscribers',1250000],['2.3万位订阅者',23000],['1,234 views',1234],['10K views',10000],['隐藏',null],['',null]])assert.equal(numberFromLabel(text),n);
});
test('unknown metrics cannot pass specified thresholds',()=>{
  assert.equal(qualifies({subscribers:null,averageViews:5000},{minSubs:10000,maxSubs:0,minViews:0}),false);
  assert.equal(qualifies({subscribers:20000,averageViews:null},{minSubs:10000,maxSubs:30000,minViews:1}),false);
  assert.equal(qualifies({subscribers:20000,averageViews:5000},{minSubs:10000,maxSubs:30000,minViews:1000}),true);
});
test('CSV escapes quotes and spreadsheet formulas',()=>{
  const result=csv([{name:'=HYPERLINK("unsafe")',notes:'line1\nline2'}]);
  assert.ok(result.includes("\"'=HYPERLINK(\"\"unsafe\"\")\""));
  assert.ok(result.includes('"line1\nline2"'));
});
