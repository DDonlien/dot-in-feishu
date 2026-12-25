// workerd's node:https shim drops GET bodies. Do not dispatch a different query.
export function subscriptionReadAvailable(){
 return !('WebSocketPair' in globalThis)&&globalThis.navigator?.userAgent!=='Cloudflare-Workers';
}
