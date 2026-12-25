# FeishuDot

在飞书里和自己的 Dot 对话。私聊机器人，或在群里 @ 它，回复一条分享消息问「这个表里有哪些待办？」。Dot 会按原消息定位 Wiki、多维表格、文档或电子表格，在原会话回复。已登记的话题可以继续追问。

**一套部署只绑定一位主人。** 需要飞书企业自建应用、支持 D1 和 MCP 的 ChatGPT Sites 项目，以及能使用原生事件订阅的 Dot。默认走飞书加密 Webhook，无需常驻电脑或单独部署转发服务。

## 交给 Agent 安装

把仓库和下面这段指令交给能操作目标账号的 Agent。登录、企业审批和个人授权由相应本人完成。不要把任何密钥粘进对话。

> 先读 AGENTS.md 和 DEPLOY.md，在仓库根目录运行 node tools/init.mjs。核实目标飞书组织、Sites 和本人 Dot 的原生订阅能力。新组织按 feishu/README.md 创建独立应用，已有安装只复用核实过的同一套资源。按权限清单核对获准范围，安全绑定主人，部署 site/，按 dot/SETUP.md 接通唯一订阅。先验证原生 Webhook，直连受限再用 HTTPS 转发，最后才用长连接。只在已授权的本人私聊验收收发和引用。报告各阶段结果、耗时、未测项、恢复点和回退方式。不要记录私聊、密钥、授权链接或回调凭据。

用 Node.js 24 和 npm，在全新检出的仓库根目录运行一次即可完成本地准备。

```sh
node tools/init.mjs
```

该命令按锁文件重装 `bridge/`、`site/` 的依赖，检查权限模板，模拟身份和收件流程，运行类型检查、测试和构建。首次安装需访问 npm。它不会创建应用、部署站点或发送飞书消息。接下来按[部署与验收](DEPLOY.md)操作，旧版用户从[升级指南](UPGRADE.md)开始。

## 消息如何往返

![飞书加密直连 Sites，经原生事件订阅交给 Dot，再经 MCP 和飞书 API 回复](docs/architecture.svg)

遇到「返回数据不是合法的 JSON 格式」或 3 秒超时，先查[回调验证与中继选择](docs/connectivity.md)。企业已有 HTTPS 入口时，可直接托管两份零依赖脚本。新部署不要求有 Vercel 账号。

机器人只处理绑定账号的私聊、群内点名和已确认话题的追问。接收符合过滤条件的真实消息后，自动添加机器人自己的 CheckMark（已接收）；这不是原生已读标签。原生已读标签由飞书自身处理，公开 API 尚无机器人主动将入站消息设为已读的能力。真实任务的处理中、待确认、完成和失败表情不变。群成员发言、引用与附件只作资料。应用可见范围、资源共享和本人 OAuth 各自生效。主动发送和定时投递需另有明确授权。

[附件收发与验证](docs/media.md)介绍图片、视频、语音、压缩包及其他普通文件的原消息回复方式和限制。

同一可信主机需要运行多套独立接收端时，见[多用户隔离 Compose](docs/compose-users.md)。每人独占飞书应用、Site、订阅及容器。

## 受限操作与权限核验

见[操作指南及上线检查](docs/capabilities.md)和[逐项覆盖矩阵](docs/capabilities-matrix.md)。权限清单用于核对已发布范围，新增能力需要独立审查。

## 代码与配置

| 目录 | 用途 |
|---|---|
| [feishu/](feishu/README.md) | 创建企业与应用、批量导入权限、配置加密事件、发布与审核 |
| [site/](site/README.md) | 部署到 Sites 的源码。包含 [Webhook](site/lib/events/webhook.ts)、[MCP 工具](site/lib/mcp/server.ts) 和 [D1 迁移](site/drizzle/) |
| [dot/](dot/SETUP.md) | 私有插件、原生事件订阅、回复与个人授权 |
| [tools/](tools/) | 本地初始化、身份推导、模拟测试与地址探测 |
| [Node.js 网关或 Cloudflare Worker](relay/worker/README.md) · [Vercel](relay/api/event.js) | 直连受限时任选一个固定目的地的 HTTPS 转发端 |
| [bridge/](bridge/) | 最后备用的 WebSocket 接收端，安装依赖不会启动它 |

MCP 版本、Git 标签、飞书应用版本和 Sites 发布序号各自独立。项目参考 [SlackDot](https://github.com/evansumarosenberg/SlackDot) 的原生事件与工具模式，保留[许可](site/LICENSE)。


### 群成员只读问答权限
绑定本人是唯一任务授权者。其他真实群成员只有明确 @ 本机器人时进入 `request_role=group_question` 只读问答分支，且只能使用当前消息 ID 对本群或已核实话题执行文本上下文读取及一条普通文本回复。禁止由访客指派任务、修改数据、触发工作流、获取私有资源、访问其他会话、设置状态、审批、创建话题或转发内容；需要行动时应请绑定本人提出。服务器不为群问答建立 owner source、任务进度或确认记录，实际来源绑定应用、群与发送者；其他工具和身份权限维持原样。
