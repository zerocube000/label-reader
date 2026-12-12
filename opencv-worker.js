/* Single-job worker. The host terminates it after completion or timeout. */
'use strict';
const methods=new Set(['clahe','light','red','green','blue','sharp','combined']);
function readyCV(){
  importScripts('./vendor/opencv-4.10.0.js');
  return new Promise((resolve,reject)=>{
    const started=Date.now();
    function check(){
      const cv=self.cv;
      if(cv&&typeof cv.Mat==='function'){resolve({cv});return;}
      if(Date.now()-started>30000){reject(new Error('CV init timeout'));return;}
      setTimeout(check,50);
    }
    const cv=self.cv;
    if(cv&&typeof cv.then==='function'&&typeof cv.Mat!=='function'){
      try{cv.then(value=>{if(value&&typeof value.Mat==='function')resolve({cv:value});},reject);}catch(e){reject(e);}
    }
    check();
  });
}
function process(cv,method,w,h,buffer){
  const owned=[];
  const keep=x=>{owned.push(x);return x;};
  const mat=()=>keep(new cv.Mat());
  try{
    const src=keep(cv.matFromArray(h,w,cv.CV_8UC4,new Uint8Array(buffer)));
    const gray=mat(),out=mat(),rgba=mat();
    if(['red','green','blue'].includes(method)){
      cv.extractChannel(src,gray,({red:0,green:1,blue:2})[method]);
      cv.cvtColor(gray,rgba,cv.COLOR_GRAY2RGBA);
    }else if(method==='sharp'){
      const blur=mat();
      cv.GaussianBlur(src,blur,new cv.Size(0,0),1.0,1.0,cv.BORDER_DEFAULT);
      cv.addWeighted(src,1.35,blur,-0.35,0,rgba);
    }else{
      cv.cvtColor(src,gray,cv.COLOR_RGBA2GRAY);
      let input=gray;
      if(method==='light'||method==='combined'){
        const background=mat(),normalized=mat();
        const sigma=Math.max(9,Math.min(35,Math.min(w,h)/30));
        cv.GaussianBlur(gray,background,new cv.Size(0,0),sigma,sigma,cv.BORDER_DEFAULT);
        cv.divide(gray,background,normalized,220,cv.CV_8U);
        input=normalized;
      }
      if(method==='clahe'||method==='combined'){
        const clahe=keep(new cv.CLAHE(2.0,new cv.Size(8,8)));
        clahe.apply(input,out);input=out;
      }
      cv.cvtColor(input,rgba,cv.COLOR_GRAY2RGBA);
    }
    const result=new Uint8ClampedArray(rgba.data);
    return result.buffer;
  }finally{
    for(const obj of owned.reverse()){try{obj.delete();}catch{}}
  }
}
self.onmessage=async e=>{
  const {method,width:w,height:h,buffer}=e.data||{};
  if(!methods.has(method)||!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>6000000||!(buffer instanceof ArrayBuffer)||buffer.byteLength!==w*h*4){
    self.postMessage({ok:false,code:'invalid-input'});return;
  }
  try{
    const {cv}=await readyCV();
    const result=process(cv,method,w,h,buffer);
    self.postMessage({ok:true,width:w,height:h,buffer:result},[result]);
  }catch(e){self.postMessage({ok:false,code:e?.name==='TypeError'?'api-error':'runtime-error'});}
};
