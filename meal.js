/* Meal workflow reuses the existing camera/crop screen, one photo at a time. */
const Meal=(()=>{
 let ctx=null,ingredient='',nutritionRaw='',draft=null,verified=null;
 const $=id=>document.getElementById(id);
 function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
 function anchor(text,url){const a=el('a',text);a.href=url;a.target='_blank';a.rel='noreferrer';return a;}
 const fmt=v=>v===null?'未提供':Number(v.toFixed(3)).toString();
 function label(text,control){const n=el('label',text);n.append(control);return n;}
 function numberInput(value){const n=el('input');n.type='number';n.min='0';n.step='any';n.inputMode='decimal';n.value=value||'';return n;}
 function select(values,value){const n=el('select');for(const [v,t] of values){const o=el('option',t);o.value=v;n.append(o);}n.value=value||'';return n;}
 function status(){
   $('mealIngredientStatus').textContent=ingredient?'已收錄成分表（文字已核對）':'尚未收錄';
   $('mealNutritionStatus').textContent=verified?'營養數值已確認':draft?'已辨識，尚待核對數值':'尚未收錄';
   $('mealIngredientRaw').textContent=ingredient||'尚無文字';
   $('mealNutritionRaw').textContent=nutritionRaw||'尚無文字';
   $('mealEvaluate').disabled=!ingredient||!verified||!ctx?.ready();
 }
 function invalidateResult(){ $('mealResult').replaceChildren();$('mealResult').hidden=true; }
 function renderNutrition(){
   const target=$('mealNutritionReview');target.replaceChildren();target.hidden=!draft;
   if(!draft)return;
   target.append(el('h3','確認營養數值'),el('p','空白代表未知；只填包裝確實標示的數值。錯誤單位及欄位不會自動移位。請逐項核對照片，含每份量、欄位順序與小數點。','hint'));
   for(const note of draft.notes)target.append(el('p',note,'meal-warning'));
   if(draft.orphans.length)target.append(el('p','未歸屬文字：'+draft.orphans.join('；'),'meal-warning'));
   const meta=el('div',undefined,'meal-fields');
   const serving=numberInput(draft.servingAmount),pack=numberInput(draft.packageServings);
   const su=select([['','請選擇'],['g','公克'],['ml','毫升']],draft.servingUnit);
   const bu=select([['','未確認／未標示'],['g','每100公克'],['ml','每100毫升']],draft.basisUnit);
   meta.append(label('每份量',serving),label('每份單位',su),label('包裝份數（選填）',pack),label('每100單位',bu));target.append(meta);
   const wrap=el('div',undefined,'meal-table-wrap'),table=el('table',undefined,'meal-table'),head=el('thead'),hr=el('tr');
   for(const t of ['營養項目','每份','每100單位'])hr.append(el('th',t));head.append(hr);table.append(head);
   const body=el('tbody');const inputRows=new Map();
   for(const [key,name,unit] of NutritionLabel.fields){
     const row=el('tr'),title=el('th',name+'（'+unit+'）');title.scope='row';row.append(title);
     const r=draft.rows[key],a=numberInput(r.serving),b=numberInput(r.hundred);
     a.setAttribute('aria-label',name+' 每份 '+unit);b.setAttribute('aria-label',name+' 每100單位 '+unit);
     for(const n of [a,b]){const td=el('td');td.append(n);row.append(td);}
     body.append(row);
     if(r.source||r.issue){const trace=el('tr'),td=el('td',(r.issue?r.issue+'｜':'')+(r.source||''),'meal-source');td.colSpan=3;trace.append(td);body.append(trace);}
     inputRows.set(key,{a,b,row});
   }
   table.append(body);wrap.append(table);target.append(wrap);
   const checks=el('div',undefined,'meal-checks');checks.setAttribute('role','status');target.append(checks);
   const verify=el('input');verify.type='checkbox';const vlabel=el('label',undefined,'check');vlabel.append(verify,' 我已對照原包裝逐項核對，包括留白欄位、份量、單位及所有提示。');
   const save=el('button','確認營養數值','primary');save.type='button';target.append(vlabel,save);
   function refresh(reset){
     if(reset){verified=null;verify.checked=false;invalidateResult();status();}
     draft.servingAmount=serving.value;draft.packageServings=pack.value;draft.servingUnit=su.value;draft.basisUnit=bu.value;
     for(const [k,r] of inputRows){draft.rows[k].serving=r.a.value;draft.rows[k].hundred=r.b.value;r.row.classList.remove('meal-invalid');}
     const issues=NutritionLabel.validate(draft);
     checks.replaceChildren();
     for(const issue of issues){checks.append(el('p',issue.message,issue.level==='error'?'meal-error':'meal-warning'));inputRows.get(issue.key)?.row.classList.add('meal-invalid');}
     const invalid=[serving,pack,...[...inputRows.values()].flatMap(r=>[r.a,r.b])].some(n=>!n.validity.valid);
     const missing=NutritionLabel.fields.filter(([k])=>draft.rows[k].serving===''&&draft.rows[k].hundred==='').map(x=>x[1]);
     if(missing.length)checks.append(el('p','仍未提供：'+missing.join('、')+'；不會視為零。','hint'));
     if(!issues.length&&!invalid)checks.append(el('p','未發現目前規則可辨識的數值異常，仍須對照照片。','hint'));
     save.disabled=!verify.checked||invalid||issues.some(i=>i.level==='error');
   }
   for(const n of [serving,pack,su,bu,...[...inputRows.values()].flatMap(r=>[r.a,r.b])])n.addEventListener('input',()=>refresh(true));
   verify.onchange=()=>{if(!verify.checked){verified=null;invalidateResult();status();}refresh(false);};
   save.onclick=()=>{refresh(false);if(save.disabled)return;verified=NutritionLabel.toData(draft);status();invalidateResult();if(!$('mealAmount').value&&verified.servingAmount)$('mealAmount').value=verified.servingAmount; $('mealBasis').value=verified.servingUnit||verified.per100Unit||'';save.textContent='營養數值已確認';};
   refresh(false);
 }
 function accept(kind,raw){
   if(kind==='ingredient'){
     const section=Labels.extractIngredientBody(raw);
     if(!section.hasHeader||!section.body)return '找不到成分表；請在配料前補上「成分：」，並保留原包裝警語。';
     ingredient=raw;
   }else if(kind==='nutrition'){
     nutritionRaw=raw;draft=NutritionLabel.parse(raw);verified=null;renderNutrition();
   }else return '無效掃描類型';
   invalidateResult();status();return null;
 }
 function evaluate(){
   if(!ingredient||!verified||!ctx.ready())return;
   const amount=Number($('mealAmount').value),basis=$('mealBasis').value,category=$('mealCategory').value;
   const target=$('mealResult');target.hidden=false;target.replaceChildren();
   if(!category||!basis||!$('mealAmount').value||!$('mealAmount').validity.valid||!Number.isFinite(amount)||amount<=0){target.append(el('p','請選擇食品類型、份量單位並輸入大於零的實際食用量。','meal-error'));return;}
   if(![verified.servingUnit,verified.per100Unit].includes(basis)){target.append(el('p','食用量單位和已確認標示不同；不假設密度或互換公克／毫升。','meal-error'));return;}
   target.append(el('h2','食品綜合評估'),el('p','本次食用量：'+amount+' '+(basis==='g'?'公克':'毫升')+'。分級只表示糖、鈉、飽和脂肪的濃度，不是健康總分。','hint'),el('p','分級依據：'+FoodAssessment.gradingName+'；僅作教育參考，非正式法規合規判定。','hint'));
   if((category==='drink'&&basis!=='ml')||(category!=='drink'&&basis!=='g'))target.append(el('p','食品類型與標示單位不適合直接套用該類含量門檻，僅顯示數值。','meal-warning'));
   const canGrade=(category==='drink'&&basis==='ml')||(category!=='drink'&&basis==='g');
   const unit=basis==='g'?'公克':'毫升', categoryLabel=$('mealCategory').selectedOptions?.[0]?.textContent||category;
   const exportLines=['讀配料｜營養評估','食品類型：'+categoryLabel,'本次食用量：'+amount+' '+unit,'分級依據：'+FoodAssessment.gradingName+'（教育參考，非正式法規合規判定）','', '營養素｜每100'+unit+'｜本次攝取｜含量分級'];
   if(!canGrade)exportLines.push('食品類型與標示單位不符，僅顯示數值。');
   const valueText=(v,u)=>v===null?'未提供':fmt(v)+' '+u;
   const tw=el('div',undefined,'meal-table-wrap'),table=el('table',undefined,'meal-table'),head=el('thead'),tr=el('tr');
   for(const x of ['項目','每100'+(basis==='g'?'公克':'毫升'),'本次攝取','含量分級'])tr.append(el('th',x));head.append(tr);table.append(head);
   const body=el('tbody');let high=[];
   for(const [k,name,u] of NutritionLabel.fields){
     const c=NutritionLabel.concentration(verified,k,basis),i=NutritionLabel.intake(verified,k,amount,basis),level=canGrade?FoodAssessment.level(k,c.value,basis):null;
     if(level==='high')high.push(name);
     exportLines.push(name+'｜'+valueText(c.value,u)+(c.derived?'*':'')+'｜'+valueText(i,u)+'｜'+(level?({low:'低',medium:'中',high:'高'})[level]:'未分級'));
     const r=el('tr');r.append(el('th',name+'（'+u+'）'),el('td',fmt(c.value)+(c.derived?'*':'')),el('td',fmt(i)));
     const td=el('td',level?({low:'低',medium:'中',high:'高'})[level]:'—',level?'meal-level '+level:'');if(!level)td.title=!FoodAssessment.thresholds[basis]?.[k]?'臺灣草案未對此項設定紅黃綠門檻':!canGrade?'食品類型與標示單位不符':'缺少有效數值';r.append(td);body.append(r);
   }
   table.append(body);tw.append(table);target.append(tw,el('p','* 依每份量換算；未提供的數值不以0代替。紅黃綠分級依每100公克（固體、半固體）或每100毫升（液體）之糖、鈉及飽和脂肪含量，低於低門檻為綠色，達高門檻為紅色，其餘為黃色。總脂肪等其他項目不分級；「—」表示未分級或資料不足。糖為總糖，不代表添加糖。','hint'));
   const guide=el('details');guide.append(el('summary','查看臺灣紅黃綠分級門檻（草案）'));
   const guideTable=el('table',undefined,'meal-table'),guideHead=el('thead'),guideRow=el('tr');
   for(const name of ['營養素','低（綠）','中（黃）','高（紅）'])guideRow.append(el('th',name));
   guideHead.append(guideRow);guideTable.append(guideHead);const guideBody=el('tbody');
   for(const [k,name,u] of NutritionLabel.fields){
     const t=FoodAssessment.thresholds[basis]?.[k];if(!t)continue;
     const r=el('tr');r.append(el('th',name+'（'+u+'）'),el('td','< '+t[0]),el('td',t[0]+' 至未滿 '+t[1]),el('td','≥ '+t[1]));guideBody.append(r);
   }
   guideTable.append(guideBody);const guideWrap=el('div',undefined,'meal-table-wrap');guideWrap.append(guideTable);
   guide.append(el('p','每100'+(basis==='g'?'公克（固體、半固體）':'毫升（液體）')+'的含量門檻。','hint'),guideWrap,anchor('食藥署官方分級圖表',FoodAssessment.sources.thresholdTable));target.append(guide);
   if(high.length)target.append(el('p','較高濃度項目：'+high.join('、')+'。可依食用量與同類產品比較。','meal-warning'));
   exportLines.push('* 依每份量換算。未提供不視為零。只對糖、鈉、飽和脂肪分級，總糖不等於添加糖。');
   if(high.length)exportLines.push('較高濃度項目：'+high.join('、')+'。可依食用量與同類產品比較。');
   exportLines.push('','本次攝取占每日參考值');
   target.append(el('h3','本次攝取占每日參考值'));
   for(const [k,name,u] of NutritionLabel.fields){
     const ref=FoodAssessment.refs[k],value=NutritionLabel.intake(verified,k,amount,basis);if(!ref||value===null)continue;
     const pct=value/ref*100;exportLines.push(name+'：'+fmt(pct)+'%（參考值 '+ref+' '+u+'）');
     const r=el('div',undefined,'meal-reference'),bar=el('progress');bar.max=100;bar.value=Math.min(100,pct);r.append(el('span',name+' '+fmt(pct)+'%（參考值 '+ref+' '+u+'）'),bar);target.append(r);
   }
   target.append(el('p','依臺灣《包裝食品營養標示應遵行事項》一般每日參考值（4歲以上），不等於個人營養目標。總糖及反式脂肪未列法定每日參考值，因此不計算其百分比；草案圖示的糖60公克基準不當作正式每日參考值。','hint'));
   exportLines.push('臺灣一般每日參考值（4歲以上），非個人營養目標；總糖及反式脂肪無法定每日參考值。','','已核對成分表與包裝警語',ingredient);
   const idx=ctx.index(),parsed=Labels.compareDetailed(ingredient,ingredient,idx).left;
   const official=new Map();
   for(const [alias,rows] of idx){for(const row of rows){const name=row['中文品名'];if(!name)continue;const key=Labels.additiveKey(name);if(!official.has(key))official.set(key,new Set());official.get(key).add(row);}}
   const matched=[],inferred=[];
   for(const [key,item] of parsed.entries){
     const rows=official.get(key);if(!rows)continue;
     (item.modes.has('詞庫斷詞（請核對分隔）')?inferred:matched).push({item,rows});
   }
   target.append(el('h3','配料與添加物'),el('p','直接比對到 '+matched.length+' 種添加物名稱；詞庫推定 '+inferred.length+' 種。此為名稱統計，不是風險分數。','hint'));
   exportLines.push('','配料與添加物','完整比對：'+matched.length+' 種；詞庫推定：'+inferred.length+' 種（不是風險分數）');
   for(const {item,rows} of [...matched,...inferred]){
     const detail=el('details'),categories=[...new Set([...rows].map(r=>r['類別']).filter(Boolean))];
     const isInferred=inferred.some(x=>x.item===item);
     exportLines.push(item.name+(isInferred?'（斷詞待核對）':'')+'｜'+categories.join('、')+'｜原文：'+[...item.sources].join('；'));
     detail.append(el('summary',item.name+(isInferred?'（斷詞待核對）':'')),el('p',categories.join('、')||'依官方資料核對用途'),el('p','原文：'+[...item.sources].join('；'),'hint'));
     const descriptions=ctx.aliases().get(Labels.clean(item.name))||[];
     for(const note of new Set(descriptions.map(r=>r['白話說明']).filter(Boolean)))detail.append(el('p',note));
     for(const row of rows){const value=String(row['使用食品範圍及限量']||'').replace(/<br\s*\/?>/gi,'\n');if(value)detail.append(el('p',value,'pre'));}
     detail.append(anchor('食品添加物法規','https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=L0040084'));target.append(detail);
   }
   const vitaminRefs=Labels.vitaminReferences(Labels.splitIngredientTokens(parsed.section.body),idx);
   if(vitaminRefs.length){target.append(el('h3','維生素類別（化學形式待核對）'));for(const ref of vitaminRefs){const detail=el('details');detail.append(el('summary',ref.name),el('p','原文：'+[...ref.originals].join('；')),el('p','相關品名示例：'+[...ref.examples].join('、')),el('p','不能推定實際化學形式或用途。','hint'));target.append(detail);}}
   if(vitaminRefs.length){exportLines.push('','維生素類別（化學形式待核對）');for(const ref of vitaminRefs)exportLines.push(ref.name+'｜原文：'+[...ref.originals].join('；'));}
   if(parsed.unresolved.length){exportLines.push('','待核對配料',...parsed.unresolved.map(item=>item.text+'｜'+item.reason));target.append(el('h3','待核對配料'));for(const item of parsed.unresolved)target.append(el('p',item.text+'｜'+item.reason,'meal-warning'));}
   exportLines.push('','個人警示與包裝原句');
   target.append(el('h3','個人警示與包裝原句'));
   const prefs=ctx.prefs(),rules=ctx.rules(),phrases=Labels.alertPhrases(ingredient);let hits=0;
   const alert=(name,words,source,rule=null)=>{for(const p of phrases){if(!(rule?Labels.alertRanges(p,rule):Labels.ranges(p,words)).length)continue;hits++;exportLines.push((rule?name+' · '+Labels.alertContext(p):name)+'｜'+p+(source?'｜來源：'+source:''));const box=el('div',undefined,'meal-warning');box.append(el('strong',rule?name+' · '+Labels.alertContext(p):name),el('p',p));if(source&&/^https:\/\//i.test(source))box.append(anchor('警示來源',source));target.append(box);}};
   for(const word of prefs.words)alert('我的關鍵詞：'+word,[word]);
   for(const r of rules)if(!prefs.disabled.includes(r['名稱']))alert(r['名稱']+'｜'+r['提醒文字'],[],r['來源網址'],r);
   if(!hits){exportLines.push('未比對到已啟用的警示，不代表不含過敏原。請核對原包裝。');target.append(el('p','未比對到已啟用的警示，不代表不含過敏原。請核對原包裝。','hint'));}
   target.append(el('h3','營養組成與均衡搭配'),el('p',FoodAssessment.advice[category]||FoodAssessment.advice.other));
   const checked=[...$('mealGroups').querySelectorAll('input:checked')].map(n=>n.value);
   const missing=ctx.foodGroups.filter(x=>!checked.includes(x));
   exportLines.push('','營養組成與均衡搭配',FoodAssessment.advice[category]||FoodAssessment.advice.other,checked.length?'本餐自行記錄：'+checked.join('、'):'尚未記錄整餐食物類別。');
   if(missing.length)exportLines.push('尚未勾選：'+missing.join('、')+'。不代表缺乏這些營養素。');
   target.append(el('p',checked.length?'本餐自行記錄：'+checked.join('、')+'。':'尚未記錄整餐食物類別。'));
   if(missing.length)target.append(el('p','尚未勾選：'+missing.join('、')+'。可依整餐或當日實際攝取及份量考量，不代表缺乏這些營養素。','hint'));
   target.append(el('p','不能從單一食品配料表或食物類別數量推定營養均衡程度。','hint'),anchor('國健署我的餐盤','https://www.hpa.gov.tw/Pages/List.aspx?nodeid=3821'));
   target.append(el('h3','使用說明與資料來源'),el('p','本工具為食品標示閱讀及營養教育用途，非醫療、診斷、個人飲食處方或食品安全／法規合規判定。OCR、資料庫及換算均可能出錯；原包裝與官方公告優先。添加物種類不代表風險，實際用量未知。過敏或疾病飲食需求請向專業人員確認。','hint'),anchor('臺灣紅黃綠分級草案（食藥署2026-04-10）',FoodAssessment.sources.grading),el('span','　'),anchor('臺灣食品營養標示規定',FoodAssessment.sources.daily),el('span','　'),anchor('臺灣食品營養宣稱規定（另有適用條件）',FoodAssessment.sources.claims));
   exportLines.push('','使用說明與資料來源','僅供標示閱讀及營養教育，非醫療、個人飲食處方、食品安全或法規合規判定。OCR、換算與比對可能有誤；添加物種類不代表風險，請核對原包裝。','臺灣紅黃綠分級草案：'+FoodAssessment.sources.grading,'臺灣營養標示：'+FoodAssessment.sources.daily,'臺灣營養宣稱：'+FoodAssessment.sources.claims,'食品添加物法規：https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=L0040084','國健署我的餐盤：https://www.hpa.gov.tw/Pages/List.aspx?nodeid=3821');
   ctx.appendResultActions(target,exportLines.join('\n'));
 }
 function mount(options){
   ctx=options;
   $('mealScanIngredient').onclick=()=>ctx.startScan('ingredient');
   $('mealScanNutrition').onclick=()=>ctx.startScan('nutrition');
   $('mealReset').onclick=()=>{if(!window.confirm('清除本次商品的成分與營養資料？'))return;ctx.cancelScan();ingredient='';nutritionRaw='';draft=null;verified=null;$('mealAmount').value='';$('mealBasis').value='';$('mealCategory').value='';for(const n of $('mealGroups').querySelectorAll('input'))n.checked=false;renderNutrition();invalidateResult();status();};
   for(const name of ctx.foodGroups){const n=el('input');n.type='checkbox';n.value=name;const l=el('label',undefined,'check');l.append(n,name);$('mealGroups').append(l);}
   for(const id of ['mealAmount','mealBasis','mealCategory','mealGroups'])$(id).addEventListener('input',invalidateResult);
   $('mealEvaluate').onclick=evaluate;status();
 }
 function snapshot(){
   return {ingredient,nutritionRaw,draft,amount:$('mealAmount').value,basis:$('mealBasis').value,category:$('mealCategory').value,groups:[...$('mealGroups').querySelectorAll('input:checked')].map(n=>n.value)};
 }
 function restore(s){
   if(!s||typeof s!=='object')return;
   ingredient=typeof s.ingredient==='string'?s.ingredient:'';
   nutritionRaw=typeof s.nutritionRaw==='string'?s.nutritionRaw:'';
   draft=nutritionRaw?NutritionLabel.parse(nutritionRaw):null;
   if(draft&&s.draft){
     for(const k of ['servingAmount','servingUnit','packageServings','basisUnit'])if(typeof s.draft[k]==='string')draft[k]=s.draft[k];
     for(const [k] of NutritionLabel.fields)for(const col of ['serving','hundred'])if(typeof s.draft.rows?.[k]?.[col]==='string')draft.rows[k][col]=s.draft.rows[k][col];
   }
   verified=null; // Reconfirm against the label after an unexpected reload.
   for(const [id,key] of [['mealAmount','amount'],['mealBasis','basis'],['mealCategory','category']])$(id).value=typeof s[key]==='string'?s[key]:'';
   for(const n of $('mealGroups').querySelectorAll('input'))n.checked=Array.isArray(s.groups)&&s.groups.includes(n.value);
   renderNutrition();invalidateResult();status();
 }
 function resetSession(){
   ingredient='';nutritionRaw='';draft=null;verified=null;
   for(const id of ['mealAmount','mealBasis','mealCategory'])$(id).value='';
   for(const n of $('mealGroups').querySelectorAll('input'))n.checked=false;
   renderNutrition();invalidateResult();status();
 }
 return {mount,accept,refresh:status,getConfirmed:()=>verified,snapshot,restore,resetSession};
})();
