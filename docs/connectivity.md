# 飞书能否直连 ChatGPT Sites

优先在飞书后台填正式站点的 `/feishu/webhook`。只要真实验证和签名消息都通过，就不需要任何转发服务。Slack 的回调由 Slack 服务器发出，飞书的回调由飞书服务器发出，二者的网络出口未必相同。Slack 成功不能代替飞书验证。

## 实测与判断

一次部署对照中，直接访问两个不同的 Sites 均出现过 Cloudflare 403 HTML，而更换本机出口后，两个健康检查都得到 200 JSON。两家飞书组织的直连验证都报告「返回数据不是合法的 JSON 格式」。其中一家使用相同的加密配置和同一个站点，仅改变入口，得到以下结果。

| 飞书实际验证入口 | 结果 |
|---|---|
| Sites 默认域名 | 非 JSON，未观察到成功的 challenge |
| 转发服务的默认域名 | 请求 3 秒超时 |
| 已验证的自有域名，固定转到该组织的转发服务 | 飞书保存成功，目标 Site 的 challenge 计数增加 1 |

这说明入口和出口的选择影响结果。我们没有拿到飞书服务器直连收到的原始响应，因此无法断定具体拦截方，也无法推断全国网络都相同。自有域名只有在请求路径确实可达时才有效。不要只测试开发者的浏览器或用转发端自行生成成功响应。

- [OpenAI Codex #34954](https://github.com/openai/codex/issues/34954) 记录了相同站点在不同地区、不同出口分别返回 403 和 200，默认和自定义域名都可能受影响。[#42950](https://github.com/openai/codex/issues/42950) 也报告了公开站点出现类似问题。两者都没有直接测试飞书回调。
- [OpenClaw #58905](https://github.com/openclaw/openclaw/issues/58905) 记录了另一原因。首次验证可能没有签名头，服务过早拒绝并返回 HTML。本站点校验首次验证的 token，普通事件仍强制验签、解密并校验应用和发送者。

## 选择最轻的可用方案

| 方案 | 适用条件 |
|---|---|
| 飞书自建应用 | 它提供事件投递和身份，单独再建一个应用不会自动提供不同的网络出口。使用加密 Webhook 时先直接验证。 |
| 飞书集成平台 AnyCross | [飞书的案例](https://www.feishu.cn/content/7270877743058714652)有同步回调和 HTTP 请求。尚无实测证明可以逐字节保留原始请求体、三个签名头并同步返回上游 challenge。验证这些条件前不替换生产入口。 |
| 飞书 aPaaS | [无鉴权 Webhook 仅支持异步响应](https://ae.feishu.cn/hc/zh-CN/articles/471812656185)，不能把上游动态生成的 challenge 同步交还给飞书。 |
| 已有 HTTPS 服务或 HTTP 云函数 | 用 [Node.js 适配器](../relay/worker/README.md)，没有第三方包。可选择支持同步 HTTP 透传的平台，例如[阿里云 FC](https://help.aliyun.com/zh/functioncompute/web-functions)，须实测出口和冷启动。 |
| Cloudflare Worker | 复制[单个模块](../relay/worker/index.mjs)到自己的 Worker。平台提供[请求转发机制](https://developers.cloudflare.com/workers/examples/modify-request-property/)。默认域名与自有域名均需实测。 |
| 既有 Vercel 项目 | 复用同一[转发模块](../relay/worker/README.md)。已有域名按路径分流时，每条规则必须精确匹配主机和路径，只转到对应组织的固定入口。禁止从客户端参数获取上游。 |
| 飞书长连接 | 当没有可用的公网入口时才考虑，在可信主机启用一份[备用接收端](../DEPLOY.md)。 |

## 验证顺序

1. 在同一组织、同一应用和同一套事件凭据下，只换请求地址。先用 `node tools/setup.mjs --site https://site.example` 检查健康和匿名拒绝。空事件的 403 JSON 是正常拒绝。403 HTML、登录跳转和超时都需单独排查。
2. 记录时间、HTTP 状态、Content-Type 和耗时。各层避免记录正文、凭据、回调地址及身份标识。转发器仅接受密文，不能解析再序列化原文。保留 `X-Lark-Request-Timestamp`、`X-Lark-Request-Nonce` 和 `X-Lark-Signature`，参见[飞书 SDK](https://github.com/larksuite/oapi-sdk-go/blob/v3_main/event/dispatcher/dispatcher.go)。
3. 在飞书保存地址后，核对 Site 的 `challenge` 增量。确认 `im.message.receive_v1` 并发布。仅在获准的本人私聊验收签名事件、Dot 订阅投递和唯一回复，再测一次引用表格。诊断及回退见[部署指南](../DEPLOY.md)。
