'use strict';
const $ = id => document.getElementById(id);
const node = (tag, value, cls) => {
  const el = document.createElement(tag);
  if (value !== undefined) el.textContent = value;
  if (cls) el.className = cls;
  return el;
};
const law = 'https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=L0040084';
const source = 'https://data.gov.tw/dataset/9640';
const foodGroups = ['全穀雜糧類','豆魚蛋肉類','乳品類','蔬菜類','水果類','油脂與堅果種子類'];
const demo = '成分：馬鈴薯、植物油、調味粉（食鹽、香菜、檸檬酸）。\n過敏原資訊：本產線亦處理花生。';
const storeKey = 'label-reader.alerts.v1';
let prefs = {words:[], disabled:[]};
try {
  const saved = JSON.parse(localStorage.getItem(storeKey));
  for (const key of Object.keys(prefs)) if (Array.isArray(saved?.[key])) prefs[key] = saved[key].filter(x=>typeof x==='string');
} catch { /* Private browsing can restrict storage. */ }
let rules = [], aliases = new Map(), index = new Map(), confirmed = '', shareText = '', dataReady = false, working = false;
let sourceDate = '';
const slots = {A:'', B:''};
function persist() {
  try { localStorage.setItem(storeKey, JSON.stringify(prefs)); }
  catch { $('wordStatus').textContent = '此瀏覽器無法儲存，設定僅於本次開啟有效。'; }
}
function page(id) {
  for (const el of document.querySelectorAll('.page')) el.hidden = el.id !== id;
  for (const btn of document.querySelectorAll('[data-page]')) {
    if (btn.dataset.page === id) btn.setAttribute('aria-current','page');
    else btn.removeAttribute('aria-current');
  }
  window.scrollTo(0,0);
}
document.querySelectorAll('[data-page]').forEach(btn => btn.onclick = ()=> page(btn.dataset.page));
function link(label,url) {
  const el = node('a',label);
  try { const parsed = new URL(url); if (parsed.protocol === 'https:') el.href = parsed.href; } catch {}
  el.target = '_blank'; el.rel = 'noreferrer'; return el;
}
function highlight(el,raw,words) {
  let offset = 0;
  el.replaceChildren();
  for (const [a,b] of Labels.ranges(raw,words)) {
    el.append(raw.slice(offset,a),node('mark',raw.slice(a,b))); offset=b;
  }
  el.append(raw.slice(offset));
}
function prefUI() {
  $('words').replaceChildren(); $('builtins').replaceChildren();
  if (!prefs.words.length) $('words').append(node('p','尚未新增關鍵詞。','hint'));
  for (const word of prefs.words) {
    const btn = node('button',word + ' ×'); btn.setAttribute('aria-label','移除 '+word);
    btn.onclick = () => { prefs.words = prefs.words.filter(w=>w!==word); persist(); prefUI(); render(); };
    $('words').append(btn);
  }
  for (const rule of rules) {
    const label = node('label',undefined,'check'), check=node('input');
    check.type='checkbox'; check.checked=!prefs.disabled.includes(rule['名稱']);
    check.onchange=()=>{prefs.disabled=prefs.disabled.filter(w=>w!==rule['名稱']); if (!check.checked) prefs.disabled.push(rule['名稱']); persist(); render();};
    label.append(check,rule['名稱']); $('builtins').append(label);
  }
}
$('wordForm').onsubmit = e => {
  e.preventDefault(); const word=$('word').value.trim();
  if (!word) return;
  if (prefs.words.some(w=>Labels.clean(w)===Labels.clean(word))) { $('wordStatus').textContent='清單中已有這個詞。'; return; }
  prefs.words.push(word); $('word').value=''; $('wordStatus').textContent='已加入「'+word+'」。'; persist(); prefUI(); render();
};
async function getFile(url,type) {
  const res=await fetch(url); if(!res.ok) throw Error(url);
  return type==='json' ? res.json() : res.text();
}
async function loadData() {
  const [official,aliasCSV,ruleCSV,stamp]=await Promise.all([getFile('data/official.json','json'),getFile('data/aliases.csv'),getFile('data/alerts.csv'),getFile('data/version.txt')]);
  sourceDate=stamp.trim();
  rules=Labels.csv(ruleCSV);
  for (const row of Labels.csv(aliasCSV)) {
    const name=Labels.clean(row['官方品名']);
    if (!aliases.has(name)) aliases.set(name,[]);
    aliases.get(name).push(row);
  }
  for (const row of official) {
    const name=row['中文品名'], key=Labels.clean(name);
    const related=aliases.get(key)||[];
    const names=[name,row['英文品名'],...related.flatMap(a=>a['辨識別名'].split('|'))];
    for (const n of names) {
      const k=Labels.clean(n).replace(/^\((.+)\)$/,'$1');
      if (!k) continue;
      if (!index.has(k)) index.set(k,new Set());
      index.get(k).add(row);
    }
  }
  dataReady=true; prefUI(); enable();
}
function enable(){ $('confirm').disabled=!dataReady || working || !$('draft').value.trim(); }
function invalidate(){ confirmed=''; shareText=''; $('result').hidden=true; $('actionStatus').textContent=''; enable(); }
$('draft').oninput=()=>{ invalidate(); $('analysisStatus').textContent='文字已更新，請確認後分析。'; };
$('demo').onclick=()=>{ $('draft').value=demo; clearImage(); invalidate(); $('ocrStatus').textContent='請將成分與過敏原醒語一併拍清楚。'; $('analysisStatus').textContent='已載入示範標示，可以修改後分析。'; };
function plain(s){ return String(s||'').replace(/<\/?br\s*\/?>/gi,'\n').replace(/\r/g,'').trim(); }
function render() {
  if(!confirmed) return;
  const report=$('report'); report.replaceChildren(); const messages=[];
  const activeRules=rules.filter(r=>!prefs.disabled.includes(r['名稱']));
  const allWords=[...prefs.words,...activeRules.flatMap(r=>r['關鍵詞'].split('|'))];
  report.append(node('h3','已確認的包裝原文'));
  const original=node('div',undefined,'original'); highlight(original,confirmed,allWords); report.append(original);
  const alertTitle=node('h3','警示與命中原句'); report.append(alertTitle);
  const phrases=confirmed.split(/[。；;\n]|[，,](?=\s*(?:但|惟|本|同一|共用|可能|亦|不含|未含|may contain))/i).map(v=>v.trim()).filter(Boolean);
  function alertBox(title, matches, keywords, url) {
    const box=node('div'); box.append(node('strong',title));
    for (const phrase of matches) { const quote=node('blockquote'); highlight(quote,phrase,keywords); box.append(quote); }
    if(url) box.append(link('查核警示來源',url));
    report.append(box); messages.push(title+'\n'+matches.join('\n'));
  }
  for (const word of prefs.words) {
    const matches=phrases.filter(s=>Labels.ranges(s,[word]).length);
    if(matches.length) alertBox('我的關鍵詞 · '+word,matches,[word]);
  }
  for (const rule of activeRules) {
    const terms=rule['關鍵詞'].split('|');
    const matches=phrases.filter(s=>Labels.ranges(s,terms).length);
    for (const s of matches) {
      let context='包裝文字';
      if(/產線|生產線|設備|廠房|同廠|可能含|may contain/i.test(s)) context='可能含有／製程提醒';
      else if(!/不含|未含|無添加/.test(s) && /本產品含|本品含|本商品含/.test(s)) context='包裝標示含有';
      alertBox(rule['名稱']+' · '+context+'｜'+rule['提醒文字'],[s],terms,rule['來源網址']);
    }
  }
  if (!messages.length) { const msg='本次文字未比對到已啟用的警示，請核對包裝。'; report.append(node('p',msg)); messages.push(msg); }
  report.append(node('h3','臺灣食品添加物對照'));
  const records=new Map();
  for (const token of Labels.ingredients(confirmed)) {
    for (const row of index.get(Labels.clean(token))||[]) records.set(row,token);
  }
  if (!records.size) report.append(node('p','尚未比對到完整品名或已收錄別名。可核對斷行、標點及原包裝文字。'));
  for (const [row,token] of records) {
    const detail=node('details');
    detail.append(node('summary',row['中文品名']+' · '+row['類別']));
    detail.append(node('p','包裝用詞「'+token+'」'));
    const descriptions=aliases.get(Labels.clean(row['中文品名']))||[];
    const notes=[...new Set(descriptions.map(r=>r['白話說明']).filter(Boolean))];
    if(notes.length===1) detail.append(node('p',notes[0]));
    for(const field of ['使用食品範圍及限量','使用限制','類別說明']){
      const value=plain(row[field]);
      if(value) detail.append(node('h3',field),node('p',value,'pre'));
    }
    const rawSpec=(row['規格']||'').replace(/\\+/g,'/');
    for (const part of rawSpec.split('@@@').filter(Boolean)) {
      try {
        const u=new URL(part,'https://consumer.fda.gov.tw/Files/FoodAdditives/');
        if(u.protocol==='https:' && u.hostname.endsWith('.fda.gov.tw')) {
          detail.append(link(/\.pdf$/i.test(u.pathname)?'官方規格 PDF':'官方規格文件',u.href),'　');
        }
      } catch {}
    }
    report.append(detail);
  }
  const sourceLine=node('p',undefined,'hint');
  sourceLine.append('資料擷取於 '+sourceDate+'。適用範圍須核對食品類別、實際用量與生效日。 ',link('食藥署開放資料',source),' · ',link('法規及生效日',law));
  report.append(sourceLine);
  shareText='讀配料｜已確認標示\n'+confirmed+'\n\n'+messages.join('\n\n')+'\n\n添加物對照：'+([...new Set([...records.keys()].map(r=>r['中文品名']))].join('、')||'未比對到')+'\n'+law;
}
$('confirm').onclick=()=>{confirmed=$('draft').value.trim(); if(!confirmed)return; render(); $('result').hidden=false; $('result').scrollIntoView({behavior:'smooth'});};
async function copy(){
  try { await navigator.clipboard.writeText(shareText); $('actionStatus').textContent='結果已複製。'; }
  catch { window.prompt('請複製以下結果',shareText); }
}
$('copy').onclick=copy;
$('share').onclick=async()=>{ if(!navigator.share) return copy(); try{await navigator.share({text:shareText});}catch(e){if(e.name!=='AbortError') await copy();} };
let imageURL='', crop={x:0,y:0,w:1,h:1}, dragStart=null, previousCrop=null;
const cropInputs=['cropLeft','cropTop','cropWidth','cropHeight'];
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
function setScanBusy(busy){
  working=busy;
  for(const id of ['camera','album','demo','draft','samplePhoto','resetCrop','runOCR','ocrLayout','ocrContrast',...cropInputs]) $(id).disabled=busy;
  enable();
}
function clearImage(){
  if(imageURL) URL.revokeObjectURL(imageURL);
  imageURL=''; $('photo').hidden=true; $('photo').removeAttribute('src');
  $('cropPreview').hidden=true; $('cropPreview').width=1; $('cropPreview').height=1;
  $('cropControls').hidden=true; $('stage').classList.remove('editing-photo');
  $('cropStatus').textContent=''; dragStart=null; previousCrop=null;
  crop={x:0,y:0,w:1,h:1};
}
function sourceCrop(){
  const img=$('photo'), W=img.naturalWidth, H=img.naturalHeight;
  const x=clamp(Math.floor(crop.x*W),0,W-1), y=clamp(Math.floor(crop.y*H),0,H-1);
  const right=clamp(Math.ceil((crop.x+crop.w)*W),x+1,W);
  const bottom=clamp(Math.ceil((crop.y+crop.h)*H),y+1,H);
  return {x,y,w:right-x,h:bottom-y};
}
function drawCrop(syncFields=true){
  if(!imageURL || !$('photo').naturalWidth) return;
  const cv=$('cropPreview'), ctx=cv.getContext('2d'), W=cv.width,H=cv.height;
  ctx.clearRect(0,0,W,H); ctx.drawImage($('photo'),0,0,W,H);
  const x=crop.x*W,y=crop.y*H,w=crop.w*W,h=crop.h*H;
  ctx.fillStyle='rgba(0,0,0,.52)';
  ctx.fillRect(0,0,W,y);ctx.fillRect(0,y,x,h);ctx.fillRect(x+w,y,W-x-w,h);ctx.fillRect(0,y+h,W,H-y-h);
  ctx.strokeStyle='#fff';ctx.lineWidth=4;ctx.strokeRect(x,y,w,h);
  ctx.strokeStyle='#145546';ctx.lineWidth=2;ctx.strokeRect(x,y,w,h);
  if(syncFields){
    const values=[crop.x,crop.y,crop.w,crop.h];
    cropInputs.forEach((id,i)=>$(id).value=String(Math.round(values[i]*1000)/10));
  }
  const r=sourceCrop();
  $('cropStatus').textContent='選取原圖 '+r.w+' × '+r.h+' 像素。';
}
function point(e){
  const r=$('cropPreview').getBoundingClientRect();
  return {x:clamp((e.clientX-r.left)/r.width,0,1),y:clamp((e.clientY-r.top)/r.height,0,1)};
}
const preview=$('cropPreview');
preview.addEventListener('pointerdown',e=>{
  if(working || !imageURL || dragStart || (e.pointerType==='mouse' && e.button!==0)) return;
  e.preventDefault(); previousCrop={...crop}; dragStart={...point(e),id:e.pointerId};
  preview.setPointerCapture(e.pointerId);
});
function dragCrop(e){
  if(!dragStart || dragStart.id!==e.pointerId) return;
  const p=point(e);
  crop={x:Math.min(p.x,dragStart.x),y:Math.min(p.y,dragStart.y),w:Math.abs(p.x-dragStart.x),h:Math.abs(p.y-dragStart.y)};
  drawCrop(false);
}
preview.addEventListener('pointermove',dragCrop);
function finishDrag(e,cancelled){
  if(!dragStart || dragStart.id!==e.pointerId) return;
  if(!cancelled) dragCrop(e);
  if(cancelled || crop.w<.01 || crop.h<.01) crop=previousCrop;
  dragStart=null;previousCrop=null;drawCrop();
}
preview.addEventListener('pointerup',e=>finishDrag(e,false));
preview.addEventListener('pointercancel',e=>finishDrag(e,true));
preview.addEventListener('lostpointercapture',e=>finishDrag(e,true));
for(const id of cropInputs){
  $(id).step='any';
  $(id).onchange=()=>{
    if(working || !imageURL) return;
    const values=cropInputs.map((key,i)=>$(key).value===''?[crop.x,crop.y,crop.w,crop.h][i]:Number($(key).value)/100);
    if(values.some(v=>!Number.isFinite(v))){drawCrop();return;}
    const x=clamp(values[0],0,.99),y=clamp(values[1],0,.99);
    crop={x,y,w:clamp(values[2],.01,1-x),h:clamp(values[3],.01,1-y)};drawCrop();
  };
}
$('resetCrop').onclick=()=>{crop={x:0,y:0,w:1,h:1};drawCrop();};
async function scan(file){
  if(!file || working) return;
  setScanBusy(true); invalidate(); $('draft').value='';clearImage();
  $('analysisStatus').textContent='請先辨識或輸入標示文字，再確認分析。';
  $('ocrStatus').textContent='正在載入照片…';
  try{
    imageURL=URL.createObjectURL(file);const img=$('photo');img.src=imageURL;await img.decode();
    if(!img.naturalWidth || !img.naturalHeight) throw Error('invalid image');
    const ratio=Math.min(1,840/Math.max(img.naturalWidth,img.naturalHeight));
    preview.width=Math.max(1,Math.round(img.naturalWidth*ratio));
    preview.height=Math.max(1,Math.round(img.naturalHeight*ratio));
    preview.hidden=false;$('cropControls').hidden=false;$('stage').classList.add('editing-photo');
    drawCrop();$('ocrStatus').textContent='請框選文字範圍，再按「辨識選取區域」。';
  }catch(e){clearImage();$('ocrStatus').textContent='無法讀取照片，請改選清楚的 JPG／PNG。';console.error(e);}
  finally{setScanBusy(false);}
}
$('runOCR').onclick=async()=>{
  if(working || !imageURL || dragStart) return;
  if($('draft').value.trim() && !window.confirm('重新辨識會取代目前的校正文字，是否繼續？')) return;
  setScanBusy(true);invalidate();
  $('ocrStatus').textContent='正在載入繁中與英文辨識資料…';
  let worker;
  try{
    const r=sourceCrop(), scale=Math.min(1,3000/Math.max(r.w,r.h));
    const cv=document.createElement('canvas');
    cv.width=Math.max(1,Math.round(r.w*scale));cv.height=Math.max(1,Math.round(r.h*scale));
    const ctx=cv.getContext('2d',{willReadFrequently:$('ocrContrast').checked});
    ctx.fillStyle='#fff';ctx.fillRect(0,0,cv.width,cv.height);
    ctx.drawImage($('photo'),r.x,r.y,r.w,r.h,0,0,cv.width,cv.height);
    if($('ocrContrast').checked){
      const pixels=ctx.getImageData(0,0,cv.width,cv.height), d=pixels.data;
      for(let i=0;i<d.length;i+=4){
        const gray=.299*d[i]+.587*d[i+1]+.114*d[i+2];
        const value=clamp((gray-128)*1.35+128,0,255);
        d[i]=d[i+1]=d[i+2]=value;
      }
      ctx.putImageData(pixels,0,0);
    }
    const path=f=>new URL('ocr/'+f,document.baseURI).href;
    worker=await Tesseract.createWorker(['chi_tra','eng'],1,{workerPath:path('worker.min.js'),workerBlobURL:false,corePath:path('tesseract-core-lstm.js'),langPath:path(''),logger:m=>{
      if(m.status==='recognizing text') $('ocrStatus').textContent='正在辨識 '+Math.round(m.progress*100)+'%';
    }});
    await worker.setParameters({tessedit_pageseg_mode:$('ocrLayout').value});
    const result=await worker.recognize(cv);
    const text=result.data.text.trim();
    if(text){
      $('draft').value=text;$('analysisStatus').textContent='請核對原包裝，包含裁切範圍外的過敏原醒語，再確認分析。';
      $('ocrStatus').textContent='已辨識，請和原包裝逐字核對。可更換裁切範圍或文字排列再試。';
    }else{
      $('ocrStatus').textContent='沒有讀到文字，原有校正文字未變更。請調整裁切範圍、排列或重新拍攝。';
    }
  }catch(e){$('ocrStatus').textContent='辨識失敗，原有校正文字未變更。請重試或貼上文字。';console.error(e);}
  finally{if(worker) await worker.terminate().catch(()=>{});setScanBusy(false);}
};
for(const id of ['camera','album']) $(id).onchange=e=>{const file=e.target.files[0];e.target.value='';scan(file);};
$('samplePhoto').onclick=async()=>{try{const response=await fetch('example.png');if(!response.ok)throw Error();await scan(await response.blob());}catch{$('ocrStatus').textContent='無法載入範例照片。';}};
function drawCompare(){
  $('slots').replaceChildren(); $('diff').replaceChildren();
  for(const key of ['A','B']){
    const c=node('article',undefined,'card'); c.append(node('h2','商品 '+key));
    const original=node('div',slots[key]||'尚未加入標示。','original'); original.id='slot'+key; original.tabIndex=-1; c.append(original);
    const btn=node('button',slots[key]?'重新掃描或貼上':'掃描或貼上文字');btn.onclick=()=>{page('scan');$('draft').focus();};c.append(btn);$('slots').append(c);
  }
  if (!slots.A || !slots.B) { $('diff').append(node('p','加入兩份已校正的標示後，即可比較配料。')); return; }
  const groups=Labels.compare(slots.A,slots.B);
  ['兩包都讀到','只在商品 A 讀到','只在商品 B 讀到'].forEach((title,i)=>{
    $('diff').append(node('h3',title)); const chips=node('div',undefined,'chips');
    for(const word of groups[i]){
      const btn=node('button',word);btn.onclick=()=>{
        for(const k of ['A','B']) highlight($('slot'+k),slots[k],[word]);
        $('slot'+(i===2?'B':'A')).focus();
      };chips.append(btn);
    }
    if(!groups[i].length) chips.textContent='無'; $('diff').append(chips);
  });
  $('diff').append(node('p','依包裝用詞比對。點選配料可回看原句。','hint'));
}
for(const key of ['A','B']) $('set'+key).onclick=()=>{ slots[key]=confirmed; drawCompare(); page('compare'); };
for(const name of foodGroups){
  const label=node('label',undefined,'check'),check=node('input');check.type='checkbox';check.value=name;label.append(check,name);$('groups').append(label);
}
function plate(){
  const selected=[...$('groups').querySelectorAll('input:checked')].map(e=>e.value);
  $('plate').textContent=selected.length?'本餐已記錄 '+selected.length+' 類：'+selected.join('、')+'。份量可對照「我的餐盤」。':'勾選這餐實際吃到的食物類別。';
}
function intake(){
  const labels=[['sugar','糖','公克'],['sodium','鈉','毫克']];
  if (['sugar','sodium','servings'].some(id=>!$(id).validity.valid)) { $('intake').textContent='請輸入有效的非負數值。';return; }
  const items=labels.filter(([id])=>$(id).value!=='');
  $('intake').textContent=items.length && $('servings').value!==''?'本次攝取量：'+items.map(([id,label,unit])=>label+' '+Number(($(id).valueAsNumber*$('servings').valueAsNumber).toFixed(2))+' '+unit).join('、'):'請依營養標示填入每份糖或每份鈉，並填寫食用份數。';
}
$('groups').onchange=plate; for(const id of ['sugar','sodium','servings']) $(id).oninput=intake;
drawCompare(); plate(); intake(); prefUI();
loadData().catch(()=>{$('analysisStatus').textContent='資料檔未能載入，請從網站網址開啟或重新整理。';});

