export const config = { runtime: 'edge' };
export default async function handler(req) {
  const reject = () => Response.json({code:403},{status:403});
  if(req.method!=='POST' || Number(req.headers.get('content-length'))>300000) return reject();
  try {
    const raw=typeof req.text==='function'?await req.text():await (async()=>{let chunks=[];for await(const part of req) chunks.push(part);return Buffer.concat(chunks).toString()})();
    if(raw.length>300000 || !String(JSON.parse(raw).encrypt).startsWith('v1.'))return reject();
    const headers=new Headers({'Content-Type':'application/json'});
    for(const key of ['x-lark-request-timestamp','x-lark-request-nonce','x-lark-signature']){
      if(req.headers.has(key)) headers.set(key,req.headers.get(key));
    }
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),7000);
    const origin=process.env.FEISHUDOT_SITE;
    if(!origin||!/^https:\/\/[a-z0-9.-]+\.chatgpt\.site$/.test(origin))return Response.json({code:503},{status:503});
    const result=await fetch(origin+'/feishu/webhook',{method:'POST',headers,body:raw,redirect:'manual',signal:controller.signal});
    clearTimeout(timer);
    console.info("upstream",result.status,result.headers.get('content-type')?.slice(0,30),result.headers.has('location')?new URL(result.headers.get('location'),result.url).hostname:'');if(result.status>=300&&result.status<400)return Response.json({code:502},{status:502});
    if(!result.ok)return Response.json({code:result.status},{status:result.status});
    const data=await result.json();
    if(typeof data.challenge==='string')return Response.json({challenge:data.challenge});
    return data.code===0?Response.json({code:0}):reject();
  }catch{return Response.json({code:502},{status:502})}
}
