const v=id=>document.getElementById(id);
const vocabState={cards:[],progress:{},queue:[],done:0,revealed:false,selectedGrade:null,audio:null,audioUrl:null,audioGeneration:0};
const progressKey='speakflow.vocabulary.progress.v1';
let autoVocabAudio=true;
try{autoVocabAudio=localStorage.getItem('speakflow.vocabulary.auto-audio')!=='false';}catch{}
v('vocab-auto-audio').checked=autoVocabAudio;
v('vocab-auto-audio').onchange=e=>{autoVocabAudio=e.target.checked;try{localStorage.setItem('speakflow.vocabulary.auto-audio',String(autoVocabAudio));}catch{}};
function vocabMessage(text){v('vocab-status').textContent=text;}
function saveVocabProgress(next){localStorage.setItem(progressKey,JSON.stringify(next));vocabState.progress=next;}
function vocabStats(){const cards=vocabState.cards,now=Date.now();v('vocab-total').textContent=cards.length;v('vocab-new').textContent=cards.filter(c=>!getVocabularyProgress(vocabState.progress,c.id)).length;v('vocab-due').textContent=cards.filter(c=>getVocabularyProgress(vocabState.progress,c.id)?.due<=now).length;v('vocab-learned').textContent=cards.filter(c=>getVocabularyProgress(vocabState.progress,c.id)).length;}
function stopVocabAudio(){vocabState.audioGeneration++;if(vocabState.audio){vocabState.audio.pause();vocabState.audio.src='';vocabState.audio=null;}if(vocabState.audioUrl)URL.revokeObjectURL(vocabState.audioUrl);vocabState.audioUrl=null;window.speechSynthesis?.cancel();v('vocab-audio').textContent='听发音';}
function setVocabPractice(active){
  for(const section of document.querySelectorAll('[data-vocab-home]'))section.hidden=active;
  v('vocab-session-nav').hidden=!active;v('vocab-shortcuts').hidden=!active;
  v('vocab-main').classList.toggle('is-practicing',active);
  window.scrollTo({top:0,behavior:'instant'});
  if(!active)v('vocab-start').focus({preventScroll:true});
}
function leaveVocabPractice(){
  if(typeof resetVocabAssessment==='function')resetVocabAssessment();
  stopVocabAudio();const done=vocabState.done;vocabState.queue=[];vocabState.selectedGrade=null;vocabState.revealed=false;
  v('vocab-card').hidden=true;setVocabPractice(false);vocabStats();
  vocabMessage(done?`已返回词库，本轮已提交 ${done} 次，学习记录已保存。`:'已返回词库，可以重新选择练习。');
}
v('vocab-back').onclick=leaveVocabPractice;
function showVocabCard(){
  if(typeof resetVocabAssessment==='function')resetVocabAssessment();
  stopVocabAudio();vocabState.revealed=false;v('vocab-answer').classList.add('is-concealed');v('vocab-answer').setAttribute('aria-expanded','false');v('vocab-answer-content').hidden=true;v('vocab-answer-prompt').hidden=false;
  vocabState.selectedGrade=null;v('vocab-grades').hidden=true;paintVocabSelection();
  const card=vocabState.queue[0];v('vocab-card').hidden=!card;
  if(!card){setVocabPractice(false);vocabMessage(vocabState.done?'本轮完成！记忆进度已保存。可切换练习方式继续。':'当前没有符合条件的词。可以选择新词或全部词汇自由练习。');return;}
  v('vocab-position').textContent=`本轮已练 ${vocabState.done} 次 · 剩余 ${vocabState.queue.length} 张`;
  v('vocab-progress').max=vocabState.done+vocabState.queue.length;v('vocab-progress').value=vocabState.done;
  v('vocab-term').textContent=card.term;v('vocab-pos').textContent=({noun:'n. · 名词',verb:'v. · 动词',adjective:'adj. · 形容词','noun / modifier':'n. / 修饰语','noun phrase':'名词短语','phrasal verb':'短语动词',phrase:'短语','technical phrase':'专业术语'})[card.pos]||card.pos||'词性未标注';v('vocab-card-category').textContent=card.category;
  v('vocab-meaning').textContent=card.zh;v('vocab-example').textContent=card.example;v('vocab-example-zh').textContent=card.translation;
  v('vocab-ipa').textContent=card.ipa?'美 '+card.ipa:'暂无音标';
  vocabMessage('先回忆含义，点击释义区域查看答案。');
  if(autoVocabAudio)v('vocab-audio').click();
}
function paintVocabSelection(){for(const button of document.querySelectorAll('[data-grade]')){const selected=Number(button.dataset.grade)===vocabState.selectedGrade;button.classList.toggle('is-selected',selected);button.setAttribute('aria-pressed',String(selected));}}
function revealVocab(){if(!vocabState.queue.length||vocabState.revealed||vocabAssessmentActive())return;vocabState.revealed=true;v('vocab-answer').classList.remove('is-concealed');v('vocab-answer').setAttribute('aria-expanded','true');v('vocab-answer-content').hidden=false;v('vocab-answer-prompt').hidden=true;v('vocab-grades').hidden=false;v('vocab-audio').click();vocabMessage('答案已显示，请选择记忆程度，再确认进入下一词。');}
function chooseVocabGrade(grade=null){
  if(!vocabState.queue.length||vocabAssessmentActive())return;
  const firstReveal=!vocabState.revealed;
  if(firstReveal)revealVocab();
  if(grade===null){if(!firstReveal&&vocabState.selectedGrade!==null)gradeVocab(vocabState.selectedGrade);else if(!firstReveal)vocabMessage('请先选择认识、模糊或忘记了，再确认提交。');return;}
  if(![1,2,3].includes(grade))return;
  if(!firstReveal&&vocabState.selectedGrade===grade){gradeVocab(grade);return;}
  vocabState.selectedGrade=grade;paintVocabSelection();
  vocabMessage(`已选“${({3:'认识',2:'模糊',1:'忘记了'})[grade]}”，再按空格或再次选择此项确认。`);
}
function gradeVocab(grade){
  const card=vocabState.queue[0];if(!card||!vocabState.revealed||grade!==vocabState.selectedGrade||vocabAssessmentActive())return;
  const next={...vocabState.progress,[card.id]:scheduleVocabulary(getVocabularyProgress(vocabState.progress,card.id),grade)};
  try{saveVocabProgress(next);}catch{vocabMessage('浏览器无法保存进度，请先导出备份；本卡尚未跳过。');return;}
  vocabState.queue.shift();if(grade===1)vocabState.queue.push(card);vocabState.done++;vocabStats();showVocabCard();
}
v('vocab-start').onclick=()=>{const limit=v('vocab-limit').value;vocabState.queue=vocabularyQueue(vocabState.cards,vocabState.progress,v('vocab-mode').value,v('vocab-category').value).slice(0,limit==='all'?undefined:Number(limit));vocabState.done=0;if(vocabState.queue.length)setVocabPractice(true);showVocabCard();if(vocabState.queue.length)v('vocab-card').focus({preventScroll:true});};
v('vocab-answer').onclick=()=>{if(!vocabState.revealed)chooseVocabGrade();};
v('vocab-answer').onkeydown=e=>{if(e.repeat)return;if(e.code==='Enter'||e.code==='Space'){e.preventDefault();e.stopPropagation();chooseVocabGrade();}};
for(const button of document.querySelectorAll('[data-grade]'))button.onclick=()=>chooseVocabGrade(Number(button.dataset.grade));
v('vocab-audio').onclick=async()=>{
  const card=vocabState.queue[0];if(!card||vocabAssessmentActive())return;stopVocabAudio();const token=vocabState.audioGeneration;
  try{
    let s={};try{s=JSON.parse(localStorage.getItem('speakflow.settings')||'{}');}catch{}
    if(s.key&&/^[a-z0-9]+$/.test(s.region||'')){
      v('vocab-audio').textContent='正在生成…';const escaped=card.term.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),voice=/^en-[\w-]+$/.test(s.voice||'')?s.voice:'en-US-JennyNeural';
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);let response;
      try{response=await fetch(`https://${s.region}.tts.speech.microsoft.com/cognitiveservices/v1`,{method:'POST',signal:controller.signal,headers:{'Ocp-Apim-Subscription-Key':s.key,'Content-Type':'application/ssml+xml','X-Microsoft-OutputFormat':'audio-24khz-48kbitrate-mono-mp3'},body:`<speak version="1.0" xml:lang="en-US" xmlns="http://www.w3.org/2001/10/synthesis"><voice name="${voice}">${escaped}</voice></speak>`});}finally{clearTimeout(timer);}
      if(!response.ok)throw Error('Azure HTTP '+response.status);const blob=await response.blob();if(token!==vocabState.audioGeneration)return;
      vocabState.audioUrl=URL.createObjectURL(blob);vocabState.audio=new Audio(vocabState.audioUrl);await vocabState.audio.play();v('vocab-audio').textContent='听发音';
    }else{const speech=new SpeechSynthesisUtterance(card.term);speech.lang='en-US';speech.rate=.85;speechSynthesis.speak(speech);vocabMessage('使用设备英文语音。可在听力页配置 Azure 语音。');}
  }catch(error){if(token===vocabState.audioGeneration){v('vocab-audio').textContent='听发音';vocabMessage('发音暂不可用：'+error.message);}}
};
v('vocab-browse').onclick=()=>{const root=v('vocab-list');root.replaceChildren();for(const card of vocabState.cards.filter(c=>!v('vocab-category').value||c.category===v('vocab-category').value)){const p=document.createElement('p'),strong=document.createElement('strong');strong.textContent=card.term;p.append(strong,document.createTextNode(' · '+card.zh));root.append(p);}v('vocab-list-dialog').showModal();};v('vocab-list-close').onclick=()=>v('vocab-list-dialog').close();
v('vocab-export').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,exportedAt:new Date().toISOString(),progress:vocabState.progress},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='speakflow-vocabulary-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
v('vocab-import').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>2000000)throw Error('备份过大。');const data=JSON.parse(await file.text());if(data.version!==1||!data.progress||typeof data.progress!=='object'||Array.isArray(data.progress))throw Error('不是有效的词汇备份。');const next={...vocabState.progress};for(const [id,p]of Object.entries(data.progress)){if(!vocabState.cards.some(c=>c.id===id))continue;if(!p||!Number.isFinite(p.due)||!Number.isFinite(p.interval)||p.interval<0||!Number.isInteger(p.seen)||p.seen<1)throw Error('备份包含无效进度。');next[id]={seen:p.seen,lapses:Number.isInteger(p.lapses)?Math.max(0,p.lapses):0,interval:Math.min(90,p.interval),due:p.due,lastReviewed:Number.isFinite(p.lastReviewed)?p.lastReviewed:Date.now()};}saveVocabProgress(next);vocabState.queue=[];showVocabCard();vocabStats();vocabMessage('备份已合并恢复，请重新开始本轮。');}catch(error){vocabMessage('导入失败：'+error.message);}finally{e.target.value='';}};
document.addEventListener('keydown',e=>{if(e.defaultPrevented||e.repeat||e.metaKey||e.ctrlKey||e.altKey||e.isComposing||document.querySelector('dialog[open]')||e.target.closest('input,textarea,select,[contenteditable="true"]')||!vocabState.queue.length)return;if(vocabAssessmentActive())return;if(!['Space','KeyQ','KeyW','KeyE','KeyP'].includes(e.code))return;e.preventDefault();if(e.code==='Space')chooseVocabGrade();else if(e.code==='KeyP')v('vocab-audio').click();else chooseVocabGrade({KeyQ:3,KeyW:2,KeyE:1}[e.code]);});
window.addEventListener('pagehide',stopVocabAudio);
async function loadVocabulary(){
  try{const response=await fetch('vocabulary.txt',{cache:'no-store'});if(!response.ok)throw Error();const text=await response.text();vocabState.cards=parseVocabulary(text);try{localStorage.setItem('speakflow.vocabulary.deck.v1',text);}catch{}}
  catch{try{vocabState.cards=parseVocabulary(localStorage.getItem('speakflow.vocabulary.deck.v1')||'');}catch{vocabMessage('词库加载失败，请检查网络后刷新。');return;}}
  try{const p=JSON.parse(localStorage.getItem(progressKey)||'{}');if(p&&typeof p==='object'&&!Array.isArray(p))vocabState.progress=p;}catch{}
  v('vocab-category').replaceChildren(new Option('全部分类',''),...[...new Set(vocabState.cards.map(c=>c.category))].map(c=>new Option(c,c)));vocabStats();vocabMessage(`已准备 ${vocabState.cards.length} 个精选词条，点击“开始本轮”。`);
}
loadVocabulary();
