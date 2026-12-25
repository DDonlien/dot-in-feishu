// Local-only utility for the human owner. Never run as a Site or Dot tool.
import {openSync,readFileSync,writeFileSync,fstatSync,closeSync,constants} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export async function openOwnerEnvelope(jwk,packet){
 if(packet.alg!=='RSA-OAEP-256'||packet.enc!=='A256GCM'||!jwk.d)throw Error('bad envelope');
 const {subtle}=webcrypto;
 const key=await subtle.importKey('jwk',jwk,{name:'RSA-OAEP',hash:'SHA-256'},false,['decrypt']);
 if(key.algorithm.modulusLength<2048)throw Error('invalid key');
 const bytes=k=>Buffer.from(packet[k],'base64url');
 if(bytes('iv').length!==12)throw Error('bad iv');
 const raw=await subtle.decrypt({name:'RSA-OAEP'},key,bytes('wrapped'));
 const session=await subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
 if(session.algorithm.length!==256)throw Error('bad session key');
 return Buffer.from(await subtle.decrypt({name:'AES-GCM',iv:bytes('iv')},session,bytes('ciphertext')));
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  const [privatePath,packetPath,newPath]=process.argv.slice(2);
  if(process.argv.length!==5||!process.getuid||!constants.O_NOFOLLOW)throw Error();
  const fd=openSync(privatePath,constants.O_RDONLY|constants.O_NOFOLLOW);
  let key;
  try{
   const stat=fstatSync(fd);
   if(!stat.isFile()||stat.uid!==process.getuid()||stat.mode&0o077||stat.size>65536)throw Error();
   key=JSON.parse(readFileSync(fd,'utf8'));
  }finally{closeSync(fd)}
  const doc=JSON.parse(readFileSync(packetPath,'utf8'));
  const data=await openOwnerEnvelope(key,doc.sealed??doc);
  writeFileSync(newPath,data,{flag:'wx',mode:0o600});
 }catch{
  console.error('Unable to open owner envelope. Use a private owner-only JWK file, a valid envelope and a new output path.');
  process.exitCode=1;
 }
}
