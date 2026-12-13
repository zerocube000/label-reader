/* Shared CSV reader and package-label comparison. No framework or build step. */
const Labels = (() => {
  function csv(text) {
    const rows = [];
    let row = [], cell = '', quoted = false;
    text = text.replace(/^\uFEFF/, '');
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"') {
        if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = !quoted;
      } else if (ch === ',' && !quoted) { row.push(cell); cell = ''; }
      else if (/[\r\n]/.test(ch) && !quoted) {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if (quoted) throw Error('CSV 引號不完整');
    if (row.length || cell.length) { row.push(cell); rows.push(row); }
    const headers = rows.shift() || [];
    return rows.filter(r => r.some(c => c.trim())).map(r => Object.fromEntries(headers.map((key,i) => [key,(r[i] || '').trim()])));
  }
  function clean(s) {
    return String(s || '').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').replace(/(?<=\p{Script=Han})\s+(?=\p{Script=Han})/gu,'').trim();
  }
  function pattern(word) {
    const parts = [...word.trim().normalize('NFKC')];
    const esc = s => s.replace(/[.*+?^$()|[\]\\]/g,'\\$&');
    let p = '';
    for (const [i,ch] of parts.entries()) {
      if (i && /\p{Script=Han}/u.test(ch) && /\p{Script=Han}/u.test(parts[i-1])) p += '\\s*';
      p += /\s/.test(ch) ? '\\s+' : esc(ch);
    }
    if (/^[a-z0-9]/i.test(word)) p = '(?<![a-z0-9])' + p;
    if (/[a-z0-9]$/i.test(word)) p += '(?![a-z0-9])';
    return new RegExp(p,'giu');
  }
  function ranges(s, words) {
    const hits = [];
    for (const w of new Set(words.filter(Boolean))) {
      for (const m of s.matchAll(pattern(w))) hits.push([m.index,m.index+m[0].length]);
    }
    hits.sort((a,b) => a[0]-b[0] || b[1]-a[1]);
    const merged = [];
    for (const [a,b] of hits) {
      const last = merged.at(-1);
      if (last && a < last[1]) last[1] = Math.max(last[1],b);
      else merged.push([a,b]);
    }
    return merged;
  }

  // Shared dictionary and conservative ingredient-only comparison.
  const commonIngredients = [

    // 糖類、甜味成分
    '砂糖', '蔗糖', '白砂糖', '葡萄糖',
    '果糖', '麥芽糖', '乳糖', '黑糖',
    '糖漿', '麥芽糖漿', '葡萄糖漿',
    '果糖糖漿', '麥芽糊精', '蜂蜜',

    // 穀物及澱粉
    '麵粉', '小麥麵粉', '小麥粉',
    '玉米粉', '米粉', '糯米粉',
    '澱粉', '玉米澱粉', '小麥澱粉',
    '馬鈴薯澱粉', '樹薯澱粉',
    '修飾澱粉', '馬鈴薯', '乾馬鈴薯',

    // 油脂
    '植物油', '植物性油脂',
    '棕櫚油', '棕油', '軟質棕油',
    '大豆油', '葵花油', '芥花油',
    '椰子油', '橄欖油', '奶油',

    // 乳製品
    '奶粉', '全脂奶粉', '脫脂奶粉',
    '乳清', '乳清粉', '乳固形物',
    '酪乳', '起司粉', '乳蛋白',
    '鮮乳', '生乳', '煉乳',

    // 蛋白質及豆類
    '大豆', '黃豆', '黑豆',
    '大豆蛋白', '分離大豆蛋白',
    '大豆卵磷脂', '卵磷脂',
    '蛋黃', '蛋白粉', '全蛋粉',

    // 調味成分
    '食鹽', '海鹽', '香料',
    '天然香料', '調味粉', '調味料',
    '洋蔥粉', '蒜粉', '胡椒粉',
    '辣椒粉', '酵母抽出物',
    '酵母萃取物', '醬油',

    // 口香糖及常見加工食品配料
    '咀嚼基劑', '口香糖基劑',
    '阿拉伯膠', '海藻酸鈉',
    '棕櫚蠟', '甘油', '薄荷腦',

    // 其他
    '可可粉', '可可脂',
    '濃縮果汁', '水果粉',
    '紅椒色素'
  ];
  commonIngredients.push('水','飲用水','鹽','糖','雞蛋','全蛋','蛋白','牛奶','可可','咖啡','茶葉','檸檬汁','果汁','米','糙米','燕麥','雞肉','豬肉','牛肉','魚肉','芝麻','花生','杏仁','葡萄乾');

  // Explicit whole-name aliases; never remove food processing qualifiers globally.
  const ordinaryAliasGroups=[
    ['棕櫚油','棕油','食用棕櫚油','食用棕油','palm oil'],
    ['棕櫚核油','棕櫚仁油','食用棕櫚核油','食用棕櫚仁油','palm kernel oil'],
    ['軟質棕油','軟質棕櫚油','食用軟質棕油','食用軟質棕櫚油','palm olein'],
    ['大豆油','黃豆油','食用大豆油','食用黃豆油','soybean oil'],
    ['葵花油','葵花籽油','葵花子油','食用葵花油','食用葵花籽油','sunflower oil'],
    ['芥花油','食用芥花油','canola oil'],
    ['椰子油','食用椰子油','coconut oil'],
    ['橄欖油','食用橄欖油','olive oil'],
    ['玉米油','食用玉米油','corn oil'],
    ['花生油','食用花生油','peanut oil'],
    ['芝麻油','食用芝麻油','sesame oil'],
    ['米糠油','食用米糠油','rice bran oil'],
    ['植物油','食用植物油','vegetable oil'],
    ['食鹽','食用鹽','salt'],
    ['砂糖','白砂糖','食用砂糖'],
    ['酵母抽出物','酵母萃取物','酵母提取物','yeast extract']
  ];
  const distinctOils=['氫化棕櫚油','部分氫化棕櫚油','精製棕櫚油','分提棕櫚油','硬質棕櫚油','氫化棕櫚核油','部分氫化植物油','氫化植物油','調合油','食用油','植物性油脂','初榨橄欖油','特級初榨橄欖油','高油酸葵花油'];
  commonIngredients.push(...new Set([...ordinaryAliasGroups.flat(),...distinctOils]));

  const categoryWords = new Set([
    '甜味劑',
    '抗氧化劑',
    '防腐劑',
    '殺菌劑',
    '乳化劑',
    '著色劑',
    '調味劑',
    '膨脹劑',
    '品質改良劑',
    '黏稠劑',
    '安定劑',
    '結著劑',
    '保色劑',
    '漂白劑',
    '酸度調節劑',
    '營養添加劑'
  ]);
  const protectedOCRWords = [

  '甲基纖維素鈉',
  '甲基纖維素鈣',

  '三丁基羥基甲苯',

  '磷酸氫鈉',
  '磷酸氫鉀',

  '二氧化'

];
  // Normalize formatting, not chemical identity.
  function additiveKey(value) {
    return clean(value).replace(/[’‘′＇‵\x60]/g,"'").replace(/[‐‑‒–—−]/g,'-')
      .replace(/(^|[^a-z])(dl|d|l)\s*-?\s*(?=\p{Script=Han})/gu,'$1$2-')
      .replace(/5[\s'´\u0301.\-·•‧]*(?=(?:次黃嘌呤|鳥嘌呤)核苷)/gu,'5-')
      .replace(/(?<=[\p{Script=Han}])\s+(?=[\p{Script=Han}])/gu,'');
  }
  function normalizedAdditiveIndex(index){
    const result=new Map();
    for(const [alias,rows] of index){
      const key=additiveKey(alias);if(!key)continue;
      if(!result.has(key))result.set(key,new Set());
      for(const row of rows)result.get(key).add(row);
    }
    return result;
  }
  function missingNucleotideLocant(token){
    const key=additiveKey(token);
    return /^(?:次黃嘌呤|鳥嘌呤)核苷(?:磷酸二鈉|單磷酸鹽)$/.test(key)?'5-'+key:null;
  }
  // Keep the original excerpt, including the original OCR spelling.
  const startPattern=/(?:^|[\s。；;·•‧．.，,、])(?:[ \t]*)(?:(?:成[ \t]*[分份]|配[ \t]*料|原[ \t]*料)(?:[ \t]*[表欄栏])?|內容物(?:名稱)?|内容物(?:名称)?|ingredients(?:[ \t]+list)?)\s*(?:[（(][^）)\n]{1,30}[）)])?(?:[ \t]*[:：][ \t]*|[ \t]*[＝=][ \t]*|[ \t]*[·•‧．][ \t]*|[ \t]*\n[ \t]*|[ \t]+(?=\S))/i;
  const stopPattern=/過敏原|过敏原|過敏資訊|过敏资讯|本(?:產|产|商)品(?:含|可能|亦|不含|未含|生產|生产)|本品(?:含|可能|不含)|本(?:產|产)線|本(?:廠|厂)|(?:同一|共用)(?:產線|生产线|生產線|設備|设备|廠房)|可能含有|營養標示|营养标示|營養模示|[學堂Y]養標示|營養成分(?:表|標示)|nutrition\s*facts|每\s*(?:一\s*)?份\s*量|本包[裝装]\s*含|每\s*100\s*(?:公克|克|毫升|g\b|ml\b)|(?:^|[\n、，,；;。])\s*(?:熱量|热量|蛋白[質质]|脂肪|飽和脂肪|反式脂肪|碳水化合物|糖|鈉|钠|糖醇|膳食纖維|膳食纤维)\s*[:：]?\s*(?:\d|[<＜])|(?:^|\n)\s*(?:熱量|热量|蛋白[質质]|脂肪|飽和脂肪|反式脂肪|碳水化合物|糖醇|鈉|钠|膳食纖維)\s*(?=\n|$)|請勿吞食|全素可食|苯?酮尿症患者|有效日期|有效期限|保存方法|保存期限|保存條件|消費者服務專線|消費者服務|國內負責廠商|製造商|製造廠|進口商|進口業者|原產地|原产地|淨重|净重|浄重|內容量|品名\s*[:：]|商品名稱\s*[:：]|地址\s*[:：]|電話\s*[:：]|allergens?\s*:|may contain|\bcontains\s*:/im;
  function extractIngredientBody(raw,{allowBare=false}={}) {
    raw=String(raw||'');
    let start=startPattern.exec(raw);
    // "營養 成分表" is not an ingredients heading.
    if(start&&/(?:營養|营养)\s*$/.test(raw.slice(0,start.index))){
      const next=start.index+start[0].length;
      const later=startPattern.exec(raw.slice(next));
      start=later?Object.assign(later,{index:later.index+next}):null;
    }
    if(!start&&!allowBare)return {body:'',hasHeader:false,reason:'找不到成分標題，請在配料前加上「成分：」。'};
    const offset=start?start.index+start[0].length:0;
    const rest=raw.slice(offset), stop=stopPattern.exec(rest);
    // Without an explicit heading, accept only a standalone manually pasted list.
    if(!start&&(stop||/(?:品名|廠商|地址|營養|保存|有效|原產地|淨重|讀配料)\s*[:：｜]?/.test(raw)))return {body:'',hasHeader:false,reason:'未能從完整標示定位成分表。'};
    return {body:(stop?rest.slice(0,stop.index):rest).trim(),hasHeader:!!start,stop:stop?.[0]?.trim()||'',reason:''};
  }
  // ASCII periods from OCR can separate ingredients; preserve decimal points.
  function splitIngredientTokens(body){
    const raw=String(body||''),parts=[];let offset=0;
    // Protect OCR punctuation immediately before a known nucleotide name.
    const prefixes=[...raw.matchAll(/[5５][\s'’‘′＇‵\x60´\u0301.\-‐‑‒–—−．·•‧]*(?=(?:次\s*黃\s*嘌\s*呤|鳥\s*嘌\s*呤)\s*核\s*苷)/gu)]
      .map(m=>[m.index,m.index+m[0].length]);
    for(const m of raw.matchAll(/[、，,；;。．·•‧()（）【】\[\]：:\n]+|(?<!\d)\.|\.(?!\d)/gu)){
      const end=m.index+m[0].length;
      if(prefixes.some(([a,b])=>m.index>=a&&end<=b))continue;
      const token=raw.slice(offset,m.index).trim();if(token)parts.push(token);offset=end;
    }
    const tail=raw.slice(offset).trim();if(tail)parts.push(tail);return parts;
  }

  // Only offer an explicitly confirmed missing-heading fallback for plausible ingredient text.
  // Never silently reinterpret an entire package or a nutrition table.
  function compareCapture(raw){
    const text=String(raw||'').trim(),section=extractIngredientBody(text);
    if(section.hasHeader&&section.body&&splitIngredientTokens(section.body).length)return {status:'ready',raw:text,section};
    if(section.hasHeader)return {status:'invalid',reason:'成分標題後沒有可收錄的配料文字，請重新裁切或補上配料。'};
    const proposed='成分：'+text,parsed=extractIngredientBody(proposed),body=parsed.body;
    if(!body||!splitIngredientTokens(body).length||!/\p{Script=Han}|[a-z]{2}/iu.test(body))return {status:'invalid',reason:'未找到可收錄的配料，請重新裁切成分表或貼上成分文字。'};
    if(/(?:品名|商品名稱|內容量|淨重|原產地|保存|有效|製造|進口|地址|電話|營養|每份|每100|熱量|蛋白質|脂肪|碳水化合物|膳食纖維|本包裝|nutrition|serving)\s*[:：]?/i.test(body)
      ||/(?:\d+(?:[.．]\d+)?\s*(?:大卡|千卡|kcal|公克|毫克|毫升|mg\b|g\b|ml\b))/i.test(body)
      || /(?:過敏原|本產品|本品|含有|可能含|may contain|allergens?)/i.test(body)){
      return {status:'invalid',reason:'文字可能包含非成分資訊。請只保留配料表，或在真正的配料前補上「成分：」。'};
    }
    return {status:'needs-confirmation',raw:proposed,section:parsed};
  }

  // A generic vitamin declaration does not identify its exact chemical form.
  function vitaminReferences(tokens,index){
    const refs=new Map(),available=new Map();
    for(const rows of index.values())for(const row of rows){
      const name=row['中文品名']||'';
      if(!/營養添加劑|抗氧化劑|著色劑/.test(row['類別']||''))continue;
      for(const hit of name.normalize('NFKC').matchAll(/維生素\s*([A-K](?:\d{1,2})?)(?![A-Z0-9])/gi)){
        const key=hit[1].toUpperCase();
        if(!available.has(key))available.set(key,new Set());
        available.get(key).add(name);
      }
    }
    for(const token of tokens){
      const text=token.normalize('NFKC').trim();
      // Whole generic declaration or one followed by an OCR-glued D/L chemical name.
      const hit=text.match(/^(?:維生素|vitamin)\s*([A-K](?:\d{1,2})?)(?=$|\s*(?:[DL]{1,2}[-‐‑‒–—−]?\p{Script=Han}|維生素))/iu);
      if(!hit)continue;
      const key=hit[1].toUpperCase();
      if(!available.has(key))continue;
      if(!refs.has(key))refs.set(key,{name:'維生素'+key,originals:new Set(),examples:available.get(key)});
      refs.get(key).originals.add(token);
    }
    return [...refs.values()];
  }
  function ingredients(raw) {
    const {body}=extractIngredientBody(raw,{allowBare:true});
    return [...new Set(splitIngredientTokens(body))];
  }
  function compareDictionary(index) {
    const dict=new Map(), buckets=new Map();
    function add(word,name,kind) {
      const key=additiveKey(word);
      if(!key)return;
      if(!dict.has(key))dict.set(key,{key,names:new Set(),rawNames:new Set(),kind});
      const e=dict.get(key);
      if(kind==='official'){e.names.add(name);e.kind='official';}
      else if(e.kind!=='official'){e.kind=kind;e.rawNames.add(name);}
    }
    for(const [alias,rows] of index||[])for(const row of rows){
      if(row['中文品名'])add(alias,row['中文品名'],'official');
    }
    for(const group of ordinaryAliasGroups)for(const word of group)if(!dict.has(additiveKey(word)))add(word,group[0],'ordinary');
    for(const word of commonIngredients)if(!dict.has(additiveKey(word)))add(word,word,'ordinary');
    for(const word of categoryWords)if(!dict.has(additiveKey(word)))add(word,word,'category');
    for(const word of protectedOCRWords)if(!dict.has(additiveKey(word)))add(word,word,'uncertain');
    for(const e of dict.values()){
      // Do not segment using very short words, English abbreviations, or punctuation-heavy aliases.
      // Ordinary one-character ingredients remain available as whole tokens.
      if(!/^[\p{Script=Han}a-z0-9'%-]+$/u.test(e.key)||!/\p{Script=Han}/u.test(e.key)||e.key.length<2)continue;
      if(!buckets.has(e.key[0]))buckets.set(e.key[0],[]);
      buckets.get(e.key[0]).push(e);
    }
    for(const list of buckets.values())list.sort((a,b)=>b.key.length-a.key.length);
    return {dict,buckets};
  }
  function parseComparison(raw,dictionary){
    const section=extractIngredientBody(raw);
    const entries=new Map(), unresolved=[];
    const {dict,buckets}=dictionary;
    const addUnresolved=(text,reason)=>{if(!unresolved.some(x=>x.text===text&&x.reason===reason))unresolved.push({text,reason});};
    const addEntry=(entry,evidence,rawToken,mode)=>{
      if(entry.kind==='category')return;
      if(entry.kind==='uncertain'||entry.names.size>1){
        addUnresolved(rawToken,entry.kind==='uncertain'?'疑似 OCR 缺字或錯字':'別名對應多個正式名稱');return;
      }
      const name=entry.names.size===1?[...entry.names][0]:[...entry.rawNames][0]||evidence;
      const key=additiveKey(name);
      if(!entries.has(key))entries.set(key,{name,evidence:new Set(),sources:new Set(),modes:new Set()});
      const item=entries.get(key);item.evidence.add(evidence);item.sources.add(rawToken);item.modes.add(mode);
    };
    function segment(key){
      if(key.length>600)return null;
      const dp=Array(key.length+1).fill(null);dp[key.length]={count:0,ways:1,parts:[]};
      for(let p=key.length-1;p>=0;p--){
        let best=null;
        for(const e of buckets.get(key[p])||[]){
          if(!key.startsWith(e.key,p))continue;
          const tail=dp[p+e.key.length];if(!tail)continue;
          const candidate={count:tail.count+1,ways:tail.ways,parts:[e,...tail.parts]};
          if(!best||candidate.count<best.count)best=candidate;
          else if(candidate.count===best.count)best.ways=Math.min(2,best.ways+candidate.ways);
        }
        dp[p]=best;
      }
      return dp[0]&&dp[0].ways===1?dp[0].parts:null;
    }
    const tokenList=splitIngredientTokens(section.body);
    for(const token of tokenList){
      if(/^(?:甜味劑|抗氧化劑|防腐劑|乳化劑|著色劑|調味劑|膨脹劑|品質改良劑)$/.test(token))continue;
      if(/^(?:熱量|蛋白[質质]|脂肪|飽和脂肪|反式脂肪|碳水化合物|糖醇|鈉|钠|膳食纖維|每份|每100.*)$/.test(token)||/^(?:\d+(?:\.\d+)?\s*(?:公克|毫克|大卡|毫升|kcal|mg|g|ml)\s*)+$/i.test(token)){
        addUnresolved(token,'疑似營養標示或數值，未納入比較');continue;
      }
      const key=additiveKey(token);
      if(!key)continue;
      const exact=dict.get(key);
      if(exact){addEntry(exact,token,token,'完整名稱／符號正規化');continue;}
      if(missingNucleotideLocant(token)){addUnresolved(token,'核苷酸名稱缺少 5 位號，請核對原包裝，未納入確定比較');continue;}
      const parts=segment(key);
      if(parts&&parts.length>1){
        // A unique full segmentation may include a protected fragment; report that fragment
        // separately rather than treating it as a different chemical.
        for(const part of parts)addEntry(part,token,token,'詞庫斷詞（請核對分隔）');
        continue;
      }
      // Never assert a shorter chemical name inside a partially recognized run.
      let partial=false;
      for(let k=0;k<key.length&&!partial;k++){
        partial=(buckets.get(key[k])||[]).some(e=>e.key.length>=3&&key.startsWith(e.key,k)&&(e.kind==='official'||e.kind==='uncertain'||e.kind==='category'||e.kind==='ordinary'));
      }
      if(partial||key.length>24||/[\d]/.test(key)&&!/^[a-z]+\d+$/i.test(key)){
        addUnresolved(token,'詞庫無法完整且唯一斷詞，請核對原文及標點');
      }else{
        // Ordinary names not in the dictionary can still be compared by literal wording.
        addEntry({kind:'ordinary',names:new Set(),rawNames:new Set([token])},token,token,'原文詞彙（未經詞庫確認）');
      }
    }
    return {section,entries,unresolved};
  }
  function compareDetailed(a,b,index){
    const dictionary=compareDictionary(index);
    const left=parseComparison(a,dictionary),right=parseComparison(b,dictionary);
    const both=[],onlyA=[],onlyB=[];
    for(const [key,entry] of left.entries){
      if(right.entries.has(key))both.push({name:entry.name,A:entry,B:right.entries.get(key)});
      else onlyA.push({name:entry.name,A:entry});
    }
    for(const [key,entry] of right.entries)if(!left.entries.has(key))onlyB.push({name:entry.name,B:entry});
    return {left,right,groups:[both,onlyA,onlyB]};
  }
  function compare(a,b,index){return compareDetailed(a,b,index).groups.map(group=>group.map(e=>e.name));}

  // Built-in alerts are keyword evidence, not proof of an allergen or a compliance decision.
  function mergeAlertRanges(hits) {
    const merged=[];
    for(const [a,b] of hits.sort((x,y)=>x[0]-y[0]||y[1]-x[1])){
      const last=merged.at(-1);
      if(last&&a<last[1])last[1]=Math.max(last[1],b);else merged.push([a,b]);
    }
    return merged;
  }
  function alertRanges(raw,rule){
    const name=rule['名稱'],words=rule['關鍵詞'].split('|').filter(Boolean);
    let hits=ranges(raw,words);
    // Avoid the most common known lookalikes. Never suppress explicit egg/fish names
    // outside those spans. All remaining hits still need human confirmation.
    const exclusions={
      '蛋過敏':['蛋白質','蛋白酶','乳蛋白','大豆蛋白','植物蛋白','豌豆蛋白','小麥蛋白','米蛋白','魚蛋白','肉蛋白','膠原蛋白','水解蛋白','酪蛋白','乳清蛋白','蛋白質含量'],
      '魚類過敏':['章魚','魷魚','鱿鱼','墨魚','魚腥草','鱷魚','鰐魚','魚骨圖'],
      '芝麻過敏':['芝麻葉']
    };
    const excluded=exclusions[name]||[];
    const skip=ranges(raw,excluded);
    hits=hits.filter(([a,b])=>!skip.some(([x,y])=>a>=x&&b<=y));
    if(name==='蛋過敏'){
      hits=hits.filter(([a,b])=>{
        const t=raw.slice(a,b).replace(/\s/g,'');
        if(t!=='蛋'&&t!=='蛋白')return true;
        const left=raw.slice(0,a).trimEnd(),right=raw.slice(b).trimStart();
        const leftOK=!left||/[：:、，,；;。()（）/\n]$/.test(left)||/(?:含有|含|及|與|和|等|處理|生產|加工|不含|未含)$/.test(left);
        const rightOK=!right||/^[：:、，,；;。()（）/\s]/.test(right)||/^(?:及|與|和|等|類|製品|成分|過敏)/.test(right);
        return leftOK&&rightOK;
      });
    }
    return hits;
  }
  function alertPhrases(raw){
    return String(raw||'').split(/[。；;\n]|[，,](?=\s*(?:但|惟|本|同一|共用|可能|亦|不含|未含|may contain))/i).map(s=>s.trim()).filter(Boolean);
  }
  function alertContext(s){
    // The label is a description of the whole quoted phrase, not a finding that
    // the specific matched allergen is present. Mixed and negative statements
    // remain visible rather than being silently treated as absent.
    if(/不含|未含|無添加|無麩質|不含有|free from|does not contain|gluten.free|dairy.free|egg.free|milk.free|no (?:added|contains?)/i.test(s))return '否定／限制語句（請核對）';
    if(/產線|生產線|設備|廠房|同廠|同一工廠|同一製程|共用|可能含|可能混入|可能有|may contain|shared equipment|facility/i.test(s))return '可能含有／製程提醒';
    if(/本產品含|本品含|本商品含|過敏原資訊|過敏原標示|contains?\s*[:：]/i.test(s))return '過敏原相關醒語（請核對）';
    return '包裝文字（請核對）';
  }

  return {csv,clean,pattern,ranges,compareCapture,splitIngredientTokens,vitaminReferences,normalizedAdditiveIndex,missingNucleotideLocant,alertRanges,alertPhrases,alertContext,mergeAlertRanges,ingredients,compare,compareDetailed,extractIngredientBody,additiveKey,commonIngredients,categoryWords,protectedOCRWords};
})();
if (typeof module !== 'undefined') module.exports = Labels;
