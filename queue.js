const queueUI=id=>document.getElementById(id);
function readQueueSetting(key,fallback){try{return JSON.parse(localStorage.getItem('speakflow.'+key))??fallback;}catch{return fallback;}}
function writeQueueSetting(key,value){try{localStorage.setItem('speakflow.'+key,JSON.stringify(value));}catch{}}
let playFolder=readQueueSetting('play-folder',''),playMode=readQueueSetting('play-mode','single'),queueOrder=readQueueSetting('queue-order',[]),sleepDeadline=readQueueSetting('sleep-deadline',null);
if(!Array.isArray(queueOrder))queueOrder=[];
if(!['single','repeat-one','list','repeat-list'].includes(playMode))playMode='single';
if(typeof playFolder!=='string')playFolder='';
if(!Number.isFinite(sleepDeadline))sleepDeadline=null;
function folderName(doc){return (doc.category||'未分类').split('/').map(s=>s.trim()).filter(Boolean).join('/');}
function orderedQueue(){
  const rank=new Map(queueOrder.map((id,i)=>[id,i]));
  return documents.filter(doc=>!playFolder||folderName(doc)===playFolder||folderName(doc).startsWith(playFolder+'/')).map((doc,i)=>({doc,rank:rank.has(doc.id)?rank.get(doc.id):queueOrder.length+i})).sort((a,b)=>a.rank-b.rank).map(v=>v.doc);
}
function refreshListeningQueue(){
  const folder=queueUI('play-folder'),paths=new Set();
  for(const doc of documents){const parts=folderName(doc).split('/');for(let i=1;i<=parts.length;i++)paths.add(parts.slice(0,i).join('/'));}
  if(playFolder&&!paths.has(playFolder))playFolder='';
  folder.replaceChildren(new Option('全部文章',''),...[...paths].sort().map(p=>new Option(p,p)));folder.value=playFolder;
  queueUI('play-mode').value=playMode;
  const list=orderedQueue(),position=list.findIndex(d=>d.id===selectedDocument?.id);
  queueUI('queue-status').textContent=`当前：${selectedDocument?.name||'尚未选择文章'} · ${playFolder||'全部文章'} · ${list.length} 篇${position>=0?' · 第 '+(position+1)+' 篇':' · 当前文章不在此目录中'}`;
  const parent=queueUI('queue-items');parent.replaceChildren();
  list.forEach((doc,index)=>{const li=document.createElement('li'),play=document.createElement('button');play.textContent=(doc.id===selectedDocument?.id?'正在选择 · ':'')+doc.name;play.className='queue-title';play.onclick=()=>{queueUI('queue-dialog').close();playQueueArticle(doc.id);};li.append(play);
    for(const [label,step]of [['上移',-1],['下移',1]]){const button=document.createElement('button');button.textContent=label;button.setAttribute('aria-label',`${doc.name} ${label}`);button.disabled=index+step<0||index+step>=list.length;button.onclick=()=>moveQueueItem(doc.id,step);li.append(button);}parent.append(li);
  });
  if(!list.length){const li=document.createElement('li');li.textContent='此目录还没有文章。';parent.append(li);}
}
function moveQueueItem(id,direction){
  const all=documents.slice().sort((a,b)=>{const ai=queueOrder.indexOf(a.id),bi=queueOrder.indexOf(b.id);return(ai<0?queueOrder.length+documents.indexOf(a):ai)-(bi<0?queueOrder.length+documents.indexOf(b):bi);});
  const filtered=orderedQueue(),index=filtered.findIndex(d=>d.id===id),other=filtered[index+direction];if(!other)return;
  const a=all.findIndex(d=>d.id===id),b=all.findIndex(d=>d.id===other.id);[all[a],all[b]]=[all[b],all[a]];queueOrder=all.map(d=>d.id);writeQueueSetting('queue-order',queueOrder);refreshListeningQueue();
}
function playQueueArticle(id){
  if(checkSleepTimer())return;
  selectDocument(id);state.current=0;updateReader();clearHighlight();startCurrent();refreshListeningQueue();
}
function onListeningArticleEnded(){
  if(checkSleepTimer())return;
  if(playMode==='repeat-one'&&selectedDocument){playQueueArticle(selectedDocument.id);return;}
  if(playMode==='list'||playMode==='repeat-list'){
    const list=orderedQueue(),index=list.findIndex(d=>d.id===selectedDocument?.id);
    if(index>=0&&index+1<list.length){playQueueArticle(list[index+1].id);return;}
    if(playMode==='repeat-list'&&list.length){playQueueArticle(list[0].id);return;}
  }
  setStatus('播放结束','connected');refreshListeningQueue();
}
function remainingLabel(ms){const seconds=Math.max(0,Math.ceil(ms/1000));return `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;}
function checkSleepTimer(){
  if(!sleepDeadline)return false;
  if(Date.now()<sleepDeadline){const text='剩余 '+remainingLabel(sleepDeadline-Date.now());queueUI('open-timer').textContent='◷ '+text;queueUI('timer-status').textContent=text;return false;}
  sleepDeadline=null;writeQueueSetting('sleep-deadline',null);closeSpeech();clearHighlight();queueUI('open-timer').textContent='◷ 定时已停止';queueUI('timer-status').textContent='倒计时结束，已停止播放。';setStatus('倒计时结束，已停止播放。','connected');return true;
}
function startSleepTimer(minutes){const value=Number(minutes);if(!Number.isFinite(value)||value<1||value>720){queueUI('timer-status').textContent='请输入 1–720 分钟。';return;}sleepDeadline=Date.now()+value*60000;writeQueueSetting('sleep-deadline',sleepDeadline);checkSleepTimer();queueUI('timer-dialog').close();}
queueUI('open-timer').onclick=()=>queueUI('timer-dialog').showModal();queueUI('open-queue').onclick=()=>{refreshListeningQueue();queueUI('queue-dialog').showModal();};
for(const button of document.querySelectorAll('[data-minutes]'))button.onclick=()=>startSleepTimer(button.dataset.minutes);
for(const button of document.querySelectorAll('#timer-dialog [data-close],#queue-dialog [data-close]'))button.onclick=()=>queueUI(button.dataset.close).close();
queueUI('start-timer').onclick=()=>startSleepTimer(queueUI('timer-minutes').value);
queueUI('cancel-timer').onclick=()=>{sleepDeadline=null;writeQueueSetting('sleep-deadline',null);queueUI('open-timer').textContent='◷ 定时停止';queueUI('timer-status').textContent='已取消定时，播放不受影响。';};
queueUI('play-mode').onchange=e=>{playMode=e.target.value;writeQueueSetting('play-mode',playMode);refreshListeningQueue();};
queueUI('play-folder').onchange=e=>{playFolder=e.target.value;writeQueueSetting('play-folder',playFolder);refreshListeningQueue();};
queueUI('play-folder-start').onclick=()=>{const list=orderedQueue();if(list.length){queueUI('queue-dialog').close();playQueueArticle(list[0].id);}};
// Recheck wall-clock time after tab suspension; never count timer callbacks as elapsed time.
setInterval(checkSleepTimer,500);document.addEventListener('visibilitychange',checkSleepTimer);window.addEventListener('pageshow',checkSleepTimer);
checkSleepTimer();refreshListeningQueue();
