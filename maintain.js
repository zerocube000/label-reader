'use strict';
const $=id=>document.getElementById(id);
const fields=['名稱','關鍵詞','提醒文字','來源網址'];
const aliases=['官方品名','辨識別名','白話說明'];
const inputs=['title','terms','message','url'];
let rules=[], aliasText='', ready=false;
function csv(rows){
  const cells=row=>row.map(s=>'"'+String(s||'').replaceAll('"','""')+'"').join(',');
  return '\uFEFF'+[cells(fields),...rows.map(r=>cells(fields.map(f=>r[f])))].join('\r\n');
}
function saveFile(blob,name){
  const url=URL.createObjectURL(blob),a=document.createElement('a'); a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function select(i){
  $('rule').value=String(i);
  inputs.forEach((id,j)=>$(id).value=rules[i]?.[fields[j]]||''); $('remove').disabled=!rules[i];
}
function list(i=-1){
  $('rule').replaceChildren(new Option('新增規則','-1'));
  rules.forEach((r,j)=>$('rule').add(new Option(r['名稱'],String(j)))); select(i);
}
$('rule').onchange=()=>select(Number($('rule').value));
function valid(row){return fields.every(f=>row[f]?.trim()) && row['關鍵詞'].split('|').every(s=>s.trim()) && /^https:\/\/[^/\s]+/.test(row['來源網址']);}
$('edit').onsubmit=e=>{
  e.preventDefault();if(!ready)return;
  let i=Number($('rule').value); const row=Object.fromEntries(fields.map((f,j)=>[f,$(inputs[j]).value.trim()]));
  if (!valid(row)||rules.some((r,j)=>r['名稱']===row['名稱']&&j!==i)) {$('status').textContent='請確認名稱不重複、關鍵詞完整，並填寫 HTTPS 來源網址。';return;}
  if (i<0)i=rules.length;rules[i]=row;list(i);$('status').textContent='已存入草稿。下載 ZIP 即可保留修改，重新發佈後會套用到網站。';
};
$('remove').onclick=()=>{const i=Number($('rule').value);if(i<0)return;rules.splice(i,1);list();$('status').textContent='已從本頁草稿移除。';};
$('getAlerts').onclick=()=>saveFile(new Blob([csv(rules)],{type:'text/csv;charset=utf-8'}),'alerts.csv');
$('getAliases').onclick=()=>saveFile(new Blob([aliasText],{type:'text/csv;charset=utf-8'}),'aliases.csv');
for (const [id,headers] of [['putAlerts',fields],['putAliases',aliases]]) {
  $(id).onchange=async e=>{
    const file=e.target.files[0];if(!file)return;
    try{
      const raw=await file.text();const rows=Labels.csv(raw);
      if(!rows.length || !headers.every(h=>h in rows[0])) throw Error();
      if(id==='putAlerts'){
        if(!rows.every(valid)||new Set(rows.map(r=>r['名稱'])).size!==rows.length)throw Error();
        rules=rows;list();
      }else{if(!rows.every(r=>r['官方品名'].trim()))throw Error();aliasText=raw;}
      $('status').textContent='已匯入 '+rows.length+' 列。下載 ZIP 可保留修改。';
    }catch{ $('status').textContent='匯入失敗。請核對 CSV 欄名、編碼與內容，原草稿仍保留。'; }
    e.target.value='';
  };
}
async function get(path) {const r=await fetch(path);if(!r.ok)throw Error(path);return r;}
$('pack').onclick=async()=>{
  $('pack').disabled=true;$('status').textContent='正在整理程式、資料和辨識模型…';
  try{
    const files=await (await get('files.json')).json(), archive={};
    await Promise.all(files.map(async file=>{archive[file]=new Uint8Array(await (await get(file)).arrayBuffer());}));
    archive['data/alerts.csv']=fflate.strToU8(csv(rules));archive['data/aliases.csv']=fflate.strToU8(aliasText);
    const packed=fflate.zipSync(archive,{level:1});saveFile(new Blob([packed],{type:'application/zip'}),'label-reader.zip');
    $('status').textContent='已產生網站 ZIP。解壓後請先閱讀 README.txt。';
  }catch{$('status').textContent='下載未完成，請檢查連線後重試。';}finally{$('pack').disabled=false;}
};
(async()=>{
  const [r,a]=await Promise.all([get('data/alerts.csv'),get('data/aliases.csv')]);
  rules=Labels.csv(await r.text());aliasText=await a.text();ready=true;list(rules.length?0:-1);
  $('pack').disabled=false;$('status').textContent='可下載目前版本，或先編輯草稿。離開前請下載需要保留的修改。';
})().catch(()=>{$('status').textContent='無法載入資料，請從網站網址開啟。';});

