import {readFileSync,readdirSync,lstatSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const expected=new Map(readFileSync(join(root,'SHA256SUMS'),'utf8').trim().split(/\r?\n/).map(line=>[line.slice(66),line.slice(0,64)]));
let n=0;
function walk(dir){
 for(const name of readdirSync(join(root,dir))){
  const rel=dir?dir+'/'+name:name;
  if(rel==='SHA256SUMS')continue;
  const file=join(root,rel),st=lstatSync(file);
  if(st.isSymbolicLink())throw Error('Unexpected symlink '+rel);
  if(st.isDirectory()){walk(rel);continue}
  if(!st.isFile()||expected.get(rel)!==createHash('sha256').update(readFileSync(file)).digest('hex'))throw Error('Changed or extra file '+rel);
  expected.delete(rel);n++;
 }
}
walk('');
if(expected.size)throw Error('Missing files: '+[...expected.keys()].join(', '));
console.log(n+' files verified. Checksums check integrity, not publisher identity.');
