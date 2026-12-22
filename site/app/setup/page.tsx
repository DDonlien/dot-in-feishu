import {requireChatGPTUser} from '../chatgpt-auth';
import {env} from 'cloudflare:workers';
import {type Env,Failure} from '../../lib/runtime/config';
import {identity} from '../../lib/feishu';
import {count} from '../../lib/events/delivery';
export const dynamic='force-dynamic';
export default async function Setup(){
 const user=await requireChatGPTUser('/setup');
 const cfg=env as Env;
 if(user.userId!==cfg.OWNER_USER_ID)return <main>仅限站点所有者查看</main>;
 let status;
 try{status={...await identity(cfg),subscriptions:await count(cfg)}}catch(e){status=e instanceof Failure?e.category:'unavailable'}
 return <main style={{maxWidth:640,margin:'12vh auto',padding:28}}><h1>FeishuDot</h1><pre>{JSON.stringify(status,null,2)}</pre></main>
}
