const rui=id=>document.getElementById(id);
const reading={documents:[],article:null,sentences:[],index:0,audio:null,url:null,recognizer:null,token:0,recording:false,busy:false,timer:null,cache:new Map()};
const message=text=>rui('read-status').textContent=text;
function halt(){reading.token++;clearTimeout(reading.timer);reading.timer=null;rui('read-reference').classList.remove('sentence-playing');if(reading.audio){reading.audio.onended=null;reading.audio.pause();reading.audio.removeAttribute('src');reading.audio.load();reading.audio=null;}if(reading.url)URL.revokeObjectURL(reading.url);reading.url=null;if(reading.recognizer){try{reading.recognizer.close();}catch{}reading.recognizer=null;}reading.recording=false;reading.busy=false;rui('read-example').textContent='听本句示范';rui('read-record').textContent='开始跟读评分';}
function settings(){const key=rui('read-key').value.trim(),region=rui('read-region').value.trim().toLowerCase();if(!key||!/^[a-z0-9]+$/.test(region)){if(!rui('configuration').open)rui('configuration').showModal();throw Error('请填写 Azure key 和 region。');}return{key,region,voice:rui('read-voice').value,rate:Math.max(.6,Math.min(1.4,Number(rui('read-rate').value)||1))};}
function wordTokens(text){return [...text.matchAll(/[A-Za-z]+(?:['’][A-Za-z]+)?|\d+(?:\.\d+)?/g)].map(m=>({text:m[0],offset:m.index}));}
function paintSentence(){const text=reading.sentences[reading.index]?.text||'';const parent=rui('read-reference');parent.replaceChildren();let offset=0;for(const word of wordTokens(text)){parent.append(document.createTextNode(text.slice(offset,word.offset)));const span=document.createElement('span');span.className='practice-word';span.textContent=word.text;span.tabIndex=0;span.setAttribute('role','button');span.setAttribute('aria-label',`查词并发音 ${word.text}`);span.onclick=()=>openWord(word.text);span.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();openWord(word.text);}};parent.append(span);offset=word.offset+word.text.length;}parent.append(document.createTextNode(text.slice(offset)));}
function highlight(index){rui('read-reference').querySelectorAll('span').forEach((span,i)=>span.classList.toggle('spoken',i===index));}
function chooseSentence(index){halt();reading.index=Math.max(0,Math.min(index,reading.sentences.length-1));rui('read-sentence').value=reading.index;paintSentence();rui('read-scores').hidden=true;rui('read-words').replaceChildren();rui('phoneme-feedback').replaceChildren();message('选择句子后，先听示范，再开始朗读。');saveReadingPosition();}
function saveReadingPosition(){try{localStorage.setItem('speakflow.read.position',JSON.stringify({id:reading.article.id,index:reading.index}));}catch{}}
function chooseArticle(id,index=0){const doc=reading.documents.find(d=>d.id===id);if(!doc)return;halt();reading.article=doc;
  // Title and Topic lines remain in the library but are excluded from spoken practice.
  reading.sentences=sentenceRanges(doc.text.replace(/\r/g,'')).filter(s=>!s.heading);if(!reading.sentences.length)reading.sentences=sentenceRanges(doc.text);
  rui('read-title').textContent=doc.name;rui('read-article').value=id;rui('read-sentence').replaceChildren(...reading.sentences.map((s,i)=>new Option(`${i+1}. ${s.text}`,i)));chooseSentence(index);
}
function showArticles(){const category=rui('read-category').value,docs=reading.documents.filter(d=>!category||d.category===category);rui('read-article').replaceChildren(...docs.map(d=>new Option(d.name,d.id)));if(docs.some(d=>d.id===reading.article?.id))rui('read-article').value=reading.article.id;}
function markup(text,s){const escaped=text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');return `<speak version="1.0" xml:lang="en-US" xmlns="http://www.w3.org/2001/10/synthesis"><voice name="${s.voice}"><prosody rate="${Math.round((s.rate-1)*100)}%">${escaped}</prosody></voice></speak>`;}
async function synthesizeSentence(text,s){
  const key=JSON.stringify([text,s.voice,s.rate,s.region]);if(reading.cache.has(key))return reading.cache.get(key);
  let data;
  try{
    data=await new Promise((resolve,reject)=>{let synth;try{const S=SpeechSDK,config=S.SpeechConfig.fromSubscription(s.key,s.region);config.speechSynthesisOutputFormat=S.SpeechSynthesisOutputFormat.Audio24Khz48KBitRateMonoMp3;synth=new S.SpeechSynthesizer(config,null);const events=[];synth.wordBoundary=(_,e)=>{if(e.text)events.push({text:e.text,time:e.audioOffset/1e7});};synth.speakSsmlAsync(markup(text,s),result=>{synth.close();if(result.reason!==S.ResultReason.SynthesizingAudioCompleted)return reject(Error(result.errorDetails||'语音合成失败'));const words=wordTokens(text);let cursor=0;const boundaries=[];for(const e of events){const i=words.findIndex((w,j)=>j>=cursor&&w.text.toLowerCase().startsWith(e.text.toLowerCase()));if(i>=0){boundaries.push({index:i,time:e.time});cursor=i+1;}}resolve({blob:new Blob([result.audioData],{type:'audio/mpeg'}),boundaries});},error=>{synth.close();reject(Error(String(error)));});}catch(error){try{synth?.close();}catch{}reject(error);}});
  }catch(error){
    if(!/1006|contact|websocket|connection/i.test(error.message))throw error;
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);try{const response=await fetch(`https://${s.region}.tts.speech.microsoft.com/cognitiveservices/v1`,{method:'POST',signal:controller.signal,headers:{'Ocp-Apim-Subscription-Key':s.key,'Content-Type':'application/ssml+xml','X-Microsoft-OutputFormat':'audio-24khz-48kbitrate-mono-mp3'},body:markup(text,s)});if(!response.ok)throw Error(`Azure HTTP ${response.status}：请检查资源、密钥、region 和用量。`);data={blob:await response.blob(),boundaries:[]};}finally{clearTimeout(timer);}
  }
  reading.cache.set(key,data);while(reading.cache.size>20)reading.cache.delete(reading.cache.keys().next().value);return data;
}
rui('read-example').onclick=async()=>{
  if(reading.audio){if(reading.audio.paused){try{await reading.audio.play();rui('read-example').textContent='暂停示范';}catch{message('请再次点击播放。');}}else{reading.audio.pause();rui('read-example').textContent='继续示范';}return;}
  if(reading.busy){halt();message('已取消生成。');return;}halt();const token=reading.token;
  try{const s=settings(),text=reading.sentences[reading.index].text;reading.busy=true;rui('read-example').textContent='取消生成';message('正在生成本句示范…');const data=await synthesizeSentence(text,s);if(token!==reading.token)return;reading.busy=false;const audio=new Audio();reading.audio=audio;reading.url=URL.createObjectURL(data.blob);audio.src=reading.url;rui('read-reference').classList.add('sentence-playing');
    audio.ontimeupdate=()=>{if(token!==reading.token)return;let active=-1;for(const b of data.boundaries){if(b.time>audio.currentTime)break;active=b.index;}highlight(active);};
    audio.onended=()=>{if(token!==reading.token)return;halt();highlight(-1);rui('read-reference').classList.remove('sentence-playing');message('本句示范结束，可以开始跟读。');};
    audio.onerror=()=>{if(token===reading.token){halt();message('音频播放失败，请重试。');}};
    await audio.play();if(token===reading.token){rui('read-example').textContent='暂停示范';message(data.boundaries.length?'示范中：单词随声音高亮。':'正在使用 HTTPS 备用朗读：本句整体高亮，无逐词时间信息。');}
  }catch(error){if(token===reading.token){if(reading.audio){rui('read-example').textContent='继续示范';message('请点击“继续示范”允许浏览器播放。');}else{halt();message(error.message);}}}
};
rui('read-record').onclick=()=>{
  if(reading.recording){halt();message('已取消录音。');return;}halt();paintSentence();rui('read-words').replaceChildren();rui('read-scores').hidden=true;const token=reading.token;
  try{const s=settings(),S=SpeechSDK,reference=reading.sentences[reading.index].text,config=S.SpeechConfig.fromSubscription(s.key,s.region);config.speechRecognitionLanguage='en-US';config.setProperty(S.PropertyId.Speech_SegmentationSilenceTimeoutMs,'1200'); config.setProperty(S.PropertyId.SpeechServiceConnection_EndSilenceTimeoutMs,'1200'); const r=new S.SpeechRecognizer(config,S.AudioConfig.fromDefaultMicrophoneInput());reading.recognizer=r;S.PronunciationAssessmentConfig.fromJSON(JSON.stringify({referenceText:reference,gradingSystem:'HundredMark',granularity:'Phoneme',enableMiscue:true,phonemeAlphabet:'IPA'})).applyTo(r);reading.recording=true;rui('read-record').textContent='取消录音';message('请允许麦克风，朗读当前句子，读完停顿。');
    r.recognizing=(_,e)=>{if(token!==reading.token)return;const count=wordTokens(e.result.text||'').length;highlight(Math.min(count-1,wordTokens(reference).length-1));message('识别中：'+(e.result.text||''));};
    reading.timer=setTimeout(()=>{if(token===reading.token){halt();message('录音超过 30 秒，请分短句练习。');}},30000);
    r.recognizeOnceAsync(result=>{if(token!==reading.token)return;try{
      if(result.reason===S.ResultReason.Canceled)throw Error(S.CancellationDetails.fromResult(result).errorDetails||'录音连接中断');
      const best=JSON.parse(result.properties.getProperty(S.PropertyId.SpeechServiceResponse_JsonResult)).NBest?.[0],pa=best?.PronunciationAssessment;if(!pa)throw Error('Azure 没有返回最终发音评分（'+(result.text||'本次转写未完成')+'）。这不代表麦克风没有声音，请重试。');const scores=rui('read-scores');scores.replaceChildren();for(const [label,key]of [['总体','PronScore'],['准确度','AccuracyScore'],['流利度','FluencyScore'],['完整度','CompletenessScore']]){const div=document.createElement('div'),span=document.createElement('span'),strong=document.createElement('strong');span.textContent=label;strong.textContent=Number.isFinite(pa[key])?Math.round(pa[key])+'/100':'—';div.append(span,strong);scores.append(div);}scores.hidden=false;
      const spans=rui('read-reference').querySelectorAll('span'),words=wordTokens(reference);let cursor=0;
      for(const w of best.Words||[]){const a=w.PronunciationAssessment||{},weak=a.AccuracyScore<75||a.ErrorType&&a.ErrorType!=='None',chip=document.createElement('span');chip.className='feedback-word'+(weak?' weak':'');chip.textContent=`${w.Word} · ${Math.round(a.AccuracyScore||0)} ${({Omission:'漏读',Insertion:'多读',Mispronunciation:'需要练习'})[a.ErrorType]||''}`;rui('read-words').append(chip);if(a.ErrorType==='Insertion')continue;const i=words.findIndex((v,j)=>j>=cursor&&v.text.toLowerCase()===w.Word.toLowerCase());if(i>=0){cursor=i+1;spans[i].classList.toggle('needs-practice',!!weak);}}
      renderPhonemeFeedback(best.Words||[]);highlight(-1);message('识别结果：'+result.text+'。粉色词需要练习；评分仅作参考。');
    }catch(error){message(error.message);}finally{halt();}},error=>{if(token===reading.token){halt();message(String(error));}});
  }catch(error){halt();message(error.message);}
};
rui('read-previous').onclick=()=>chooseSentence(reading.index-1);rui('read-next').onclick=()=>chooseSentence(reading.index+1);rui('read-sentence').onchange=e=>chooseSentence(Number(e.target.value));
rui('choose-article').onclick=()=>rui('articles').showModal();rui('read-settings').onclick=()=>rui('configuration').showModal();for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>rui(b.dataset.close).close();
rui('read-category').onchange=showArticles;rui('read-article').onchange=e=>{chooseArticle(e.target.value);rui('articles').close();};
rui('save-read-settings').onclick=()=>{try{const s=settings();localStorage.setItem('speakflow.settings',JSON.stringify(s));rui('read-settings-message').textContent='已保存，与听力页共享。';}catch(error){rui('read-settings-message').textContent=error.message;}};
window.addEventListener('pagehide',halt);
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.isComposing||e.target.closest('input,textarea,select,[contenteditable="true"]'))return;
  if(document.querySelector('dialog[open]'))return;
  if(!['Space','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyR','Escape'].includes(e.code))return;
  if(reading.recording&&!['KeyR','Escape'].includes(e.code))return;
  e.preventDefault();
  if(e.code==='Escape'){halt();message('已停止。');return;}
  if(e.code==='KeyR'){rui('read-record').click();return;}
  if(e.code==='Space'){rui('read-example').click();return;}
  chooseSentence(reading.index+(['ArrowLeft','ArrowUp'].includes(e.code)?-1:1));
});
async function initReading(){try{const s=JSON.parse(localStorage.getItem('speakflow.settings')||'{}');for(const field of ['key','region','voice','rate'])if(s[field])rui('read-'+field).value=s[field];reading.documents=JSON.parse(localStorage.getItem('speakflow.library.v1')||'[]');}catch{}
  if(!rui('read-voice').value)rui('read-voice').value='en-US-JennyNeural';
  try{const response=await fetch('library.json',{cache:'no-store'});for(const d of await response.json()){if(reading.documents.some(v=>v.id===d.id)||!/^texts\/[\w-]+\.txt$/.test(d.path))continue;const r=await fetch(d.path);if(r.ok)reading.documents.push({...d,text:await r.text()});}}catch{}
  if(!reading.documents.length){message('没有可用材料，请先到听力页导入 TXT。');return;}
  rui('read-category').replaceChildren(new Option('全部分类',''),...[...new Set(reading.documents.map(d=>d.category).filter(Boolean))].map(c=>new Option(c,c)));showArticles();let saved={};try{saved=JSON.parse(localStorage.getItem('speakflow.read.position')||'{}');}catch{}chooseArticle(reading.documents.some(d=>d.id===saved.id)?saved.id:reading.documents[0].id,saved.index||0);
}
initReading();
