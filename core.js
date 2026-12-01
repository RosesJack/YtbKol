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
  const columns = ['name','url','keyword','country','description','descriptionStatus','excluded','excludedTerms','subscribers','averageViews','sampleSize','subscriberLabel','viewLabels','matches','status','notes','checkedAt'];
  const quote = x => '"' + String(typeof x === 'object' ? JSON.stringify(x) : x ?? '').replace(/^[=+@-]/, "'$&").replace(/"/g,'""') + '"';
  return '\ufeff' + [columns, ...rows.map(r => columns.map(c => r[c]))].map(r => r.map(quote).join(',')).join('\r\n');
}
function qualifies(row, config) {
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
  row.excluded = row.excludedTerms.length > 0;
  row.matches = qualifies(row, config);
  return row;
}
module.exports = { numberFromLabel, csv, qualifies, excludedTerms, applyRules };
