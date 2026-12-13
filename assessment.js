/* Concentration screen only, not a food safety or overall health score. */
const FoodAssessment=(()=>{
 // Taiwan FDA 2026-04-10 draft front-of-pack traffic-light guidance.
 // Official infographic: green < low; red >= high; yellow otherwise.
 // Solid/semi-solid per 100 g; liquid per 100 mL. Total fat is not graded.
 const thresholds={g:{sugar:[5,15],sodium:[120,500],saturatedFat:[1.5,4.5]},ml:{sugar:[2.5,7.5],sodium:[120,250],saturatedFat:[.75,2.25]}};
 const sources={
   grading:'https://www.fda.gov.tw/TC/newsContent.aspx?cid=4&id=31511',
   thresholdTable:'https://www.fda.gov.tw/tc/includes/GetFile.ashx?id=f639114328859240886',
   daily:'https://foodlabel.fda.gov.tw/FdaFrontEndApp/Law/Edit?SystemId=ffecbbc0-eac3-4bb1-a91e-5ace76bbe31b',
   claims:'https://www.fda.gov.tw/TC/newsContent.aspx?cid=3&id=30378'
 };
 const gradingName='臺灣食品正面營養資訊紅黃綠分級（2026年4月草案）';
 const refs={energy:2000,protein:60,fat:60,saturatedFat:18,carbohydrate:300,sodium:2000};
 function level(key,value,basis){
   const t=thresholds[basis]?.[key];
   if(!t||value===null||!Number.isFinite(value)||value<0)return null;
   return value<t[0]?'low':value<t[1]?'medium':'high';
 }
 const advice={snack:'作為點心時注意份量；正餐仍應搭配蔬菜、全穀及豆魚蛋肉等食物。',drink:'飲料不一定能提供完整營養；以水為日常主要飲品，留意糖及實際飲用量。',grain:'留意是否包含全穀及未精製原料，搭配蔬菜和豆魚蛋肉類。',dairy:'留意總糖、飽和脂肪、蛋白質及鈣（若有標示）；乳品不是完整一餐。',meal:'依我的餐盤檢查實際食物類別及份量，必要時搭配蔬菜、水果或其他不足類別。',meat:'留意鈉、飽和脂肪及蛋白質；搭配蔬菜與全穀雜糧。',seasoning:'每100公克濃度不等於實際攝取量，請按實際調味用量換算。',gum:'口香糖或糖果不能替代正餐；留意甜味配方、實際食用量及包裝警語。',other:'單一食品不能判定整餐均衡，請依實際食物種類及份量搭配。'};
 return {thresholds,refs,level,advice,sources,gradingName};
})();
if(typeof module!=='undefined')module.exports=FoodAssessment;
