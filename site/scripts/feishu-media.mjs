// Local byte adapter. Use from a private tool-to-tool pipeline; never print part
// results to a conversation. Only open paths chosen independently of attachments.
import { constants, openSync, closeSync, fstatSync, readSync, writeSync, linkSync, unlinkSync } from 'node:fs';
import {createHash, randomUUID} from 'node:crypto';
import {isAbsolute,basename} from 'node:path';
import {createInterface} from 'node:readline';
const digest=b=>createHash('sha256').update(b).digest('hex');
const ensure=ok=>{if(!ok)throw Error('validation failed')};
const emit=obj=>process.stdout.write(JSON.stringify(obj)+'\n');
const [op,path,first,second]=process.argv.slice(2);
const MAX=30000000;
function read(){
 ensure(isAbsolute(path)&&!process.stdout.isTTY);
 const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const stat=fstatSync(fd);
  ensure(stat.isFile()&&stat.size>0&&stat.size<=MAX);
  const offset=op==='part'?Number(first):0;
  const step=op==='part'?Number(second):stat.size;
  ensure(Number.isSafeInteger(offset)&&offset>=0&&offset<stat.size&&Number.isSafeInteger(step)&&step>0);
  if(op==='part')ensure(step<=196608&&offset%step===0);
  const bytes=Buffer.alloc(Math.min(step,stat.size-offset));
  let pos=0;
  while(pos<bytes.length){const n=readSync(fd,bytes,pos,bytes.length-pos,offset+pos);ensure(n>0);pos+=n}
  const sha256=digest(bytes);
  return op==='part'?{offset,data_base64:bytes.toString('base64'),sha256}:{filename:basename(path),size:stat.size,sha256};
 }finally{closeSync(fd)}
}
async function save(){
 const size=Number(first);
 ensure(isAbsolute(path)&&Number.isSafeInteger(size)&&size>0&&size<=100000000&&/^[a-f0-9]{64}$/.test(second));
 const tmp=path+'.'+randomUUID()+'.part';
 const fd=openSync(tmp,'wx',0o600);
 const hash=createHash('sha256');
 let offset=0;
 try{
  const input=createInterface({input:process.stdin,terminal:false});
  try{
   for await(const line of input){
    ensure(line.length<=40000);
    const msg=JSON.parse(line);
    const data=Buffer.from(msg.data_base64,'base64');
    ensure(msg.offset===offset&&data.length>0&&data.length<=24576&&offset+data.length<=size&&
     data.toString('base64')===msg.data_base64&&msg.sha256===digest(data));
    hash.update(data);
    ensure(writeSync(fd,data)===data.length);
    offset+=data.length;
    ensure(msg.next_offset===(offset===size?null:offset));
    if(offset===size)break;
   }
  }finally{input.close();closeSync(fd)}
  ensure(offset===size&&hash.digest('hex')===second);
  linkSync(tmp,path); // never overwrite an existing file or follow its symlink
  emit({size,sha256:second});
 }finally{unlinkSync(tmp)}
}
try{
 if(op==='inspect'||op==='part')emit(read());
 else if(op==='save')await save();
 else throw Error('usage');
}catch{process.stderr.write('Transfer failed. Verify the private path, size, offsets and checksums.\n');process.exitCode=1}
