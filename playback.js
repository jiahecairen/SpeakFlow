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
  }).finally(()=>pendingSpeech.delete(key));
  pendingSpeech.set(key,promise);return promise;
}
function playFromWord(paragraph,word) {
  const key=paragraphAudioKey(paragraph);
  if(state.current===paragraph && state.audio && state.playbackKey===key){seekWord(word);return;}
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
  if(!el.key.value.trim()||!el.region.value.trim()){setStatus('Add your Azure key and region','error');return;}
  if(!window.SpeechSDK){setStatus('Azure Speech library did not load','error');return;}
  stopAssessment();closeSpeech();clearHighlight();
  const generation=playbackGeneration, paragraph=state.current, key=paragraphAudioKey(paragraph);
  pendingWord=word;pendingParagraphKey=key;state.loadingAudio=true;
  el.play.textContent='Cancel';setStatus('Generating paragraph audio…');
  try{
    const entry=await getParagraphAudio(paragraph,key);
    if(generation!==playbackGeneration)return;
    const target=pendingWord;pendingParagraphKey=null;state.loadingAudio=false;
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
    audio.onended=()=>{if(generation!==playbackGeneration)return;closeSpeech();if(state.current+1<state.paragraphs.length){state.current++;updateReader();startCurrent();}else setStatus('Finished','connected');};
    seekWord(target);
  }catch(error){if(generation===playbackGeneration){closeSpeech();setStatus(error.message,'error');}}
}
const originalCloseSpeech=closeSpeech;
closeSpeech=function(){pendingParagraphKey=null;state.loadingAudio=false;state.practiceEndWord=null;originalCloseSpeech();};
// The existing listener invokes togglePlay; handle cancellation during synthesis too.
const originalTogglePlay=togglePlay;
el.play.removeEventListener('click',togglePlay);
el.play.addEventListener('click',()=>{if(state.loadingAudio){closeSpeech();setStatus('Cancelled');}else originalTogglePlay();});
