# 飞书企业、应用与授权

每套部署对应一个组织、一款企业自建应用和一位指定主人。以下是新安装顺序。已接入的应用先看[升级指南](../UPGRADE.md)，不要覆盖原配置。

## 1. 创建或切换企业

1. 还没有企业时，按飞书[创建企业](https://www.feishu.cn/hc/zh-CN/articles/360043741453-创建企业)指引在客户端注册或创建企业。由本人完成手机号验证，填写企业名称和管理员信息。已有目标组织就直接切换过去。若使用者与创建人不同，先邀请使用者加入。
2. 用目标组织账号进入[开发者后台](https://open.feishu.cn/app)，再次核对企业名称和身份。选择「创建企业自建应用」，填写名称、说明、图标。在「添加应用能力」启用「机器人」。优先由预期主人创建，记录应用所有者。
3. 打开「凭证与基础信息」。App ID 用于核对目标，App Secret 只送入受保护的输入流和 Sites 机密。不要将后台截图、密钥或验证码交给 Agent 对话。

## 2. 批量导入权限

在仓库根目录运行 `node tools/setup.mjs`，它会校验并打印 [scopes.json](scopes.json) 的路径和数量。打开应用的「权限管理」→「批量处理」→「批量导入/导出权限」→「导入」，将**整个 JSON 对象**（包括外层 `scopes`）粘贴到导入框。点「下一步，确认新增权限」，分别切换应用和用户身份，核对新增和已有数量及数据范围，再点「申请开通」提交组织允许的增量。不要覆盖原权限或全选企业管理权限。

| 身份 | 仓库模板 | 核对要点 |
|---|---|---|
| 应用 `tenant` | 262 项 | 机器人信息、应用信息、私聊、群内点名、群消息、回复、表情、附件和共享资源 |
| 用户 `user` | 663 项 | 个人工作区操作及 `offline_access`。发布后仍需本人单独同意 |

这是完整功能模板，包含群消息读取、企业数据、邮件及写入等敏感能力。交由[组织管理员](IT.md)审核。权限名和可用范围以本企业为准。无法导入的项分别记录，核对控制台同名权限和实际获批范围。可按获批范围缩减，缺少关键项时 `--derive` 会列出缺项并停止，受限能力需单独标注。历史 `private-only.json` 不满足完整安装检查。

维护者才需要运行 `node tools/setup.mjs --refresh`。它按[飞书 CLI 权限目录](https://open.feishu.cn/lark-cli/apis/scopes.json)增量修改本地模板，需审阅差异，不会开通任何权限。

## 3. 加密与首次发布

1. 在「事件与回调」→「加密策略」配置 Encrypt Key，核对 Verification Token。将这两项和 App Secret 分别转入 [Sites 机密](../DEPLOY.md)。事件正文必须加密。[飞书事件安全说明](https://open.feishu.cn/document/server-docs/event-subscription-guide/event-subscription-configure-/encrypt-key-encryption-configuration-case)
2. 在「应用发布」→「版本管理与发布」创建首版，填写版本号和更新说明。可用范围先限定为指定使用者，确认机器人和所申请权限，提交发布并完成组织审批。核对状态为已发布、使用者可用、权限生效。此时尚未订阅消息。[发布与审核说明](https://open.feishu.cn/document/best-practices/intro-to-custom-app-review?lang=zh-CN)
3. 返回[部署指南](../DEPLOY.md)第 2 至 4 步，绑定飞书与 ChatGPT 主人、发布站点并接通 Dot。待站点可访问后再配置飞书推送地址。

## 4. 添加事件并发布变更

1. 「事件与回调」→「事件配置」→「订阅方式」选择「将事件发送至开发者服务器」。先填目标站点的 `/feishu/webhook` 完整 HTTPS 地址，通过飞书实际发起的 challenge 后保存。直连受限时按[部署指南](../DEPLOY.md)依次检查 HTTPS 转发和长连接。
2. 「添加事件」选择**应用身份**的「接收消息」`im.message.receive_v1`，核对私聊、群内 @ 和群消息权限。事件地址不要填成 `/mcp`、`/connect` 或 Dot 的订阅回调。
3. 创建更高版本号，核对事件、权限及可用范围差异后发布，等待审核，重新打开生效版本检查。用 `feishu_get_connection_info` 查看 `event_mode`、`checks`、`tenant_scopes` 和 `user_scopes`。若 `event_mode` 为空，以后台已发布的订阅方式及 `ingress` 实收记录为准。只有草稿或审批未完成时，保留恢复点。
4. 先完成[本人私聊收发验收](../DEPLOY.md)，再按 [Dot 设置](../dot/SETUP.md)核实个人 OAuth。机器人读取共享对象还需对象对应用可见，个人授权也受本人原有访问范围限制。
