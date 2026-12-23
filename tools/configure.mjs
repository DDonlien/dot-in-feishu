import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const file=new URL('../bridge/config.json',import.meta.url);
const {appId,sender,bot,endpoint}=JSON.parse(readFileSync(file,'utf8'));
assert(/^cli_[a-z0-9]+$/.test(appId)&&[sender,bot].every(s=>/^ou_[a-z0-9]+$/.test(s))&&sender!==bot);
assert(/^https:\/\/[a-z0-9.-]+\/(?:api\/event|feishu\/webhook)$/.test(endpoint));
const vars={APP_ID:appId,SENDER_ID:sender,BOT_ID:bot,CALLBACK_ALLOWED_ORIGINS:'https://connectors.api.openai.com'};
writeFileSync(new URL('../site-values.local.json',import.meta.url),JSON.stringify(vars,null,2)+'\n',{flag:'wx',mode:0o600});
console.log('Created non-secret site-values.local.json. Verify the callback origin for your account. Add OWNER_USER_ID, SITES_IDENTITY_VERIFIED and both secrets separately.');
