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
function splitParagraphs(text) { return parseReadingDocument(text).map(p=>p.en); }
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
    const translation=state.translations?.[paragraphIndex];
    if(translation){const button=document.createElement('button');button.type='button';button.className='paragraph-translation';button.dataset.revealed='false';button.setAttribute('aria-expanded','false');const label=document.createElement('span');label.className='translation-label';label.textContent='点击显示中文';const text=document.createElement('span');text.className='translation-text';text.lang='zh-CN';text.textContent=translation;button.append(label,text);button.onclick=event=>{event.stopPropagation();button.dataset.revealed=button.dataset.revealed==='true'?'false':'true';button.setAttribute('aria-expanded',button.dataset.revealed);applyTranslationMode();};p.append(button);}
    p.addEventListener("click", () => jumpTo(paragraphIndex, true));
    el.reader.append(p);
  });
  el.seek.max = Math.max(0, state.paragraphs.length - 1);
  applyTranslationMode();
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
function clearAssessment() { el.reader.querySelectorAll(".needs-practice").forEach(node => node.classList.remove("needs-practice")); if(el.scoreCard) el.scoreCard.hidden = true; }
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

function stopAssessment() {}

function applyTranslationMode(){
  const select=document.getElementById('translation-mode');if(!select)return;
  for(const button of el.reader.querySelectorAll('.paragraph-translation')){
    const visible=select.value==='bilingual'||(select.value==='reveal'&&button.dataset.revealed==='true');button.hidden=select.value==='english';button.classList.toggle('translation-blurred',!visible);button.querySelector('.translation-text').setAttribute('aria-hidden',String(!visible));button.querySelector('.translation-label').hidden=select.value==='bilingual';button.querySelector('.translation-label').textContent=visible?'点击隐藏中文':'点击显示中文';button.setAttribute('aria-expanded',String(visible));
  }
}
const translationMode=document.getElementById('translation-mode');
try{const saved=localStorage.getItem('speakflow.translation-mode');if(['english','bilingual','reveal'].includes(saved))translationMode.value=saved;}catch{}
translationMode.onchange=()=>{try{localStorage.setItem('speakflow.translation-mode',translationMode.value);}catch{}applyTranslationMode();};

function ssml(text) {
  const escaped = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const percent = Math.round((Number(el.rate.value) - 1) * 100);
  const rate = percent >= 0 ? `+${percent}%` : `${percent}%`;
  return `<speak version="1.0" xml:lang="en-US" xmlns="http://www.w3.org/2001/10/synthesis"><voice name="${el.voice.value}"><prosody rate="${rate}">${escaped}</prosody></voice></speak>`;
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

window.addEventListener("beforeunload", () => { closeSpeech(); stopAssessment(); });
window.addEventListener('pagehide', closeSpeech);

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
