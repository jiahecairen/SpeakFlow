function vocabularyId(term){return term.trim().toLowerCase().replace(/\s+/g,' ');}
function getVocabularyProgress(progress,id){return Object.hasOwn(progress,id)?progress[id]:undefined;}
function parseVocabulary(text){
  const cards=[];const seen=new Set();
  for(const match of text.matchAll(/\[CARD\]\s*([\s\S]*?)\[\/CARD\]/g)){
    const fields={};for(const tag of ['TERM','IPA','POS','ZH','EXAMPLE_EN','EXAMPLE_ZH','CATEGORY']){const m=match[1].match(new RegExp('\\['+tag+'\\]\\s*([\\s\\S]*?)\\s*\\[\\/'+tag+'\\]'));fields[tag]=m?.[1].trim()||'';}
    if(!fields.TERM||!fields.ZH)throw Error('词汇卡缺少 TERM 或 ZH 标签。');
    const id=vocabularyId(fields.TERM);if(seen.has(id))throw Error('词汇重复：'+fields.TERM);seen.add(id);
    cards.push({id,term:fields.TERM,ipa:fields.IPA,pos:fields.POS,zh:fields.ZH,example:fields.EXAMPLE_EN,translation:fields.EXAMPLE_ZH,category:fields.CATEGORY});
  }
  if(!cards.length)throw Error('没有找到 [CARD] 词汇卡。');return cards;
}
function scheduleVocabulary(previous,grade,now=Date.now()){
  const old=previous||{},interval=grade===1?0:grade===2?1:Math.min(90,old.interval>=1?Math.max(3,Math.round(old.interval*2.2)):1);
  return{seen:(old.seen||0)+1,lapses:(old.lapses||0)+(grade===1?1:0),interval,due:now+(grade===1?10*60000:interval*86400000),lastReviewed:now};
}
function vocabularyQueue(cards,progress,mode,category,now=Date.now()){
  return cards.filter(c=>!category||c.category===category).filter(c=>{const p=getVocabularyProgress(progress,c.id);if(mode==='new')return !p;if(mode==='review')return !!p&&p.due<=now;if(mode==='all')return true;return !p||p.due<=now;}).sort((a,b)=>{if(mode==='all'||mode==='new')return 0;return(getVocabularyProgress(progress,a.id)?.due??Infinity)-(getVocabularyProgress(progress,b.id)?.due??Infinity);});
}
