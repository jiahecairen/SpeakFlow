let capture=null, endWordTimer=null;
function assessmentPhase(phase,count=0,total=1){
  reading.assessing=phase==='evaluating';
  const active=['opening','recording','evaluating'].includes(phase),progress=rui('assessment-progress');
  rui('assessment-activity').hidden=phase==='idle';
  progress.max=Math.max(1,total);
  if(phase==='opening'||phase==='evaluating')progress.removeAttribute('value');else progress.value=phase==='complete'?progress.max:count;
  rui('assessment-stage').textContent=({idle:'',opening:'正在打开麦克风和连接 Azure…',recording:`正在录音 · 已识别 ${Math.min(count,total)} / ${total} 个词`,evaluating:'录音已结束，Azure 正在生成评分…',complete:'评分已完成',error:'本次处理已结束'})[phase];
  if(rui('read-finish'))rui('read-finish').disabled=phase!=='recording';
  rui('read-cancel').hidden=!active;
  rui('read-example').disabled=active;
  rui('read-record').disabled=phase==='opening'||phase==='evaluating';
  rui('read-record').textContent=phase==='recording'?'结束并评分':'开始跟读评分';
  if(typeof onAssessmentPhase==='function')onAssessmentPhase(phase);
}
function disposeCapture(){
  clearTimeout(endWordTimer);endWordTimer=null;
  const c=capture;capture=null;
  if(c){if(c.processor){c.processor.onaudioprocess=null;try{c.processor.disconnect();c.source?.disconnect();c.gain?.disconnect();}catch{}}
    c.media?.getTracks().forEach(track=>track.stop());
    if(c.context&&c.context.state!=='closed')c.context.close().catch(()=>{});
    if(!c.closed){c.closed=true;try{c.push?.close();}catch{}}
  }
  reading.assessing=false;reading.opening=false;assessmentPhase('idle');
}
function normalizedWords(text){return wordTokens(text).map(w=>w.text.toLowerCase().replace(/[’']/g,''));}
function hasReachedSentenceEnd(reference,transcript){
  const expected=normalizedWords(reference),actual=normalizedWords(transcript);
  if(!expected.length||actual.length<Math.ceil(expected.length*.85))return false;
  const tail=Math.min(3,expected.length);
  return expected.slice(-tail).join(' ')===actual.slice(-tail).join(' ');
}
function pcm16(samples,sampleRate){
  const ratio=sampleRate/16000,length=Math.max(1,Math.floor(samples.length/ratio)),out=new Int16Array(length);
  for(let i=0;i<length;i++){const start=Math.floor(i*ratio),end=Math.min(samples.length,Math.max(start+1,Math.floor((i+1)*ratio)));let sum=0;for(let j=start;j<end;j++)sum+=samples[j];const value=Math.max(-1,Math.min(1,sum/(end-start)));out[i]=Math.round(value*(value<0?32768:32767));}
  return out.buffer;
}
function finishAssessment(){
  if(!reading.recording||reading.assessing||!capture)return;
  // Closing the audio stream sends end-of-input, without cancelling the recognizer.
  // The result callback must remain alive until Azure returns the assessment.
  const c=capture,token=reading.token;
  reading.recording=false;clearTimeout(reading.timer);clearTimeout(endWordTimer);endWordTimer=null;
  if(c.processor){c.processor.onaudioprocess=null;c.processor.disconnect();c.source.disconnect();c.gain.disconnect();}
  c.media.getTracks().forEach(track=>track.stop());
  if(c.context.state!=='closed')c.context.close().catch(()=>{});
  if(!c.closed){c.closed=true;c.push.close();}
  assessmentPhase('evaluating');message('已提交当前录音，正在评分。无需继续停顿或保持麦克风开启。');
  reading.timer=setTimeout(()=>{if(token!==reading.token)return;halt();assessmentPhase('error');message('Azure 评分响应超时。录音已经结束，请检查网络后重试。');},20000);
}
function displayAssessment(result,reference){
  const S=SpeechSDK;
  if(result.reason===S.ResultReason.Canceled)throw Error(S.CancellationDetails.fromResult(result).errorDetails||'录音连接中断');
  const raw=result.properties.getProperty(S.PropertyId.SpeechServiceResponse_JsonResult);
  const best=raw?JSON.parse(raw).NBest?.[0]:null,pa=best?.PronunciationAssessment;
  if(!pa)throw Error('已结束录音，但 Azure 未返回最终评分。'+(result.text?'识别结果：'+result.text:'请重试；这不代表麦克风没有声音。'));
  const scores=rui('read-scores');scores.replaceChildren();
  for(const [label,key]of [['总体','PronScore'],['准确度','AccuracyScore'],['流利度','FluencyScore'],['完整度','CompletenessScore']]){const div=document.createElement('div'),span=document.createElement('span'),strong=document.createElement('strong');span.textContent=label;strong.textContent=Number.isFinite(pa[key])?Math.round(pa[key])+'/100':'—';div.append(span,strong);scores.append(div);}scores.hidden=false;
  const spans=rui('read-reference').querySelectorAll('span'),words=wordTokens(reference);let cursor=0;
  for(const w of best.Words||[]){const a=w.PronunciationAssessment||{},weak=a.AccuracyScore<75||a.ErrorType&&a.ErrorType!=='None',chip=document.createElement('button');chip.className='feedback-word'+(weak?' weak':'');chip.textContent=`${w.Word} · ${Number.isFinite(a.AccuracyScore)?Math.round(a.AccuracyScore):'—'} ${({Omission:'漏读',Insertion:'多读',Mispronunciation:'需要练习'})[a.ErrorType]||''}`;chip.onclick=()=>openWord(w.Word);rui('read-words').append(chip);if(a.ErrorType==='Insertion')continue;const i=words.findIndex((v,j)=>j>=cursor&&v.text.toLowerCase()===w.Word.toLowerCase());if(i>=0){cursor=i+1;spans[i].classList.toggle('needs-practice',!!weak);}}
  renderPhonemeFeedback(best.Words||[]);highlight(-1);message('识别结果：'+(result.text||best.Display||'')+'。粉色词需要练习；评分仅作参考。');
}
async function beginAssessment(){
  if(reading.recording){finishAssessment();return;}
  if(reading.assessing||reading.opening)return;
  halt();paintSentence();rui('read-words').replaceChildren();rui('phoneme-feedback').replaceChildren();rui('read-scores').hidden=true;
  const token=reading.token;reading.opening=true;
  try{
    const s=settings(),S=SpeechSDK,reference=reading.sentences[reading.index].text,total=normalizedWords(reference).length;
    if(!navigator.mediaDevices?.getUserMedia)throw Error('浏览器不支持麦克风录音，请使用 HTTPS 网页或 localhost。');
    assessmentPhase('opening');message('请允许麦克风权限。');
    const AudioContextClass=window.AudioContext||window.webkitAudioContext;
    const context=new AudioContextClass();capture={context,closed:false};
    await context.resume();
    if(token!==reading.token)return;
    const media=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}});
    if(token!==reading.token){media.getTracks().forEach(t=>t.stop());return;}
    capture.media=media;
    const format=S.AudioStreamFormat.getWaveFormatPCM(16000,16,1),push=S.AudioInputStream.createPushStream(format);capture.push=push;
    const config=S.SpeechConfig.fromSubscription(s.key,s.region);config.speechRecognitionLanguage='en-US';config.setProperty(S.PropertyId.Speech_SegmentationSilenceTimeoutMs,'1200');config.setProperty(S.PropertyId.SpeechServiceConnection_EndSilenceTimeoutMs,'1200');
    const r=new S.SpeechRecognizer(config,S.AudioConfig.fromStreamInput(push));reading.recognizer=r;
    S.PronunciationAssessmentConfig.fromJSON(JSON.stringify({referenceText:reference,gradingSystem:'HundredMark',granularity:'Phoneme',enableMiscue:true,phonemeAlphabet:'IPA'})).applyTo(r);
    r.recognizing=(_,e)=>{if(token!==reading.token||reading.assessing)return;const text=e.result.text||'',count=normalizedWords(text).length;highlight(Math.min(count-1,total-1));assessmentPhase('recording',count,total);message('识别中：'+text);clearTimeout(endWordTimer);if(hasReachedSentenceEnd(reference,text))endWordTimer=setTimeout(()=>{if(token===reading.token)finishAssessment();},200);};
    reading.recording=true;reading.opening=false;assessmentPhase('recording',0,total);message('请朗读当前句子。读完按 Enter 或“结束并评分”；识别到句末也会自动提交。');
    r.recognizeOnceAsync(result=>{if(token!==reading.token)return;try{displayAssessment(result,reference);halt();assessmentPhase('complete',total,total);}catch(error){halt();assessmentPhase('error');message(error.message);}},error=>{if(token===reading.token){halt();assessmentPhase('error');message(String(error));}});
    if(token!==reading.token)return;
    const source=context.createMediaStreamSource(media),processor=context.createScriptProcessor(4096,1,1),gain=context.createGain();gain.gain.value=0;
    Object.assign(capture,{source,processor,gain});processor.onaudioprocess=e=>{if(token!==reading.token||!reading.recording||capture?.closed)return;push.write(pcm16(e.inputBuffer.getChannelData(0),context.sampleRate));};
    source.connect(processor);processor.connect(gain);gain.connect(context.destination);
    reading.timer=setTimeout(()=>{if(token===reading.token)finishAssessment();},28000);
  }catch(error){if(token===reading.token){halt();assessmentPhase('error');message(error.name==='NotAllowedError'?'麦克风权限未获允许，请在浏览器中开启后重试。':error.message);}}
  finally{if(token===reading.token)reading.opening=false;}
}
rui('read-record').onclick=beginAssessment;
if(rui('read-finish'))rui('read-finish').onclick=finishAssessment;
rui('read-cancel').onclick=()=>{halt();message('已取消本次录音或评分。');};
