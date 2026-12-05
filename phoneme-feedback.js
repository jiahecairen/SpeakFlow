// Pronunciation scores are 0–100 accuracy scores, not probabilities.
function renderPhonemeFeedback(words){
  const root=rui('phoneme-feedback');root.replaceChildren();const groups=new Map();
  const title=document.createElement('h2');title.textContent='逐音素发音评分';root.append(title);
  const note=document.createElement('p');note.className='hint';note.textContent='按实际音素（如 /æ/、/i/）显示 0–100 分准确度；不是字母 a e i o u 的分数，也不是正确概率。未出现或未返回的音不计分。';root.append(note);
  let count=0;
  for(const word of words){const row=document.createElement('div');row.className='phoneme-row';const label=document.createElement('button');label.textContent=word.Word;label.onclick=()=>openWord(word.Word);row.append(label);
    for(const phoneme of word.Phonemes||[]){const value=phoneme.PronunciationAssessment?.AccuracyScore,symbol=phoneme.Phoneme;const chip=document.createElement('span');chip.className='feedback-word'+(value<75?' weak':'');chip.textContent=`/${symbol}/ ${Number.isFinite(value)?Math.round(value)+'%':'未评分'}`;row.append(chip);if(Number.isFinite(value)){count++;if(!groups.has(symbol))groups.set(symbol,[]);groups.get(symbol).push(value);}}
    if(word.Phonemes?.length)root.append(row);
  }
  if(!count){const p=document.createElement('p');p.textContent='Azure 本次没有返回音素明细，请重新录音；不会从单词分数推算音素分。';root.append(p);return;}
  const heading=document.createElement('h3');heading.textContent='元音汇总（本次实际出现的音）';root.append(heading);const summary=document.createElement('div');summary.className='word-feedback';
  for(const [symbol,values]of groups){if(!/[aeiouæɑɒɔəɚɝɛɜɪʊʌɐøœyɨɯ]/i.test(symbol))continue;const chip=document.createElement('span');chip.className='feedback-word';chip.textContent=`/${symbol}/ ${Math.round(values.reduce((a,b)=>a+b,0)/values.length)}% · ${values.length} 次`;summary.append(chip);}
  root.append(summary);
}
