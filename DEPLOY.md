# 按顺序部署

目标为单用户、单接收端。所有域名、账户及应用均由接收者持有。下文命令从解压根目录开始，示例大写占位符需换成实际值。命令中的参数只能放非密钥值。先核实组织允许这种数据流。

## 1　预检

在未修改的解压目录运行 node tools/verify.mjs。检查本人账号能否使用 Sites 的 D1、MCP、私人插件与 Dot 原生事件自动化。准备 Node.js 24、npm、可创建生产项目的 Vercel 账号，以及能出站访问飞书 HTTPS、WebSocket 和转发域名的 NAS 或 PC。未安装 Docker 时可用原生 Node.js。Windows 可在 PowerShell 逐行执行，目录切换使用实际路径。

    npm ci --prefix bridge --ignore-scripts
    node tools/check.mjs
    cd site
    npm ci --ignore-scripts
    npm test
    npm run typecheck
    npm run build
    cd ..

tools/check.mjs 用假数据在临时目录验证配对、消息过滤、加密和中继。无真实网络收发。Windows 如缺少 Sites 构建工具，按接收者当前 Sites 插件技能使用其支持的环境。不要上传整个解压目录。

## 2　建立本人的独立项目

1. 先创建飞书独立应用，见 feishu/README.md。拿到自己的 App ID，开启机器人。长连接配置等到第 3 步。避免把密钥复制进聊天、仓库、命令参数、日志或共享目录。
2. 用本人的 Sites 插件和当前 sites 技能注册**全新**站点，初始私有。用其官方源码工作流打开，保留新项目绑定、Git 元数据和工具生成的工作区信息。把 site/ 作为源码导入，排除 .git、.openai、node_modules、dist、.wrangler、*.tsbuildinfo、.next、next-env.d.ts 和任何本机环境文件。把 site/.openai/hosting.json 的 d1=DB、r2=null、capabilities=["mcp"] 合并进新配置，保留新项目真实 project_id。不要直接以未绑定模板上传。确认使用新建空库，按顺序应用 drizzle/0000 至 0009，不能对其他业务库执行。已有 FeishuDot 站点仅应用尚未执行的增量迁移，详见 [升级说明](UPGRADE.md)。按插件工作流构建、同步、保存、发布私有版本，核对 DB 中 subscriptions、event_dedup、progress、pending_reactions、topic_jobs。记录平台分配的 HTTPS 根地址。
3. 站点身份必须是该站点登录后取得的 userId。优先从可信 Sites 所有者信息取得；不确定时，在仅本人可访问的私有站点，用 /setup 已有 requireChatGPTUser 的返回值临时只向本人显示自己的 userId，核对后恢复原文件重新部署。不要拿邮箱、项目 ID、飞书 ID 或 Dot 会话 ID 代替。
4. 用 Vercel 插件在自己的团队新建项目，框架选 Other，仅部署 relay/ 的 api/event.js 与 package.json。Production 环境变量 FEISHUDOT_SITE 填站点标准根地址，例如 https://example.user.chatgpt.site，不带尾斜线、路径或查询参数。先设变量再部署，修改后重新部署。项目不需要任何飞书或 Sites 密钥。经本人同意让生产入口无需登录即可接收 POST。优先用生产别名，不用短期预览链接；仅在默认域名不可达且本人授权时绑定独立子域名，按 Vercel 实时建议配置 DNS，核对无冲突、证书和 HTTPS。运行地址为 https://YOUR-RELAY/api/event。飞书不直接调用该地址。
5. 入口仅转发到配置好的站点。公共访问、组织数据政策或账号能力不允许时停在对应步骤，勿关闭整个团队的保护。若双方网络允许，仍以这里的统一中继为默认，避免多种不可复用的设备方案。

## 3　配对，先于 Dot 订阅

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

## 4　Sites 与个人 Dot

借助 Sites 工具设置下列变量。非敏感项来自 site-values.local.json 和已核实的所有者身份。

| 名称 | 值 |
|---|---|
| APP_ID / SENDER_ID / BOT_ID | 分别对应 config.json 的 appId、sender、bot。不可互换 |
| OWNER_USER_ID | 上一步确认的本人 ChatGPT userId |
| CALLBACK_ALLOWED_ORIGINS | 核对当前 Dot 事件服务使用的 OpenAI 官方源。模板参考 https://connectors.api.openai.com 。只允许确切 HTTPS origin，不放转发域名、路径、通配符或未知地址 |
| SITES_IDENTITY_VERIFIED | 确认托管平台保护身份头后设为字符串 true。严禁把该服务裸露部署到信任客户端伪造身份头的主机 |
| FEISHU_APP_SECRET | 机密。同一个新飞书应用的 App Secret |
| SUBSCRIPTION_ENCRYPTION_KEY | 机密。每个站点独立生成 32 字节安全随机数并 Base64 编码，直接安全转存，不打印。重启或升级不要重生成 |

采用长连接，本包无需 FEISHU_VERIFY_TOKEN、FEISHU_ENCRYPT_KEY、Sites 个人令牌、OpenAI API Key 或 Slack 凭据。保存后按技能重新部署，检查生效的环境版本。确认临时身份页已移除。经用户明确同意仅将新站点入口设为公开，保留 /setup 登录和 /mcp 本人校验。核对 GET /health 返回 200，未登录 /setup 无身份详情，匿名及携带自造身份头 POST /mcp 不得获得工具访问，无效密文 POST /feishu/webhook 与 /api/event 被拒绝。检查返回类型，HTML 拦截页不算通过。身份边界异常立即恢复私有并停用接入。

安装或连接 Sites 发布时创建的本人私有插件。必要时用 get_site(include_mcp_connection=true) 找当前插件，再通过插件管理工具引导连接。用只读 feishu_get_connection_info 对照应用和用户。按 dot/SETUP.md 经本人确认配置持续回复。实测 /setup 的 subscriptions 为 1，且 feishu_progress、feishu_reply、feishu_read_file 均被发现后再启动。切勿手填平台回调地址或伪造订阅记录。

## 5　启动与验收

在 bridge/ 中执行。NAS 或 Linux 默认单实例，先确认 Docker 服务开机启动，镜像架构匹配，.env 指向本机的受保护文件。不要挂载 Docker socket。

    node test.cjs
    docker compose config -q
    docker compose run --rm bridge node bridge.cjs --check
    docker compose up -d
    docker compose logs --tail 10

没有本机 Node 可用 docker run --rm -v "$PWD:/app:ro" -w /app node:24-bookworm-slim node test.cjs。Windows 原生依次运行 node test.cjs、./start.ps1 -Mode check、./start.ps1 -Mode run。用 Windows 任务计划程序选择同一用户、完整脚本路径、工作目录 bridge、系统启动时运行、错过后补启动、失败重试、禁止多实例、取消长时运行自动停止。按组织策略使用允许的脚本签名、PowerShell 和用户凭据。不要绕过执行策略。Windows Docker Desktop 如依赖登录，须说明。

1. 核实 subscription_active 和 connected，关闭临时或旧接收程序。用户授权后，仅在主人与新机器人的私聊中发标明测试的消息，例如“连接测试，只回复 OK”。检查 event_202、站点 progress.transport=bridge、delivered、sent、done 与飞书实际回复。不要读取或展示订阅密钥及私聊原文。
2. 如已授权多轮测试，让机器人询问确认，等 waiting，发第二条标记为测试的确认。核对等待表情被撤、原提问前缀被清理、最终 DONE。不能为测试创建真实 Codex 任务。若授权可做一次服务重启后复测。关掉发起部署的机器时常驻机须继续运行。
3. 报告成功、失败和未验证项。测试 A/B 的“已收到”仅代表站点开始处理。记录飞书发送时间及站点 received、delivered、started、sent，区分网络和 Dot 等待。该版不承诺即时回复。

## 6　排障、升级和退出

| 现象 | 优先检查 |
|---|---|
| 飞书保存长连接失败 | pair.cjs 是否已显示 Connected、应用身份是否正确、飞书域名及 WebSocket 出站是否可用 |
| config.json 没生成 | 是否已发布接收事件、本人在正确应用私聊发送有效码、是否存在另一接收端 |
| check 失败 | 先看 /setup。409 常见于订阅缺失。403 检查域名、两端密钥、系统时钟（允许偏差 90 秒）和返回类型。503 检查 FEISHUDOT_SITE 与部署环境。502 查转发超时及网络 |
| 只有接收表情 | 看 delivered，未送达查 Dot 回调允许源和订阅。已送达但 started 为空，查 Dot 是否排队、自动化权限和工具发现。sent 已有值再查飞书消息与权限 |
| 不能撤掉 ⭕️ | 检查回读与编辑机器人消息权限、消息编辑时限和 progress.problem；私聊无引用的新消息只清最近一条等待，群内需明确关联原消息并 @ |
| 重复或丢消息 | 检查同一应用的长连接进程和 Dot 订阅各只有一个。短时故障有有限重试及去重，无离线消息持久队列，不保证补发 |

附件目前限 UTF-8 的 txt、md、csv、json、log、srt、vtt，最大 2 MiB。原消息回复和附件工具有三小时窗口。站点去重记录与进度数据分开保存；进度数据以七天为清理阈值，在后续收件时清理。保持系统时钟准确。注意 Dot 订阅续期、站点和域名状态。Vercel 与 Sites 属串联依赖，不是双活。所有主机都不得同时抢收同一应用的事件。

Docker 用 docker compose stop bridge 暂停，docker compose up -d 恢复。原生 Windows 先停计划任务并结束该接收端。备用主机需要独立授权、使用同一飞书应用和已核对的配对配置，再按第 5 步启动。更新时保留新项目 ID、原数据库、机密与配置；回退仅回退本项目代码，不删除 D1。轮换飞书密钥时同时更新站点与接收端，再复测。彻底停用时先关接收端、取消本人 Dot 订阅，撤销应用权限、收回公开访问并按政策清理数据。删除项目和数据需另行确认。
