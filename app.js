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
let imageURL='', crop={x:0,y:0,w:1,h:1}, drag=null;
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const preview=$('cropPreview');
const minimum=.025;
let paddlePromise=null;
function setScanBusy(busy){
  working=busy;
  for(const id of ['camera','album','demo','draft','samplePhoto','resetCrop','runOCR']) $(id).disabled=busy;
  preview.setAttribute('aria-disabled',String(busy)); enable();
}
function clearImage(){
  if(imageURL) URL.revokeObjectURL(imageURL);
  imageURL='';$('photo').hidden=true;$('photo').removeAttribute('src');
  preview.hidden=true;preview.width=1;preview.height=1;
  $('cropControls').hidden=true;$('stage').classList.remove('editing-photo');
  drag=null;crop={x:0,y:0,w:1,h:1};
}
function sourceCrop(){
  const img=$('photo'),W=img.naturalWidth,H=img.naturalHeight;
  const x=clamp(Math.floor(crop.x*W),0,W-1),y=clamp(Math.floor(crop.y*H),0,H-1);
  return {x,y,w:clamp(Math.ceil((crop.x+crop.w)*W),x+1,W)-x,h:clamp(Math.ceil((crop.y+crop.h)*H),y+1,H)-y};
}
function drawCrop(){
  if(!imageURL || !$('photo').naturalWidth || preview.hidden) return;
  const ctx=preview.getContext('2d'),W=preview.width,H=preview.height;
  const x=crop.x*W,y=crop.y*H,w=crop.w*W,h=crop.h*H;
  const display=preview.getBoundingClientRect();
  const px=W/Math.max(1,display.width),py=H/Math.max(1,display.height);
  ctx.clearRect(0,0,W,H);ctx.drawImage($('photo'),0,0,W,H);
  ctx.fillStyle='rgba(0,0,0,.58)';
  ctx.fillRect(0,0,W,y);ctx.fillRect(0,y,x,h);ctx.fillRect(x+w,y,W-x-w,h);ctx.fillRect(0,y+h,W,H-y-h);
  ctx.strokeStyle='#fff';ctx.lineWidth=2*px;ctx.strokeRect(x,y,w,h);
  ctx.strokeStyle='rgba(255,255,255,.55)';ctx.lineWidth=px;
  ctx.beginPath();
  for(let i=1;i<3;i++){ctx.moveTo(x+w*i/3,y);ctx.lineTo(x+w*i/3,y+h);ctx.moveTo(x,y+h*i/3);ctx.lineTo(x+w,y+h*i/3);}
  ctx.stroke();
  // Large, high-contrast corner grips; draw inward at image boundaries.
  ctx.fillStyle='#fff';
  const gx=Math.min(18*px,w/2),gy=Math.min(18*py,h/2),tx=Math.min(4*px,gx),ty=Math.min(4*py,gy);
  for(const [cx,cy,sx,sy] of [[x,y,1,1],[x+w,y,-1,1],[x,y+h,1,-1],[x+w,y+h,-1,-1]]){
    ctx.fillRect(sx===1?cx:cx-gx,sy===1?cy:cy-ty,gx,ty);
    ctx.fillRect(sx===1?cx:cx-tx,sy===1?cy:cy-gy,tx,gy);
  }
  const midX=Math.min(14*px,w/3),midY=Math.min(14*py,h/3);
  ctx.fillRect(x+w/2-midX/2,y,midX,ty);ctx.fillRect(x+w/2-midX/2,y+h-ty,midX,ty);
  ctx.fillRect(x,y+h/2-midY/2,tx,midY);ctx.fillRect(x+w-tx,y+h/2-midY/2,tx,midY);
}
function point(e){
  const r=preview.getBoundingClientRect();
  return {x:clamp((e.clientX-r.left)/Math.max(1,r.width),0,1),y:clamp((e.clientY-r.top)/Math.max(1,r.height),0,1)};
}
function hit(p){
  const r=preview.getBoundingClientRect(), c=crop;
  const tx=Math.min(24/Math.max(1,r.width),c.w/3),ty=Math.min(24/Math.max(1,r.height),c.h/3);
  const inX=p.x>=c.x-tx && p.x<=c.x+c.w+tx,inY=p.y>=c.y-ty && p.y<=c.y+c.h+ty;
  const h=inY?(Math.abs(p.x-c.x)<=tx?'w':Math.abs(p.x-c.x-c.w)<=tx?'e':''):'';
  const v=inX?(Math.abs(p.y-c.y)<=ty?'n':Math.abs(p.y-c.y-c.h)<=ty?'s':''):'';
  if(h||v) return v+h;
  const full=c.w>=.999 && c.h>=.999;
  return !full && p.x>=c.x && p.x<=c.x+c.w && p.y>=c.y && p.y<=c.y+c.h?'move':'new';
}
const cursors={nw:'nwse-resize',se:'nwse-resize',ne:'nesw-resize',sw:'nesw-resize',n:'ns-resize',s:'ns-resize',e:'ew-resize',w:'ew-resize',move:'move',new:'crosshair'};
preview.addEventListener('pointerdown',e=>{
  if(working || !imageURL || drag || (e.pointerType==='mouse' && e.button!==0))return;
  e.preventDefault();const p=point(e);
  drag={id:e.pointerId,p,mode:hit(p),original:{...crop}};
  preview.setPointerCapture(e.pointerId);
});
function dragCrop(e){
  const p=point(e);
  if(!drag){if(!working)preview.style.cursor=cursors[hit(p)]||'crosshair';return;}
  if(drag.id!==e.pointerId)return;
  const c=drag.original,dx=p.x-drag.p.x,dy=p.y-drag.p.y,m=drag.mode;
  if(m==='new'){
    crop={x:Math.min(p.x,drag.p.x),y:Math.min(p.y,drag.p.y),w:Math.abs(dx),h:Math.abs(dy)};
  }else if(m==='move'){
    crop={...c,x:clamp(c.x+dx,0,1-c.w),y:clamp(c.y+dy,0,1-c.h)};
  }else{
    let l=c.x,t=c.y,r=c.x+c.w,b=c.y+c.h;
    if(m.includes('w'))l=clamp(l+dx,0,r-minimum);
    if(m.includes('e'))r=clamp(r+dx,l+minimum,1);
    if(m.includes('n'))t=clamp(t+dy,0,b-minimum);
    if(m.includes('s'))b=clamp(b+dy,t+minimum,1);
    crop={x:l,y:t,w:r-l,h:b-t};
  }
  drawCrop();
}
preview.addEventListener('pointermove',dragCrop);
function finishDrag(e,cancelled){
  if(!drag || drag.id!==e.pointerId)return;
  if(!cancelled)dragCrop(e);
  if(cancelled||crop.w<minimum||crop.h<minimum)crop=drag.original;
  drag=null;drawCrop();
}
preview.addEventListener('pointerup',e=>finishDrag(e,false));
preview.addEventListener('pointercancel',e=>finishDrag(e,true));
preview.addEventListener('lostpointercapture',e=>finishDrag(e,true));
preview.addEventListener('keydown',e=>{
  if(working||!imageURL||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();
  const dx=e.key==='ArrowLeft'?-.02:e.key==='ArrowRight'?.02:0,dy=e.key==='ArrowUp'?-.02:e.key==='ArrowDown'?.02:0;
  if(e.shiftKey){crop.w=clamp(crop.w+dx,minimum,1-crop.x);crop.h=clamp(crop.h+dy,minimum,1-crop.y);}
  else{crop.x=clamp(crop.x+dx,0,1-crop.w);crop.y=clamp(crop.y+dy,0,1-crop.h);}
  drawCrop();
});
window.addEventListener('resize',drawCrop);
$('resetCrop').onclick=()=>{crop={x:0,y:0,w:1,h:1};drawCrop();};
async function scan(file){
  if(!file||working)return;
  setScanBusy(true);invalidate();$('draft').value='';clearImage();
  $('analysisStatus').textContent='請先辨識或輸入標示文字，再確認分析。';
  $('ocrStatus').textContent='正在載入照片…';
  try{
    imageURL=URL.createObjectURL(file);const img=$('photo');img.src=imageURL;await img.decode();
    if(!img.naturalWidth||!img.naturalHeight)throw Error('invalid image');
    const ratio=Math.min(1,1200/Math.max(img.naturalWidth,img.naturalHeight));
    preview.width=Math.max(1,Math.round(img.naturalWidth*ratio));preview.height=Math.max(1,Math.round(img.naturalHeight*ratio));
    preview.hidden=false;$('cropControls').hidden=false;$('stage').classList.add('editing-photo');
    drawCrop();$('ocrStatus').textContent='可直接拖曳框線調整範圍，再按「辨識文字」。';
  }catch(e){clearImage();$('ocrStatus').textContent='無法讀取照片，請改選清楚的 JPG／PNG。';console.error(e);}
  finally{setScanBusy(false);}
}
async function getPaddle(){
  if(!paddlePromise){
    paddlePromise=(async()=>{
      const {PaddleOCR}=await import('https://cdn.jsdelivr.net/npm/@paddleocr/paddleocr-js@0.4.2/+esm');
      return PaddleOCR.create({lang:'ch',ocrVersion:'PP-OCRv5',ortOptions:{backend:'auto',numThreads:1}});
    })().catch(e=>{paddlePromise=null;throw e;});
  }
  return paddlePromise;
}
$('runOCR').onclick=async()=>{
  if(working||!imageURL||drag)return;
  if($('draft').value.trim()&&!window.confirm('重新辨識會取代目前的校正文字，是否繼續？'))return;
  setScanBusy(true);invalidate();
  $('ocrStatus').textContent=paddlePromise?'正在準備文字辨識…':'首次使用需下載辨識模型，請保持網路連線。';
  let phase='load',cv;
  try{
    const r=sourceCrop(),scale=Math.min(1,3200/Math.max(r.w,r.h),Math.sqrt(6000000/(r.w*r.h)));
    cv=document.createElement('canvas');cv.width=Math.max(1,Math.round(r.w*scale));cv.height=Math.max(1,Math.round(r.h*scale));
    const ctx=cv.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,cv.width,cv.height);
    ctx.drawImage($('photo'),r.x,r.y,r.w,r.h,0,0,cv.width,cv.height);
    const ocr=await getPaddle();phase='predict';
    $('ocrStatus').textContent='正在辨識文字…';
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const [result]=await ocr.predict(cv,{textDetLimitSideLen:Math.min(1920,Math.max(cv.width,cv.height)),textDetLimitType:'max',textRecScoreThresh:0});
    if(!Array.isArray(result?.items))throw Error('Invalid OCR result');
    const text=result.items.map(item=>typeof item.text==='string'?item.text.trim():'').filter(Boolean).join('\n');
    if(text){
      $('draft').value=text;$('analysisStatus').textContent='請逐字核對原包裝，包含裁切範圍外的過敏原醒語，再確認分析。';
      $('ocrStatus').textContent='辨識完成，請核對文字。';
    }else $('ocrStatus').textContent='未讀到文字，原有文字未變更。請調整裁切範圍或重拍。';
  }catch(e){
    $('ocrStatus').textContent=phase==='load'?'辨識模型載入失敗，請確認網路連線後重試；也可直接貼上文字。':'辨識失敗，請重試、調整範圍或貼上文字。原有文字未變更。';
    console.error('PaddleOCR '+phase,e);
    if(phase==='predict'&&paddlePromise){const previous=paddlePromise;paddlePromise=null;try{const ocr=await previous;await ocr.dispose();}catch{}}
  }finally{if(cv){cv.width=1;cv.height=1;}setScanBusy(false);}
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

