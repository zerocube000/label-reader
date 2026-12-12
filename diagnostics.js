/* Lightweight local diagnostics. No raw OCR, photos, personal keywords, URLs or arbitrary error messages. */
(()=>{
 'use strict';
 const version='20261212-contrast1',key='label-reader.debug.v1',ttl=7200000,limit=24;
 let events=[],storageOK=true;
 try{const saved=JSON.parse(sessionStorage.getItem(key)||'null');if(saved&&Number.isFinite(saved.time)&&Date.now()-saved.time<=ttl&&Array.isArray(saved.events))events=saved.events.slice(-limit);}catch{storageOK=false;}
 const allowed=new Set(['page','mode','bytes','mime','width','height','backend','ios','detLimit','boxes','unplaced','medianHeight','columnSplit','layout','dictionary','changes','characters','error','secure','interrupted','file','line','column','navigation','source','reason','message','httpStatus','route','asset','upstream','cache','profile','goldRatio','redRatio','contrastLow','contrastHigh','scale','detected','recognized','meanScore']);
 const clean=(detail)=>Object.fromEntries(Object.entries(detail||{}).filter(([k,v])=>allowed.has(k)&&(v===null||['number','boolean','string'].includes(typeof v))).map(([k,v])=>[k,typeof v==='string'?v.slice(0,60):v]));
 function persist(){try{sessionStorage.setItem(key,JSON.stringify({time:Date.now(),events}));storageOK=true;}catch{storageOK=false;}}
 const $=id=>document.getElementById(id);
 function format(){
   const ua=navigator.userAgent||'unknown',ios=/iPad|iPhone|iPod/i.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
   return ['讀配料 '+version,'裝置：'+(ios?'iOS/iPadOS':'其他')+'｜'+(navigator.platform||'unknown'),'UA：'+ua.slice(0,240),'螢幕：'+screen.width+' × '+screen.height+'｜DPR '+(window.devicePixelRatio||1),'HTTPS：'+(window.isSecureContext?'yes':'no')+'｜相機 API：'+(navigator.mediaDevices?.getUserMedia?'yes':'no'),'網路：'+(navigator.onLine?'online':'offline')+'｜暫存：'+(storageOK?'OK':'unavailable'),'--- 最近操作（時間 UTC） ---',...events.map(e=>e.time+' '+e.code+(Object.keys(e.detail||{}).length?'\n  '+JSON.stringify(e.detail):''))].join('\n');
 }
 function render(){const out=$('debugOutput');if(out)out.textContent=format();}
 function record(code,detail={}){events.push({time:new Date().toISOString().slice(11,23),code:String(code).slice(0,40),detail:clean(detail)});events=events.slice(-limit);persist();if($('debugPanel')?.open)render();}
 function clear(){events=[];try{sessionStorage.removeItem(key);}catch{}render();}
 function errorName(e){const n=e?.name;return typeof n==='string'&&/^[A-Za-z][A-Za-z0-9]{0,50}$/.test(n)?n:'Error';}
 window.LabelDebug={record,clear,format};
 // Inspect only fixed OCR model endpoints, not arbitrary requests.
 const nativeFetch=window.fetch.bind(window);
 const known=new Map([
 ['/ocr-assets/v5/det.tar','static-det'],['/ocr-assets/v5/rec.tar','static-rec'],
 ['/paddlex/official_inference_model/paddle3.0.0/PP-OCRv5_mobile_det_onnx_infer.tar','direct-det'],
 ['/paddlex/official_inference_model/paddle3.0.0/PP-OCRv5_mobile_rec_onnx_infer.tar','direct-rec']
 ]);
 window.fetch=async function(input,options){
   let asset;
   try{const url=new URL(typeof input==='string'||input instanceof URL?input:input.url,location.href);
     if(url.origin===location.origin||url.hostname==='paddle-model-ecology.bj.bcebos.com')asset=known.get(url.pathname);
   }catch{}
   if(!asset)return nativeFetch(input,options);
   record('OCR-ASSET-START',{asset});
   try{
     const response=await nativeFetch(input,options);
     record(response.ok?'OCR-ASSET-HTTP':'OCR-ASSET-FAIL',{asset,httpStatus:response.status,upstream:response.headers.get('X-OCR-Upstream-Status')||'',cache:response.headers.get('X-OCR-Edge-Cache')||''});
     return response;
   }catch(e){record('OCR-ASSET-FAIL',{asset,error:errorName(e)});throw e;}
 };

 window.addEventListener('error',e=>{const src=e.filename||e.target?.src||e.target?.href||'';const file=String(src).split(/[?#]/)[0].split('/').pop().slice(0,60);record(e.error||e.message?'JS-ERROR':'RESOURCE-ERROR',{error:errorName(e.error),file,line:e.lineno||0,column:e.colno||0});},true);
 window.addEventListener('unhandledrejection',e=>record('PROMISE-ERROR',{error:errorName(e.reason)}));
 const nav=performance.getEntriesByType?.('navigation')?.[0]?.type||'unknown';
 record('BOOT',{navigation:nav});
 const panel=$('debugPanel');if(panel)panel.addEventListener('toggle',render);
 $('debugClear').onclick=()=>{clear();$('debugStatus').textContent='已清除除錯紀錄。';};
 $('debugCopy').onclick=async()=>{render();try{await navigator.clipboard.writeText(format());$('debugStatus').textContent='已複製，可貼給開發者。';}catch{const range=document.createRange();range.selectNodeContents($('debugOutput'));const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);$('debugStatus').textContent='無法自動複製，已選取文字，可手動複製或截圖。';}};
 render();
})();
