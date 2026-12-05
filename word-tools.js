// Pronunciation scores are 0–100 accuracy scores, not probabilities.
function renderPhonemeFeedback(words){
  const root=rui('phoneme-feedback');root.replaceChildren();const groups=new Map();
  const title=document.createElement('h2');title.textContent='逐音素发音评分';root.append(title);
  const note=document.createElement('p');note.className='hint';note.textContent='按实际音素（如 /æ/、/i/）显示 0–100 分准确度；不是字母 a e i o u 的分数，也不是正确概率。未出现或未返回的音不计分。';root.append(note);
  let count=0;
  for(const word of words){const row=document.createElement('div');row.className='phoneme-row';const label=document.createElement('button');label.textContent=word.Word;label.onclick=()=>openWord(word.Word);row.append(label);
    for(const phoneme of word.Phonemes||[]){const value=phoneme.PronunciationAssessment?.AccuracyScore,symbol=phoneme.Phoneme;const chip=document.createElement('span');chip.className='feedback-word'+(value<75?' weak':'');chip.textContent=`/${symbol}/ ${Number.isFinite(value)?Math.round(value)+'%':'未评分'}`;row.append(chip);if(Number.isFinite(value)){count++;if(!groups.has(symbol))groups.set(symbol,[]);groups.get(symbol).push(value);}}
    if(word.Phonemes?.length)root.append(row);
  }
  if(!count){const p=document.createElement('p');p.textContent='Azure 本次没有返回音素明细，请重新录音；不会从单词分数推算音素分。';root.append(p);return;}
  const heading=document.createElement('h3');heading.textContent='元音汇总（本句实际出现的音）';root.append(heading);const summary=document.createElement('div');summary.className='word-feedback';
  for(const [symbol,values]of groups){if(!/[aeiouæɑɒɔəɚɝɛɜɪʊʌɐøœyɨɯ]/i.test(symbol))continue;const chip=document.createElement('span');chip.className='feedback-word';chip.textContent=`/${symbol}/ ${Math.round(values.reduce((a,b)=>a+b,0)/values.length)}% · ${values.length} 次`;summary.append(chip);}
  root.append(summary);
}
const dictionaryCache=new Map();let lookupGeneration=0,wordAudio=null;
const courseWords={exceptions:{en:'Events that interrupt the normal flow of a program; more generally, cases that do not follow a rule.',zh:'异常；例外。Java 语境中指打断正常执行流程的异常情况。'},exception:{en:'An event that interrupts the normal flow of a program, or a case outside a general rule.',zh:'异常；例外。'},runtime:{en:'The period when a program is executing.',zh:'运行时，程序正在执行的阶段。'},checked:{en:'Verified or examined; in Java, an exception the compiler requires callers to catch or declare.',zh:'已检查的；Java 中指编译器要求捕获或声明的异常。'},unchecked:{en:'Not checked; in Java, an exception not subject to the catch-or-declare requirement.',zh:'未检查的；Java 中不强制要求捕获或声明的异常。'}};
function wordMessage(text){rui('word-audio-message').textContent=text;}
function stopWordAudio(){if(wordAudio){wordAudio.pause();wordAudio.src='';wordAudio=null;}speechSynthesis.cancel();}
async function pronounceWord(word,token){
  stopWordAudio();
  try{
    if(rui('read-key').value.trim()){
      wordMessage('正在生成单词发音…');const data=await synthesizeSentence(word,settings());if(token!==lookupGeneration||!rui('word-dialog').open)return;
      const url=URL.createObjectURL(data.blob);wordAudio=new Audio(url);const audio=wordAudio;audio.onended=()=>{URL.revokeObjectURL(url);wordMessage('');};
      try{await audio.play();wordMessage('');}catch{URL.revokeObjectURL(url);wordMessage('浏览器阻止自动播放，请点击“再听一次”。');}
    }else{
      const utterance=new SpeechSynthesisUtterance(word);utterance.lang='en-US';utterance.rate=.85;speechSynthesis.speak(utterance);wordMessage('未配置 Azure，使用设备英文语音。');
    }
  }catch(error){if(token===lookupGeneration)wordMessage('单词发音失败：'+error.message);}
}
async function fetchDictionary(url){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9000);try{const r=await fetch(url,{signal:controller.signal});if(!r.ok)throw Error('查词服务暂不可用');return await r.json();}finally{clearTimeout(timer);}}
async function openWord(raw){
  const word=raw.toLowerCase().replace(/[^a-z'’-]/g,'');if(!word)return;
  halt();stopWordAudio();const token=++lookupGeneration;
  rui('word-title').textContent=word;rui('word-english').textContent='正在查找英文释义…';rui('word-chinese').textContent='正在查找中文释义…';rui('word-phonetic').textContent='';
  if(!rui('word-dialog').open)rui('word-dialog').showModal();
  rui('word-repeat').onclick=()=>pronounceWord(word,token);pronounceWord(word,token);
  if(courseWords[word]){rui('word-english').textContent=courseWords[word].en;rui('word-chinese').textContent=courseWords[word].zh;return;}
  if(dictionaryCache.has(word)){const data=dictionaryCache.get(word);rui('word-english').textContent=data.en;rui('word-chinese').textContent=data.zh;rui('word-phonetic').textContent=data.phonetic;return;}
  const results=await Promise.allSettled([fetchDictionary(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`),fetchDictionary(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(word)}&langpair=en%7Czh-CN`)]);
  if(token!==lookupGeneration||!rui('word-dialog').open)return;
  const enResult=results[0].status==='fulfilled'?results[0].value?.[0]:null,zhResult=results[1].status==='fulfilled'?results[1].value:null;
  const en=enResult?.meanings?.slice(0,3).map(m=>`${m.partOfSpeech}: ${m.definitions?.[0]?.definition||''}`).join('\n')||'暂无英文释义，服务可能暂不可用。';
  const zh=Number(zhResult?.responseStatus)===200?zhResult.responseData.translatedText:'暂无中文释义，翻译服务可能达到额度或暂不可用。';
  const phonetic=enResult?.phonetic||enResult?.phonetics?.find(p=>p.text)?.text||'';
  rui('word-english').textContent=en;rui('word-chinese').textContent=zh;rui('word-phonetic').textContent=phonetic;
  if(enResult&&Number(zhResult?.responseStatus)===200)dictionaryCache.set(word,{en,zh,phonetic});
}
rui('word-dialog').addEventListener('close',()=>{lookupGeneration++;stopWordAudio();});
window.addEventListener('pagehide',stopWordAudio);
