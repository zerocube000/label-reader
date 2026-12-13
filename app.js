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
let mealScanKind=null;
let scanSession=null;
const iosDevice=/iPad|iPhone|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
let activePage='home',scanPhase='',sessionReady=false;
const recoveryKey='label-reader.session.v1',recoveryTTL=2*60*60*1000;
const slots = {A:'', B:''};
const debug=(code,detail={})=>window.LabelDebug?.record(code,{page:activePage,mode:mealScanKind||'normal',...detail});
function persist() {
  try { localStorage.setItem(storeKey, JSON.stringify(prefs)); }
  catch { $('wordStatus').textContent = '此瀏覽器無法儲存，設定僅於本次開啟有效。'; }
}
function page(id) {
  activePage=id;debug('PAGE');
  for (const el of document.querySelectorAll('.page')) el.hidden = el.id !== id;
  for (const btn of document.querySelectorAll('nav [data-page]')) {
    if (btn.dataset.page === id) btn.setAttribute('aria-current','page');
    else btn.removeAttribute('aria-current');
  }
  window.scrollTo(0,0);
  if(id==='scan'||(mealScanKind&&id===scanOwner()))requestAnimationFrame(()=>drawCrop());
  checkpoint();
}
function compareScanMode(){return mealScanKind==='compareA'||mealScanKind==='compareB';}
function scanOwner(){return compareScanMode()?'compare':'meal';}
function navigate(id){
  if(working)return;
  if(mealScanKind&&id!==scanOwner()){
    if(!window.confirm('本次掃描尚未收錄，確定離開？已收錄資料會保留。'))return;
    closeMealScan();
  }
  page(id);
}
document.querySelectorAll('[data-page]').forEach(btn=>btn.onclick=()=>navigate(btn.dataset.page));
document.querySelector('[data-disclaimer]').onclick=()=>{navigate('home');if(!$('home').hidden)$('disclaimer').scrollIntoView({behavior:'smooth'});};
function link(label,url) {
  const el = node('a',label);
  try { const parsed = new URL(url); if (parsed.protocol === 'https:') el.href = parsed.href; } catch {}
  el.target = '_blank'; el.rel = 'noreferrer'; return el;
}
function highlight(el,raw,words,positions=null) {
  let offset = 0;
  el.replaceChildren();
  for (const [a,b] of (positions||Labels.ranges(raw,words))) {
    el.append(raw.slice(offset,a),node('mark',raw.slice(a,b))); offset=b;
  }
  el.append(raw.slice(offset));
}
function prefUI() {
  $('words').replaceChildren(); $('builtins').replaceChildren(); $('otherBuiltins').replaceChildren();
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
    label.append(check,rule['名稱']); $(rule['類別']==='食品過敏原'?'builtins':'otherBuiltins').append(label);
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
  dataReady=true; debug('DATA-READY'); prefUI(); enable(); drawCompare(); Meal.refresh();
  if(confirmed){render();$('result').hidden=false;}
}
function enable(){ $('confirm').disabled=!dataReady || working || !!mealScanKind || !$('draft').value.trim(); $('mealScanSave').disabled=working||!dataReady||!mealScanKind||!$('draft').value.trim(); }
function invalidate(){ if(!mealScanKind){confirmed=''; shareText=''; $('result').hidden=true; $('actionStatus').textContent='';} enable(); }
$('draft').oninput=()=>{ invalidate(); $('analysisStatus').textContent=mealScanKind?'文字已更新，請核對後收錄。':'文字已更新，請確認後分析。'; };
$('demo').onclick=()=>{ $('draft').value=demo; clearImage(); invalidate(); $('ocrStatus').textContent='請將成分與過敏原醒語一併拍清楚。'; $('analysisStatus').textContent='已載入示範標示，可以修改後分析。'; };
function plain(s){ return String(s||'').replace(/<\/?br\s*\/?>/gi,'\n').replace(/\r/g,'').trim(); }
function render() {
  if(!confirmed) return;
  const report=$('report'); report.replaceChildren(); const messages=[];
  const activeRules=rules.filter(r=>!prefs.disabled.includes(r['名稱']));
  const positions=Labels.mergeAlertRanges([...Labels.ranges(confirmed,prefs.words),...activeRules.flatMap(r=>Labels.alertRanges(confirmed,r))]);
  report.append(node('h3','已確認的包裝原文'));
  const original=node('div',undefined,'original'); highlight(original,confirmed,[],positions); report.append(original);
  const alertTitle=node('h3','警示與命中原句'); report.append(alertTitle);
  const phrases=Labels.alertPhrases(confirmed);
  function alertBox(title, matches, keywords, url, rule=null) {
    const box=node('div'); box.append(node('strong',title));
    for (const phrase of matches) { const quote=node('blockquote'); highlight(quote,phrase,keywords,rule?Labels.alertRanges(phrase,rule):null); box.append(quote); }
    if(url) box.append(link('查核警示來源',url));
    report.append(box); messages.push(title+'\n'+matches.join('\n'));
  }
  for (const word of prefs.words) {
    const matches=phrases.filter(s=>Labels.ranges(s,[word]).length);
    if(matches.length) alertBox('我的關鍵詞 · '+word,matches,[word]);
  }
  for (const rule of activeRules) {
    for (const s of phrases.filter(s=>Labels.alertRanges(s,rule).length)) {
      alertBox(rule['名稱']+' · '+Labels.alertContext(s)+'｜'+rule['提醒文字'],[s],[],rule['來源網址'],rule);
    }
  }
  if (!messages.length) { const msg='本次文字未比對到已啟用的警示，請核對包裝。'; report.append(node('p',msg)); messages.push(msg); }
  report.append(node('h3','臺灣食品添加物對照'));
  // ===== 食品添加物進階比對開始 =====

const records = new Map();
const candidateRecords = new Map();

// 1. 比對用文字正規化
// 不修改畫面上顯示的原始標示
const additiveKey = Labels.additiveKey;
const extractIngredientBody = raw => Labels.extractIngredientBody(raw,{allowBare:true});

const ingredientSection =
  extractIngredientBody(confirmed);


// 3. 清理配料分隔符號

const cleanedBody = ingredientSection.body

  // Shared tokenizer preserves internal chemical punctuation.
  .trim();

const tokens = Labels.splitIngredientTokens(cleanedBody);
const vitaminRefs=Labels.vitaminReferences(tokens,index);
if(!ingredientSection.body){report.append(node('p','尚未擷取到成分表：'+(ingredientSection.reason||'成分標題後沒有文字。')+' 請核對標題或重新裁切。','hint'));}


// 4. 第一階段：原本的完整詞彙比對

const unmatchedTokens = [];
const normalizedIndex=Labels.normalizedAdditiveIndex(index);

for (const token of tokens) {

  const direct=index.get(Labels.clean(token));
  const normalized=normalizedIndex.get(additiveKey(token));
  const uniqueNormalized=normalized&&new Set([...normalized].map(r=>additiveKey(r['中文品名']))).size===1?normalized:null;
  const matched=direct||uniqueNormalized;

  if (matched && matched.size) {

    for (const row of matched) {
      records.set(row, token);
    }

  } else {

    unmatchedTokens.push(token);
  }
}


// 5. 建立進階搜尋詞彙

const searchDictionary = [];

for (const [alias, rows] of index.entries()) {

  const normalized = additiveKey(alias);

  const chineseCount = (
    normalized.match(/\p{Script=Han}/gu) || []
  ).length;

  // 避免過短名稱造成大量誤判
  if (chineseCount < 3) continue;

  searchDictionary.push({
    key: normalized,
    alias,
    rows
  });
}

// 最長名稱優先
searchDictionary.sort(
  (a, b) => b.key.length - a.key.length
);


// 6. 第二階段：搜尋黏連的添加物名稱

// 只在有辨識到配料標題時執行，
// 避免誤把其他包裝說明中的文字當成配料。

if (ingredientSection.hasHeader) {

  for (const token of unmatchedTokens) {

    const normalizedToken = additiveKey(token);

    if (!normalizedToken) continue;

    const hits = [];

    for (const entry of searchDictionary) {

      let position = normalizedToken.indexOf(entry.key);

      while (position !== -1) {

        const end = position + entry.key.length;

        // 避免長名稱內的短名稱被重複命中
        const overlaps = hits.some(hit =>

          position < hit.end &&
          end > hit.start

        );

        if (!overlaps) {

          hits.push({
            start: position,
            end,
            entry
          });

        } else {

          // 相同區間可能對應多筆法規資料
          const sameSpan = hits.find(hit =>
            hit.start === position &&
            hit.end === end
          );

          if (sameSpan) {

            hits.push({
              start: position,
              end,
              entry
            });
          }
        }

        position = normalizedToken.indexOf(
          entry.key,
          position + 1
        );
      }
    }

    for (const hit of hits) {

      for (const row of hit.entry.rows) {

        // 已完整比對的添加物不必重複提示
        if (records.has(row)) continue;

        const name = row['中文品名'];

        if (!candidateRecords.has(name)) {

          candidateRecords.set(name, {
            name,
            aliases: new Set(),
            originals: new Set()
          });
        }

        const candidate = candidateRecords.get(name);

        candidate.aliases.add(hit.entry.alias);
        candidate.originals.add(token);
      }
    }
  }
}

// Missing the locant digit is a candidate, not a confirmed chemical name.
for(const token of unmatchedTokens){
  const key=Labels.missingNucleotideLocant(token);if(!key)continue;
  for(const row of normalizedIndex.get(key)||[]){
    if(records.has(row))continue;
    const name=row['中文品名'];
    if(!candidateRecords.has(name))candidateRecords.set(name,{name,aliases:new Set(),originals:new Set(),reasons:new Set()});
    const entry=candidateRecords.get(name);entry.aliases.add(name);entry.originals.add(token);
    if(!entry.reasons)entry.reasons=new Set();entry.reasons.add('OCR 可能遺失 5 位號，請核對原包裝');
  }
}
// ===== OCR 缺字候選比對開始 =====

// 1. 計算單字編輯差異

function singleEditType(observed, expected) {

  const a = [...observed];
  const b = [...expected];

  const difference = b.length - a.length;

  if (Math.abs(difference) > 1) {
    return null;
  }

  // 相同長度：判斷是否有一個錯字

  if (difference === 0) {

    let errors = 0;

    for (let i = 0; i < a.length; i++) {

      if (a[i] !== b[i]) {
        errors++;
      }

      if (errors > 1) return null;
    }

    return errors === 1
      ? 'OCR 可能有一個錯字'
      : null;
  }

  // 不同長度：判斷缺字或多字

  const shorter = a.length < b.length ? a : b;
  const longer = a.length < b.length ? b : a;

  let i = 0;
  let j = 0;
  let errors = 0;

  while (i < shorter.length && j < longer.length) {

    if (shorter[i] === longer[j]) {

      i++;
      j++;

    } else {

      errors++;
      j++;

      if (errors > 1) return null;
    }
  }

  if (i !== shorter.length) return null;

  return difference === 1
    ? 'OCR 可能遺失一個字'
    : 'OCR 可能多辨識一個字';
}


// 2. 搜尋資料庫中的候選名稱

if (ingredientSection.hasHeader) {

  for (const token of unmatchedTokens) {

    const observed = additiveKey(token);

    // 短詞過於容易誤判
    if (!/^\p{Script=Han}{3,}$/u.test(observed)) {
      continue;
    }

    // 已有完整的正規化名稱比對時，不再猜測

    const alreadyExact =
      [...candidateRecords.values()].some(
        candidate =>
          candidate.originals.has(token) &&
          [...candidate.aliases].some(
            alias => additiveKey(alias) === observed
          )
      );

    if (alreadyExact) continue;

    const possible = new Map();

    for (const entry of searchDictionary) {

      const expected = entry.key;

      if (!/^\p{Script=Han}{4,}$/u.test(expected)) {
        continue;
      }

      // 錯字比對至少要求五個字
      // 避免三、四字名稱大量誤配

      if (
        observed.length === expected.length &&
        observed.length < 5
      ) {
        continue;
      }

      // 至少具有相同的前兩字或後兩字

      const samePrefix =
        observed.slice(0, 2) === expected.slice(0, 2);

      const sameSuffix =
        observed.slice(-2) === expected.slice(-2);

      if (!samePrefix && !sameSuffix) {
        continue;
      }

      const reason =
        singleEditType(observed, expected);

      if (!reason) continue;

      for (const row of entry.rows) {

        const name = row['中文品名'];

        // 模糊搜尋僅使用正式中文名稱

        if (additiveKey(name) !== expected) {
          continue;
        }

        if (records.has(row)) continue;

        if (!possible.has(name)) {

          possible.set(name, {
            name,
            alias: entry.alias,
            reason
          });
        }
      }
    }


    // 3. 候選數量太多時，代表辨識不明確

    if (possible.size === 0 || possible.size > 5) {
      continue;
    }


    // 4. 排除不完整的子字串誤判

    // 例如：
    // 甲基纖維素鈉
    // 不應優先列為甲基纖維素

    for (const [name, candidate] of candidateRecords) {

      if (!candidate.originals.has(token)) {
        continue;
      }

      const partial = additiveKey(name);

      if (!observed.startsWith(partial)) {
        continue;
      }

      const suffix = observed.slice(partial.length);

      if (/^(鈉|鉀|鈣|鎂|銨|鋅)$/.test(suffix)) {

        candidate.originals.delete(token);

        if (candidate.originals.size === 0) {
          candidateRecords.delete(name);
        }
      }
    }


    // 5. 加入新的模糊比對結果

    for (const item of possible.values()) {

      if (!candidateRecords.has(item.name)) {

        candidateRecords.set(item.name, {
          name: item.name,
          aliases: new Set(),
          originals: new Set(),
          reasons: new Set()
        });
      }

      const candidate =
        candidateRecords.get(item.name);

      candidate.aliases.add(item.alias);

      candidate.originals.add(token);

      if (!candidate.reasons) {
        candidate.reasons = new Set();
      }

      candidate.reasons.add(item.reason);
    }
  }
}

// ===== OCR 缺字候選比對結束 =====
// 7. 開發者除錯資訊

console.log('配料區塊：', ingredientSection.body);

console.log('配料切割結果：', tokens);

console.log('完整比對結果：', [...records.keys()]);

console.log(
  '候選添加物：',
  [...candidateRecords.values()]
);

console.log('未完整比對詞彙：', unmatchedTokens);

// ===== 食品添加物進階比對結束 =====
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
 
// ===== 候選添加物顯示開始 =====

if (candidateRecords.size > 0) {

  report.append(
    node('h3', '疑似食品添加物（待核對）')
  );

  report.append(
    node(
      'p',
      '以下為系統依照辨識文字找到的候選物質。' +
      '可能存在標點遺失、文字黏連或缺字情況，' +
      '請對照原始包裝確認。',
      'hint'
    )
  );

  const candidateNames = [];

  for (const candidate of candidateRecords.values()) {

    const detail = node('details');

    // 取得該物質的完整官方資料
    const officialRows = [
      ...(index.get(Labels.clean(candidate.name)) || [])
    ].filter(
      row => row['中文品名'] === candidate.name
    );

    // 取得食品添加物分類
    const categories = [
      ...new Set(
        officialRows
          .map(row => row['類別'])
          .filter(Boolean)
      )
    ];

    // 1. 標題
    detail.append(
      node(
        'summary',
        candidate.name +
        ' · ' +
        (categories.join('、') || '食品添加物') +
        '（待核對）'
      )
    );


    // 2. 系統判斷依據
    detail.append(
      node('h3', '比對依據')
    );

    const reasons = candidate.reasons?.size
      ? [...candidate.reasons].join('、')
      : '文字黏連、符號差異或標點遺失';

    detail.append(
      node('p', reasons)
    );

    detail.append(
      node(
        'p',
        '資料庫命中名稱：' +
        [...candidate.aliases].join('、')
      )
    );


    // 3. 原始 OCR 文字
    detail.append(
      node('h3', '辨識原文')
    );

    for (const original of candidate.originals) {

      const quote = node('blockquote');

      highlight(
        quote,
        original,
        [...candidate.aliases]
      );

      detail.append(quote);
    }


    // 4. 白話說明
    const descriptions =
      aliases.get(
        Labels.clean(candidate.name)
      ) || [];

    const notes = [
      ...new Set(
        descriptions
          .map(row => row['白話說明'])
          .filter(Boolean)
      )
    ];

    detail.append(
      node('h3', '這是什麼？')
    );

    if (notes.length > 0) {

      for (const note of notes) {
        detail.append(node('p', note));
      }

    } else {

      detail.append(
        node(
          'p',
          '目前尚無白話說明，' +
          '可參考下方官方用途及法規資料。'
        )
      );
    }


    // 5. 添加物類別
    if (categories.length > 0) {

      detail.append(
        node('h3', '添加物類別')
      );

      detail.append(
        node('p', categories.join('、'))
      );
    }


    // 6. 官方使用範圍及限量
    for (const row of officialRows) {

      const regulation = node('details');

      regulation.append(
        node(
          'summary',
          '法規資訊｜' +
          (row['類別'] || candidate.name)
        )
      );

      let hasRegulation = false;

      for (const field of [
        '使用食品範圍及限量',
        '使用限制',
        '類別說明'
      ]) {

        const value = plain(row[field]);

        if (value) {

          hasRegulation = true;

          regulation.append(
            node('h3', field),
            node('p', value, 'pre')
          );
        }
      }

      if (hasRegulation) {
        detail.append(regulation);
      }
    }


    // 7. 資料來源
    detail.append(
      node('h3', '資料來源')
    );

    detail.append(
      link('食藥署食品添加物資料集', source)
    );

    detail.append('　');

    detail.append(
      link('食品添加物相關法規', law)
    );


    // 8. 提醒使用者仍需要人工確認
    detail.append(
      node(
        'p',
        '上述資訊僅為候選物質的說明，' +
        '不代表本食品確實含有此添加物，' +
        '也無法據此判斷實際添加量或是否符合法規。',
        'hint'
      )
    );

    report.append(detail);

    candidateNames.push(candidate.name);
  }


  // 9. 分享結果
  messages.push(
    '可能的添加物（待核對）：' +
    candidateNames.join('、')
  );
}

// ===== 候選添加物顯示結束 =====

  const sourceLine=node('p',undefined,'hint');
  sourceLine.append('資料擷取於 '+sourceDate+'。適用範圍須核對食品類別、實際用量與生效日。 ',link('食藥署開放資料',source),' · ',link('法規及生效日',law));
  report.append(sourceLine);
  if(vitaminRefs.length){
    report.append(node('h3','維生素類別（化學形式待核對）'));
    for(const ref of vitaminRefs){
      const detail=node('details');detail.append(node('summary',ref.name+'（未指定化學形式）'),node('p','原文：'+[...ref.originals].join('；')),node('p','資料庫中明確標示此維生素的相關品名示例：'+[...ref.examples].join('、')),node('p','僅提示維生素類別，不能推定實際添加物形式或用途。','hint'));report.append(detail);
    }
  }
  const exactNames=[...new Set([...records.keys()].map(r=>r['中文品名']))];
  const possibleNames=[...candidateRecords.keys()];
  debug('ADD-ANALYSIS',{hasHeader:ingredientSection.hasHeader,characters:ingredientSection.body.length,tokens:tokens.length,matched:exactNames.length,candidates:possibleNames.length,vitamins:vitaminRefs.length});
  shareText='讀配料｜已確認標示\n'+confirmed+'\n\n'+messages.join('\n\n')+'\n\n添加物對照（完整品名／別名）：'+(exactNames.join('、')||'未比對到')+(possibleNames.length?'\n疑似添加物（待核對）：'+possibleNames.join('、'):'')+(vitaminRefs.length?'\n維生素類別（化學形式待核對）：'+vitaminRefs.map(r=>r.name).join('、'):'')+'\n'+law;
}
$('confirm').onclick=()=>{if(mealScanKind)return;confirmed=$('draft').value.trim(); if(!confirmed)return; render(); $('result').hidden=false; $('result').scrollIntoView({behavior:'smooth'});};
// Shared result export: no network upload; native sharing runs on a user tap.
async function copyResultText(text,status){
  if(!text)return;
  try{await navigator.clipboard.writeText(text);status.textContent='結果已複製。';}
  catch{status.textContent='請手動複製以下結果。';window.prompt('請複製以下結果',text);}
}
async function shareResultText(text,status){
  if(!text)return;
  if(!navigator.share)return copyResultText(text,status);
  try{await navigator.share({text});}
  catch(e){if(e?.name!=='AbortError')return copyResultText(text,status);}
}
function appendResultActions(target,text){
  const actions=node('div',undefined,'actions'),status=node('p',undefined,'hint');
  status.setAttribute('role','status');
  const share=node('button','分享結果'),copy=node('button','複製結果');
  share.type=copy.type='button';
  share.onclick=()=>shareResultText(text,status);copy.onclick=()=>copyResultText(text,status);
  actions.append(share,copy);target.append(actions,status);
}
$('copy').onclick=()=>copyResultText(shareText,$('actionStatus'));
$('share').onclick=()=>shareResultText(shareText,$('actionStatus'));
let imageURL='', crop={x:0,y:0,w:1,h:1}, drag=null;
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const preview=$('cropPreview');
console.info('讀配料版本：20261213-resultshare1（PaddleOCR）');
const minimum=.025;
let paddlePromise=null;
function setScanBusy(busy){
  working=busy;
  for(const button of document.querySelectorAll('[data-direct-input]'))button.disabled=busy;
  for(const id of ['cameraOpen','album','demo','draft','samplePhoto','resetCrop','runOCR']) $(id).disabled=busy;
  preview.setAttribute('aria-disabled',String(busy));
  for(const id of ['mealScanCancel','compareScanCancel','mealScanIngredient','mealScanNutrition','mealReset','mealEvaluate']) $(id).disabled=busy;
  if(!busy)Meal.refresh();
  $('album').closest('label').classList.toggle('file-busy',busy);
  enable();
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
  try{preview.setPointerCapture?.(e.pointerId);}catch{}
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
  setScanBusy(true);invalidate();$('draft').value='';clearImage();scanPhase='image';debug('IMG-START',{bytes:file.size||0,mime:file.type||'unknown'});checkpoint();
  $('analysisStatus').textContent='請先辨識或輸入標示文字，再確認分析。';
  $('ocrStatus').textContent='正在載入照片…';
  try{
    imageURL=URL.createObjectURL(file);const img=$('photo');
    // Some mobile browsers reject decode() for an otherwise readable camera image.
    await new Promise((resolve,reject)=>{
      img.onload=()=>{img.onload=null;img.onerror=null;resolve();};
      img.onerror=()=>{img.onload=null;img.onerror=null;reject(Error('image load failed'));};
      img.src=imageURL;
      if(img.complete&&img.naturalWidth){img.onload=null;img.onerror=null;resolve();}
    });
    if(!img.naturalWidth||!img.naturalHeight)throw Error('invalid image');
    debug('IMG-READY',{width:img.naturalWidth,height:img.naturalHeight});
    const ratio=Math.min(1,(iosDevice?960:1200)/Math.max(img.naturalWidth,img.naturalHeight));
    preview.width=Math.max(1,Math.round(img.naturalWidth*ratio));preview.height=Math.max(1,Math.round(img.naturalHeight*ratio));
    preview.hidden=false;$('cropControls').hidden=false;$('stage').classList.add('editing-photo');
    drawCrop();$('ocrStatus').textContent='可直接拖曳框線調整範圍，再按「辨識文字」。';
  }catch(e){clearImage();$('ocrStatus').textContent='無法讀取照片，請改選清楚的 JPG／PNG。';debug('IMG-FAIL',{error:e?.name||'Error'});console.error(e);}
  finally{scanPhase='';setScanBusy(false);checkpoint();}
}
// Use the same pinned SDK and model; retry only when loading/initializing fails.
const sdkSources=[
  {name:'jsdelivr',url:'https://cdn.jsdelivr.net/npm/@paddleocr/paddleocr-js@0.4.2/+esm'},
  {name:'esm-sh',url:'https://esm.sh/@paddleocr/paddleocr-js@0.4.2'}
];
let preferredSDK=0,preferWasm=iosDevice;
function ocrFailureDetail(error){
  const name=typeof error?.name==='string'&&/^[A-Za-z][A-Za-z0-9]{0,50}$/.test(error.name)?error.name:'Error';
  // Initialization does not receive label text. Preserve useful error phrases only;
  // do not store URLs, paths, quoted values or unclassified arbitrary messages.
  const msg=String(error?.message||'');
  const patterns=[
    ['dynamic-import',/dynamically imported module|importing a module script|module script|module specifier|failed to resolve module/i],
    ['fetch',/failed to fetch|fetch failed|networkerror|network error|load failed|network request/i],
    ['wasm-init',/webassembly|wasm|compileerror|instantiate|simd|no available backend/i],
    ['gpu-init',/webgpu|gpu adapter|gpu device|requestadapter|requestdevice/i],
    ['model-resource',/model|inference\.onnx|inference\.yml|archive|tar file|checksum/i],
    ['missing-api',/is not a function|is not defined|cannot read properties|undefined|null/i],
    ['memory',/out of memory|memory allocation|allocation failed/i],
    ['cors',/cors|cross.origin|access.control.allow.origin/i],
    ['http',/http|status code|response status/i]
  ];
  const reason=patterns.find(([,re])=>re.test(msg))?.[0]||'unclassified';
  // Match only known developer-facing message fragments, not arbitrary input.
  const fragments=['Failed to fetch dynamically imported module','Importing a module script failed','Failed to fetch','NetworkError','Load failed','no available backend found','WebAssembly','Cannot read properties of undefined','Cannot read properties of null','is not a function','is not defined','out of memory','WebGPU','CORS'];
  const detail=fragments.find(s=>msg.toLowerCase().includes(s.toLowerCase()))||'';
  const status=msg.match(/(?:HTTP|status(?: code)?)\s*[:=]?\s*([45]\d\d)\b/i)?.[1];
  return {error:name,reason,...(detail?{message:detail}:{}),...(status?{httpStatus:Number(status)}:{})};
}
async function loadOCRSDK(importModule=(url)=>import(url)){
  let last;
  for(const i of [preferredSDK,1-preferredSDK]){
    const src=sdkSources[i];debug('OCR-SDK-START',{source:src.name});
    try{
      const sdk=await importModule(src.url);
      if(typeof sdk?.PaddleOCR?.create!=='function')throw new TypeError('PaddleOCR.create is not a function');
      preferredSDK=i;debug('OCR-SDK-READY',{source:src.name});return {PaddleOCR:sdk.PaddleOCR,index:i,source:src.name};
    }catch(e){last=e;debug('OCR-SDK-FAIL',{source:src.name,...ocrFailureDetail(e)});}
  }
  throw last||new Error('SDK load failed');
}
// Both verified model archives are deployed as same-origin static assets.
function modelOptions(){
  return {textDetectionModelName:'PP-OCRv5_mobile_det',textRecognitionModelName:'PP-OCRv5_mobile_rec',
    textDetectionModelAsset:{url:location.origin+'/ocr-assets/v5/det.tar'},
    textRecognitionModelAsset:{url:location.origin+'/ocr-assets/v5/rec.tar'}};
}
async function initializePaddle(loadSDK=loadOCRSDK){
  $('ocrStatus').textContent='正在載入文字辨識程式…';
  const {PaddleOCR,index,source}=await loadSDK();
  const backends=preferWasm?['wasm']:['auto','wasm'];
  let last;
  for(const backend of backends){
    debug('OCR-MODEL-START',{source,backend,route:'static'});
    $('ocrStatus').textContent='正在準備網站內建辨識模型（首次載入約21 MB）…';
    try{
      const ocr=await PaddleOCR.create({lang:'ch',ocrVersion:'PP-OCRv5',...modelOptions(),...(iosDevice||backend==='wasm'?{textDetectionBatchSize:1,textRecognitionBatchSize:1}:{}),ortOptions:{backend,numThreads:1}});
      preferWasm=backend==='wasm';debug('OCR-MODEL-READY',{source,backend,route:'static'});return ocr;
    }catch(e){
      last=e;const info=ocrFailureDetail(e);
      debug('OCR-MODEL-FAIL',{source,backend,route:'static',...info});
      if(['fetch','http','cors','model-resource'].includes(info.reason))break;
      if(backend==='auto')debug('OCR-BACKEND-FALLBACK',{backend:'wasm',route:'static'});
    }
  }
  preferredSDK=1-index;
  throw last||new Error('Model initialization failed');
}
async function getPaddle(){
  if(!paddlePromise){
    paddlePromise=initializePaddle().catch(e=>{paddlePromise=null;throw e;});
  }
  return paddlePromise;
}
async function releasePaddle(){
  const previous=paddlePromise;paddlePromise=null;
  if(previous){try{const ocr=await previous;await ocr.dispose();debug('OCR-RELEASED');}catch(e){debug('OCR-RELEASE-FAIL',{error:e?.name||'Error'});console.warn('OCR disposal failed',e?.name);}}
}
$('runOCR').onclick=async()=>{
  if(working||!imageURL||drag)return;
  if($('draft').value.trim()&&!window.confirm('重新辨識會取代目前的校正文字，是否繼續？'))return;
  setScanBusy(true);invalidate();scanPhase='ocr';debug('OCR-START',{ios:iosDevice});checkpoint();
  $('ocrStatus').textContent=paddlePromise?'正在準備文字辨識…':'首次使用需下載辨識模型，請保持網路連線。';
  let phase='prepare',cv;
  try{
    const r=sourceCrop(),maxSide=iosDevice?2200:3200,maxPixels=iosDevice?3000000:6000000;
    const scale=Math.min(1,maxSide/Math.max(r.w,r.h),Math.sqrt(maxPixels/(r.w*r.h)));
    cv=document.createElement('canvas');cv.width=Math.max(1,Math.round(r.w*scale));cv.height=Math.max(1,Math.round(r.h*scale));
    const ctx=cv.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,cv.width,cv.height);
    ctx.drawImage($('photo'),r.x,r.y,r.w,r.h,0,0,cv.width,cv.height);
    debug('OCR-PREPARE-OK',{width:cv.width,height:cv.height});phase='load';const ocr=await getPaddle();phase='predict';debug('OCR-PREDICT',{width:cv.width,height:cv.height,detLimit:Math.min(iosDevice?1600:2560,Math.max(cv.width,cv.height))});
    $('ocrStatus').textContent='正在辨識文字…';
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const [result]=await ocr.predict(cv,{textDetLimitSideLen:Math.min(iosDevice?1600:2560,Math.max(cv.width,cv.height)),textDetLimitType:'max',textRecScoreThresh:0});
    if(!Array.isArray(result?.items))throw Error('Invalid OCR result');
    debug('OCR-RAW',{boxes:result.items.length});
    // ===== OCR 文字版面重組開始 =====

const text = (function rebuildOCRText(items) {

  // 1. 基礎工具
  const median = values => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted.length
      ? sorted[Math.floor(sorted.length / 2)]
      : 1;
  };

  const key = value =>
    value.normalize('NFKC').replace(/\s+/g, '');

  // 保留原始 OCR 結果，供開發時除錯
  window.__labelOCRDebug = iosDevice?null:items;

  const raw = items.filter(
    item => typeof item.text === 'string' && item.text.trim()
  );

  const boxes = [];
  const unplaced = [];

  // 2. 取得每個文字框的座標
  for (const item of raw) {

    const text = item.text.trim();

    let poly = Array.from(
      item.poly || item.box || item.points || []
    );

    // 相容平面座標陣列
    if (poly.length >= 8 && poly.every(Number.isFinite)) {
      poly = Array.from(
        { length: Math.floor(poly.length / 2) },
        (_, i) => [poly[2 * i], poly[2 * i + 1]]
      );
    }

    const points = poly
      .map(p => [p?.[0] ?? p?.x, p?.[1] ?? p?.y])
      .filter(p => p.every(Number.isFinite));

    // 無座標的文字保留，不直接刪除
    if (points.length < 2) {
      unplaced.push(text);
      continue;
    }

    const xs = points.map(p => p[0]);
    const ys = points.map(p => p[1]);

    const x1 = Math.min(...xs);
    const x2 = Math.max(...xs);
    const y1 = Math.min(...ys);
    const y2 = Math.max(...ys);

    if (x2 <= x1 || y2 <= y1) {
      unplaced.push(text);
      continue;
    }

    boxes.push({
      text,
      x1,
      x2,
      y1,
      y2,
      w: x2 - x1,
      h: y2 - y1,
      cy: (y1 + y2) / 2
    });
  }

  // 如果沒有有效座標，保留原始辨識順序
  if (!boxes.length) {
    return raw.map(item => item.text.trim()).join('\n');
  }

  // 以文字框高度中位數作為動態判斷基準
  const h = median(boxes.map(box => box.h));

  // 3. 定義食品標示關鍵詞

  const ingredient =
    /^(?:成分|配料|內容物|内容物|ingredients)(?:[:：]|[（(])/i;

  const nutrient =
    /^(?:熱量|热量|蛋白質|蛋白质|脂肪|碳水化合物|鈉|钠)(?:$|[:：\d])/;

  const nutritionHeader =
    /^(?:營養標示|营养标示|營養成分|营养成分|nutritionfacts)/i;

  const serving =
    /^(?:每一份量|每份量|本包裝含|本包装含|每份|每100)/;

  // 4. 尋找成分表與營養標示的位置

  const ingredientAnchor = boxes.find(
    box => ingredient.test(key(box.text))
  );

  const labels = boxes.filter(
    box => nutrient.test(key(box.text))
  );

  // 找出水平位置相近的一組營養項目
  const cluster = labels
    .map(a =>
      labels.filter(b => Math.abs(a.x1 - b.x1) <= 2 * h)
    )
    .sort((a, b) => b.length - a.length)[0] || [];

  // 5. 自動判斷是否需要左右分欄

  let split = null;
  let nutritionOnRight = false;

  if (mealScanKind!=='nutrition' && ingredientAnchor && cluster.length >= 3) {

    const nx = median(cluster.map(box => box.x1));
    const ix = ingredientAnchor.x1;

    const span =
      Math.max(...boxes.map(box => box.x2)) -
      Math.min(...boxes.map(box => box.x1));

    // 確定兩個區塊在水平位置上有足夠差距
    if (Math.abs(nx - ix) > Math.max(3 * h, 0.14 * span)) {

      nutritionOnRight = nx > ix;

      const rightStart = nutritionOnRight
        ? Math.min(...cluster.map(box => box.x1))
        : ix;

      const cut = rightStart - 0.25 * h;

      const left = boxes.filter(
        box => box.x1 < cut && box.x2 <= cut + 0.5 * h
      );

      const right = boxes.filter(
        box => box.x1 >= cut
      );

      // 確認左右文字確實存在於相近的垂直位置
      // 避免將上下排列的標示誤判為左右兩欄
      const overlap = left.filter(a =>
        right.some(b => Math.abs(a.cy - b.cy) <= h)
      );

      if (overlap.length >= 2 && right.length >= 3) {
        split = cut;
      }
    }
  }

  // 6. 將同一行的文字框合併

  function rowsOf(group) {

    const rows = [];

    const sorted = [...group].sort(
      (a, b) => a.cy - b.cy || a.x1 - b.x1
    );

    for (const box of sorted) {

      const candidates = rows
        .filter(row => {

          // 判斷文字是否位於相近的垂直位置
          const sameHeight =
            Math.abs(row.cy - box.cy) <= (mealScanKind==='nutrition' ? 0.45 : 0.8) * h;

          // 避免把上下兩行誤合併
          const noOverlap = row.items.every(a => {

            const overlap =
              Math.min(a.x2, box.x2) -
              Math.max(a.x1, box.x1);

            return overlap <= 0.18 * Math.min(a.w, box.w);
          });

          return sameHeight && noOverlap;
        })
        .sort(
          (a, b) =>
            Math.abs(a.cy - box.cy) -
            Math.abs(b.cy - box.cy)
        );

      if (candidates.length) {

        const row = candidates[0];

        row.items.push(box);
        row.cy = median(row.items.map(item => item.cy));

      } else {

        rows.push({
          cy: box.cy,
          items: [box]
        });
      }
    }

    // 同一行依左至右排列
    return rows
      .sort((a, b) => a.cy - b.cy)
      .map(row => ({

        cy: row.cy,

        text: row.items
          .sort((a, b) => a.x1 - b.x1)
          .reduce((output, box, i, array) => {

            if (i === 0) return box.text;

            const previous = array[i - 1];
            const gap = box.x1 - previous.x2;

            // 距離較大的文字區塊保留空格
            const separator =
              gap > 0.6 * h ||
              (
                /[A-Za-z0-9]$/.test(output) &&
                /^[A-Za-z0-9]/.test(box.text)
              )
                ? ' '
                : '';

            return output + separator + box.text;

          }, '')
      }));
  }

  // 7. 定義各類食品標示的段落起點

  const heading =
    /^(?:品名|商品名稱|商品名称|成分|配料|內容物|内容物|過敏原|过敏原|有效日期|保存方法|保存期限|原產地|原产地|進口商|进口商|製造商|制造商|淨重|净重|地址|電話|电话|本(?:產|产|商)品(?:含|可能|不含|亦)|本產線|本产线)/;

  // 這些段落允許將連續的換行文字重新接合
  const proseStart =
    /^(?:品名|商品名稱|商品名称|成分|配料|內容物|内容物|過敏原|过敏原|本(?:產|产|商)品(?:含|可能|不含|亦)|本產線|本产线)/;

  // 8. 重組一般食品標示文字

  function prose(group) {

    const rows = rowsOf(group);
    const output = [];

    let join = false;
    let table = false;
    let previousY = null;

    for (const row of rows) {

      const k = key(row.text);

      // 遇到營養標示時，保留後續的逐行排列
      if (nutritionHeader.test(k) || serving.test(k)) {

        table = true;
        join = false;
        output.push(row.text);

      // 遇到新的食品標示段落
      } else if (heading.test(k)) {

        table = false;
        join = proseStart.test(k);
        output.push(row.text);

      // 合併成分、品名與警語的自然換行
      } else if (
        !table &&
        join &&
        output.length &&
        previousY !== null &&
        row.cy - previousY <= 2.2 * h
      ) {

        const last = output.length - 1;

        const separator =
          /[A-Za-z0-9]$/.test(output[last]) &&
          /^[A-Za-z0-9]/.test(row.text)
            ? ' '
            : '';

        output[last] += separator + row.text;

      } else {

        output.push(row.text);

        if (!table) join = false;
      }

      previousY = row.cy;
    }

    // 將接合後的警語及其他資訊重新分段
    return output
      .join('\n')
      .replace(
        /([^\n])(?=(?:本(?:產|产|商)品(?:含|可能含|不含|亦含)|過敏原(?:資訊|信息|警語)|过敏原(?:资讯|信息|警语)|有效日期|保存方法|保存期限|進口商|进口商|淨重|净重)[:：]?)/g,
        '$1\n'
      );
  }

  // 9. 營養標示保留表格的逐行結構

  function table(group) {

    return rowsOf(group)
      .map(row => row.text)
      .join('\n');
  }

  // 10. 組合最終辨識結果

  let blocks;

  if (mealScanKind==='nutrition') {
    blocks=[table(boxes)];
  } else if (split === null) {

    // 單欄標示，或只有營養標示
    blocks = [
      !ingredientAnchor && cluster.length >= 3
        ? table(boxes)
        : prose(boxes)
    ];

  } else if (nutritionOnRight) {

    // 成分表在左，營養標示在右
    blocks = [
      prose(boxes.filter(box => box.x1 < split)),
      table(boxes.filter(box => box.x1 >= split))
    ];

  } else {

    // 成分表在右，營養標示在左
    blocks = [
      prose(boxes.filter(box => box.x1 >= split)),
      table(boxes.filter(box => box.x1 < split))
    ];
  }

  // 保留無法判定座標的文字
  if (unplaced.length) {
    blocks.push(unplaced.join('\n'));
  }

  let finalText = blocks
  .filter(Boolean)
  .join('\n\n');

// 自動轉換為臺灣繁體中文
try {
  if (window.OpenCC) {

    const converter = window.OpenCC.Converter({
      from: 'cn',
      to: 'tw'
    });

    finalText = converter(finalText);

  } else {
    console.warn('OpenCC 尚未載入');
  }

} catch (error) {
  console.warn('繁體中文轉換失敗', error);
}
// ===== 食品配料標點符號修復開始 =====

function repairIngredientPunctuation(raw) {

  // 1. 一般食品配料詞庫
  // 此詞庫僅用於斷詞，不代表這些物質都是添加物

  const commonIngredients = Labels.commonIngredients;


  // 2. 添加物用途名稱
  // 這些屬於分類標題，不一定是個別物質

  const categoryWords = Labels.categoryWords;


  // 3. 比對文字正規化
  // 僅用於搜尋，不改變原始文字

  function wordKey(value) {

    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[‐‑‒–—−]/g, '-')
      .replace(/[’‘′＇]/g, "'");
  }


  // 4. 建立共用斷詞詞庫

  const dictionary = new Set();

  function addWord(value, allowShort = false) {

    const word = wordKey(value);

    if (!word) return;

    // 排除含有複雜標點的名稱
    if (!/^[\p{Script=Han}a-z0-9'%-]+$/u.test(word)) {
      return;
    }

    const hanCount = (
      word.match(/\p{Script=Han}/gu) || []
    ).length;

    if (!allowShort && hanCount < 3) return;

    dictionary.add(word);

    // 相容 OCR 遺失 D-、L- 連字號的情況
    // 不修改輸出的物質名稱

    if (/^(?:dl|d|l)-/.test(word)) {
      dictionary.add(
        word.replace(/^(dl|d|l)-/, '$1')
      );
    }

    // 相容 5'-、5- 或 5 等符號差異

    if (/^5'?-?(?=[鳥次])/.test(word)) {

      dictionary.add(
        word.replace(/^5'?-?/, '5')
      );

      dictionary.add(
        word.replace(/^5'?-?/, '5-')
      );
      dictionary.add(word.replace(/^5'?-?/, "5'-"));
    }
  }


  // 加入一般配料

  for (const word of commonIngredients) {
    addWord(word, true);
  }
// OCR 易錯片段保護詞庫
// 僅保護斷詞邊界，不作為添加物確認依據

const protectedOCRWords = Labels.protectedOCRWords;

for (const word of protectedOCRWords) {
  addWord(word);
}
  // 加入分類標題

  for (const word of categoryWords) {
    addWord(word, true);
  }

  // 加入現有的官方添加物與別名資料庫

  for (const alias of index.keys()) {
    addWord(alias);
  }


  // 5. 依照第一個字建立搜尋索引
  // 避免每次都掃描整個添加物資料庫

  const buckets = new Map();

  for (const word of dictionary) {

    const first = word[0];

    if (!buckets.has(first)) {
      buckets.set(first, []);
    }

    buckets.get(first).push(word);
  }

  for (const list of buckets.values()) {

    list.sort(
      (a, b) => b.length - a.length
    );
  }


  // 6. 記錄本次修復內容

  const changes = [];


  // 7. 動態規劃斷詞

  function repairRun(original) {

    const input = wordKey(original);

    // 避免異常長文字造成運算負擔
    if (
      input.length < 4 ||
      input.length > 2000 ||
      input.length !== original.length
    ) {
      return original;
    }

    const n = input.length;
    const dp = Array(n + 1).fill(null);

    dp[n] = {
      unknown: 0,
      count: 0,
      ways: 1,
      next: n,
      known: false
    };

    for (let i = n - 1; i >= 0; i--) {

      // 預設保留無法辨識的原始字元

      let best = {
        unknown: dp[i + 1].unknown + 1,
        count: dp[i + 1].count + 1,
        ways: dp[i + 1].ways,
        next: i + 1,
        known: false
      };

      const words =
        buckets.get(input[i]) || [];

      for (const word of words) {

        if (!input.startsWith(word, i)) {
          continue;
        }

        const end = i + word.length;
        const tail = dp[end];

        if (!tail) continue;

        const candidate = {
          unknown: tail.unknown,
          count: tail.count + 1,
          ways: tail.ways,
          next: end,
          known: true
        };

        // 優先減少未知文字
        // 其次優先保留較長的完整詞彙

        const better =
          candidate.unknown < best.unknown ||
          (
            candidate.unknown === best.unknown &&
            candidate.count < best.count
          );

        const equal =
          candidate.unknown === best.unknown &&
          candidate.count === best.count;

        if (better) {

          best = candidate;

        } else if (equal) {

          best.ways = Math.min(
            2,
            best.ways + candidate.ways
          );
        }
      }

      dp[i] = best;
    }


    // 如果有多種同樣合理的斷詞方式，
    // 就保留原文，不任意選擇。

    if (dp[0].ways > 1) {
      return original;
    }


    // 8. 重建斷詞結果

    const parts = [];
    let position = 0;

    while (position < n) {

      const entry = dp[position];

      parts.push({
        text: original.slice(
          position,
          entry.next
        ),
        known: entry.known
      });

      position = entry.next;
    }


    // 9. 只在合理的詞彙邊界補上頓號

    let output = '';

    for (let i = 0; i < parts.length; i++) {

      const current = parts[i];
      const previous = parts[i - 1];

      if (i > 0) {

        const bothKnown =
          previous.known &&
          current.known;

        // 若附近有未知文字，
        // 保守處理，避免切斷不完整的化學名稱

        const previousUnknown =
          i >= 2 &&
          !parts[i - 2].known;

        const nextUnknown =
          i + 1 < parts.length &&
          !parts[i + 1].known;

        if (
          bothKnown &&
          !previousUnknown &&
          !nextUnknown
        ) {

          if (
            categoryWords.has(previous.text)
          ) {

            // 分類標題後使用冒號
            // 不自行猜測原本括號的範圍

            output += '：';

          } else {

            output += '、';
          }
        }
      }

      output += current.text;
    }


    if (output !== original) {

      changes.push({
        before: original,
        after: output,
        unknownCharacters: dp[0].unknown
      });
    }

    return output;
  }


  // 10. 尋找配料區塊的起點

  const start =
    /(?:^|[\n。；;·•‧．.，,、])\s*(?:成分|配料|內容物|内容物|原料|ingredients)\s*(?:[（(][^）)\n]{1,30}[）)])?\s*[:：]/i
      .exec(raw);

  // 未找到明確配料標題時，不自動斷詞

  if (!start) {
    return raw;
  }

  const bodyStart =
    start.index + start[0].length;

  const remaining =
    raw.slice(bodyStart);


  // 11. 找出配料表的結束位置

  const stop =
    /請勿吞食|全素可食|苯?酮尿症患者|過敏原資訊|過敏原警語|本產品(?:含|不含|可能含|亦含)|營養標示|營養模示|有效日期|保存方法|保存期限|消費者服務專線|國內負責廠商|製造商|進口商|淨重/i
      .exec(remaining);

  const bodyEnd = stop
    ? bodyStart + stop.index
    : raw.length;


  // 12. 僅修復配料區塊

  let body = raw.slice(
    bodyStart,
    bodyEnd
  );

  // 保留原有逗號、括號及其他分隔符號
  // 僅處理其中黏連的詞彙

  body = body.replace(
    /[^、，,；;。．·•‧（）()\[\]【】：:\s]+/gu,
    repairRun
  );


  // 13. 將警語與其他資訊獨立分行

  let suffix = raw.slice(bodyEnd);

  const headings =
    /請勿吞食|全素可食|苯?酮尿症患者|過敏原資訊|過敏原警語|本產品(?:含|不含|可能含|亦含)|消費者服務專線|保存方法|保存期限|有效日期/g;

  suffix = suffix.replace(
    headings,
    (match, offset, sourceText) => {

      if (
        offset === 0 ||
        sourceText[offset - 1] === '\n'
      ) {
        return match;
      }

      return '\n' + match;
    }
  );


  // 14. 組合最終結果

  const prefix = raw.slice(0, bodyStart);

  const separator =
    suffix &&
    !body.endsWith('\n') &&
    !suffix.startsWith('\n')
      ? '\n'
      : '';

  const output =
    prefix + body + separator + suffix;


  // 15. 保留除錯資訊

  window.__labelOCRPunctuation = iosDevice?null:{
    before: raw,
    after: output,
    changes
  };

  console.log('配料斷詞詞庫數量：', dictionary.size);

  debug('OCR-PUNCT',{dictionary:dictionary.size,changes:changes.length});
  console.log('標點修復數量：', changes.length);

  console.table(changes);

  return output;
}


// 執行配料標點修復

if(mealScanKind!=='nutrition') finalText = repairIngredientPunctuation(finalText);

// ===== 食品配料標點符號修復結束 =====
  // 開發用除錯資訊，不顯示於使用者介面
  debug('OCR-LAYOUT',{boxes:boxes.length,unplaced:unplaced.length,medianHeight:Math.round(h*100)/100,columnSplit:split===null?null:Math.round(split*100)/100,layout:split===null?'single':'double'});
  console.log('OCR 版面分析', {
    detectedBoxes: boxes.length,
    unplacedBoxes: unplaced.length,
    medianHeight: h,
    columnSplit: split,
    layout: split === null ? '單欄' : '雙欄'
  });

  console.log('OCR 重組結果：', finalText);

  return finalText;

})(result.items);

// ===== OCR 文字版面重組結束 =====
    debug(text?'OCR-OK':'OCR-EMPTY',{characters:text?.length||0});
    if(text){
      $('draft').value=text;$('analysisStatus').textContent=mealScanKind==='nutrition'?'請核對營養項目、欄位、數值、小數點及單位，再收錄。':compareScanMode()?'請核對成分表，再按「收錄為商品 '+mealScanKind.slice(-1)+'」。若未讀到成分標題，可於收錄時確認。':'請逐字核對原包裝，包含裁切範圍外的過敏原警語，再確認分析。';
      $('ocrStatus').textContent='辨識完成，請核對文字。若辨識效果不佳，可重拍或重新裁切後再辨識。';
    }else $('ocrStatus').textContent='未讀到文字，原有文字未變更。請調整裁切範圍或重拍。';
  }catch(e){
    $('ocrStatus').textContent=phase==='load'?'辨識資源初始化失敗，請換網路或重新整理後重試；也可直接貼上文字。':phase==='prepare'?'照片前處理失敗，請重新選取照片或縮小裁切範圍。':'辨識失敗，請重試、調整範圍或貼上文字。原有文字未變更。';
    debug(phase==='load'?'OCR-LOAD-FAIL':phase==='prepare'?'OCR-PREPARE-FAIL':'OCR-PREDICT-FAIL',phase==='load'?ocrFailureDetail(e):{error:e?.name||'Error'});
    console.error('PaddleOCR '+phase,e);
    if(phase==='predict')await releasePaddle();
  }finally{
    if(cv){cv.width=1;cv.height=1;}
    // Save recognized text before model disposal; an OS reload may bypass finally.
    scanPhase='';checkpoint();
    if(iosDevice){$('ocrStatus').textContent+='（正在釋放辨識資源）';const message=$('ocrStatus').textContent.replace('（正在釋放辨識資源）','');await releasePaddle();$('ocrStatus').textContent=message;}
    setScanBusy(false);checkpoint();
  }
};

/* Live still capture. No microphone or recording; permission only on a user tap. */
let liveStream=null,cameraEpoch=0,cameraActive=false,cameraCapturing=false;
const cameraVideo=$('cameraVideo');
function stopLiveCamera(){
  if(!cameraActive)return;
  cameraActive=false;cameraEpoch++;cameraCapturing=false;
  if(liveStream){for(const track of liveStream.getTracks())track.stop();liveStream=null;}
  cameraVideo.pause();cameraVideo.srcObject=null;cameraVideo.hidden=true;
  $('liveCamera').hidden=true;$('stage').hidden=false;$('cameraTake').disabled=true;
  setScanBusy(false);
}
function cameraError(error){
  const messages={
    NotAllowedError:'未取得相機權限。請在瀏覽器的網站設定允許相機，或使用手機相機拍攝後從相簿選圖。',
    NotFoundError:'找不到可使用的相機。請改用相簿選圖。',
    NotReadableError:'相機目前無法使用，可能正被其他 App 占用。請關閉其他相機 App 後重試。',
    OverconstrainedError:'裝置不支援要求的相機設定。請先用手機相機拍攝，再從相簿選圖。',
    SecurityError:'瀏覽器安全設定限制相機。請使用 HTTPS 網址或改用相簿選圖。'
  };
  return messages[error?.name]||'目前瀏覽器無法開啟即時相機。請先用手機相機拍攝，再從相簿選圖。';
}
function syncCameraReady(){
  $('cameraTake').disabled=!cameraActive||cameraCapturing||!liveStream||cameraVideo.readyState<2||!cameraVideo.videoWidth||!cameraVideo.videoHeight;
}
cameraVideo.addEventListener('loadeddata',syncCameraReady);
cameraVideo.addEventListener('canplay',syncCameraReady);
async function openLiveCamera(){
  if(working||cameraActive)return;
  cameraActive=true;const ticket=++cameraEpoch;debug('CAM-REQUEST');
  setScanBusy(true);$('liveCamera').hidden=false;$('stage').hidden=true;
  $('cameraTake').disabled=true;$('cameraStatus').textContent='正在開啟相機，請允許相機權限。';
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){
    debug('CAM-UNSUPPORTED',{secure:window.isSecureContext});
    $('cameraStatus').textContent='目前瀏覽器或網址不支援即時相機，請取消後，先用手機相機拍攝，再從相簿選圖。';return;
  }
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:iosDevice?1920:2560},height:{ideal:iosDevice?1440:1920}}});
    if(!cameraActive||ticket!==cameraEpoch){for(const track of stream.getTracks())track.stop();return;}
    liveStream=stream;debug('CAM-GRANTED');
    for(const track of stream.getVideoTracks())track.addEventListener('ended',()=>{
      if(!cameraActive||ticket!==cameraEpoch)return;
      debug('CAM-ENDED');$('cameraStatus').textContent='相機已停止，請取消後重新拍照，或從相簿選圖。';
      $('cameraTake').disabled=true;cameraVideo.hidden=true;
    },{once:true});
    cameraVideo.muted=true;cameraVideo.playsInline=true;cameraVideo.srcObject=stream;cameraVideo.hidden=false;
    await cameraVideo.play();
    if(!cameraActive||ticket!==cameraEpoch)return;
    $('cameraStatus').textContent='請將食品標示對焦清楚，再按「拍下照片」。';syncCameraReady();
  }catch(e){
    if(!cameraActive||ticket!==cameraEpoch)return;
    if(liveStream){for(const track of liveStream.getTracks())track.stop();liveStream=null;}
    cameraVideo.srcObject=null;cameraVideo.hidden=true;$('cameraTake').disabled=true;
    $('cameraStatus').textContent=cameraError(e);
    debug('CAM-FAIL',{error:e?.name||'Error'});console.warn('Live camera unavailable',e?.name);
  }
}
async function captureLiveCamera(){
  if(!cameraActive||cameraCapturing||$('cameraTake').disabled)return;
  const ticket=cameraEpoch;cameraCapturing=true;syncCameraReady();
  const canvas=document.createElement('canvas');
  try{
    canvas.width=cameraVideo.videoWidth;canvas.height=cameraVideo.videoHeight;
    if(!canvas.width||!canvas.height)throw Error('empty frame');
    const context=canvas.getContext('2d');
    if(!context)throw Error('canvas unavailable');
    context.drawImage(cameraVideo,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.95));
    if(!cameraActive||ticket!==cameraEpoch)return;
    if(!blob)throw Error('empty photo');
    debug('CAM-CAPTURE',{width:canvas.width,height:canvas.height,bytes:blob.size||0});stopLiveCamera();await scan(blob);
  }catch(e){
    if(cameraActive&&ticket===cameraEpoch){cameraCapturing=false;syncCameraReady();$('cameraStatus').textContent='拍攝失敗，請重新拍攝，或取消後從相簿選圖。';}
    debug('CAM-CAPTURE-FAIL',{error:e?.name||'Error'});console.warn('Camera capture failed',e?.name);
  }finally{canvas.width=1;canvas.height=1;}
}
$('cameraOpen').onclick=openLiveCamera;
$('cameraTake').onclick=captureLiveCamera;
$('cameraCancel').onclick=()=>{debug('CAM-CANCEL');stopLiveCamera();};

window.addEventListener('pagehide',stopLiveCamera);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopLiveCamera();});

$('album').onchange=e=>{const file=e.target.files?.[0];e.target.value='';if(file)scan(file);};
$('samplePhoto').onclick=async()=>{try{const response=await fetch('example.png');if(!response.ok)throw Error();await scan(await response.blob());}catch{$('ocrStatus').textContent='無法載入範例照片。';}};
// Direct inputs: do not change the active scanner or discard drafts until a file is selected.
let pendingDirectPick=null;
function directOwner(kind){return kind.startsWith('compare')?'compare':'meal';}
function showInlinePhoto(show){$('scanWorkspace').querySelector('.columns > article').hidden=!show;}
function scrollInline(){ $(compareScanMode()?'compareInlineScanner':'mealInlineScanner').scrollIntoView({behavior:'smooth',block:'start'}); }
function openDirectInput(kind,action){
  if(working||$(directOwner(kind)).hidden)return;
  if(action==='text'){
    const wasSame=mealScanKind===kind;
    if(!startMealScan(kind,false))return;
    if(!wasSame&&!compareScanMode()){
      const raw=$(kind==='ingredient'?'mealIngredientRaw':'mealNutritionRaw').textContent;
      if(raw&&raw!=='尚無文字')$('draft').value=raw;
      enable();
    }
    showInlinePhoto(false);
    $('draft').focus({preventScroll:true});$('draft').scrollIntoView({behavior:'smooth',block:'center'});
    return;
  }
  if(action==='camera'&&$('cameraOpen')){
    if(!startMealScan(kind,false))return;
    showInlinePhoto(true);scrollInline();$('cameraOpen').click();return;
  }
  const picker=$('directPhotoPicker');
  pendingDirectPick={kind,owner:directOwner(kind)};
  picker.value='';
  if(action==='camera')picker.setAttribute('capture','environment');else picker.removeAttribute('capture');
  // Keep click in the user gesture for mobile native file pickers.
  picker.click();
}
function makeDirectActions(kind){
  const group=node('div',undefined,'direct-input-actions');
  for(const [action,label] of [['camera','拍照'],['album','相簿'],['text','貼上文字']]){
    const b=node('button',label,action==='camera'?'primary':'');
    b.type='button';b.dataset.directInput=action;b.disabled=working;
    b.setAttribute('aria-label',(kind.startsWith('compare')?'商品 '+kind.slice(-1):kind==='ingredient'?'成分表':'營養標示')+'：'+label);
    b.onclick=()=>openDirectInput(kind,action);group.append(b);
  }
  return group;
}
$('directPhotoPicker').addEventListener('cancel',()=>{pendingDirectPick=null;});
$('directPhotoPicker').onchange=e=>{
  const pending=pendingDirectPick,file=e.target.files?.[0];
  pendingDirectPick=null;e.target.value='';
  if(!file||!pending||working||$(pending.owner).hidden)return;
  if(!startMealScan(pending.kind,false))return;
  showInlinePhoto(true);scrollInline();scan(file);
};

function drawCompare(){
  $('slots').replaceChildren();$('diff').replaceChildren();
  const comparison=Labels.compareDetailed(slots.A,slots.B,index);
  const parsed={A:comparison.left,B:comparison.right};
  for(const key of ['A','B']){
    const c=node('article',undefined,'card');c.append(node('h2','商品 '+key));
    const info=parsed[key];
    const original=node('div',info.section.body||'尚未擷取到配料表。','original');
    original.id='slot'+key;original.tabIndex=-1;c.append(node('p','擷取的成分表','hint'),original);
    if(slots[key]){
      const raw=node('details');raw.append(node('summary','查看完整包裝原文'),node('div',slots[key],'original'));c.append(raw);
      if(!info.section.hasHeader)c.append(node('p',info.section.reason,'hint'));
    }
    c.append(makeDirectActions('compare'+key));
    if(slots[key]){const remove=node('button','清除商品 '+key);remove.type='button';remove.onclick=()=>{if(working)return;if(!window.confirm('清除商品 '+key+'？'))return;if(mealScanKind==='compare'+key)closeMealScan();slots[key]='';drawCompare();};c.append(remove);}
    $('slots').append(c);
  }
  if(!slots.A||!slots.B){$('diff').append(node('p','加入兩份已校正的標示後，即可比較配料。'));return;}
  if(!dataReady){$('diff').append(node('p','食品詞庫尚未載入，暫不進行比較。'));return;}
  if(!comparison.left.section.hasHeader||!comparison.right.section.hasHeader||!comparison.left.section.body||!comparison.right.section.body){
    $('diff').append(node('p','至少一個商品沒有可定位的成分表。請核對原文，並在配料前補上「成分：」再加入比較。'));return;
  }
  const exportLines=['讀配料｜兩包比較','', '商品 A｜成分表',parsed.A.section.body,'','商品 B｜成分表',parsed.B.section.body,''];
  ['兩包都讀到','只在商品 A 讀到','只在商品 B 讀到'].forEach((title,i)=>{
    exportLines.push(title+'：'+(comparison.groups[i].map(e=>e.name).join('、')||'無'));
    $('diff').append(node('h3',title));
    const chips=node('div',undefined,'chips');
    for(const entry of comparison.groups[i]){
      const btn=node('button',entry.name);
      btn.onclick=()=>{
        for(const key of ['A','B']){
          const raw=parsed[key].section.body;
          const words=entry[key]?[...entry[key].sources]:[];
          highlight($('slot'+key),raw,words);
        }
        $('slot'+(i===2?'B':'A')).focus();
      };
      if([entry.A,entry.B].some(e=>e?.modes.has('詞庫斷詞（請核對分隔）')))btn.title='詞庫斷詞結果，請核對原始標示';
      else if([entry.A,entry.B].some(e=>e&&[...e.sources].some(s=>Labels.clean(s)!==Labels.clean(entry.name))))btn.title='名稱已正規化或使用詞庫別名；點選回看原文';
      chips.append(btn);
    }
    if(!comparison.groups[i].length)chips.textContent='無';$('diff').append(chips);
  });
  const inferred=comparison.groups.flat().filter(e=>[e.A,e.B].some(v=>v?.modes.has('詞庫斷詞（請核對分隔）')));
  if(inferred.length){
    exportLines.push('','詞庫斷詞結果（請核對分隔）');
    const detail=node('details');detail.append(node('summary','詞庫斷詞結果（請核對分隔）'));
    for(const e of inferred){
      const lines=['A','B'].filter(k=>e[k]?.modes.has('詞庫斷詞（請核對分隔）')).map(k=>k+'：'+[...e[k].sources].join('、'));
      detail.append(node('p',e.name+'｜'+lines.join('；')));exportLines.push(e.name+'｜'+lines.join('；'));
    }
    $('diff').append(detail);
  }
  for(const key of ['A','B']){
    if(!parsed[key].unresolved.length)continue;
    const detail=node('details');detail.open=true;
    detail.append(node('summary','商品 '+key+' 待核對片段（不列入確定比較）'));
    exportLines.push('','商品 '+key+' 待核對片段（不列入確定比較）');
    for(const item of parsed[key].unresolved){detail.append(node('p',item.text+'｜'+item.reason));exportLines.push(item.text+'｜'+item.reason);}
    $('diff').append(detail);
  }
  $('diff').append(node('p','僅比較擷取的成分表；同一正式品名及可正規化的名稱合併。詞庫斷詞可能有誤，點選配料回看原文。「只在某包讀到」不代表另一包不含，尤其有待核對或 OCR 缺漏時。','hint'));
  exportLines.push('','僅比較已擷取的成分表，不包含營養數值及過敏原警語。「只在某包讀到」不代表另一包不含；請核對原包裝及斷詞結果。');
  appendResultActions($('diff'),exportLines.join('\n'));
}
for(const key of ['A','B']) $('set'+key).onclick=()=>{ slots[key]=confirmed; drawCompare(); page('compare'); };
function updateMealScanMode(){
  const comparing=compareScanMode();
  $('mealInlineScanner').hidden=!mealScanKind||comparing;
  $('compareInlineScanner').hidden=!comparing;
  $('compareScanMessage').textContent=comparing?'辨識商品 '+mealScanKind.slice(-1)+' 的成分表':'';
  $('mealScanSave').textContent=comparing?'收錄為商品 '+mealScanKind.slice(-1):'收錄至營養評估';
  $('mealScanSave').hidden=!mealScanKind;$('confirm').hidden=!!mealScanKind;
  $('demo').hidden=!!mealScanKind;$('samplePhoto').hidden=!!mealScanKind;
  $('mealScanMessage').textContent=mealScanKind==='nutrition'?'辨識營養標示':'辨識成分表及警語';
  $('draftLabel').textContent=mealScanKind==='nutrition'?'營養標示文字':'配料與包裝警語';
  $('cropHint').textContent=mealScanKind==='nutrition'?'拖曳框線，只保留完整營養標示、份量與欄位標題。':'拖曳四角或邊線調整範圍，請保留完整成分與過敏原警語。';
  enable();
}
// Keep the independent scan page's draft, image URL, crop and result intact.
function saveScanSession(){
  scanSession={draft:$('draft').value,ocrStatus:$('ocrStatus').textContent,analysisStatus:$('analysisStatus').textContent,imageURL,crop:{...crop},width:preview.width,height:preview.height,visible:!preview.hidden};
  // Detach the URL from clearImage without revoking it; the snapshot owns it.
  imageURL='';clearImage();
}
function restoreScanSession(){
  const saved=scanSession;scanSession=null;
  if(!saved)return;
  $('draft').value=saved.draft;$('ocrStatus').textContent=saved.ocrStatus;$('analysisStatus').textContent=saved.analysisStatus;
  if(saved.imageURL){
    imageURL=saved.imageURL;crop={...saved.crop};preview.width=saved.width;preview.height=saved.height;
    const img=$('photo'),expected=imageURL;
    img.onload=()=>{img.onload=null;img.onerror=null;if(imageURL===expected)drawCrop();};
    img.onerror=()=>{img.onload=null;img.onerror=null;if(imageURL===expected){clearImage();$('ocrStatus').textContent='先前照片無法恢復，請重新選圖；文字草稿仍保留。';}};
    img.src=imageURL;preview.hidden=!saved.visible;$('cropControls').hidden=!saved.visible;$('stage').classList.toggle('editing-photo',saved.visible);
    if(img.complete&&img.naturalWidth)drawCrop();
  }
}
function startMealScan(kind,scroll=true){
  if(working)return false;
  if(mealScanKind){
    if(mealScanKind===kind){if(scroll)scrollInline();return true;}
    if(!window.confirm('目前辨識尚未收錄，確定改掃另一項標示？'))return false;
    closeMealScan();
  }
  saveScanSession();mealScanKind=kind;
  $(compareScanMode()?'compareWorkspaceHost':'mealWorkspaceHost').append($('scanWorkspace'));
  $('draft').value=compareScanMode()?slots[kind.slice(-1)]:'';updateMealScanMode();checkpoint();
  $('ocrStatus').textContent='請拍照、選擇相簿照片，或貼上已核對的標示文字。';
  $('analysisStatus').textContent=compareScanMode()?'核對後收錄為商品 '+kind.slice(-1)+'。':'核對後按「收錄至營養評估」。';
  showInlinePhoto(true);if(scroll)scrollInline();return true;
}
function closeMealScan(){
  if(!mealScanKind)return;
  clearImage();mealScanKind=null;showInlinePhoto(true);
  $('scanWorkspaceHome').append($('scanWorkspace'));restoreScanSession();updateMealScanMode();checkpoint();
}
$('mealScanSave').onclick=()=>{
  if(working||!dataReady||!mealScanKind||!$('draft').value.trim())return;
  const kind=mealScanKind,raw=$('draft').value.trim(),comparing=compareScanMode();
  if(comparing){
    const capture=Labels.compareCapture(raw);
    if(capture.status==='invalid'){
      $('analysisStatus').textContent=capture.reason;
      debug('COMPARE-SAVE-BLOCK',{reason:'ingredient-section',hasHeader:Labels.extractIngredientBody(raw).hasHeader,characters:raw.length});
      $('draft').focus({preventScroll:true});
      return;
    }
    const question=capture.status==='needs-confirmation'
      ?'未辨識到成分標題。請確認目前文字的開頭確實是配料表（不是營養標示或品名），並已核對原包裝。按確定後將補上「成分：」以利比較。'
      :'已對照原包裝核對完整成分表及文字？';
    if(!window.confirm(question)){debug('COMPARE-SAVE-CANCEL');return;}
    const key=kind.slice(-1);
    slots[key]=capture.raw;
    debug('COMPARE-SAVE-OK',{hasHeader:capture.status==='ready',characters:capture.section.body.length,tokens:Labels.splitIngredientTokens(capture.section.body).length});
    closeMealScan();drawCompare();checkpoint();
    $(slots.A&&slots.B?'diff':'slots').scrollIntoView({behavior:'smooth',block:'start'});
    return;
  }
  if(!window.confirm(kind==='nutrition'?'已對照原包裝核對本次文字？營養數值仍須逐項確認。':'已對照原包裝核對完整成分表及文字？'))return;
  const error=Meal.accept(kind,raw);
  if(error){$('analysisStatus').textContent=error;return;}
  closeMealScan();
  (kind==='nutrition'?$('mealNutritionReview'):$('mealScanNutrition')).scrollIntoView({behavior:'smooth',block:'center'});
};
$('mealScanCancel').onclick=()=>{if(!working){closeMealScan();$('mealScanIngredient').scrollIntoView({behavior:'smooth'});}};
$('compareScanCancel').onclick=()=>{if(!working){closeMealScan();$('slots').scrollIntoView({behavior:'smooth'});}};
Meal.mount({appendResultActions,startScan:kind=>openDirectInput(kind,'camera'),cancelScan:closeMealScan,index:()=>index,aliases:()=>aliases,rules:()=>rules,prefs:()=>prefs,ready:()=>dataReady,foodGroups});
for(const [suffix,kind] of [['Ingredient','ingredient'],['Nutrition','nutrition']]){
  $('mealAlbum'+suffix).onclick=()=>openDirectInput(kind,'album');
  $('mealText'+suffix).onclick=()=>openDirectInput(kind,'text');
}

/* Short-lived, tab-local text recovery; photos and OCR models are never serialized. */
function checkpoint(){
  if(!sessionReady)return;
  try{
    const state={v:1,time:Date.now(),page:activePage,kind:mealScanKind,phase:scanPhase,
      draft:mealScanKind?(scanSession?.draft||''):$('draft').value,
      inlineDraft:mealScanKind?$('draft').value:'',confirmed,slots:{...slots},meal:Meal.snapshot()};
    const encoded=JSON.stringify(state);
    if(encoded.length>300000){sessionStorage.removeItem(recoveryKey);return;}
    sessionStorage.setItem(recoveryKey,encoded);
  }catch{/* Storage may be blocked; recovery is best-effort. */}
}
function restoreCheckpoint(){
  let s;
  try{s=JSON.parse(sessionStorage.getItem(recoveryKey)||'null');}catch{return false;}
  if(!s||s.v!==1||!Number.isFinite(s.time)||Date.now()-s.time>recoveryTTL||!['home','scan','compare','alerts','meal'].includes(s.page)){
    try{sessionStorage.removeItem(recoveryKey);}catch{}return false;
  }
  const safe=v=>typeof v==='string'?v:'';
  slots.A=safe(s.slots?.A);slots.B=safe(s.slots?.B);
  $('draft').value=safe(s.draft);
  confirmed=safe(s.confirmed)===safe(s.draft).trim()?safe(s.confirmed):'';
  Meal.restore(s.meal);
  if((s.page==='compare'&&['compareA','compareB'].includes(s.kind))||(s.page==='meal'&&['ingredient','nutrition'].includes(s.kind))){
    saveScanSession();mealScanKind=s.kind;
    $(compareScanMode()?'compareWorkspaceHost':'mealWorkspaceHost').append($('scanWorkspace'));
    $('draft').value=safe(s.inlineDraft);
  }
  updateMealScanMode();drawCompare();page(s.page);debug('SESSION-RESTORE',{interrupted:s.phase||'none'});
  $('ocrStatus').textContent=s.phase?'上次照片載入或辨識可能中斷，請重新選取照片；已保留的文字可繼續核對。':'已恢復上次文字；若要再次辨識，請重新選取照片。';
  if(s.page!=='home'||s.phase||s.draft||s.inlineDraft||slots.A||slots.B||s.meal?.ingredient||s.meal?.nutritionRaw){
    $('recoveryNotice').hidden=false;$('recoveryText').textContent='網頁已重新載入，已嘗試恢復本分頁的文字與進度。照片需重新選取；營養數值須再次確認。';
  }
  return true;
}
$('clearRecovery').onclick=()=>{
  if(working||!window.confirm('清除本分頁的掃描文字、比較與營養評估資料？個人警示庫不受影響。'))return;
  window.LabelDebug?.clear();
  closeMealScan();clearImage();$('draft').value='';invalidate();slots.A='';slots.B='';Meal.resetSession();drawCompare();
  $('ocrStatus').textContent='請拍照或從相簿選圖。';$('analysisStatus').textContent='請先辨識或輸入標示文字。';
  $('recoveryNotice').hidden=true;try{sessionStorage.removeItem(recoveryKey);}catch{}page('home');
};
$('dismissRecovery').onclick=()=>{$('recoveryNotice').hidden=true;};
document.addEventListener('input',()=>checkpoint());
document.addEventListener('change',()=>checkpoint());
document.addEventListener('click',()=>queueMicrotask(checkpoint));
window.addEventListener('pagehide',checkpoint);
document.addEventListener('visibilitychange',()=>{if(document.hidden)checkpoint();});

drawCompare();prefUI();updateMealScanMode();
if(!restoreCheckpoint())page('home');
sessionReady=true;checkpoint();
loadData().catch(e=>{debug('DATA-FAIL',{error:e?.name||'Error'});$('analysisStatus').textContent='資料檔未能載入，請從網站網址開啟或重新整理。';});
