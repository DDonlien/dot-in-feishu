# 将已有部署升级到 MCP 0.4.3

适用于 0.2.x 等旧部署。跨组织或更换主人请走[全新安装](DEPLOY.md)，不要搬运原授权。

1. 只读核对原部署的组织、App ID、机器人和主人、Sites 项目、D1、私人插件、原生订阅与入口方式。备份现有版本、数据库和机密，尤其保留 `SUBSCRIPTION_ENCRYPTION_KEY`。不在交接记录中写入机密或订阅回调。
2. 在独立检出目录执行 `node tools/init.mjs`，避免重装正在运行的接收端依赖。按 [Sites 部署步骤](DEPLOY.md)只补缺失的迁移。0007 至 0009 涉及等待状态、来源类型和话题去重，0010 新增 `dot_routes`、`dot_ingress` 与 `dot_grants`。0011 新增临时表 `media_jobs` 和 `media_parts`。不要重置 D1。
3. 更新同一站点，保留旧接收方式和原生订阅。刷新同一私人插件，在 32 项工具中核对 `feishu_read_shared`、`feishu_user_authorize`、`feishu_send_message`。核对[六个附件工具](docs/media.md)并检查现有应用的 `im:resource`，无需新增用户授权。确认 `/setup` 有效订阅仍为 1。
4. 按[飞书设置](feishu/README.md)核对加密策略及获批权限，增量导入并发布必要变更。区分 `feishu_get_connection_info` 的应用状态与 `feishu_user_authorize` 的个人授权。不要重跑首次身份绑定。
5. 优先验证原生加密 Webhook。直连受限再用 [Cloudflare Worker](relay/worker/README.md) 或 [Vercel](relay/api/event.js)。旧转发器可能只接受 `v1.` 密封包，需确认支持原始事件密文和三个签名头。最后才保留长连接。只启用一个收件入口，切换后检查飞书发布版本和成员范围。
6. 按[私聊验收](DEPLOY.md)核实真实事件、订阅投递、回复与引用。通过后再停用旧接收服务，按需开启 `FEISHU_DIRECT_ONLY`。失败时恢复旧版本和原入口，回到旧接收端须先关闭此开关，保留增量表和原机密。

来源消息可用于回复和读取的窗口为三小时。已登记话题可在七天内触发本人追问。主动定时投递使用已验证的 `conversation_id` 和每次投递独立的 `request_id`，同一时次重试保持相同 ID。
