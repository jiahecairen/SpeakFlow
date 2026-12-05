/* global SpeechSDK */
const DEFAULT_TEXT_URL = "lecture.txt";
let playbackGeneration = 0, assessmentGeneration = 0;
let boundaryTimer = null;
const state = { paragraphs: [], current: 0, synthesizer: null, destination: null, recognizer: null, playing: false, paused: false, recording: false, activeWord: null };

const el = {
  key: document.querySelector("#speech-key"), region: document.querySelector("#speech-region"), voice: document.querySelector("#voice"),
  rate: document.querySelector("#rate"), rateLabel: document.querySelector("#rate-label"), status: document.querySelector("#connection-status"),
  reader: document.querySelector("#reader"), play: document.querySelector("#play"), previous: document.querySelector("#previous"), next: document.querySelector("#next"),
  restart: document.querySelector("#restart"), seek: document.querySelector("#paragraph-seek"), progress: document.querySelector("#progress-label"),
  time: document.querySelector("#time-label"), picker: document.querySelector("#file-picker"), record: document.querySelector("#record-score"),
  scoreCard: document.querySelector("#score-card"), assessmentMessage: document.querySelector("#assessment-message"),
  overall: document.querySelector("#score-overall"), accuracy: document.querySelector("#score-accuracy"), fluency: document.querySelector("#score-fluency"),
  completeness: document.querySelector("#score-completeness"), prosody: document.querySelector("#score-prosody")
};

function setStatus(message, type = "") {
  el.status.textContent = message; el.status.className = `status ${type}`;
  const visible = document.getElementById('playback-message');
  if (visible) { visible.textContent = message; visible.className = `hint ${type}`; }
  if (message === 'Add your Azure key and region') {
    document.querySelector('details.settings').open = true;
    const dialog = document.getElementById('settings-dialog');
    if (dialog && !dialog.open) dialog.showModal();
    if (visible) visible.textContent = '请在此网页的设置中填写并保存 Azure key 和 region。本地版的设置不会自动同步到网页版。';
    el.key.focus();
  }
}
function splitParagraphs(text) { return text.replace(/\r/g, "").split(/\n\s*\n/).map(p => p.trim()).filter(Boolean); }
function wordsOf(text) { return [...text.matchAll(/[A-Za-z]+(?:['’][A-Za-z]+)?|\d+(?:\.\d+)?/g)].map(match => ({ text: match[0], offset: match.index, length: match[0].length })); }

function render() {
  el.reader.replaceChildren();
  state.paragraphs.forEach((paragraph, paragraphIndex) => {
    const p = document.createElement("p");
    p.dataset.paragraph = paragraphIndex;
    const words = wordsOf(paragraph);
    let cursor = 0;
    words.forEach((word, wordIndex) => {
      p.append(document.createTextNode(paragraph.slice(cursor, word.offset)));
      const span = document.createElement("span");
      span.className = "word"; span.dataset.word = wordIndex; span.textContent = word.text;
      span.tabIndex = 0; span.setAttribute('role', 'button');
      span.setAttribute('aria-label', `Play from ${word.text}`);
      span.addEventListener('click', event => { event.stopPropagation(); playFromWord(paragraphIndex, wordIndex); });
      span.addEventListener('keydown', event => { if (event.key === 'Enter') {event.preventDefault(); event.stopPropagation(); playFromWord(paragraphIndex, wordIndex);} });
      p.append(span); cursor = word.offset + word.length;
    });
    p.append(document.createTextNode(paragraph.slice(cursor)));
    p.addEventListener("click", () => jumpTo(paragraphIndex, true));
    el.reader.append(p);
  });
  el.seek.max = Math.max(0, state.paragraphs.length - 1);
  updateReader();
}

function updateReader() {
  if (typeof updatePractice === 'function') updatePractice();
  if (typeof saveLibraryProgress === 'function') saveLibraryProgress(state.current);
  try { localStorage.setItem('speakflow.position', JSON.stringify({text: state.paragraphs[0], index: state.current})); } catch {}
  [...el.reader.children].forEach((p, i) => p.classList.toggle("active", i === state.current));
  el.seek.value = state.current;
  el.progress.textContent = `Paragraph ${state.current + 1} of ${state.paragraphs.length}`;
  const active = el.reader.children[state.current];
  // Keep the controls stable during navigation.
}

function clearHighlight() { el.reader.querySelectorAll(".spoken").forEach(node => node.classList.remove("spoken")); state.activeWord = null; }
function clearAssessment() { el.reader.querySelectorAll(".needs-practice").forEach(node => node.classList.remove("needs-practice")); el.scoreCard.hidden = true; }
function highlightAt(offset) {
  const words = wordsOf(state.paragraphs[state.current]);
  const index = words.findIndex(word => offset >= word.offset && offset < word.offset + word.length);
  if (index < 0 || state.activeWord === index) return;
  state.activeWord = index;
  const paragraph = el.reader.children[state.current];
  paragraph.querySelectorAll(".word").forEach((span, i) => span.classList.toggle("spoken", i === index));
}

function closeSpeech() {
  if (state.audio) { state.audio.onended = null; state.audio.pause(); state.audio.removeAttribute('src'); state.audio.load(); state.audio = null; }
  if (state.audioUrl) { URL.revokeObjectURL(state.audioUrl); state.audioUrl = null; }
  ++playbackGeneration;
  clearInterval(boundaryTimer); boundaryTimer = null;
  const synth = state.synthesizer, destination = state.destination;
  state.synthesizer = null; state.destination = null; state.playing = false; state.paused = false;
  if (destination) { destination.onAudioEnd = undefined; destination.onAudioStart = undefined; try { destination.pause(); destination.close(); } catch {} }
  if (synth) { synth.wordBoundary = undefined; try { synth.close(); } catch {} }
  el.play.textContent = "Play";
}

function setAssessmentMessage(message) { el.assessmentMessage.textContent = message; }
function score(value) { return Number.isFinite(value) ? `${Math.round(value)}/100` : "—"; }
function showAssessment(result) {
  const assessment = SpeechSDK.PronunciationAssessmentResult.fromResult(result);
  el.overall.textContent = score(assessment.pronunciationScore);
  el.accuracy.textContent = score(assessment.accuracyScore);
  el.fluency.textContent = score(assessment.fluencyScore);
  el.completeness.textContent = score(assessment.completenessScore);
  el.prosody.textContent = score(assessment.prosodyScore);
  el.scoreCard.hidden = false;
  const spans = el.reader.children[state.current]?.querySelectorAll(".word") || [];
  const raw = JSON.parse(result.properties.getProperty(SpeechSDK.PropertyId.SpeechServiceResponse_JsonResult));
  let cursor = 0;
  const words = wordsOf(state.paragraphs[state.current]);
  for (const word of raw.NBest?.[0]?.Words || []) {
    const pa = word.PronunciationAssessment || {};
    if (pa.ErrorType === 'Insertion') continue;
    const index = words.findIndex((w, i) => i >= cursor && w.text.toLowerCase() === word.Word.toLowerCase());
    if (index >= 0) { cursor = index + 1; spans[index].title = `${pa.AccuracyScore ?? '—'}/100 · ${pa.ErrorType || 'None'}`; if (pa.AccuracyScore < 75 || ['Omission','Mispronunciation'].includes(pa.ErrorType)) spans[index].classList.add('needs-practice'); }
  }
  setAssessmentMessage(`Recognised: “${result.text || "No speech recognised"}”. Pink words are worth practising.`);
}

function stopAssessment() {
  ++assessmentGeneration;
  const recognizer = state.recognizer; state.recognizer = null;
  if (recognizer) { try { recognizer.close(); } catch {} }
  state.recording = false; el.record.textContent = "Record & score"; el.record.classList.remove("recording");
}

function startAssessment() {
  const key = el.key.value.trim(); const region = el.region.value.trim();
  if (!key || !region) { setAssessmentMessage("Add your Azure Speech key and region before recording."); setStatus("Add your Azure key and region", "error"); return; }
  if (!window.SpeechSDK) { setAssessmentMessage("Azure Speech library did not load."); return; }
  closeSpeech(); clearHighlight(); clearAssessment();
  try {
    const config = SpeechSDK.SpeechConfig.fromSubscription(key, region);
    config.speechRecognitionLanguage = "en-US";
    const audioConfig = SpeechSDK.AudioConfig.fromDefaultMicrophoneInput();
    state.recognizer = new SpeechSDK.SpeechRecognizer(config, audioConfig);
    const reference = state.paragraphs[state.current].match(/[^.!?]+[.!?]?/)?.[0].trim() || state.paragraphs[state.current];
    const assessmentConfig = new SpeechSDK.PronunciationAssessmentConfig(
      reference, SpeechSDK.PronunciationAssessmentGradingSystem.HundredMark,
      SpeechSDK.PronunciationAssessmentGranularity.Word, true
    );
    // Baseline assessment only; leave optional prosody add-on disabled.
    assessmentConfig.applyTo(state.recognizer);
    const generation = assessmentGeneration;
    state.recognizer.recognizeOnceAsync(result => {
      if (generation !== assessmentGeneration) return;
      try {
      if (result.reason === SpeechSDK.ResultReason.RecognizedSpeech) showAssessment(result);
      else if (result.reason === SpeechSDK.ResultReason.Canceled) {
        const details = SpeechSDK.CancellationDetails.fromResult(result);
        setAssessmentMessage(`Assessment error: ${details.errorDetails || details.reason}`);
      } else {
        setAssessmentMessage("No speech was recognised. Check your microphone and try reading the paragraph again.");
      }
      } catch (error) { setAssessmentMessage(`Assessment error: ${error.message}`); }
      finally { stopAssessment(); }
    }, error => { if (generation !== assessmentGeneration) return; setAssessmentMessage(`Assessment error: ${error}`); stopAssessment(); });
    state.recording = true; el.record.textContent = "Cancel recording"; el.record.classList.add("recording");
    setAssessmentMessage(`Read this sentence, then pause: “${reference}” · Audio is sent to Azure. Prosody add-on is disabled.`);
  } catch (error) { setAssessmentMessage(error.message || "Could not start recording."); stopAssessment(); }
}

function ssml(text) {
  const escaped = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const percent = Math.round((Number(el.rate.value) - 1) * 100);
  const rate = percent >= 0 ? `+${percent}%` : `${percent}%`;
  return `<speak version="1.0" xml:lang="en-US" xmlns="http://www.w3.org/2001/10/synthesis"><voice name="${el.voice.value}"><prosody rate="${rate}">${escaped}</prosody></voice></speak>`;
}

function legacyStartCurrent() {
  const key = el.key.value.trim(); const region = el.region.value.trim();
  if (!key || !region) { setStatus("Add your Azure key and region", "error"); return; }
  if (!window.SpeechSDK) { setStatus("Azure Speech library did not load", "error"); return; }
  stopAssessment(); closeSpeech(); clearHighlight();
  const generation = playbackGeneration;
  try {
    const config = SpeechSDK.SpeechConfig.fromSubscription(key, region);
    config.speechSynthesisVoiceName = el.voice.value;
    config.speechSynthesisOutputFormat = SpeechSDK.SpeechSynthesisOutputFormat.Audio24Khz48KBitRateMonoMp3;
    state.destination = new SpeechSDK.SpeakerAudioDestination();
    const audioConfig = SpeechSDK.AudioConfig.fromSpeakerOutput(state.destination);
    state.synthesizer = new SpeechSDK.SpeechSynthesizer(config, audioConfig);
    const boundaries = []; let wordCursor = 0;
    const words = wordsOf(state.paragraphs[state.current]);
    state.synthesizer.wordBoundary = (_, event) => {
      if (generation !== playbackGeneration || !event.text) return;
      const index = words.findIndex((w, i) => i >= wordCursor && w.text.toLowerCase() === event.text.toLowerCase());
      if (index >= 0) { boundaries.push({time: event.audioOffset / 10000000, offset: words[index].offset}); wordCursor = index + 1; }
    };
    boundaryTimer = setInterval(() => {
      if (generation !== playbackGeneration || state.paused || !state.destination) return;
      const time = state.destination.currentTime;
      let current;
      for (const boundary of boundaries) { if (boundary.time > time) break; current = boundary; }
      if (current) highlightAt(current.offset);
      el.time.textContent = `${Number(time || 0).toFixed(1)}s`;
    }, 100);
    state.destination.onAudioEnd = () => {
      if (generation !== playbackGeneration) return;
      closeSpeech();
      if (state.current < state.paragraphs.length - 1) { state.current += 1; updateReader(); startCurrent(); }
      else { setStatus("Finished", "connected"); el.time.textContent = "Finished"; }
    };
    state.synthesizer.SynthesisCanceled = (_, event) => { if (generation !== playbackGeneration) return; closeSpeech(); setStatus(`Speech error: ${event.result?.errorDetails || "cancelled"}`, "error"); };
    state.playing = true; el.play.textContent = "Pause"; setStatus("Speaking", "connected"); el.time.textContent = `Speed ${el.rate.value}×`;
    state.synthesizer.speakSsmlAsync(ssml(state.paragraphs[state.current]), result => {
      if (generation !== playbackGeneration) return;
      if (result.reason !== SpeechSDK.ResultReason.SynthesizingAudioCompleted) { closeSpeech(); setStatus(result.errorDetails || 'Synthesis failed', 'error'); }
    }, error => { if (generation !== playbackGeneration) return; closeSpeech(); setStatus(error, "error"); });
  } catch (error) { closeSpeech(); setStatus(error.message || "Could not start Azure Speech", "error"); }
}

function togglePlay() {
  if (state.playing && !state.paused) { state.destination.pause(); state.paused = true; el.play.textContent = "Resume"; setStatus("Paused"); return; }
  if (state.playing && state.paused) { state.destination.resume(); state.paused = false; el.play.textContent = "Pause"; setStatus("Speaking", "connected"); return; }
  startCurrent();
}
function jumpTo(index, autoplay = false) { stopAssessment(); closeSpeech(); clearHighlight(); clearAssessment(); state.current = Math.max(0, Math.min(index, state.paragraphs.length - 1)); updateReader(); el.time.textContent = "Ready"; if (autoplay) startCurrent(); }

el.play.addEventListener("click", togglePlay);
el.previous.addEventListener("click", () => jumpTo(state.current - 1, state.playing));
el.next.addEventListener("click", () => jumpTo(state.current + 1, state.playing));
el.restart.addEventListener("click", () => jumpTo(state.current, true));
el.seek.addEventListener("change", () => jumpTo(Number(el.seek.value), false));
el.rate.addEventListener("input", () => { el.rateLabel.textContent = `${Number(el.rate.value).toFixed(2)}×`; });
el.record.addEventListener("click", () => { if (state.recording) stopAssessment(); else startAssessment(); });

window.addEventListener("beforeunload", () => { closeSpeech(); stopAssessment(); });

const SETTINGS_KEY = 'speakflow.settings';
try {
  const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY));
  if (saved) { el.key.value = saved.key || ''; el.region.value = saved.region || 'italynorth'; el.voice.value = saved.voice || 'en-US-JennyNeural'; el.rate.value = saved.rate || '1'; el.rateLabel.textContent = `${Number(el.rate.value).toFixed(2)}×`; }
  else document.querySelector('details').open = true;
} catch { document.querySelector('details').open = true; }
document.getElementById('save-settings').onclick = () => {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({key:el.key.value.trim(), region:el.region.value.trim(), voice:el.voice.value, rate:el.rate.value})); document.getElementById('settings-message').textContent = '已保存。下次打开或刷新页面会自动恢复。'; }
  catch { document.getElementById('settings-message').textContent = '保存失败：浏览器禁止本地存储。'; }
};
document.getElementById('forget-key').onclick = () => {
  try { localStorage.removeItem(SETTINGS_KEY); el.key.value = ''; document.getElementById('settings-message').textContent = '已清除保存的连接设置。'; } catch { setStatus('Cannot access browser storage','error'); }
};
