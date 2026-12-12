import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const dest=root+'ocr-assets/v5/';
const specs=[
  {
    "kind": "det",
    "name": "PP-OCRv5_mobile_det",
    "revision": "e6f4fa8",
    "onnxHash": "a431985659dc921974177a95adcfbb90fd9e51989a5e04d70d0b75f597b6e61d",
    "tarHash": "781056046c9ed77a15c94681605db6a0f62317c2e9cce6931c71da2478d4bc30"
  },
  {
    "kind": "rec",
    "name": "PP-OCRv5_mobile_rec",
    "revision": "ed152b8",
    "onnxHash": "da72dc72ca4dc220df0dfde68c1dedc31c58d3e76a25871122e5056227d50092",
    "tarHash": "f7e792bc836f36e7ef895ad47c426d75b0b75b1650caa6d63fe9418441ffba8c"
  }
];

function tarEntry(name,data){
 const header=Buffer.alloc(512);
 const write=(value,offset,length)=>header.write(value,offset,length,'ascii');
 const oct=(n,len)=>n.toString(8).padStart(len-1,'0')+'\0';
 write(name,0,100);write(oct(420,8),100,8);write(oct(0,8),108,8);write(oct(0,8),116,8);write(oct(data.length,12),124,12);write(oct(0,12),136,12);
 header.fill(32,148,156);write('0',156,1);write('ustar\0',257,6);write('00',263,2);
 const checksum=header.reduce((n,v)=>n+v,0);write(checksum.toString(8).padStart(6,'0')+'\0 ',148,8);
 return Buffer.concat([header,data,Buffer.alloc((512-data.length%512)%512)]);
}
function packModel(onnx,yaml){return Buffer.concat([tarEntry('inference.onnx',onnx),tarEntry('inference.yml',yaml),Buffer.alloc(1024)]);}
function unpackModel(tar){
 const files=new Map();
 if(tar.length>25*1024*1024)throw Error('archive exceeds static asset limit');
 for(let p=0;p+512<=tar.length;){
   const h=tar.subarray(p,p+512);if(h.every(b=>b===0))break;
   const name=h.subarray(0,100).toString('utf8').split('\0')[0].split('/').pop();
   const size=Number.parseInt(h.subarray(124,136).toString('ascii').replace(/\0/g,'').trim(),8);
   if(!Number.isSafeInteger(size)||size<0||p+512+size>tar.length)throw Error('invalid tar entry');
   if(['inference.onnx','inference.yml'].includes(name)){if(files.has(name))throw Error('duplicate model file');files.set(name,tar.subarray(p+512,p+512+size));}
   p+=512+Math.ceil(size/512)*512;
 }
 if(!files.has('inference.onnx')||!files.has('inference.yml'))throw Error('missing model files');
 return files;
}

const sha=b=>createHash('sha256').update(b).digest('hex');
async function download(url,limit=25*1024*1024){
 const response=await fetch(url,{redirect:'follow',signal:AbortSignal.timeout(120000)});
 if(!response.ok)throw Error('HTTP '+response.status+' '+new URL(url).hostname);
 const declared=Number(response.headers.get('content-length'));if(declared>limit)throw Error('file too large');
 const chunks=[];let size=0;
 if(!response.body)throw Error('empty response');
 for await(const chunk of response.body){size+=chunk.length;if(size>limit)throw Error('download exceeds limit');chunks.push(Buffer.from(chunk));}
 if(!size)throw Error('empty file');return Buffer.concat(chunks);
}
function verify(tar,spec){
 const files=unpackModel(tar);
 if(sha(files.get('inference.onnx'))!==spec.onnxHash)throw Error('ONNX SHA-256 mismatch');
 const yaml=files.get('inference.yml').toString('utf8');
 const name=yaml.match(/^\s*model_name:\s*['"]?([A-Za-z0-9_-]+)['"]?\s*$/m)?.[1];
 if(name!==spec.name)throw Error('incorrect model_name in YAML: '+name);
 return files;
}
async function getModel(spec){
 const target=dest+spec.kind+'.tar';
 try{const old=await readFile(target);verify(old,spec);console.log(spec.name+' existing archive verified');return old;}catch{}
 let tar;
 const source='https://huggingface.co/PaddlePaddle/'+spec.name+'_onnx/resolve/'+spec.revision+'/';
 try{
   // Official PaddlePaddle ONNX weights; exact known weight hash.
   const [onnx,yaml]=await Promise.all([download(source+'inference.onnx'),download(source+'inference.yml',1024*1024)]);
   tar=packModel(onnx,yaml);verify(tar,spec);
   console.log(spec.name+' official files verified and packed');
 }catch(e){
   console.warn(spec.name+' official source failed: '+e.message);
   const archive=await download('https://huggingface.co/LunarOilRig/paddleocr-onnx/resolve/0e7af6e/'+spec.name+'_onnx_infer.tar');
   if(sha(archive)!==spec.tarHash)throw Error(spec.name+' mirror archive checksum mismatch');
   const files=verify(archive,spec);tar=packModel(files.get('inference.onnx'),files.get('inference.yml'));verify(tar,spec);
   console.log(spec.name+' verified mirror archive');
 }
 await writeFile(target+'.tmp',tar);await rename(target+'.tmp',target);return tar;
}
await mkdir(dest,{recursive:true});
const manifest={format:'ustar',version:'ppocrv5-verified-1',models:{}};
for(const spec of specs){const tar=await getModel(spec);manifest.models[spec.kind]={model:spec.name,bytes:tar.length,sha256:sha(tar),onnxSha256:spec.onnxHash};}
await writeFile(dest+'manifest.json',JSON.stringify(manifest,null,2)+'\n');
// Apache-2.0 text from the source mirror, only copied on successful validation.
const license=await download('https://huggingface.co/LunarOilRig/paddleocr-onnx/resolve/0e7af6e/LICENSE',32768);
if(!license.toString('utf8').includes('Apache License'))throw Error('model license missing');
await writeFile(dest+'LICENSE.txt',license);
console.log('Both OCR model archives verified; static deployment ready.');
