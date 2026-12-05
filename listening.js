const ui=id=>document.getElementById(id);
ui('open-settings').onclick=()=>ui('settings-dialog').showModal();ui('open-library').onclick=()=>ui('library-dialog').showModal();
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>ui(b.dataset.close).close();
let lastSentence=-1,lastParagraph=-1;
function navigateSentence(direction){
  const ranges=sentenceRanges(state.paragraphs[state.current]);
  const offset=wordsOf(state.paragraphs[state.current])[state.activeWord]?.offset;
  let current=offset===undefined?(lastParagraph===state.current?lastSentence:0):Math.max(0,ranges.findLastIndex(s=>s.offset<=offset));
  let target=current+direction;
  if(target<0){if(state.current===0)return;jumpTo(state.current-1,false);target=sentenceRanges(state.paragraphs[state.current]).length-1;}
  else if(target>=ranges.length){if(state.current+1===state.paragraphs.length)return;jumpTo(state.current+1,false);target=0;}
  const sentence=sentenceRanges(state.paragraphs[state.current])[target];
  lastSentence=target;lastParagraph=state.current;
  const word=wordsOf(state.paragraphs[state.current]).findIndex(w=>w.offset>=sentence.offset);if(word>=0)playFromWord(state.current,word);
}
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.repeat||e.ctrlKey||e.metaKey||e.altKey||document.querySelector('dialog[open]')||e.target.closest('input,textarea,select,[contenteditable="true"]'))return;
  if(!['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))return;e.preventDefault();
  if(e.code==='Space')el.play.click();if(e.code==='ArrowUp')jumpTo(state.current-1,true);if(e.code==='ArrowDown')jumpTo(state.current+1,true);if(e.code==='ArrowLeft')navigateSentence(-1);if(e.code==='ArrowRight')navigateSentence(1);
});
