function numberFromLabel(text) {
  if (!text || /hidden|隐藏/i.test(text)) return null;
  const s = text.replace(/,/g, '').replace(/\s/g, '');
  const m = s.match(/([\d.]+)(亿|万|千|[KMB])?/i);
  if (!m) return null;
  const scale = {亿:1e8,万:1e4,千:1e3,k:1e3,m:1e6,b:1e9};
  const value = Number(m[1]) * (scale[(m[2] || '').toLowerCase()] || 1);
  return Number.isFinite(value) ? Math.round(value) : null;
}
function csv(rows) {
  const columns = ['name','url','keyword','country','detectedLanguage','languageStatus','languageEvidence','description','descriptionStatus','excluded','excludedTerms','exclusionReason','subscribers','averageViews','sampleSize','subscriberLabel','viewLabels','matches','status','notes','checkedAt'];
  const quote = x => '"' + String(typeof x === 'object' ? JSON.stringify(x) : x ?? '').replace(/^[=+@-]/, "'$&").replace(/"/g,'""') + '"';
  return '\ufeff' + [columns, ...rows.map(r => columns.map(c => r[c]))].map(r => r.map(quote).join(',')).join('\r\n');
}
function qualifies(row, config) {
  if(config.language&&row.detectedLanguage!==config.language)return false;
  if (excludedTerms(row.description, config.excludeTerms).length) return false;
  if (parseTerms(config.excludeTerms).length && row.descriptionStatus !== '已读取') return false;
  if (config.minSubs || config.maxSubs) {
    if (row.subscribers == null) return false;
    if (row.subscribers < config.minSubs || (config.maxSubs && row.subscribers > config.maxSubs)) return false;
  }
  if (config.minViews && (row.averageViews == null || row.averageViews < config.minViews)) return false;
  return true;
}
function parseTerms(value) { return [...new Set(String(value || '').split(/\r?\n/).map(x=>x.trim()).filter(Boolean))]; }
function excludedTerms(description, value) {
  const normalized = String(description || '').normalize('NFKC').toLowerCase();
  return parseTerms(value).filter(term=>normalized.includes(term.normalize('NFKC').toLowerCase()));
}
function applyRules(row, config) {
  row.excludedTerms = excludedTerms(row.description, config.excludeTerms);
  row.languageStatus=!config.language?'不限':!row.detectedLanguage?'待核实':row.detectedLanguage===config.language?'匹配':'不匹配';
  row.exclusionReason=[row.excludedTerms.length?'简介命中 '+row.excludedTerms.join('、'):'',row.languageStatus==='不匹配'?'语言不匹配：'+row.detectedLanguage:row.languageStatus==='待核实'?'语言待核实':''].filter(Boolean).join('；');
  row.excluded = row.exclusionReason.length > 0;
  row.matches = qualifies(row, config);
  return row;
}
module.exports = { numberFromLabel, csv, qualifies, excludedTerms, applyRules };
