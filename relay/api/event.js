export const config = { runtime: 'edge' };
export default async function handler(req) {
  const reject = () => Response.json({code:403},{status:403});
  if(req.method!=='POST' || Number(req.headers.get('content-length'))>300000) return reject();
  try {
    const raw=typeof req.text==='function'?await req.text():await (async()=>{let chunks=[];for await(const part of req) chunks.push(part);return Buffer.concat(chunks).toString()})();
    if(new TextEncoder().encode(raw).length>300000)return reject();
    let packet;
    try{packet=JSON.parse(raw)}catch{return reject()}
    // Keep the original bytes and the signature. Only Sites holds Feishu keys.
    // Accept both Feishu's encrypted events and the legacy sealed WS envelope.
    if(typeof packet?.encrypt!=='string'||!packet.encrypt)return reject();
    const headers=new Headers({'Content-Type':'application/json'});
    for(const key of ['x-lark-request-timestamp','x-lark-request-nonce','x-lark-signature']){
      if(req.headers.has(key)) headers.set(key,req.headers.get(key));
    }
    const origin=process.env.FEISHUDOT_SITE;
    if(!origin||!/^https:\/\/[a-z0-9.-]+\.chatgpt\.site$/.test(origin))return Response.json({code:503},{status:503});
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),packet.encrypt.startsWith('v1.')?7000:2600);
    let result;
    try{result=await fetch(origin+'/feishu/webhook',{method:'POST',headers,body:raw,redirect:'manual',signal:controller.signal})}
    finally{clearTimeout(timer)}
    if(result.status>=300&&result.status<400)return Response.json({code:502},{status:502});
    if(!result.ok)return Response.json({code:result.status},{status:result.status});
    const data=await result.json();
    if(typeof data.challenge==='string')return Response.json({challenge:data.challenge});
    return data.code===0?Response.json({code:0}):reject();
  }catch{return Response.json({code:502},{status:502})}
}
