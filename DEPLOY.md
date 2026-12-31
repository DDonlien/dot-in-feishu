# 从新组织接通 FeishuDot

先核对飞书组织、预期主人、可用的 Sites 源码工作流（D1、MCP、私人插件）和本人 Dot 的原生订阅能力。缺少能力时保留本地检查结果及恢复点。仅操作明确授权的资源，不购买服务。已有部署按[升级指南](UPGRADE.md)核对，避免重建。

## 1. 在仓库根目录初始化

安装 Node.js 24 和 npm。全新检出后运行 `node tools/init.mjs`。如解压包含 `SHA256SUMS`，在原始目录运行，该命令会先校验。安装后不要在包含依赖和构建产物的目录重复校验原始包。

如需分步执行，下面三行等价于安装和自检。即使只用 Webhook，配对测试也需要飞书 SDK。两次 `npm ci` 会重建对应的 `node_modules`。

```sh
npm ci --prefix bridge --ignore-scripts --include=dev --include=optional --no-audit --no-fund
npm ci --prefix site --ignore-scripts --include=dev --include=optional --no-audit --no-fund
node tools/setup.mjs --verify --build
```

已安装依赖时只需最后一行。权限计数、模拟检查、类型检查、测试及构建均成功并退出 0 才继续。后续示例中 `cli_example`、`https://site.example` 和 `https://relay.example` 均须换成自己的值。

## 2. 建应用并绑定飞书身份

先执行[飞书指南](feishu/README.md)的第 1 至 3 步，完成企业、机器人、权限、事件加密及首版发布。运行 `node tools/setup.mjs --app cli_example` 可打印权限文件路径及控制台入口。

仅当**飞书应用所有者就是预期主人**时才执行以下一组命令。用受保护终端输入 App Secret，关闭命令追踪、录屏和会话转录。也可让已有的可信凭据工具将值直接输送至 `--derive` 的标准输入。

**PowerShell 7**

```powershell
$secret = Read-Host 'App Secret' -AsSecureString
try {
  ([System.Net.NetworkCredential]::new('', $secret)).Password | node tools/setup.mjs --app cli_example --derive
  if ($LASTEXITCODE -ne 0) { throw 'Binding failed' }
} finally { $secret.Dispose() }
```

**Bash**

```bash
( set +x
  IFS= read -rs -p 'App Secret: ' secret || exit 1
  printf '\n' >&2
  printf '%s' "$secret" | node tools/setup.mjs --app cli_example --derive
)
```

脚本读取飞书应用、机器人和已生效权限，关键项缺失时先补齐并发布再重试。成功后只生成本地 `site-values.local.json`，不会覆盖已有文件。私下核对两个不同的 `open_id`，不要提交绑定文件。若应用由 IT 持有，跳过推导，在同一应用的飞书 API 调试台核对机器人信息和指定成员的 `open_id`，直接填入下表。不要用首个发言者、其他应用的 ID 或 IT 身份代替主人。

## 3. 部署 Sites

1. 在主人账号创建独立的 Sites 源码项目。将 [site/](site/) **目录内容**放在目标项目根目录，含隐藏文件和 `plugin/`。保留目标项目自己的 Git、项目标识和托管配置。合并 [hosting.json](site/.openai/hosting.json) 的 `d1: "DB"`、`r2: null` 和 `mcp` 能力。排除依赖、缓存、构建输出、本地配置和其他项目绑定。
2. 在目标项目使用 Sites 的数据库迁移流程，按编号应用 [0000 至 0011](site/drizzle/) 的 SQL，旧库只补未执行项。核对 `DB` 指向目标 D1，并确认 `subscriptions`、`progress`、`dot_ingress`、`dot_routes`、`dot_grants`、`media_jobs`、`media_parts` 存在。
3. 在 Sites 配置下表。机密通过平台密钥管理器或受保护的输入流传递，禁止写入源码、命令参数、聊天或日志。

| 类型 | 名称 | 值与检查 |
|---|---|---|
| 变量 | `APP_ID`、`BOT_ID`、`SENDER_ID` | 本应用 App ID、机器人 open_id、指定主人的飞书 open_id |
| 变量 | `OWNER_USER_ID` | 从目标 Sites 已认证的主人会话或平台提供的可信身份信息核实 ChatGPT 用户 ID，须对应 `oai-authenticated-user-id`。不能填邮箱或飞书 ID |
| 变量 | `CALLBACK_ALLOWED_ORIGINS` | 核实原生订阅的 OpenAI HTTPS 源，通常为 `https://connectors.api.openai.com`。只填源，不含路径或通配符 |
| 变量 | `SITES_IDENTITY_VERIFIED` | 仅在确认 Sites 对外来身份头做清除或覆盖、登录用户由平台认证后设为 `true`。不能确认则暂停开放 |
| 机密 | `FEISHU_APP_SECRET`、`FEISHU_ENCRYPT_KEY`、`FEISHU_VERIFY_TOKEN` | 同一应用的 App Secret、Encrypt Key、Verification Token |
| 机密 | `SUBSCRIPTION_ENCRYPTION_KEY` | 用安全随机源新生成 32 字节，标准 Base64 编码后直接存入机密。升级保留原值，否则原订阅及授权无法解密 |
| 可选变量 | `FEISHU_DIRECT_ONLY` | 加密 Webhook 收发通过后可置 `true`，拒绝旧接收包，仍允许原样转发的加密事件。长连接需关闭 |
| 可选变量 | `FEISHU_OWNER_QUOTED_IMAGES_GROUP` | 默认未设置；仅获主人明确许可后填写该部署内唯一获准群的 chat ID。仅允许明确引用的本人图片；清除即可关闭，不改变订阅或其他群权限 |

已有项目也可以仅将事件密钥对留空。发布后由主人在正式站点 `/setup/webhook` 登录，核对 App ID，在 15 分钟内同时提交 Encrypt Key 和 Verification Token，确认显示「已加密保存」。该模式使用现有订阅主密钥加密后存入该项目 D1，轮换时须成对更新。环境机密优先，若只设置了其中一项，站点拒绝接收事件，不能与数据库记录混搭。App Secret 仍须由 Sites 机密管理。

按目标 Sites 工具的构建、同步、保存和发布流程上线。允许飞书访问 `POST /feishu/webhook`，保留 `/mcp`、`/setup` 和 `/connect` 的主人限制。运行以下匿名探测。

```sh
node tools/setup.mjs --site https://site.example
```

应看到 `/health` 返回 200 和 FeishuDot 的正常状态，空 Webhook 返回 403 JSON，匿名 MCP 返回 401 或 403。再用未登录窗口确认 `/setup` 与 `/connect` 不泄露身份或授权数据。匿名探测无法证明身份头可信。

## 4. 连接两段订阅

先按 [Dot 设置](dot/SETUP.md)安装本项目的私人插件，确认 `/setup` 的身份和 `subscriptions: 1`。再按[飞书指南第 4 步](feishu/README.md)配置 `im.message.receive_v1`，按以下顺序选用**一条**入口。

1. **原生 Webhook**。填写 `https://site.example/feishu/webhook`，让飞书发起 challenge。失败时先查目标网址、加密配置、响应是否为登录页或超时，以及站点入口计数。
2. **HTTPS 转发**。仅在直连受限时按 [企业网关、云函数或 Worker 指南](relay/worker/README.md)部署轻量转发，或复用 [Vercel 方案](relay/api/event.js)。Vercel 选 `relay/` 为项目根目录，配置 `FEISHUDOT_SITE` 为实际的 `https://项目子域.chatgpt.site` 根地址，无尾斜杠，部署后用 `node tools/setup.mjs --relay https://relay.example/api/event` 检查空请求返回 403 JSON。飞书改填转发端的 HTTPS 事件地址，重新验证。只转发原始密文和三个签名头，转发端不存飞书密钥，无需启动 bridge。
3. **WebSocket**。仅前两种方式都无法使用时按附录配对并运行单实例。若未配置长连接主机或获准的常驻环境，记录阻断并保留恢复点。

可参考[回调诊断和选型](docs/connectivity.md)。保存后检查草稿和实际生效版本，确认订阅方式、事件、应用可用范围和审核结果。保存失败可能让草稿变为未配置。

## 5. 私聊验收

- [ ] 记录 `feishu_get_connection_info` 的身份、权限检查和 `ingress` 基线。Webhook 的 `challenge` 只表示地址验证。核对 `/setup` 仍为一条有效订阅。
- [ ] 仅在本人已授权的机器人私聊发送一条有唯一标记的无敏感测试消息，要求原样回复。检查仅收到一次，记录往返耗时；收件时应出现机器人自己的 CheckMark，短答后清除该接收表情。它仅表示已接收。飞书客户端原生已读标签若未显示，则记录为平台行为未证实，不以已收件冒称原生已读。Webhook 的 `signed_event` 和 `webhook` 应增加，转发同样计入 `webhook`，长连接看 `bridge`。
- [ ] 在目标 D1 只读检查本次时间窗口内的进度。确认同一条记录已有 `delivered` 与 `sent`，并在飞书看到实际回复。没有数据库权限则注明未核实。以下查询只取时间和传输方式。

```sql
SELECT received, transport, delivered, sent, sent - received AS elapsed_ms
FROM progress ORDER BY received DESC LIMIT 5;
```

- [ ] 在同一私聊分享已授权的测试文档或表格，引用该消息问「这个的标题是什么？」。核对回答对应原对象，收件时自动添加 CheckMark，短答仅清除本机器人的接收表情，保留进行中的任务状态。实际进度回复使用 running，在最新一条机器人进度回复上显示 OnIt。个人授权、长任务回执、群内点名和话题追问分别记录结果，未授权场景标为未测，不为测试向群发言。

| 现象 | 先核对 |
|---|---|
| `invalid_challenge` 或 `invalid_signature` | 同一应用的三项机密、App ID、时间、原始请求体与签名头 |
| 有签名事件但无 `webhook` | 主人的应用内 open_id、事件类型、群内点名或话题范围 |
| `ingest_failure` 或无 `delivered` | D1 迁移、有效订阅与续订、允许的回调源、订阅加密密钥 |
| 有 `delivered` 但无回复 | Dot 规则、工具发现、发送权限、来源消息三小时有效期 |

交付时区分本地验证、线上收发和本人验收。只在本地 `DEPLOYMENT.local.md` 记录非敏感资源标识、阶段、耗时与待办。不要记录授权链接、完整订阅回调、配对码、私聊或环境变量。

## 6. 回退

切换前保留已核实的入口、站点版本、D1 备份和机密。失败时恢复旧站点代码与事件方式，重新发布并核对生效版本。回到旧接收端前清除 `FEISHU_DIRECT_ONLY`，仅运行原单实例，再按第 5 步验证。保留增量表和原订阅。新装需停用时按[组织审核说明](feishu/IT.md)撤销本部署的访问。

## 附录　长连接接收端的配对和运行

在仅需备用主机的部署中运行 `npm ci --prefix bridge --ignore-scripts`。接收端支持直接将密封包送到 Site 的 /feishu/webhook，下列示例使用此路径。若主机无法直达站点，仅可换成已确认接受 v1. 密封包的转发地址，如 Vercel 的 /api/event。

应用密钥仅保存到一台选定主机和本人的 Sites 机密。运行 pair.cjs 无须有效站点订阅。它需连接飞书才能拿到当前应用的机器人和发送者 open_id。程序不记录聊天正文。首次配对码 15 分钟内有效，保密，只让目标使用者在新机器人私聊发送。切勿从其他应用拷贝 ID。

**NAS / Linux / macOS**。在常驻设备用户的私有目录准备 bridge/，运行 npm ci --ignore-scripts。无本地 Node 时在该目录挂载 Node 24 官方镜像执行 npm ci，或从可信构建机复制已验证的依赖。使用 Bash 执行以下命令。

    cd bridge
    bash save-secret.sh
    node pair.cjs cli_example https://site.example/feishu/webhook < "${XDG_CONFIG_HOME:-$HOME/.config}/feishudot-private/feishu"

未安装 Node、只有 Docker 时，在同一目录使用以下两行替代 npm ci 和配对命令。仍需先运行 save-secret.sh。密钥在项目外的独立文件，权限 600，属文件权限保护，磁盘加密由宿主提供。

    docker run --rm -u "$(id -u):$(id -g)" -e npm_config_cache=/tmp/npm -v "$PWD:/app" -w /app node:24-bookworm-slim npm ci --ignore-scripts
    docker run --rm -i -u "$(id -u):$(id -g)" -v "$PWD:/app" -w /app node:24-bookworm-slim node pair.cjs cli_example https://site.example/feishu/webhook < "${XDG_CONFIG_HOME:-$HOME/.config}/feishudot-private/feishu"

**Windows PC**。同一份 bridge.cjs、pair.cjs。推荐 Node 24 与 PowerShell，凭据限当前 Windows 用户。确认没有旧 feishu.dpapi 再执行以下命令。

    cd bridge
    if (Test-Path feishu.dpapi) { throw 'Existing DPAPI file' }
    Read-Host 'App Secret' -AsSecureString | ConvertFrom-SecureString | Set-Content -NoNewline -Encoding ASCII feishu.dpapi
    ./start.ps1 -Mode pair -AppId cli_example -Endpoint https://site.example/feishu/webhook

等待 Connected，按飞书说明保存长连接、订阅消息、发布并通过需要的审核。本人私聊发送当前 PAIR- 开头的完整字符串。成功后生成 bridge/config.json 并退出。若超时，在原设备重跑配对，不复用旧码。若已有 config.json，先核对属于哪一部署，程序拒绝覆盖。使用工具的机器与 NAS 不同，可在自己的私有工作区仅同步这份非密钥配置。若根目录无 site-values.local.json，可在根目录运行 node tools/configure.mjs 生成。已有文件时比对 appId、sender、bot 与原绑定，保留原文件。

### 运行单实例

在 bridge/ 中执行。NAS 或 Linux 默认单实例，先确认 Docker 服务开机启动，镜像架构匹配，.env 指向本机的受保护文件。不要挂载 Docker socket。

    node test.cjs
    docker compose config -q
    docker compose run --rm bridge node bridge.cjs --check
    docker compose up -d
    docker compose logs --tail 10

没有本机 Node 可用 docker run --rm -v "$PWD:/app:ro" -w /app node:24-bookworm-slim node test.cjs。Windows 原生依次运行 node test.cjs、./start.ps1 -Mode check、./start.ps1 -Mode run。用 Windows 任务计划程序选择同一用户、完整脚本路径、工作目录 bridge、系统启动时运行、错过后补启动、失败重试、禁止多实例、取消长时运行自动停止。按组织策略使用允许的脚本签名、PowerShell 和用户凭据。不要绕过执行策略。Windows Docker Desktop 如依赖登录，须说明。

保留现有环境和数据库。Docker 可用 docker compose stop bridge 暂停，docker compose up -d 恢复。原生 Windows 先停对应计划任务，再结束对应接收端。不要同时运行多份相同接收端。
