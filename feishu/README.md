# 飞书应用

## 采用哪种方式

优先让每位使用者在自己的组织下创建。可用飞书提供的智能体快速创建入口，前提是能取得独立 App ID、App Secret，能配置机器人、长连接、权限与可用范围。也可以直接到 [开发者后台](https://open.feishu.cn/app) 创建企业自建应用并添加「机器人」能力。无需单独配置飞书的模型。普通群自定义 Webhook 机器人不满足本方案。

若组织关闭自建入口，由 IT 在同一组织按人代建独立应用。让接收者拥有足够的应用级管理权限或由 IT 保管并配置密钥。需要交接时按当前后台提供的所有者或协作者功能办理，检查原协作者，交接后由新负责人轮换曾经共享过的密钥并同步更新两端。不同组织分别创建。别把生产应用的 App Secret 当模板分发。

## 配置

1. 确认组织与账号，应用名建议「名字的 Dot」。只对本人开放。启用机器人接收私聊，记录 App ID。应用密钥由本人在受保护界面设置。快速创建的应用先核对已经申请的权限，避免叠加其他不相关权限。
2. 在权限管理按**应用身份**申请。只想私聊先看 private-only.json，需要附件与群 @ 看 scopes.json。文件是权限批量导入草稿，非整应用导出；若后台格式变化，按下表逐项开通。按实际使用缩减，导入前检查预览，切勿清掉已有权限。无需全群读取或用户身份代发。
3. 先启动 DEPLOY.md 的 pair.cjs 并保持运行，等 Connected。然后在「事件与回调 → 事件配置」选长连接，添加「接收消息 im.message.receive_v1」应用身份，保存。若 UI 要求先发布基础能力，先发仅本人可用的基础版本，再添加事件。后台如显示待发布，创建新版本，核对可用范围和权限变更后按组织策略审批。审批较慢时可重启配对，用新码。
4. 生效后本人私聊发送当前配对码。不要在群聊或工单发码。应用 ID、机器人 open_id 和用户 open_id 必须来自同一应用。配对程序仅处理正确码，不回复、不存原文。失败先查应用版本、可见范围、机器人能力与长连接。避免同一 App 的其他客户端分走事件。
5. 组织启用免审不代表所有权限都可免审。普通使用者能否创建由组织策略和实际入口决定。给某个应用的开发权限和企业级应用审核权限分别管理。应用变更后以后台已发布版本为准。

| Scope | 用途 |
|---|---|
| im:message.p2p_msg:readonly | 本人发给机器人的单聊消息 |
| im:message:send_as_bot | 以应用身份回复 |
| im:message.reactions:write_only | 添加和删除自己的进度表情 |
| im:message:update | 修改机器人自己的提问，移除等待前缀 |
| im:message.group_at_msg:readonly | 可选，群内明确 @ |
| im:message:readonly | 按消息 ID 获取附件元数据及回读自己的提问。精简权限下若回读失败，等待表情可撤而历史前缀可能保留。按组织允许的最小权限补充 |
| im:resource | 可选，读取获准的消息附件 |

参考 [自建应用开发](https://open.feishu.cn/document/develop-process/self-built-application-development-process)、[发布与审核](https://open.feishu.cn/document/best-practices/intro-to-custom-app-review?lang=zh-CN)、[免审条件](https://www.feishu.cn/hc/zh-CN/articles/374230668270)、[消息接口](https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/reference/im-v1)。
