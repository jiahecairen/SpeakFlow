// Tagged TXT v1: each English block is one audio paragraph, followed by its translation.
function parseReadingDocument(source){
  const text=String(source).replace(/^\uFEFF/,'').replace(/\r/g,'');
  if(!/^\[(?:EN|ZH)\]\s*$/m.test(text))return text.split(/\n\s*\n/).map(s=>s.trim()).filter(Boolean).map(en=>({en,zh:''}));
  const lines=text.split('\n'),pairs=[];let language=null,buffer=[];
  for(const line of lines){
    const token=line.trim();
    if(token==='[EN]'||token==='[ZH]'){
      if(language)throw Error('双语 TXT 标签嵌套错误。');language=token.slice(1,-1);buffer=[];
    }else if(token==='[/EN]'||token==='[/ZH]'){
      if(!language||token!==`[/${language}]`)throw Error('双语 TXT 结束标签不匹配。');
      const content=buffer.join('\n').trim();
      if(language==='EN'){if(!content)throw Error('英文段落不能为空。');pairs.push({en:content,zh:''});}
      else{if(!pairs.length||pairs[pairs.length-1].zh)throw Error('每个中文块必须跟随一个英文块。');pairs[pairs.length-1].zh=content;}
      language=null;buffer=[];
    }else if(language)buffer.push(line);
    else if(token)throw Error('双语 TXT 中的正文必须放在 [EN] 或 [ZH] 标签内。');
  }
  if(language)throw Error('双语 TXT 缺少结束标签。');
  if(!pairs.length)throw Error('没有可朗读的英文段落。');
  return pairs;
}
function englishOnly(source){return parseReadingDocument(source).map(p=>p.en).join('\n\n');}
