# 固定操作与事件观察的第二阶段核验

本页保留第二阶段的历史结果。三条 Base 读取和 GET 正文的最新结论见[第三阶段](phase3.md)。

本地离线验证。没有上线、增加授权、启用观察或创建订阅。对照 [262 项权限](capabilities-matrix.md)、[438 项操作](operation-matrix.md)、[逐项证据](operation-evidence.json) 和 [未核实权限](unverified-scopes.json)。

|检查项|第一阶段|第二阶段|
|---|---|---|
|固定操作|438|438，其中 66 项的身份、权限条件或字段清单发生变化|
|应用 / 个人|412 / 26|410 / 28。日历事件订阅和取消订阅必须使用本人授权|
|逐次确认 / 普通读|329 / 109|329 / 109。个人操作、敏感读和全部写入、二进制与私密回执均须确认|
|输入与回执|字段名与专用校验|438 组顶层约束和合成样例，347 组列出具体回执字段|
|观察|仅签名加密直连|增加 24 个默认关闭的长连接测试路径，共用去重存储|
|待证|32 + 1|仍为 32 + 1，全部禁止分派|
|Vitest|78|985。包含各 438 个参数与错误回执、权限与执行模式测试，24 个分帧贯通测试和另外 7 个测试|

## 可复核范围

- [操作表](../site/lib/capabilities/operations.json) 和 [证据表](operation-evidence.json) 对照身份、权限、方法与路径。previous 记录发生变化的原值。45 项字段变化、20 项权限条件变化、2 项身份变化有重叠。证据表 official 列表示接口页允许的范围，与部署已获权限分开。also 条件必须全部通过，scopes 至少存在一个。当前模板、应用实际授权、用户授权、对象访问权和组织政策分别生效。
- 固定依赖 Node SDK 1.78.0 的 318 条声明与飞书公开接口页 346 条映射有 315 条交集。其余 66 条对照 [官方 CLI 快捷命令](https://github.com/larksuite/cli/tree/7a60decf4cc4e3de2430c6d44a29734cb7ad72bd/shortcuts)，23 条对照服务目录。三项仅匹配 SDK 的操作是 cardkit.card.id_convert、drive2.comment_reaction.update_reaction 和 search.doc_wiki.search，尚缺独立接口页核验权限。CLI 命令声明不一定等同于服务端最低授权。docs.fetch 保留内容读取约束并要求 CLI 的 docx:document:readonly。系统消息和两项电子表格元数据操作同样同时保留窄权限与接口页条件。
- [合成样例](../site/tests/fixtures/operations.json) 不含真实回执。问号表示可选字段，不作为传参键名。运行时校验顶层字段与已知类型，另对部分高风险操作作专门校验。any 表示未独立限定类型。列表或对象内部字段、业务枚举、跨字段条件、区域限制和异步终态仍需逐接口验收。91 项没有独立结构化回执字段，其中 84 项写操作按空回执或通用响应处理，4 项下载检查二进制，另 3 项读取 base.form.detail、base.page.get、base.page.block.get 只验证通用对象。禁止据此认定业务已完成。
- 机器人菜单仅允许明确指定用户，user_id 放在请求体。群发只允许明确的一组目标与兼容的消息类型。Base 分享一次只允许变更一个受支持字段，不暴露智能分析开关。工作流更新为全量替换，必须给出完整标题、非空步骤和明确目标，不能通过更新直接激活。表格批量回执中非零 res_code 按部分失败处理。状态不明时不自动重试。
- drive.file.subscription.get 按官方要求使用固定主机的 node:https GET 和 JSON 请求体，限制文件类型、超时和回执大小，拒绝跳转。标准 fetch 不支持这种请求。目标运行时和上游代理能否保留 GET 请求体仍须单独实测。失败时停止，不转换方法或重试。
- 33 项以 [公开文档目录](https://open.feishu.cn/llms.txt) 选取的 509 个页面的权限要求行以及上述 CLI 版本的 3,272 个 Go、JSON、Markdown、YAML 文件作精确检索。在 CLI 中 15 项仅见于 scope_priorities.json，18 项未命中。所查页面均未提供对应授权行。未据此推断平台没有其他实现。出现正式证据后须重验接口、身份、权限与安全限制。

## 隔离事件测试

- 常规配置不加载观察模块。离线测试只使用 [合成配置](../bridge/observations.example.json) 和测试替身。SDK 客户端不启动真实会话。没有改动常规 compose、入口、转发地址或订阅。原有容器只挂载主文件，无法直接开启本测试模块。
- 在 SDK 已认证 WSS 传输的内部事件分派处读取原始 v2 数据。内部 needCheck 标志本身不能验证来源，不得暴露为 HTTP 入口。校验应用、租户、时间、唯一操作者、事件和资源。22 条事件字段与 SDK 类型交叉验证，卡片动作与链接预览单独核对，实际回调交付和响应时限待验。模拟分帧不能证明真实 WSS 握手或平台会发送相同帧。
- 只把必要标识封入原有应用隔离的 AES-GCM 包，由 Site 核验完整性、时效、应用、机器人、主人和租户。Site 还需显式配置 FEISHU_OBSERVATION_TENANT 和 FEISHU_OBSERVATIONS。直连仍检查签名、加密、应用和令牌。桥接与直连共用一小时的散列去重记录，仅允许本人私聊读取计数。没有存储指令或转发回调内容，也不会触发原生消息事件。
- 如另获隔离环境验证授权，先核对对应组织、回调类型、资源权限和受控测试对象。独立打包 bridge/observations.cjs 与 site/lib/capabilities/events.json，保持相对路径。严禁复用其他站点的身份、密钥或数据。逐项验证真实签名来源、错误回执及状态。生产操作须重新核实授权，遵循 [上线与回退说明](capabilities.md)。

## 离线复验

安装仓库锁定的本地依赖后运行以下命令。第一条覆盖原有桥接和中继检查、矩阵、类型检查、全部测试及构建。

    node tools/setup.mjs --verify --build
    node tools/check-phase2.mjs
    node tools/sdk-contracts.mjs --report
    python3 tools/verify-sources.py

SDK 报告对四条上传路径的 file_name、size、file、checksum 等差异是有意限制。传输模块从已校验文件构造必要字段，不接受调用方另填文件或校验值。验证器不联网。最后一条依赖本地公开证据缓存，默认位于 .git/contract-evidence，也可传入独立目录。缓存不随补丁分发。缓存中 cli-source.tar.gz 为上述固定版本的 GitHub 源码包，[页面索引](official-source-index.json) 的键对应 https://open.feishu.cn/document/ 下加 .md 的路径。每份原始正文位于 pages/ 下，以路径键 SHA-256 前 20 个十六进制字符命名。上游页面变更时核对摘要差异，不能静默更新证据。
