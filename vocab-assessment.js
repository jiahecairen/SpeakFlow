// Adapter for the shared microphone/scoring engine, independent of listening.
const rui=id=>v(id==='read-reference'?'vocab-term':id==='read-example'?'vocab-audio':id);
const reading={sentences:[],index:0,token:0,recording:false,opening:false,assessing:false,timer:null,recognizer:null};
const message=text=>v('read-status').textContent=text;
function vocabAssessmentActive(){return reading.recording||reading.opening||reading.assessing;}
function settings(){let s={};try{s=JSON.parse(localStorage.getItem('speakflow.settings')||'{}');}catch{}if(!s.key||!/^[a-z0-9]+$/.test(s.region||''))throw Error('请先在听力或跟读页的设置中保存 Azure key 和 region，再回来评分。');if(typeof SpeechSDK==='undefined')throw Error('Azure 语音组件加载失败，请检查网络后刷新。');return s;}
function wordTokens(text){return [...text.matchAll(/[A-Za-z]+(?:['’][A-Za-z]+)?|\d+(?:\.\d+)?/g)].map(m=>({text:m[0],offset:m.index}));}
function paintSentence(){const card=vocabState.queue[0];reading.sentences=[{text:card?.term||''}];const root=v('vocab-term');root.replaceChildren();let offset=0;for(const w of wordTokens(card?.term||'')){root.append(document.createTextNode(card.term.slice(offset,w.offset)));const span=document.createElement('span');span.className='practice-word';span.textContent=w.text;root.append(span);offset=w.offset+w.text.length;}root.append(document.createTextNode((card?.term||'').slice(offset)));}
function highlight(index){v('vocab-term').querySelectorAll('span').forEach((span,i)=>span.classList.toggle('spoken',i===index));}
function onAssessmentPhase(phase){const active=['opening','recording','evaluating'].includes(phase);v('vocab-start').disabled=active;for(const button of document.querySelectorAll('[data-grade]'))button.disabled=active;}
function halt(){reading.token++;clearTimeout(reading.timer);reading.timer=null;if(typeof disposeCapture==='function')disposeCapture();if(reading.recognizer){try{reading.recognizer.close();}catch{}reading.recognizer=null;}reading.recording=false;reading.opening=false;reading.assessing=false;stopVocabAudio();highlight(-1);}
function resetVocabAssessment(){halt();message('');v('read-scores').hidden=true;v('read-scores').replaceChildren();v('read-words').replaceChildren();v('phoneme-feedback').replaceChildren();}
function openWord(){if(!vocabAssessmentActive())v('vocab-audio').click();}
document.addEventListener('keydown',e=>{if(e.defaultPrevented||e.repeat||e.metaKey||e.ctrlKey||e.altKey||e.isComposing||e.target.closest('input,textarea,select,[contenteditable="true"]')||document.querySelector('dialog[open]')||!vocabState.queue.length)return;if(!['KeyR','Enter','Escape'].includes(e.code))return;e.preventDefault();if(e.code==='Escape'){halt();message('已取消本次评分。');}else if(e.code==='Enter')finishAssessment();else if(!reading.opening&&!reading.assessing)beginAssessment();});
window.addEventListener('pagehide',halt);
