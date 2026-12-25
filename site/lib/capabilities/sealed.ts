import {Buffer} from 'node:buffer';
import {fail} from './catalog';
import type {Env} from '../runtime/config';

// Never send a generated password to the model, logs, tools or persistent storage.
export async function recipient(env:Env){
 try{
  const jwk=JSON.parse(env.FEISHU_OWNER_PUBLIC_JWK||'{}');
  if(jwk.kty!=='RSA'||jwk.d||jwk.p||jwk.q||!jwk.e||!jwk.n)throw Error();
  const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
  if((key.algorithm as RsaHashedKeyAlgorithm).modulusLength<2048)throw Error();
  return key;
 }catch{fail('owner_public_key_required')}
}
export async function seal(key:CryptoKey,data:unknown){
 const raw=crypto.getRandomValues(new Uint8Array(32));
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const session=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt']);
 const wrapped=await crypto.subtle.encrypt({name:'RSA-OAEP'},key,raw);
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},session,new TextEncoder().encode(JSON.stringify(data)));
 return {alg:'RSA-OAEP-256',enc:'A256GCM',iv:Buffer.from(iv).toString('base64url'),
  wrapped:Buffer.from(wrapped).toString('base64url'),ciphertext:Buffer.from(ciphertext).toString('base64url')};
}
