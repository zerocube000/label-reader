/* Nutrition-only parser. Never infer an OCR number's row or unit. */
const NutritionLabel=(()=>{
 const fields=[['energy','熱量','kcal'],['protein','蛋白質','g'],['fat','脂肪','g'],['saturatedFat','飽和脂肪','g'],['transFat','反式脂肪','g'],['carbohydrate','碳水化合物','g'],['sugar','糖','g'],['sodium','鈉','mg'],['fiber','膳食纖維','g'],['polyols','糖醇','g']];
 const rowPattern=/^(熱量|蛋白質|飽和脂肪(?:酸)?|反式脂肪(?:酸)?|脂肪|碳水化合物|膳食纖維|糖醇|糖|鈉)\s*[:：]?\s*(.*)$/;
 const num='(?:\\d+(?:\\.\\d+)?|\\.\\d+)';
 const norm=s=>String(s||'').normalize('NFKC').replace(/\r/g,'').replace(/热量/g,'熱量').replace(/蛋白质/g,'蛋白質').replace(/饱和脂肪/g,'飽和脂肪').replace(/钠/g,'鈉').replace(/纤维/g,'纖維').replace(/包装/g,'包裝');
 const unit=s=>/^(?:大卡|千卡|kcal)$/i.test(s)?'kcal':/^(?:毫克|mg)$/i.test(s)?'mg':/^(?:毫升|ml)$/i.test(s)?'ml':/^(?:公克|克|g)$/i.test(s)?'g':null;
 const empty=()=>Object.fromEntries(fields.map(([k])=>[k,{serving:'',hundred:'',source:'',issue:''}]));
 function parse(raw){
   const original=norm(raw);
   const rows=empty(), notes=[], orphans=[];
   const lines=original.split('\n').map(s=>s.trim()).filter(Boolean);
   const heading=lines.findIndex(s=>/^(?:營養標示|營養模示|[學堂Y]養標示|营养标示|nutrition facts)/i.test(s));
   const use=heading>=0?lines.slice(heading):lines;
   if(heading<0)notes.push('未找到完整營養標示標題；請確認照片是營養標示。');
   const meta=use.join('\n');
   const serving=meta.match(new RegExp('每\\s*(?:一\\s*)?份\\s*量\\s*[:：]?\\s*('+num+')\\s*(公克|毫升|克|ml|g)','i'));
   const pack=meta.match(new RegExp('本包裝\\s*含\\s*('+num+')\\s*份','i'));
   const servingUnit=serving?unit(serving[2]):'';
   const cleanHeaders=meta.replace(/每\s*(?:一\s*)?份\s*量\s*[:：]?\s*\d+(?:\.\d+)?\s*(?:公克|毫升|克|ml|g)/gi,'').replace(/本包裝\s*含\s*\d+(?:\.\d+)?\s*份/g,'');
   const headerParts=[...cleanHeaders.matchAll(/每\s*100\s*(公克|毫升|克|ml|g)|每\s*(?:一\s*)?份(?!\s*量)|每日\s*參考值(?:百分比)?/gi)];
   const columns=[], basisUnits=new Set();
   for(const m of headerParts){const k=m[1]?'hundred':/每日/.test(m[0])?'percent':'serving';if(m[1])basisUnits.add(unit(m[1]));if(!columns.includes(k))columns.push(k);}
   const basisUnit=basisUnits.size===1?[...basisUnits][0]:'';
   const seen=new Set();
   for(const line of use){
     if(/^(?:有效日期|保存方式|保存方法|保存期限|成分|品名|製造商|進口商|過敏原)/.test(line))break;
     const m=rowPattern.exec(line);
     if(!m){
       if(/^\d|^(?:公克|毫克|大卡)/.test(line))orphans.push(line);
       continue;
     }
     const label=m[1].replace(/脂肪酸$/,'脂肪');
     const field=fields.find(x=>x[1]===label);if(!field)continue;
     const [k,,expected]=field, row=rows[k];
     if(seen.has(k)){row.serving='';row.hundred='';row.issue='重複項目，請人工核對';row.source+='\n'+line;continue;}
     seen.add(k);row.source=line;
     const tail=m[2].trim();
     if(!tail){row.issue='未讀到數值';continue;}
     // Entire row must consist only of explicit number/unit pairs or percentage cells.
     // A stray digit, less-than declaration, or wrong unit makes this row unassigned.
     const re=new RegExp('('+num+')\\s*(大卡|千卡|kcal|毫克|mg|公克|克|g|%)','gi');
     const matches=[...tail.matchAll(re)];
     const leftover=tail.replace(re,'').replace(/\s/g,'');
     if(leftover||!matches.length){row.issue='數值、單位或分隔不完整';continue;}
     if(!columns.length||basisUnits.size>1){row.issue='欄位標題不明，請手動填入';continue;}
     if(matches.length!==columns.length){row.issue='數值數量與欄位不符';continue;}
     let valid=true;
     for(let i=0;i<columns.length;i++){
       if(columns[i]==='percent'){if(matches[i][2]!=='%')valid=false;}
       else if(unit(matches[i][2])!==expected)valid=false;
     }
     if(!valid){row.issue='單位或欄位錯位';continue;}
     for(let i=0;i<columns.length;i++)if(columns[i]!=='percent')row[columns[i]]=matches[i][1];
   }
   if(!columns.length)notes.push('未辨識到每份／每100公克或毫升欄位標題；請手動填寫。');
   if(basisUnits.size>1)notes.push('每100單位互相衝突，請核對。');
   return {raw:original,servingAmount:serving?.[1]||'',servingUnit,packageServings:pack?.[1]||'',basisUnit,rows,notes,orphans,columns};
 }
 const number=s=>s!==''&&s!==null&&s!==undefined&&Number.isFinite(Number(s))?Number(s):null;
 const rounding=s=>{const m=String(s).match(/\.(\d+)$/);return .5*Math.pow(10,-(m?m[1].length:0));};
 function validate(d){
   const issues=[];
   const add=(key,message,level='error')=>issues.push({key,message,level});
   const serving=number(d.servingAmount),pack=number(d.packageServings);
   if(d.servingAmount!==''&&(!(serving>0)||!['g','ml'].includes(d.servingUnit)))add('servingAmount','每份量必須大於零並確認單位');
   if(d.packageServings!==''&&!(pack>0))add('packageServings','包裝份數必須大於零');
   const any=fields.some(([k])=>['serving','hundred'].some(c=>number(d.rows[k][c])!==null));
   if(!any)add('all','至少填入一項已核對營養數值');
   if(fields.some(([k])=>d.rows[k].hundred!=='')&&!['g','ml'].includes(d.basisUnit))add('basisUnit','請確認每100公克或毫升的基準');
   if(fields.some(([k])=>d.rows[k].serving!=='')&&(!(serving>0)||!['g','ml'].includes(d.servingUnit)))add('servingAmount','每份數值需搭配已確認的份量與單位');
   for(const [k,label,u] of fields){
     const row=d.rows[k];
     for(const col of ['serving','hundred']){
       const str=row[col],v=number(str);
       if(str!==''&&(v===null||v<0)){add(k,label+'：數值必須為非負數');continue;}
       if(v===null)continue;
       const limit=col==='serving'?(d.servingUnit==='g'?serving:null):(d.basisUnit==='g'?100:null);
       if(limit!==null&&limit>0&&u!=='kcal'&&v/(u==='mg'?1000:1)>limit+rounding(str)/(u==='mg'?1000:1))add(k,label+'：重量超過該欄食品重量');
     }
     const a=number(row.serving),b=number(row.hundred);
     if(a!==null&&b!==null&&serving>0&&d.servingUnit===d.basisUnit){
       const expected=b*serving/100;
       const tolerance=rounding(row.serving)+rounding(row.hundred)*serving/100+b*rounding(d.servingAmount)/100+1e-8;
       if(Math.abs(a-expected)>tolerance)add(k,label+'：兩欄換算不一致（每份推算約 '+Number(expected.toFixed(3))+' '+u+'），請核對','warning');
     }
   }
   for(const col of ['serving','hundred']){
     for(const [small,big] of [['saturatedFat','fat'],['transFat','fat'],['sugar','carbohydrate'],['polyols','carbohydrate']]){
       const x=d.rows[small][col],y=d.rows[big][col],a=number(x),b=number(y);
       if(a!==null&&b!==null&&a>b+rounding(x)+rounding(y))add(small,fields.find(f=>f[0]===small)[1]+'：高於對應總量');
     }
   }
   return issues;
 }
 // Preserve nulls, never replace missing OCR values with zero.
 function toData(d){
   const servingAmount=number(d.servingAmount),packageServings=number(d.packageServings),perServing={},per100={};
   for(const [k] of fields){perServing[k]=number(d.rows[k].serving);per100[k]=number(d.rows[k].hundred);}
   return {schemaVersion:1,verified:true,servingAmount,servingUnit:d.servingUnit,packageServings,per100Unit:d.basisUnit,perServing,per100};
 }
 function concentration(d,key,basis){
   if(d.per100Unit===basis&&d.per100[key]!==null)return {value:d.per100[key],derived:false};
   if(d.servingUnit===basis&&d.servingAmount>0&&d.perServing[key]!==null)return {value:d.perServing[key]*100/d.servingAmount,derived:true};
   return {value:null,derived:false};
 }
 function intake(d,key,amount,basis){
   if(d.servingUnit===basis&&d.servingAmount>0&&d.perServing[key]!==null)return d.perServing[key]*amount/d.servingAmount;
   const c=concentration(d,key,basis);return c.value===null?null:c.value*amount/100;
 }
 return {fields,parse,validate,toData,concentration,intake};
})();
if(typeof module!=='undefined')module.exports=NutritionLabel;
