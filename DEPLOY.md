# 部署 FeishuDot

在目标自建应用中接入同一位所有者的 Dot。先查现有应用、Site、插件和订阅。升级时原地保留已核实的资源、数据库和机密。新安装使用独立资源，避免误用其他组织的身份和凭据。

## 1　准备和验证

使用 Node.js 24 和 npm。需要支持 D1、MCP 的 Sites 项目和可用的 Dot 原生事件订阅。发布包附有 SHA256SUMS 时可先运行 `node tools/verify.mjs`。在项目根目录执行以下命令。

```sh
npm ci --prefix site --ignore-scripts
node tools/setup.mjs --verify --build --app YOUR_APP_ID
```

命令会检查权限模板、模拟主人与机器人身份、测试转发和长连接兼容性、运行类型检查与集成测试，并构建 Site。它输出权限导入文件和飞书配置页地址。将占位符替换为真实值。检查网络时可加 `--site https://YOUR-SITE`，转发路径可加 `--relay https://YOUR-RELAY/api/event`。命令不发送聊天消息。

## 2　绑定身份

按 [飞书应用说明](feishu/README.md) 启用机器人、权限和事件加密。本人正是应用所有者的新安装，运行 `node tools/setup.mjs --app YOUR_APP_ID --derive`，用安全管道将 App Secret 输入标准输入。勿将密钥写进命令行或聊天。它会通过官方应用和机器人接口取得同一应用下两个 open_id，并仅写出非机密的 site-values.local.json。已有文件不会被覆盖。应用由 IT 持有时必须在本应用下核实使用者的 open_id，不能默认绑定 IT 或第一个发言者。

使用 Sites 的源码工作流导入 site/。保留目标项目自身的 Git、项目 ID 和托管配置，将模板 .openai/hosting.json 的 D1 绑定 DB、r2=null 和 MCP 能力合并进去。排除本地配置、缓存、构建输出和其他项目绑定。新库按顺序应用 drizzle/0000 到 0010，现有库只应用缺失迁移。

| 站点变量 | 来源 |
|---|---|
| APP_ID、BOT_ID、SENDER_ID | 同一飞书应用的 ID、机器人和指定主人的 open_id |
| OWNER_USER_ID | 本 Site 已验证的 ChatGPT 所有者身份，不能用飞书 ID 或邮箱代替 |
| CALLBACK_ALLOWED_ORIGINS | 实际 Dot 订阅的可信 HTTPS 源，通常为 https://connectors.api.openai.com |
| SITES_IDENTITY_VERIFIED | 确认 Sites 可信身份头不可由普通客户端伪造后置为 true |
| FEISHU_APP_SECRET、FEISHU_ENCRYPT_KEY、FEISHU_VERIFY_TOKEN | 同一应用的三项机密，直接转存至 Sites 密钥管理 |
| SUBSCRIPTION_ENCRYPTION_KEY | 站点独立的随机 32 字节密钥，以 Base64 保存为机密。升级保留原值 |
| FEISHU_DIRECT_ONLY | 仅在原生加密 Webhook 实测成功后按需置为 true。此开关拒绝旧接收包，也允许签名保持完整的 HTTPS 转发 |

## 3　接通 Dot

按 Sites 的构建、同步、保存及发布流程部署。使飞书能公开访问 POST /feishu/webhook。保留 /mcp、/setup、/connect 的主人校验。匿名 /mcp 应返回 401 或 403。验证 Site 身份边界之后，连接站点私人插件，按 [Dot 设置](dot/SETUP.md) 复用唯一的原生订阅。核对 /setup 订阅计数为 1。应用身份可先读取已共享的资源。本人可经 /connect 在飞书完成个人授权。

## 4　按顺序验证事件投递

1. **优先直连**。飞书事件与回调 → 事件配置 → 订阅方式 → 将事件发送至开发者服务器。填写 `https://YOUR-SITE/feishu/webhook`，由飞书实际发起 challenge。保存后核对 `im.message.receive_v1` 已添加。需要版本发布时，检查差异和成员范围再发布。
2. **仅转发加密 Webhook**。如果飞书收到 HTML、超时或直连持续失败，检查 /health、Worker 日志和 challenge 计数。可使用本部署的 relay/ 在 Vercel 配置固定的 FEISHUDOT_SITE，值为无尾斜杠的 https://YOUR-SITE 子域名根地址（以 .chatgpt.site 结尾）。确保加密已启用。将飞书地址改为 `https://YOUR-RELAY/api/event`。转发端不配置飞书密钥，只转发密文和三项签名头，签名验证和解密由 Site 负责。此路径无需运行 bridge/。
3. **长连接备用**。仅当前两种方式都无法验证时，再考虑下方主机方案。保存地址失败可能令草稿变成「未配置」，应复核并恢复原方式。切换时保留可回退的旧配置，不让两个接收端争抢事件。

## 5　验收和回退

查看 feishu_get_connection_info.ingress。challenge 代表地址验证，signed_event 代表正常签名事件，webhook 代表经权限筛选的主人消息，bridge 与 mac 是旧接收方式。只转发时，webhook 仍计为 Webhook。只有同时核实真实事件、原生订阅 delivered、飞书 sent 和实际回复，才完成收发验收。错误时先看 invalid_signature、invalid_challenge 和 ingest_failure。禁止为测试向未经授权的群发送消息。

在有授权的聊天中验证「这个」的真实引用、同话题追问、短答清除已读和长任务回执。回复与来源工具有效期三小时，订阅有效期最长 72 小时并由平台续订。去重与有限重试无法代替持久消息队列。回退时恢复原订阅方式和配置，取消 FEISHU_DIRECT_ONLY，再启动已核实的旧接收端。回退 Site 时保留 D1 增量表和原机密。

## 附录　旧接收端的配对和运行

在仅需备用主机的部署中运行 `npm ci --prefix bridge --ignore-scripts`。接收端支持直接将密封包送到 Site 的 /feishu/webhook，网络不通时才用 /api/event。下列示例使用后者。

应用密钥仅保存到一台选定主机和本人的 Sites 机密。运行 pair.cjs 无须有效站点订阅。它需连接飞书才能拿到当前应用的机器人和发送者 open_id。程序不记录聊天正文。首次配对码 15 分钟内有效，保密，只让目标使用者在新机器人私聊发送。切勿从其他应用拷贝 ID。

**NAS / Linux / macOS**。在常驻设备用户的私有目录准备 bridge/，运行 npm ci --ignore-scripts；无本地 Node 时在该目录挂载 Node 24 官方镜像执行 npm ci，或从可信构建机复制已验证的依赖。使用 Bash：

    cd bridge
    bash save-secret.sh
    node pair.cjs YOUR_APP_ID https://YOUR-RELAY/api/event < "${XDG_CONFIG_HOME:-$HOME/.config}/feishudot-private/feishu"

未安装 Node、只有 Docker 时，在同一目录使用以下两行替代 npm ci 和配对命令。仍需先运行 save-secret.sh。密钥在项目外的独立文件，权限 600，属文件权限保护，磁盘加密由宿主提供。

    docker run --rm -u "$(id -u):$(id -g)" -e npm_config_cache=/tmp/npm -v "$PWD:/app" -w /app node:24-bookworm-slim npm ci --ignore-scripts
    docker run --rm -i -u "$(id -u):$(id -g)" -v "$PWD:/app" -w /app node:24-bookworm-slim node pair.cjs YOUR_APP_ID https://YOUR-RELAY/api/event < "${XDG_CONFIG_HOME:-$HOME/.config}/feishudot-private/feishu"

**Windows PC**。同一份 bridge.cjs、pair.cjs。推荐 Node 24 与 PowerShell，凭据限当前 Windows 用户。确认没有旧 feishu.dpapi 再执行：

    cd bridge
    if (Test-Path feishu.dpapi) { throw 'Existing DPAPI file' }
    Read-Host 'App Secret' -AsSecureString | ConvertFrom-SecureString | Set-Content -NoNewline -Encoding ASCII feishu.dpapi
    ./start.ps1 -Mode pair -AppId YOUR_APP_ID -Endpoint https://YOUR-RELAY/api/event

等待 Connected，按飞书说明保存长连接、订阅消息、发布并通过需要的审核。本人私聊发送当前 PAIR- 开头的完整字符串。成功后生成 bridge/config.json 并退出。若超时，在原设备重跑配对，不复用旧码。若已有 config.json，先核对属于哪一部署，程序拒绝覆盖。使用工具的机器与 NAS 不同，可在自己的私有工作区仅同步这份非密钥配置。回到根目录运行 node tools/configure.mjs 生成 site-values.local.json。再次执行时保留原文件，先核对现有绑定。

### 运行单实例

在 bridge/ 中执行。NAS 或 Linux 默认单实例，先确认 Docker 服务开机启动，镜像架构匹配，.env 指向本机的受保护文件。不要挂载 Docker socket。

    node test.cjs
    docker compose config -q
    docker compose run --rm bridge node bridge.cjs --check
    docker compose up -d
    docker compose logs --tail 10

没有本机 Node 可用 docker run --rm -v "$PWD:/app:ro" -w /app node:24-bookworm-slim node test.cjs。Windows 原生依次运行 node test.cjs、./start.ps1 -Mode check、./start.ps1 -Mode run。用 Windows 任务计划程序选择同一用户、完整脚本路径、工作目录 bridge、系统启动时运行、错过后补启动、失败重试、禁止多实例、取消长时运行自动停止。按组织策略使用允许的脚本签名、PowerShell 和用户凭据。不要绕过执行策略。Windows Docker Desktop 如依赖登录，须说明。

保留现有环境和数据库。Docker 可用 docker compose stop bridge 暂停，docker compose up -d 恢复。原生 Windows 先停对应计划任务，再结束对应接收端。不要同时运行多份相同接收端。
