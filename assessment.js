/* Concentration screen only, not a food safety or overall health score. */
const FoodAssessment=(()=>{
 const thresholds={g:{sugar:[5,22.5],sodium:[120,600],fat:[3,17.5],saturatedFat:[1.5,5]},ml:{sugar:[2.5,11.25],sodium:[120,300],fat:[1.5,8.75],saturatedFat:[.75,2.5]}};
 const refs={energy:2000,protein:60,fat:60,saturatedFat:18,carbohydrate:300,sodium:2000};
 function level(key,value,basis){
   const t=thresholds[basis]?.[key];
   if(!t||value===null||!Number.isFinite(value)||value<0)return null;
   return value<=t[0]?'low':value<=t[1]?'medium':'high';
 }
 const advice={snack:'作為點心時注意份量；正餐仍應搭配蔬菜、全穀及豆魚蛋肉等食物。',drink:'飲料不一定能提供完整營養；以水為日常主要飲品，留意糖及實際飲用量。',grain:'留意是否包含全穀及未精製原料，搭配蔬菜和豆魚蛋肉類。',dairy:'留意總糖、飽和脂肪、蛋白質及鈣（若有標示）；乳品不是完整一餐。',meal:'依我的餐盤檢查實際食物類別及份量，必要時搭配蔬菜、水果或其他不足類別。',meat:'留意鈉、飽和脂肪及蛋白質；搭配蔬菜與全穀雜糧。',seasoning:'每100公克濃度不等於實際攝取量，請按實際調味用量換算。',gum:'口香糖或糖果不能替代正餐；留意甜味配方、實際食用量及包裝警語。',other:'單一食品不能判定整餐均衡，請依實際食物種類及份量搭配。'};
 return {thresholds,refs,level,advice};
})();
if(typeof module!=='undefined')module.exports=FoodAssessment;
