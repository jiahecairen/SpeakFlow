// Preserve line boundaries: a title and a Topic label are separate units, not prose.
function sentenceRanges(text) {
  const result=[]; let offset=0;
  for(const line of text.split('\n')){
    const leading=line.length-line.trimStart().length, trimmed=line.trim();
    if(trimmed){
      const heading=/^(topic|title|主题|标题)\s*:/i.test(trimmed)||(!/[.!?][”’"']?$/.test(trimmed)&&/lecture|listening practice edition/i.test(trimmed));
      const segments=heading?[{segment:trimmed,index:0}]:typeof Intl.Segmenter==='function'?[...new Intl.Segmenter('en',{granularity:'sentence'}).segment(trimmed)]:[...trimmed.matchAll(/[^.!?]+[.!?]*/g)].map(m=>({segment:m[0],index:m.index}));
      for(const s of segments)if(s.segment.trim())result.push({text:s.segment.trim(),offset:offset+leading+s.index+s.segment.length-s.segment.trimStart().length,heading});
    }
    offset+=line.length+1;
  }
  return result;
}
