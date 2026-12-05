// Cache complete paragraphs, including Azure word timings, for accurate native audio seeking.
const speechCache = new Map();
const pendingSpeech = new Map();
let pendingWord = 0;
let pendingParagraphKey = null;
function paragraphAudioKey(index) {
  return JSON.stringify([state.paragraphs[index], el.voice.value, el.rate.value, el.region.value.trim()]);
}
function alignBoundaries(text, events) {
  const words = wordsOf(text), boundaries = []; let cursor = 0;
  for (const event of events) {
    // Azure can split contractions or hyphenated words; align offsets by word text,
    // never assume that SSML offsets refer to the unmarked paragraph.
    const needle = event.text.toLowerCase();
    const index = words.findIndex((w,i) => i >= cursor && (w.text.toLowerCase() === needle || w.text.toLowerCase().startsWith(needle)));
    if(index < 0) continue;
    boundaries.push({index,time:event.audioOffset/10000000});cursor=index+1;
  }
  return boundaries;
}
function getParagraphAudio(index, key) {
  if(speechCache.has(key)) return Promise.resolve(speechCache.get(key));
  if(pendingSpeech.has(key)) return pendingSpeech.get(key);
  const text=state.paragraphs[index], markup=ssml(text), voice=el.voice.value;
  const connection={key:el.key.value.trim(),region:el.region.value.trim().toLowerCase()};
  const promise=new Promise((resolve,reject)=>{
    let synth;
    try {
      const config=SpeechSDK.SpeechConfig.fromSubscription(el.key.value.trim(),el.region.value.trim());
      config.speechSynthesisVoiceName=voice;
      config.speechSynthesisOutputFormat=SpeechSDK.SpeechSynthesisOutputFormat.Audio24Khz48KBitRateMonoMp3;
      synth=new SpeechSDK.SpeechSynthesizer(config,null);
      const events=[];
      synth.wordBoundary=(_,event)=>{if(event.text)events.push({text:event.text,audioOffset:event.audioOffset});};
      synth.speakSsmlAsync(markup,result=>{
        synth.close();
        if(result.reason!==SpeechSDK.ResultReason.SynthesizingAudioCompleted){reject(Error(result.errorDetails||'Azure could not generate audio.'));return;}
        const entry={blob:new Blob([result.audioData],{type:'audio/mpeg'}),boundaries:alignBoundaries(text,events)};
        speechCache.set(key,entry);
        // Bound memory use for large libraries. No credentials or audio go to GitHub.
        while(speechCache.size>12)speechCache.delete(speechCache.keys().next().value);
        resolve(entry);
      },error=>{synth.close();reject(Error(String(error)));});
    }catch(error){try{synth?.close();}catch{}reject(error);}
  }).catch(async error=>{
    if(!/1006|unable to contact|websocket|connection/i.test(error.message))throw error;
    setStatus('实时连接中断，正在尝试 HTTPS 备用朗读…');
    const blob=await restSpeech(markup,connection);
    const entry={blob,boundaries:[],mode:'rest'};speechCache.set(key,entry);return entry;
  }).finally(()=>pendingSpeech.delete(key));
  pendingSpeech.set(key,promise);return promise;
}
function playFromWord(paragraph,word) {
  if(typeof checkSleepTimer==='function'&&checkSleepTimer())return;
  const key=paragraphAudioKey(paragraph);
  if(state.current===paragraph && state.audio && state.playbackKey===key && state.audioMode!=='rest'){seekWord(word);return;}
  if(pendingParagraphKey===key){pendingWord=word;highlightAt(wordsOf(state.paragraphs[paragraph])[word].offset);return;}
  stopAssessment();closeSpeech();clearHighlight();clearAssessment();
  state.current=paragraph;updateReader();startCurrent(word);
}
function seekWord(index) {
  const boundaries=state.audioBoundaries||[];
  const boundary=boundaries.find(b=>b.index===index);
  if(index>0&&!boundary){setStatus('No timing for this word. Please choose another word.','error');return;}
  const audio=state.audio;if(!audio)return;
  const seek=()=>{
    if(state.audio!==audio)return;
    audio.currentTime=boundary?.time||0;
    highlightAt(wordsOf(state.paragraphs[state.current])[index].offset);
    state.paused=false;state.playing=true;
    audio.play().then(()=>{if(state.audio===audio){el.play.textContent='Pause';setStatus('Playing','connected');}}).catch(()=>{if(state.audio===audio){state.paused=true;el.play.textContent='Resume';setStatus('Press Resume to allow audio playback.');}});
  };
  if(audio.readyState>=1)seek();else audio.addEventListener('loadedmetadata',seek,{once:true});
}
async function startCurrent(word=0) {
  if(typeof checkSleepTimer==='function'&&checkSleepTimer())return;
  if(!el.key.value.trim()||!el.region.value.trim()){setStatus('Add your Azure key and region','error');return;}
  if(!window.SpeechSDK){setStatus('Azure Speech library did not load','error');return;}
  stopAssessment();closeSpeech();clearHighlight();
  const generation=playbackGeneration, paragraph=state.current, key=paragraphAudioKey(paragraph);
  pendingWord=word;pendingParagraphKey=key;state.loadingAudio=true;
  el.play.textContent='Cancel';setStatus('Generating paragraph audio…');
  try{
    let entry=await getParagraphAudio(paragraph,key);
    if(typeof checkSleepTimer==='function'&&checkSleepTimer())return;
    if(generation!==playbackGeneration)return;
    const target=pendingWord;pendingParagraphKey=null;state.loadingAudio=false;
    state.audioMode=entry.mode;
    if(entry.mode==='rest'&&target>0){
      state.loadingAudio=true;el.play.textContent='Cancel';
      const suffix=state.paragraphs[paragraph].slice(wordsOf(state.paragraphs[paragraph])[target].offset);
      entry={...entry,blob:await restSpeech(ssml(suffix),{key:el.key.value.trim(),region:el.region.value.trim().toLowerCase()})};
      if(typeof checkSleepTimer==='function'&&checkSleepTimer())return;
      if(generation!==playbackGeneration)return;
      state.loadingAudio=false;
    }
    const audio=new Audio();state.audio=audio;state.audioUrl=URL.createObjectURL(entry.blob);
    state.playbackKey=key;state.audioBoundaries=entry.boundaries;audio.src=state.audioUrl;
    // Keep existing pause/resume controls compatible with native audio playback.
    state.destination={pause:()=>audio.pause(),resume:()=>{audio.play().catch(()=>{state.paused=true;el.play.textContent='Resume';});},close:()=>{},get currentTime(){return audio.currentTime;}};
    audio.ontimeupdate=()=>{
      if(generation!==playbackGeneration)return;
      const end=entry.boundaries.find(b=>b.index===state.practiceEndWord);
      if(end&&audio.currentTime>=end.time){audio.pause();state.paused=true;state.practiceEndWord=null;el.play.textContent='Resume';setStatus('Sentence finished','connected');return;}
      let active;for(const b of entry.boundaries){if(b.time>audio.currentTime)break;active=b;}
      if(active)highlightAt(wordsOf(state.paragraphs[paragraph])[active.index].offset);
      el.time.textContent=`${audio.currentTime.toFixed(1)}s / ${Number.isFinite(audio.duration)?audio.duration.toFixed(1):'…'}s`;
    };
    audio.onerror=()=>{if(generation===playbackGeneration){closeSpeech();setStatus('Audio playback failed. Please try again.','error');}};
    audio.onended=()=>{if(generation!==playbackGeneration)return;if(typeof checkSleepTimer==='function'&&checkSleepTimer())return;closeSpeech();if(state.current+1<state.paragraphs.length){state.current++;updateReader();startCurrent();}else if(typeof onListeningArticleEnded==='function')onListeningArticleEnded();else setStatus('Finished','connected');};
    if(entry.mode==='rest'){
      setStatus('HTTPS 备用朗读：逐词时间同步暂不可用；点击单词仍可从该词重新生成播放。');
      highlightAt(wordsOf(state.paragraphs[paragraph])[target]?.offset||0);
      state.playing=true;
      audio.play().then(()=>{if(state.audio===audio)el.play.textContent='Pause';}).catch(()=>{if(state.audio===audio){state.paused=true;el.play.textContent='Resume';setStatus('请点击 Resume 开始播放。');}});
    }else seekWord(target);
  }catch(error){if(generation===playbackGeneration){closeSpeech();setStatus(error.message,'error');}}
}
const originalCloseSpeech=closeSpeech;
closeSpeech=function(){pendingParagraphKey=null;state.loadingAudio=false;state.practiceEndWord=null;originalCloseSpeech();};
// The existing listener invokes togglePlay; handle cancellation during synthesis too.
const originalTogglePlay=togglePlay;
el.play.removeEventListener('click',togglePlay);
el.play.addEventListener('click',()=>{if(state.loadingAudio){closeSpeech();setStatus('Cancelled');}else originalTogglePlay();});

async function restSpeech(markup,connection){
  if(!/^[a-z0-9]+$/.test(connection.region))throw Error('Region 格式不正确，请填写 italynorth 这样的地区代码。');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
  try{
    const response=await fetch(`https://${connection.region}.tts.speech.microsoft.com/cognitiveservices/v1`,{method:'POST',signal:controller.signal,headers:{'Ocp-Apim-Subscription-Key':connection.key,'Content-Type':'application/ssml+xml','X-Microsoft-OutputFormat':'audio-24khz-48kbitrate-mono-mp3'},body:markup});
    if(!response.ok)throw Error(azureHttpError(response.status));
    return await response.blob();
  }catch(error){if(error.name==='AbortError')throw Error('Azure HTTPS 请求超时，请检查网络或代理后重试。');if(error instanceof TypeError)throw Error('浏览器无法访问 Azure HTTPS 服务，请检查网络、代理或内容拦截扩展。');throw error;}finally{clearTimeout(timer);}
}
function azureHttpError(status){return ({401:'Azure 认证失败（401）：请核对密钥是否属于当前 region 的 Speech 资源。',403:'Azure 拒绝访问（403）：请检查资源状态、网络访问限制和订阅。',429:'Azure 请求过多或额度不足（429）：请稍后重试，并查看资源用量。',400:'Azure 无法处理请求（400）：请检查所选语音和文本。'})[status]||`Azure 服务返回 HTTP ${status}，请稍后重试。`;}
document.getElementById('test-connection').onclick=async()=>{
  const button=document.getElementById('test-connection');button.disabled=true;
  const region=el.region.value.trim().toLowerCase(),key=el.key.value.trim();
  try{
    if(!key||!/^[a-z0-9]+$/.test(region))throw Error('请先填写正确的 key 和 region。');
    setStatus('正在检测 Azure HTTPS 认证…');
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
    let response;try{response=await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/voices/list`,{signal:controller.signal,headers:{'Ocp-Apim-Subscription-Key':key}});}finally{clearTimeout(timer);}
    if(!response.ok)throw Error(azureHttpError(response.status));
    setStatus('Azure HTTPS 认证成功。若实时连接失败，将自动使用备用朗读。','connected');
  }catch(error){setStatus(error.name==='AbortError'?'连接检测超时，请检查网络。':error.message,'error');}finally{button.disabled=false;}
};
