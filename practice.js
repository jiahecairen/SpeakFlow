let sentenceIndex=0, practiceParagraph=-1, assessmentTimeout=null;
const ui=id=>document.getElementById(id);
function sentenceRanges(text) {
  if (typeof Intl.Segmenter==='function') return [...new Intl.Segmenter('en',{granularity:'sentence'}).segment(text)].filter(s=>s.segment.trim()).map(s=>({text:s.segment.trim(),offset:s.index+s.segment.length-s.segment.trimStart().length}));
  return [...text.matchAll(/[^.!?]+[.!?]*/g)].filter(m=>m[0].trim()).map(m=>({text:m[0].trim(),offset:m.index+m[0].length-m[0].trimStart().length}));
}
function updatePractice() {
  if (!state.paragraphs[state.current])return;
  if(practiceParagraph!==state.current){sentenceIndex=0;practiceParagraph=state.current;ui('word-feedback').replaceChildren();}
  const sentences=sentenceRanges(state.paragraphs[state.current]);
  sentenceIndex=Math.max(0,Math.min(sentenceIndex,sentences.length-1));
  ui('practice-sentence').replaceChildren(...sentences.map((s,i)=>new Option(`${i+1}. ${s.text}`,String(i))));
  ui('practice-sentence').value=sentenceIndex;ui('practice-reference').textContent=sentences[sentenceIndex]?.text||'';
}
function navigateSentence(direction, autoplay=true) {
  stopAssessment();
  const sentences=sentenceRanges(state.paragraphs[state.current]);
  const activeWord=wordsOf(state.paragraphs[state.current])[state.activeWord];
  if(autoplay && activeWord && state.playing){const i=sentences.findLastIndex(s=>s.offset<=activeWord.offset);if(i>=0)sentenceIndex=i;}
  if(!autoplay){closeSpeech();clearHighlight();clearAssessment();ui('word-feedback').replaceChildren();}
  const target=sentenceIndex+direction;
  if(target<0){if(state.current===0)return;jumpTo(state.current-1,false);sentenceIndex=sentenceRanges(state.paragraphs[state.current]).length-1;}
  else if(target>=sentences.length){if(state.current===state.paragraphs.length-1)return;jumpTo(state.current+1,false);sentenceIndex=0;}
  else sentenceIndex=target;
  updatePractice();if(autoplay)listenSentence();
}
function listenSentence() {
  const sentence=sentenceRanges(state.paragraphs[state.current])[sentenceIndex];if(!sentence)return;
  const index=wordsOf(state.paragraphs[state.current]).findIndex(w=>w.offset>=sentence.offset);
  if(index>=0){playFromWord(state.current,index);const end=sentenceRanges(state.paragraphs[state.current])[sentenceIndex+1]?.offset;state.practiceEndWord=end===undefined?null:wordsOf(state.paragraphs[state.current]).findIndex(w=>w.offset>=end);}
}
ui('practice-sentence').onchange=e=>{stopAssessment();closeSpeech();clearHighlight();sentenceIndex=Number(e.target.value);updatePractice();clearAssessment();ui('word-feedback').replaceChildren();};
ui('listen-sentence').onclick=listenSentence;
ui('previous-sentence').onclick=()=>navigateSentence(-1,false);ui('next-sentence').onclick=()=>navigateSentence(1,false);
ui('open-settings').onclick=()=>ui('settings-dialog').showModal();ui('open-library').onclick=()=>ui('library-dialog').showModal();
for(const button of document.querySelectorAll('[data-close]'))button.onclick=()=>ui(button.dataset.close).close();
for(const dialog of document.querySelectorAll('dialog'))dialog.addEventListener('click',event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();}});
document.addEventListener('keydown',event=>{
  if(event.defaultPrevented||event.repeat||event.ctrlKey||event.metaKey||event.altKey||state.recording||document.querySelector('dialog[open]'))return;
  if(event.target.closest('input,textarea,select,[contenteditable="true"]'))return;
  if(!['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.code))return;
  event.preventDefault();
  if(event.code==='Space'){el.play.click();return;}
  if(event.code==='ArrowUp')jumpTo(state.current-1,true);
  if(event.code==='ArrowDown')jumpTo(state.current+1,true);
  if(event.code==='ArrowLeft')navigateSentence(-1);
  if(event.code==='ArrowRight')navigateSentence(1);
});
const baseStopAssessment=stopAssessment;
stopAssessment=function(){clearTimeout(assessmentTimeout);assessmentTimeout=null;baseStopAssessment();};
startAssessment=function(){
  if(!el.key.value.trim()||!el.region.value.trim()){setStatus('Add your Azure key and region','error');return;}
  if(!window.SpeechSDK){setAssessmentMessage('Azure SDK 加载失败，请检查网络。');return;}
  stopAssessment();closeSpeech();clearHighlight();clearAssessment();ui('word-feedback').replaceChildren();
  const reference=sentenceRanges(state.paragraphs[state.current])[sentenceIndex]?.text;if(!reference)return;
  const generation=assessmentGeneration;
  try{
    const S=SpeechSDK, config=S.SpeechConfig.fromSubscription(el.key.value.trim(),el.region.value.trim());config.speechRecognitionLanguage='en-US';
    config.setProperty(S.PropertyId.SpeechServiceConnection_InitialSilenceTimeoutMs,'10000');
    const recognizer=new S.SpeechRecognizer(config,S.AudioConfig.fromDefaultMicrophoneInput());state.recognizer=recognizer;
    const assessment=new S.PronunciationAssessmentConfig(reference,S.PronunciationAssessmentGradingSystem.HundredMark,S.PronunciationAssessmentGranularity.Phoneme,true);assessment.applyTo(recognizer);
    state.recording=true;el.record.textContent='取消录音';el.record.classList.add('recording');
    setAssessmentMessage('正在打开麦克风…请允许权限后朗读上面的句子，读完停顿即可自动评分。');
    recognizer.sessionStarted=()=>{if(generation===assessmentGeneration)setAssessmentMessage('录音中：朗读上面的句子，读完停顿。最长 30 秒。');};
    assessmentTimeout=setTimeout(()=>{if(generation!==assessmentGeneration)return;stopAssessment();setAssessmentMessage('录音超时，请选择短一些的句子重试。');},30000);
    recognizer.recognizeOnceAsync(result=>{
      if(generation!==assessmentGeneration)return;
      try{
        if(result.reason===S.ResultReason.Canceled){const c=S.CancellationDetails.fromResult(result);throw Error(c.errorDetails||'录音已取消，请检查麦克风和 Azure 配置。');}
        if(result.reason!==S.ResultReason.RecognizedSpeech)throw Error('没有识别到声音，请检查麦克风后重试。');
        const best=JSON.parse(result.properties.getProperty(S.PropertyId.SpeechServiceResponse_JsonResult)).NBest?.[0];
        const pa=best?.PronunciationAssessment;if(!pa)throw Error('Azure 未返回评分，请重试。');
        for(const [id,key]of Object.entries({overall:'PronScore',accuracy:'AccuracyScore',fluency:'FluencyScore',completeness:'CompletenessScore',prosody:'ProsodyScore'}))ui('score-'+id).textContent=Number.isFinite(pa[key])?Math.round(pa[key])+'/100':'—';
        el.scoreCard.hidden=false;
        const labels={None:'',Omission:'漏读',Insertion:'多读',Mispronunciation:'需要练习'};
        for(const word of best.Words||[]){
          const a=word.PronunciationAssessment||{}, chip=document.createElement('span');chip.className='feedback-word';
          if(a.AccuracyScore<75||a.ErrorType&&a.ErrorType!=='None')chip.classList.add('weak');
          chip.textContent=`${word.Word} · ${Number.isFinite(a.AccuracyScore)?Math.round(a.AccuracyScore):'—'} ${labels[a.ErrorType]??a.ErrorType??''}`;
          chip.title=(word.Phonemes||[]).map(p=>`${p.Phoneme}: ${Math.round(p.PronunciationAssessment?.AccuracyScore??0)}`).join(' / ');ui('word-feedback').append(chip);
        }
        setAssessmentMessage(`识别结果：${result.text}。分数用于练习参考；低分或漏读词以粉色标出。当前按美式英语评估，未启用韵律付费附加项。`);
      }catch(error){setAssessmentMessage(error.message);}finally{stopAssessment();}
    },error=>{if(generation===assessmentGeneration){stopAssessment();setAssessmentMessage('录音失败：'+error);}});
  }catch(error){stopAssessment();setAssessmentMessage('无法开始录音：'+error.message);}
};
