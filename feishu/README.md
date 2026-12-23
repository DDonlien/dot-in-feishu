# 飞书应用与权限

从[飞书开发者后台](https://open.feishu.cn/app)选择本人在目标组织的自建应用，启用机器人。复用现有应用时先比对 App ID、组织和主人，保留发布范围。每个部署只绑定一名主人。

## 一次准备

1. 在权限管理选择批量导入，使用 [scopes.json](scopes.json)。这是已验证的权限名称集合，不包含组织、个人或资源 ID。导入应为增量，保留原配置。不同组织的产品、审核和可用权限会有差异。
2. 用户身份在「全部」分类勾选表头全选框，核对实际新增数。模板涵盖 663 项用户权限，含 offline_access。飞书的新权限以控制台为准。应用身份涵盖 262 项，包括原有能力及多维表格、云文档、群消息、日历和卡片。应用身份全选还会请求人事、薪酬、企业邮箱等独立管理权限，不能据此推定个人获得了企业数据访问权。
3. 在事件与回调配置加密策略。将加密密钥和 Verification Token 直接写入 Sites 机密。事件订阅使用「将事件发送至开发者服务器」，保留应用身份的 `im.message.receive_v1`。按 [部署文档](../DEPLOY.md) 验证实际推送地址。若有审批或版本变更要求，开通后复查生效版本。
4. 通过 `feishu_get_connection_info` 核对实际数量和关键项。通过 `feishu_user_authorize(status)` 分别看 enabled 和 granted_scopes。个人访问需要本人在飞书授权，组织的对象访问限制仍适用。要扩大个人授权时使用站点的 `/connect`。超过单次上限将分批，服务端保留已通过的批次。不要向群里发送授权链接或验证码。

`node tools/setup.mjs --refresh` 可按[飞书 CLI 权限目录](https://open.feishu.cn/lark-cli/apis/scopes.json)增量补全模板，保留控制台独有的权限。该选项会修改本地清单，可能增加需组织审批的项目，运行后审阅差异。它不会替应用或个人批准任何权限。历史文件 private-only.json 仅适用于受限旧部署。

参考[调用身份和访问令牌](https://open.feishu.cn/document/server-docs/api-call-guide/calling-process/get-access-token?lang=zh-CN)与[消息接口](https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/reference/im-v1)。
