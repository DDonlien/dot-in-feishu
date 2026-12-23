# 无状态 HTTPS 转发

先在飞书验证正式 Site 的 `/feishu/webhook`。直连成功就跳过本目录。需要转发时，从下面的入口和 Vercel 中任选一个。无需长连接、数据库、飞书密钥、用户授权或 Vercel 账号。入口的 HTTPS 域名必须能被飞书服务器访问。

## 已有企业网关或 HTTP 云函数

把 [index.mjs](index.mjs) 和 [server.mjs](server.mjs) 放在同一目录，使用 Node.js 24，无第三方依赖。在托管平台设置环境变量 `FEISHUDOT_SITE=https://example.owner.chatgpt.site`，启动命令为 `node server.mjs`。本机默认只监听 `127.0.0.1:9000`，交由现有 HTTPS 网关代理 `POST /api/event`。不要对公网暴露 HTTP 明文端口。

使用支持自定义 HTTP 服务的托管平台时，例如[阿里云 FC 的 HTTP 透传模式](https://help.aliyun.com/zh/functioncompute/web-functions)，在隔离运行环境内设置 `HOST=0.0.0.0` 和平台要求的 `PORT`，选择同步 HTTPS 触发。保留路径、请求体和签名头，禁用正文记录。不要用异步队列、重写 JSON 的触发器或重定向。验证时执行下文第 3、4 步，尤其要测冷启动和平台到 Sites 的出口。此适配器已做本地 HTTP 测试，具体云平台需实际验证。

## Cloudflare Workers

1. 在 [Workers & Pages](https://dash.cloudflare.com/) 新建空白 Worker，打开代码编辑器，把模块全部替换为 [index.mjs](index.mjs)，使用 ES Modules 模式。每个组织单独部署一个 Worker。无需添加 npm 包。
2. 在设置的 Variables and Secrets 新建文本变量 `FEISHUDOT_SITE`，填本组织的 Sites 正式根地址，如 `https://example.owner.chatgpt.site`，无结尾斜杠、路径或参数。代码只允许固定的 HTTPS Sites 子域。不要把请求头、消息或密钥写入日志。保存并部署。
3. 使用已分配域名或已验证的自定义域名。入口必须允许匿名 POST，不能弹登录页、浏览器挑战或跳转。运行 `node tools/setup.mjs --relay https://your-worker.example/api/event`。空请求必须返回 403 JSON。此检查只覆盖本机到入口。
4. 在飞书「事件与回调 → 加密策略」确认已启用加密；在「事件配置」选择向开发者服务器发送事件，填写 `https://your-worker.example/api/event` 并保存。确认 Sites 的 `challenge` 计数增加，核对事件并发布，再按[验收步骤](../../DEPLOY.md)检查一条真实私聊和引用。若 `workers.dev` 也不可达，换可达的自有域名或另一服务。确认原入口可恢复前不要删除它。

## 接口约束

单个模块可在支持标准 Fetch API 的运行时使用。只向固定的 `/feishu/webhook` 转发至多 300000 字节的加密 POST 原文与三个 `X-Lark-*` 签名头。禁止跳转，不携带客户端 Cookie 或 Authorization。上游仅可返回原验证 challenge 或成功码，错误以数字状态返回。兼容旧版密封包。业务验签、解密和去重全部在 Sites 完成。这里不会代答 challenge。

- **403** 先区分 HTML 网关页与应用 JSON，核对域名、密钥对、加密开关、原始字节及签名头。
- **503** 核对固定上游变量及站点健康。**502** 检查出口、重定向、非 JSON 响应、超时。验证时以飞书控制台真实结果为准。
- 使用 Vercel 时以整个 [relay](../) 为根目录，保留 `worker/index.mjs` 与 [Edge 入口](../api/event.js)，设置相同的环境变量，部署后按第 3、4 步验收。
- 切换时一次只发布一个事件地址。回退时恢复旧地址并重新验证、发布，检查收件统计与重复消息。

[Cloudflare 转发示例](https://developers.cloudflare.com/workers/examples/modify-request-property/) · [飞书事件处理](https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/server-side-sdk/nodejs-sdk/handling-events)
