import {mkdtemp,mkdir,copyFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const temp=await mkdtemp(join(tmpdir(),'label-opencv-'));
try{
  const packed=JSON.parse(execFileSync('npm',['pack','@techstark/opencv-js@4.10.0-release.1','--ignore-scripts','--json','--pack-destination',temp],{encoding:'utf8'}));
  const archive=join(temp,packed[0].filename);
  execFileSync('tar',['-xzf',archive,'-C',temp]);
  const pkg=JSON.parse(await readFile(join(temp,'package/package.json'),'utf8'));
  if(pkg.version!=='4.10.0-release.1')throw Error('Unexpected OpenCV package version');
  const asset=join(temp,'package/dist/opencv.js');
  const size=(await readFile(asset)).length;
  if(size<1000000||size>=25*1024*1024)throw Error('Invalid OpenCV asset size');
  await mkdir(join(root,'vendor'),{recursive:true});
  await copyFile(asset,join(root,'vendor/opencv-4.10.0.js'));
  await copyFile(join(temp,'package/LICENSE'),join(root,'vendor/LICENSE-opencv.txt'));
  console.log('OpenCV.js 4.10.0 prepared: '+size+' bytes');
}finally{await rm(temp,{recursive:true,force:true});}
