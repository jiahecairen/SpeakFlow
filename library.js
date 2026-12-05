const libraryUI = id => document.getElementById(id);
let documents = [], selectedDocument = null;
const libraryKey = 'speakflow.library.v1';
function libraryMessage(text) { libraryUI('library-message').textContent = text; }
function persistLibrary(next = documents) { localStorage.setItem(libraryKey, JSON.stringify(next)); documents = next; }
function saveLibraryProgress(index) {
  if (!selectedDocument) return;
  selectedDocument.position = index;
  try { persistLibrary(); } catch { libraryMessage('本机存储已满，请下载 TXT 备份。'); }
}
function refreshLibrary() {
  const filter = libraryUI('category-filter'), previous = filter.value;
  filter.replaceChildren(new Option('全部分类',''));
  [...new Set(documents.map(d=>d.category).filter(Boolean))].sort().forEach(c=>filter.add(new Option(c,c)));
  filter.value = [...filter.options].some(o=>o.value===previous) ? previous : '';
  const list=libraryUI('document-list'); list.replaceChildren();
  documents.filter(d=>!filter.value || d.category===filter.value).forEach(d=>list.add(new Option(d.name,d.id)));
  if (selectedDocument && [...list.options].some(o=>o.value===selectedDocument.id)) list.value=selectedDocument.id;
  if(typeof refreshListeningQueue==='function')refreshListeningQueue();
}
function selectDocument(id) {
  const doc=documents.find(d=>d.id===id); if (!doc) return;
  stopAssessment(); closeSpeech(); clearAssessment(); selectedDocument=doc;
  try{localStorage.setItem('speakflow.active-document',doc.id);}catch{}
  const parsed=parseReadingDocument(doc.text);state.paragraphs=parsed.map(p=>p.en);state.translations=parsed.map(p=>p.zh); state.current=Math.max(0,Math.min(doc.position||0,state.paragraphs.length-1));
  libraryUI('document-name').value=doc.name; libraryUI('document-category').value=doc.category||'';
  render(); refreshLibrary();
}
libraryUI('document-list').onchange=e=>selectDocument(e.target.value);
libraryUI('category-filter').onchange=()=>{refreshLibrary();selectDocument(libraryUI('document-list').value);};
libraryUI('save-document').onclick=()=>{
  if (!selectedDocument) return;
  const name=libraryUI('document-name').value.trim(), category=libraryUI('document-category').value.trim();
  if (!name) return libraryMessage('名称不能为空。');
  try { const next=documents.map(d=>d.id===selectedDocument.id?{...d,name,category}:d); persistLibrary(next); selectedDocument=next.find(d=>d.id===selectedDocument.id); libraryUI('category-filter').value=''; refreshLibrary(); libraryMessage('名称与分类已保存。本地修改后，可再次发布以更新线上版本。'); } catch {libraryMessage('保存失败，浏览器存储已满或被禁用。');}
};
el.picker.addEventListener('change',async e=>{
  const file=e.target.files[0]; if (!file) return;
  try {
    if(file.size>2000000) throw Error('请选择小于 2 MB 的 TXT。');
    const text=await file.text(); if(!text.trim()) throw Error('文件内容为空。');parseReadingDocument(text);
    const doc={id:crypto.randomUUID(),name:file.name.replace(/\.txt$/i,''),category:'未分类',text,position:0};
    persistLibrary([...documents,doc]); libraryUI('category-filter').value=''; selectDocument(doc.id); libraryMessage('已保存到本机文本库；也可以下载 TXT 作为独立文件。');
  } catch(error) {libraryMessage(error.message);}
  e.target.value='';
});
libraryUI('export-document').onclick=()=>{
  if (!selectedDocument) return;
  const url=URL.createObjectURL(new Blob([selectedDocument.text],{type:'text/plain;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=selectedDocument.name.replace(/[\\/:*?"<>|]/g,'_')+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
function base64Text(text){const bytes=new TextEncoder().encode(text);let s='';for(const b of bytes)s+=String.fromCharCode(b);return btoa(s);}
async function githubRequest(repo,path,token,method='GET',body){
  const response=await fetch(`https://api.github.com/repos/${repo}/contents/${path}`,{method,headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  if(response.status===404 && method==='GET')return null;
  if(!response.ok) throw Error(`GitHub ${response.status}: ${response.status===409?'线上内容有变动，请重试。':'检查仓库、Token 权限和网络。'}`);
  return response.json();
}
async function putGithub(repo,path,text,token){const old=await githubRequest(repo,path,token);return githubRequest(repo,path,token,'PUT',{message:`Update reading material: ${path}`,content:base64Text(text),...(old?{sha:old.sha}:{})});}
libraryUI('publish-document').onclick=async()=>{
  const doc=selectedDocument?{...selectedDocument}:null, token=libraryUI('github-token').value.trim(), repo=libraryUI('github-repo').value.trim();
  if(!doc||!token||!/^[-\w.]+\/[-\w.]+$/.test(repo))return libraryMessage('请展开 GitHub 发布连接，填写仓库及有写入权限的 Token。');
  if(!confirm(`将“${doc.name}”发布到 ${repo}。公开仓库中的文本任何人都能查看。继续？`))return;
  const button=libraryUI('publish-document');button.disabled=true;
  try {
    libraryMessage('正在上传 TXT…'); const path=`texts/${doc.id}.txt`;
    await putGithub(repo,path,doc.text,token);
    const remote=await githubRequest(repo,'library.json',token);
    let entries=remote?JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(remote.content.replace(/\s/g,'')),c=>c.charCodeAt(0)))):[];
    entries=entries.filter(d=>d.id!==doc.id);entries.push({id:doc.id,name:doc.name,category:doc.category,path});
    await githubRequest(repo,'library.json',token,'PUT',{message:`Publish ${doc.name} in reading library`,content:base64Text(JSON.stringify(entries,null,2)),...(remote?{sha:remote.sha}:{})});
    libraryMessage('发布成功。GitHub Pages 更新后，其他设备打开网站即可看到这篇材料。');
  }catch(error){libraryMessage(error.message+' 可重试发布；已上传的 TXT 会保留。');}finally{button.disabled=false;}
};
async function initLibrary(){
  try {documents=JSON.parse(localStorage.getItem(libraryKey)||'[]');if(!Array.isArray(documents))documents=[];}catch{documents=[];}
  try {
    const response=await fetch('library.json',{cache:'no-store'});if(!response.ok)throw Error('catalog');
    const entries=await response.json();
    for(const entry of entries){
      if(documents.some(d=>d.id===entry.id)||!/^texts\/[\w-]+\.txt$/.test(entry.path))continue;
      const r=await fetch(entry.path);if(r.ok)documents.push({...entry,text:await r.text(),position:0});
    }
  }catch{libraryMessage('在线目录暂不可用，本机文本仍可使用。');}
  if(!documents.length){try{const r=await fetch('lecture.txt');if(!r.ok)throw Error();documents=[{id:'java-oop',name:'Java OOP · Exceptions',category:'Java',text:await r.text(),position:0}];}catch{documents=[{id:'welcome',name:'Welcome',category:'入门',text:'Welcome to SpeakFlow. Import a text file to start practising.',position:0}];}}
  try{persistLibrary();}catch{libraryMessage('当前浏览器无法保存，刷新前请下载备份。');}
  let savedId;try{savedId=localStorage.getItem('speakflow.active-document');}catch{}
  selectDocument(documents.some(d=>d.id===savedId)?savedId:documents[0].id);
}
initLibrary();
