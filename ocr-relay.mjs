// Fixed public OCR model relay. Does not accept user-supplied URLs or photos.
const MODELS=Object.freeze({
  "/ocr-assets/v5/det.tar": "https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv5_mobile_det_onnx_infer.tar",
  "/ocr-assets/v5/rec.tar": "https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv5_mobile_rec_onnx_infer.tar"
});
export default {
  async fetch(request,env){
    const path=new URL(request.url).pathname;
    if(!path.startsWith('/ocr-assets/'))return env.ASSETS.fetch(request);
    const target=Object.prototype.hasOwnProperty.call(MODELS,path)?MODELS[path]:null;
    if(!target)return new Response('Unknown OCR asset',{status:404,headers:{'Cache-Control':'no-store'}});
    if(request.method!=='GET'&&request.method!=='HEAD')return new Response('Method not allowed',{status:405,headers:{Allow:'GET, HEAD','Cache-Control':'no-store'}});
    try{
      const upstream=await fetch(target,{method:request.method,redirect:'error',cf:{cacheEverything:true,cacheTtlByStatus:{'200':604800,'300-599':0}}});
      const type=upstream.headers.get('Content-Type')||'';
      if(upstream.status!==200||/text\/html|application\/json|application\/xml|text\/xml/i.test(type)){
        if(upstream.body)await upstream.body.cancel();
        return new Response('OCR upstream resource unavailable',{status:502,headers:{'Cache-Control':'no-store','X-OCR-Upstream-Status':String(upstream.status)}});
      }
      const headers=new Headers({'Content-Type':'application/octet-stream','Cache-Control':'public, max-age=604800','X-Content-Type-Options':'nosniff','X-OCR-Upstream-Status':String(upstream.status)});
      const cache=upstream.headers.get('CF-Cache-Status');if(cache)headers.set('X-OCR-Edge-Cache',cache);
      return new Response(request.method==='HEAD'?null:upstream.body,{status:200,headers});
    }catch(e){return new Response('OCR upstream connection failed',{status:502,headers:{'Cache-Control':'no-store','X-OCR-Upstream-Status':'network-error'}});}
  }
};
