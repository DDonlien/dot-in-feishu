# 应用权限与本地功能对照表

使用 node tools/check-capabilities.mjs 复核。本表对照模板，未连接任何租户。分类沿用审计基线，同一操作可关联多项权限。每个操作的 HTTP 方法、固定路径、参数、身份与证据索引见 [operations.json](../site/lib/capabilities/operations.json)。

I 已有 11，P 原部分接入 14，N 开发候选 90，E 事件 7，R 敏感或管理 73，U 个人身份限定 7，L 宽权限或重叠 27，Q 待证 32，Z 缺直接映射 1。原工具省略 feishu_ 前缀。带“个人”的操作必须独立取得个人同意。“字段”包括条件性权限。所有新增项仅做本地模拟，事件默认关闭。

|#|权限|分类|原工具|新操作、事件或限制|
|---:|---|:---:|---|---|
|1|application:app_slash_command:read|N|—|application.command.list|
|2|application:app_slash_command:write|R|—|application.command.create<br>application.command.delete<br>application.command.update|
|3|application:application:self_manage|P|get_connection_info|application.app_version.get<br>application.app_version.list<br>application.self.get|
|4|application:bot.basic_info:read|I|get_connection_info|沿用原实现|
|5|application:bot.menu:write|R|—|bot.menu.delete<br>bot.menu.set|
|6|base:app:copy|N|—|bitable.app.copy|
|7|base:app:create|N|—|bitable.app.create|
|8|base:app:read|N|—|bitable.app.get|
|9|base:app:update|N|—|bitable.app.update<br>drive.files.patch|
|10|base:appmode:create|N|—|base.app.create|
|11|base:appmode:read|N|—|base.app.get|
|12|base:appmode:update|Q|—|创建、读取未证明更新应用模式<br>保留待证，不分派|
|13|base:appmode_block:create|N|—|base.page.block.create|
|14|base:appmode_block:delete|Q|—|仅证实页面删除及块增改<br>保留待证，不分派|
|15|base:appmode_block:read|N|—|base.page.block.data<br>base.page.block.get<br>base.page.block.list|
|16|base:appmode_block:update|N|—|base.page.block.update|
|17|base:appmode_page:create|N|—|base.page.create|
|18|base:appmode_page:delete|R|—|base.page.delete|
|19|base:appmode_page:read|N|—|base.page.get<br>base.page.list|
|20|base:appmode_page:update|N|—|base.page.rename|
|21|base:block:create|N|—|base.block.create|
|22|base:block:delete|R|—|base.block.delete|
|23|base:block:read|N|—|base.block.list|
|24|base:block:update|N|—|base.block.move<br>base.block.rename|
|25|base:collaborator:create|R|—|bitable.app.role.member.batch_create<br>bitable.app.role.member.create|
|26|base:collaborator:delete|R|—|bitable.app.role.member.batch_delete<br>bitable.app.role.member.delete|
|27|base:collaborator:read|R|—|bitable.app.role.member.list|
|28|base:dashboard:copy|N|—|bitable.app.dashboard.copy|
|29|base:dashboard:create|N|—|base.dashboard.block.create<br>base.dashboard.create|
|30|base:dashboard:delete|R|—|base.dashboard.block.delete<br>base.dashboard.delete|
|31|base:dashboard:read|N|—|base.dashboard.block.data<br>base.dashboard.block.get<br>base.dashboard.block.list<br>base.dashboard.get<br>base.dashboard.list<br>bitable.app.dashboard.list|
|32|base:dashboard:update|N|—|base.dashboard.arrange<br>base.dashboard.block.update<br>base.dashboard.share.get<br>base.dashboard.share.update<br>base.dashboard.update|
|33|base:event:read|Q|—|表格变更回调不证明该 scope<br>保留待证，不分派|
|34|base:field:create|N|—|bitable.app.table.field.create|
|35|base:field:delete|R|—|bitable.app.table.field.delete|
|36|base:field:read|I|read_shared|bitable.app.table.field.list|
|37|base:field:update|N|—|bitable.app.table.field.update|
|38|base:field_group:create|N|—|bitable.app.table.field_group.create|
|39|base:form:create|N|—|base.form.create|
|40|base:form:delete|R|—|base.form.delete|
|41|base:form:read|N|—|base.form.detail<br>base.form.get<br>base.form.list<br>base.form.questions.list<br>bitable.app.table.form.field.list<br>bitable.app.table.form.get|
|42|base:form:update|N|—|base.form.questions.create<br>base.form.questions.delete<br>base.form.questions.update<br>base.form.share.get<br>base.form.share.update<br>base.form.submit<br>base.form.update<br>bitable.app.table.form.field.patch<br>bitable.app.table.form.patch<br>bitable.app.table.form.upgrade|
|43|base:history:read|N|—|base.history|
|44|base:plugin:read|Q|—|无可核对的插件读取接口<br>保留待证，不分派|
|45|base:record:create|N|—|bitable.app.table.record.batch_create<br>bitable.app.table.record.create|
|46|base:record:delete|R|—|bitable.app.table.record.batch_delete<br>bitable.app.table.record.delete|
|47|base:record:read|P|read_shared|bitable.app.table.record.batch_get|
|48|base:record:retrieve|I|read_shared|bitable.app.table.record.search|
|49|base:record:update|N|—|bitable.app.table.record.batch_update<br>bitable.app.table.record.update|
|50|base:role:create|R|—|base.app.role.create<br>bitable.app.role.create|
|51|base:role:delete|R|—|bitable.app.role.delete|
|52|base:role:read|R|—|base.app.role.list<br>bitable.app.role.list|
|53|base:role:update|R|—|base.app.role.update<br>bitable.app.role.update|
|54|base:site:access|Q|—|保留待证，不分派|
|55|base:site:create|Q|—|保留待证，不分派|
|56|base:site:delete|Q|—|保留待证，不分派|
|57|base:site:read|Q|—|保留待证，不分派|
|58|base:site:update|Q|—|保留待证，不分派|
|59|base:table:create|N|—|bitable.app.table.batch_create<br>bitable.app.table.create|
|60|base:table:delete|R|—|bitable.app.table.batch_delete<br>bitable.app.table.delete|
|61|base:table:read|I|read_shared|bitable.app.table.list|
|62|base:table:update|N|—|bitable.app.table.patch|
|63|base:template:read|N|—|base.template.categories<br>base.template.list<br>base.template.search|
|64|base:view:read|P|read_shared|bitable.app.table.view.get<br>bitable.app.table.view.list|
|65|base:view:write_only|N|—|bitable.app.table.view.create<br>bitable.app.table.view.delete<br>bitable.app.table.view.patch|
|66|base:webpage:create|Q|—|保留待证，不分派|
|67|base:webpage:read|Q|—|保留待证，不分派|
|68|base:webpage:update|Q|—|保留待证，不分派|
|69|base:workflow:create|R|—|base.workflow.create|
|70|base:workflow:delete|Q|—|已核实启停、增改，未证实删除<br>保留待证，不分派|
|71|base:workflow:read|N|—|base.workflow.get<br>base.workflow.list<br>bitable.app.block_workflow.list<br>bitable.app.workflow.list|
|72|base:workflow:update|R|—|base.workflow.disable<br>base.workflow.enable<br>base.workflow.update|
|73|base:workflow:write|R|—|bitable.app.workflow.update|
|74|base:workspace:create|N|—|base.workspace.create|
|75|base:workspace:list|Q|—|已核实实体列表，未证实空间枚举<br>保留待证，不分派|
|76|base:workspace:read|N|—|base.workspace.entities|
|77|base:workspace:update|R|—|base.app.create<br>base.workspace.move_in|
|78|bitable:app|L|—|bitable.app.block_workflow.list<br>bitable.app.table.record.get<br>bitable.app.table.record.list<br>bitable.app.workflow.update<br>重叠或历史授权，不单独推导操作|
|79|bitable:app:readonly|L|—|bitable.app.table.record.get<br>bitable.app.table.record.list<br>重叠或历史授权，不单独推导操作|
|80|board:whiteboard:node:create|N|—|board.whiteboard.node.create<br>board.whiteboard.node.create_plantuml<br>board.whiteboard.update_theme|
|81|board:whiteboard:node:delete|R|—|board.whiteboard.node.batch_delete|
|82|board:whiteboard:node:read|N|—|board.whiteboard.download_as_image<br>board.whiteboard.node.list<br>board.whiteboard.theme|
|83|board:whiteboard:node:update|Q|—|主题变更需 node:create，未证实通用节点更新<br>保留待证，不分派|
|84|calendar:calendar|L|—|calendar.event.share_info<br>重叠或历史授权，不单独推导操作|
|85|calendar:calendar.acl:create|R|—|calendar.acl.create|
|86|calendar:calendar.acl:delete|R|—|calendar.acl.delete|
|87|calendar:calendar.acl:read|R|—|calendar.acl.list<br>个人 calendar.acl.subscription<br>个人 calendar.acl.unsubscription|
|88|calendar:calendar.event:create|N|—|calendar.event.create|
|89|calendar:calendar.event:delete|R|—|calendar.event.delete|
|90|calendar:calendar.event:join|R|—|calendar.join|
|91|calendar:calendar.event:read|N|—|calendar.event.attendee.chat_member.list<br>calendar.event.attendee.list<br>calendar.event.get<br>calendar.event.instance_view<br>calendar.event.instances<br>calendar.event.list<br>calendar.event.search<br>calendar.event.share_info<br>个人 calendar.event.subscription<br>个人 calendar.event.unsubscription<br>字段 calendar.transfer|
|92|calendar:calendar.event:reply|R|—|calendar.event.reply|
|93|calendar:calendar.event:share|Q|—|share_info 读取不等于向人或群分享<br>保留待证，不分派|
|94|calendar:calendar.event:transfer|R|—|calendar.transfer|
|95|calendar:calendar.event:update|N|—|calendar.event.attendee.batch_delete<br>calendar.event.attendee.create<br>calendar.event.meeting_chat.create<br>calendar.event.meeting_chat.delete<br>calendar.event.meeting_minute.create<br>calendar.event.patch|
|96|calendar:calendar.free_busy:read|N|—|calendar.freebusy.batch<br>calendar.freebusy.list|
|97|calendar:calendar:create|N|—|calendar.create|
|98|calendar:calendar:delete|R|—|calendar.delete|
|99|calendar:calendar:read|N|—|calendar.get<br>calendar.list<br>calendar.mget<br>calendar.primary<br>calendar.primarys<br>calendar.search<br>个人 calendar.subscription<br>个人 calendar.unsubscription|
|100|calendar:calendar:readonly|L|—|calendar.event.share_info<br>重叠或历史授权，不单独推导操作|
|101|calendar:calendar:subscribe|N|—|calendar.subscribe<br>calendar.unsubscribe|
|102|calendar:calendar:update|N|—|calendar.patch|
|103|calendar:exchange.bindings:create|U|—|个人 calendar.exchange_binding.create|
|104|calendar:exchange.bindings:delete|U|—|个人 calendar.exchange_binding.delete|
|105|calendar:exchange.bindings:read|U|—|个人 calendar.exchange_binding.get|
|106|calendar:settings.caldav:create|U|—|个人 calendar.setting.generate_caldav_conf|
|107|calendar:settings.workhour:read|Q|—|忙闲接口不等于个人工作时间<br>保留待证，不分派|
|108|calendar:time_off:create|R|—|calendar.timeoff_event.create|
|109|calendar:time_off:delete|R|—|calendar.timeoff_event.delete|
|110|calendar:timeoff|L|—|重叠或历史授权，不单独推导操作|
|111|cardkit:card:read|Q|—|CardKit 创建、改卡及 ID 转换不证明读卡<br>保留待证，不分派|
|112|cardkit:card:write|N|—|cardkit.card.batch_update<br>cardkit.card.create<br>cardkit.card.element.content<br>cardkit.card.element.create<br>cardkit.card.element.delete<br>cardkit.card.element.patch<br>cardkit.card.element.update<br>cardkit.card.id_convert<br>cardkit.card.settings<br>cardkit.card.update|
|113|cardkit:template:read|Z|—|缺可核对的模板读取路径与身份<br>保留待证，不分派|
|114|contact:contact.base:readonly|P|get_user|contact.custom_attr.list<br>contact.department.batch<br>contact.department.children<br>contact.department.get<br>contact.department.list<br>contact.department.parent<br>个人 contact.department.search<br>contact.user.batch<br>contact.user.find_by_department<br>contact.user.get<br>contact.user.list|
|115|docs:doc|L|—|重叠或历史授权，不单独推导操作|
|116|docs:doc:readonly|L|—|重叠或历史授权，不单独推导操作|
|117|docs:document.comment:create|N|—|drive.file.comment.create<br>drive.file.comment.reply.create<br>drive2.comment_reaction.update_reaction|
|118|docs:document.comment:delete|R|—|drive.file.comment.reply.delete|
|119|docs:document.comment:read|N|—|drive.file.comment.batch_query<br>drive.file.comment.get<br>drive.file.comment.list<br>drive.file.comment.reply.list|
|120|docs:document.comment:update|N|—|drive.file.comment.patch<br>drive.file.comment.reply.update|
|121|docs:document.comment:write_only|L|—|重叠或历史授权，不单独推导操作|
|122|docs:document.content:read|N|—|docs.fetch|
|123|docs:document.media:download|N|—|drive.media.download|
|124|docs:document.media:upload|N|—|字段 base.form.submit<br>drive.media.upload_all<br>drive.media.upload_parts|
|125|docs:document.subscription|U|—|个人 drive.file.subscription.create<br>个人 drive.file.subscription.patch|
|126|docs:document.subscription:read|U|—|个人 drive.file.subscription.get|
|127|docs:document:copy|N|—|drive.file.copy|
|128|docs:document:export|N|—|drive.export_task.create<br>drive.export_task.download<br>drive.export_task.get|
|129|docs:document:import|N|—|drive.import_task.create<br>drive.import_task.get|
|130|docs:event.document_deleted:read|E|—|观察 drive.file.deleted_v1|
|131|docs:event.document_edited:read|E|—|观察 drive.file.edit_v1|
|132|docs:event.document_opened:read|E|—|观察 drive.file.read_v1|
|133|docs:event:subscribe|E|—|drive.file.delete_subscribe<br>drive.file.get_subscribe<br>drive.file.subscribe<br>drive.user.remove_subscription<br>drive.user.subscription<br>drive.user.subscription_status|
|134|docs:permission.member|L|—|重叠或历史授权，不单独推导操作|
|135|docs:permission.member:auth|N|—|drive.permission.member.auth|
|136|docs:permission.member:create|R|—|drive.permission.member.batch_create<br>drive.permission.member.create|
|137|docs:permission.member:delete|R|—|drive.permission.member.delete|
|138|docs:permission.member:readonly|L|—|重叠或历史授权，不单独推导操作|
|139|docs:permission.member:retrieve|R|—|drive.permission.member.list|
|140|docs:permission.member:transfer|R|—|drive.permission.member.transfer_owner|
|141|docs:permission.member:update|R|—|drive.permission.member.update|
|142|docs:permission.setting|L|—|重叠或历史授权，不单独推导操作|
|143|docs:permission.setting:read|R|—|drive.permission.public.get<br>drive2.permission.public.get|
|144|docs:permission.setting:readonly|L|—|重叠或历史授权，不单独推导操作|
|145|docs:permission.setting:write_only|R|—|drive.permission.public.password.create<br>drive.permission.public.password.delete<br>drive.permission.public.password.update<br>drive.permission.public.patch<br>drive2.permission.public.patch|
|146|docx:document|L|—|docx.document.block.children.batch_delete<br>重叠或历史授权，不单独推导操作|
|147|docx:document.block:convert|N|—|docx.document.convert|
|148|docx:document:create|N|—|docx.document.create|
|149|docx:document:readonly|P|read_linked_document|docs.fetch<br>docx.document.block.children.get<br>docx.document.block.get<br>docx.document.block.list<br>docx.document.get<br>docx.document.raw_content|
|150|docx:document:write_only|N|—|docx.document.block.batch_update<br>docx.document.block.children.create<br>docx.document.block.descendant.create<br>docx.document.block.patch<br>drive.files.patch|
|151|drive:document.content:read|Q|—|docs:document.content:read 是另一权限<br>保留待证，不分派|
|152|drive:document.mention:read|Q|—|文档评论不证明提及查询<br>保留待证，不分派|
|153|drive:drive|L|—|重叠或历史授权，不单独推导操作|
|154|drive:drive.metadata:readonly|N|—|drive.file.statistics.get<br>drive.meta.batch_query|
|155|drive:drive.search:readonly|Q|—|个人搜索是另一身份和权限<br>保留待证，不分派|
|156|drive:drive:readonly|L|—|drive.file.task_check<br>重叠或历史授权，不单独推导操作|
|157|drive:drive:version|R|—|drive.file.version.create<br>drive.file.version.delete|
|158|drive:drive:version:readonly|N|—|drive.file.version.get<br>drive.file.version.list|
|159|drive:export:readonly|L|—|重叠或历史授权，不单独推导操作|
|160|drive:file|L|—|重叠或历史授权，不单独推导操作|
|161|drive:file.like:readonly|R|—|drive2.file.like.list|
|162|drive:file.meta.sec_label.read_only|R|—|字段 drive.meta.batch_query<br>元数据可附带安全等级，字段由飞书按资源返回|
|163|drive:file:download|N|—|drive.file.download|
|164|drive:file:favorite|Q|—|保留待证，不分派|
|165|drive:file:favorite:readonly|Q|—|保留待证，不分派|
|166|drive:file:readonly|L|—|重叠或历史授权，不单独推导操作|
|167|drive:file:upload|N|—|drive.file.upload_all<br>drive.file.upload_parts<br>drive.files.patch|
|168|drive:file:view_record:readonly|R|—|drive.file.view_record.list|
|169|im:app_feed_card:write|R|—|im2.app_feed_card.batch.delete<br>im2.app_feed_card.batch.update<br>im2.app_feed_card.create<br>im2.chat_button.update|
|170|im:biz_entity_tag_relation:read|N|—|im2.biz_entity_tag_relation.get|
|171|im:biz_entity_tag_relation:write|N|—|im2.biz_entity_tag_relation.create<br>im2.biz_entity_tag_relation.update|
|172|im:chat|L|—|im.chat.members.bots<br>个人 im.chat.nickname.delete<br>个人 im.chat.nickname.get<br>个人 im.chat.nickname.update<br>个人 im.chat.user_setting.batch_query<br>个人 im.chat.user_setting.batch_update<br>重叠或历史授权，不单独推导操作|
|173|im:chat.access_event.bot_p2p_chat:read|E|—|观察 im.chat.access_event.bot_p2p_chat_entered_v1|
|174|im:chat.announcement:read|N|—|docx.chat.announcement.block.children.get<br>docx.chat.announcement.block.get<br>docx.chat.announcement.block.list<br>docx.chat.announcement.get<br>im.chat.announcement.get|
|175|im:chat.announcement:write_only|R|—|docx.chat.announcement.block.batch_update<br>docx.chat.announcement.block.children.batch_delete<br>docx.chat.announcement.block.children.create<br>im.chat.announcement.patch|
|176|im:chat.chat_pins:read|Q|—|保留待证，不分派|
|177|im:chat.chat_pins:write_only|Q|—|保留待证，不分派|
|178|im:chat.collab_plugins:read|Q|—|保留待证，不分派|
|179|im:chat.collab_plugins:write_only|Q|—|保留待证，不分派|
|180|im:chat.managers:write_only|R|—|im.chat.managers.add_managers<br>im.chat.managers.delete_managers|
|181|im:chat.members:bot_access|E|—|观察 im.chat.member.bot.added_v1<br>观察 im.chat.member.bot.deleted_v1|
|182|im:chat.members:read|P|list_members|im.chat.members.bots<br>im.chat.members.get<br>im.chat.members.is_in_chat|
|183|im:chat.members:write_only|R|—|im.chat.members.create<br>im.chat.members.delete<br>im.chat.members.me_join|
|184|im:chat.menu_tree:read|N|—|im.chat.menu_tree.get|
|185|im:chat.menu_tree:write_only|R|—|im.chat.menu_item.patch<br>im.chat.menu_tree.create<br>im.chat.menu_tree.delete<br>im.chat.menu_tree.sort|
|186|im:chat.moderation:read|R|—|im.chat.moderation.get|
|187|im:chat.tabs:read|I|read_chat_tabs|im.chat.tab.list_tabs|
|188|im:chat.tabs:write_only|R|—|im.chat.tab.create<br>im.chat.tab.delete_tabs<br>im.chat.tab.sort_tabs<br>im.chat.tab.update_tabs|
|189|im:chat.top_notice:write_only|R|—|im.chat.top_notice.delete_top_notice<br>im.chat.top_notice.put_top_notice|
|190|im:chat.widgets:read|Q|—|保留待证，不分派|
|191|im:chat.widgets:write_only|Q|—|保留待证，不分派|
|192|im:chat:create|R|—|im.chat.create|
|193|im:chat:delete|R|—|im.chat.delete|
|194|im:chat:moderation:write_only|R|—|im.chat.moderation.update|
|195|im:chat:operate_as_owner|R|—|im.chat.update<br>仅限本应用建群，权限与群主身份由飞书复核|
|196|im:chat:read|P|get_conversation|im.chat.get<br>im.chat.link<br>im.chat.list<br>个人 im.chat.nickname.get<br>im.chat.search<br>个人 im.chat.user_setting.batch_query<br>im.chats.batch_query<br>im2.chat.search|
|197|im:chat:readonly|L|—|im.chat.members.bots<br>个人 im.chat.nickname.get<br>个人 im.chat.user_setting.batch_query<br>重叠或历史授权，不单独推导操作|
|198|im:chat:update|R|—|im.chat.update|
|199|im:datasync.feed_card.time_sensitive:write|R|—|im2.feed_card.bot_time_sentive<br>im2.feed_card.patch|
|200|im:message|L|—|im.files.folder<br>个人 im.messages.read_status<br>重叠或历史授权，不单独推导操作|
|201|im:message.draft_write_as_user|Q|—|未证实草稿写入的个人端点<br>保留待证，不分派|
|202|im:message.group_at_msg.include_bot:readonly|L|—|重叠或历史授权，不单独推导操作|
|203|im:message.group_at_msg:readonly|I|群内提及入口|沿用原实现|
|204|im:message.group_msg|P|get_messages|字段 im.message.list<br>im.messages.mget<br>读取其他群会话时附加检查，不扩大收件条件|
|205|im:message.group_msg.include_bot:read|L|—|重叠或历史授权，不单独推导操作|
|206|im:message.p2p_msg:readonly|I|私聊入口|im.messages.mget|
|207|im:message.pins:read|N|—|im.pin.list|
|208|im:message.pins:write_only|R|—|im.pin.create<br>im.pin.delete|
|209|im:message.reactions:read|P|reactions|im.message.reaction.batch_query<br>im.messages.mget|
|210|im:message.reactions:write_only|I|reactions|沿用原实现|
|211|im:message.urgent|R|—|im.message.urgent_app|
|212|im:message.urgent.status:write|Q|—|发送加急与修改加急状态不同<br>保留待证，不分派|
|213|im:message.urgent:phone|R|—|im.message.urgent_phone|
|214|im:message.urgent:sms|R|—|im.message.urgent_sms|
|215|im:message:readonly|P|read_message|im.files.folder<br>im.message.get<br>im.message.list<br>im.message.read_users<br>im.messages.mget<br>个人 im.messages.read_status|
|216|im:message:recall|I|edit_message|沿用原实现|
|217|im:message:send_as_bot|P|reply / send_message / send_dm|im.follow_up<br>im.message.forward<br>im.message.merge_forward<br>im.message.system<br>im.reply.rich<br>im.send.rich<br>im.thread.forward|
|218|im:message:send_multi_depts|R|—|im.batch_message.delete<br>im.batch_message.get_progress<br>im.batch_message.read_user<br>im.batch.send|
|219|im:message:send_multi_users|R|—|im.batch_message.delete<br>im.batch_message.get_progress<br>im.batch_message.read_user<br>im.batch.send|
|220|im:message:send_sys_msg|R|—|im.message.system|
|221|im:message:update|P|edit_message|im.message.patch<br>im.message.update|
|222|im:resource|I|upload_* / download_* / read_resource|沿用原实现|
|223|im:tag:read|N|—|im2.biz_entity_tag_relation.get|
|224|im:tag:write|N|—|im2.tag.create<br>im2.tag.patch|
|225|im:url_preview.update|R|—|im2.url_preview.batch_update|
|226|im:user_agent:read|R|—|客户端标识敏感，不返回原值，未证实独立接口|
|227|mindnote:node:create|N|—|mindnotes.mindnote.node.create|
|228|mindnote:node:read|N|—|mindnotes.mindnote.node.list|
|229|sheets:spreadsheet|L|—|sheets.append<br>sheets.batch_sheets<br>sheets.batch_write<br>sheets.dimension.add<br>sheets.dimension.delete<br>sheets.dimension.insert<br>sheets.dimension.update<br>sheets.format.create<br>sheets.format.delete<br>sheets.format.get<br>sheets.format.update<br>sheets.image<br>sheets.merge<br>sheets.prepend<br>sheets.protected.create<br>sheets.protected.delete<br>sheets.protected.get<br>sheets.protected.update<br>sheets.spreadsheet.patch<br>sheets.spreadsheet.sheet.filter_view.condition.create<br>sheets.spreadsheet.sheet.filter_view.condition.delete<br>sheets.spreadsheet.sheet.filter_view.condition.update<br>sheets.spreadsheet.sheet.filter_view.create<br>sheets.spreadsheet.sheet.filter_view.delete<br>sheets.spreadsheet.sheet.filter_view.patch<br>sheets.spreadsheet.sheet.filter.create<br>sheets.spreadsheet.sheet.filter.delete<br>sheets.spreadsheet.sheet.filter.update<br>sheets.spreadsheet.sheet.find<br>sheets.spreadsheet.sheet.float_image.create<br>sheets.spreadsheet.sheet.float_image.delete<br>sheets.spreadsheet.sheet.float_image.patch<br>sheets.spreadsheet.sheet.get<br>sheets.spreadsheet.sheet.move_dimension<br>sheets.spreadsheet.sheet.query<br>sheets.spreadsheet.sheet.replace<br>sheets.style<br>sheets.style.batch<br>sheets.unmerge<br>sheets.validation.create<br>sheets.validation.delete<br>sheets.validation.get<br>sheets.validation.update<br>sheets.values.batch_get<br>sheets.write<br>重叠或历史授权，不单独推导操作|
|230|sheets:spreadsheet.meta:read|P|read_linked_document|sheets.spreadsheet.get|
|231|sheets:spreadsheet.meta:write_only|N|—|sheets.spreadsheet.patch|
|232|sheets:spreadsheet:create|N|—|sheets.spreadsheet.create|
|233|sheets:spreadsheet:read|P|read_linked_document|sheets.spreadsheet.sheet.get<br>sheets.spreadsheet.sheet.query|
|234|sheets:spreadsheet:readonly|L|—|sheets.format.get<br>sheets.spreadsheet.get<br>sheets.spreadsheet.sheet.filter_view.condition.get<br>sheets.spreadsheet.sheet.filter_view.condition.query<br>sheets.spreadsheet.sheet.filter_view.get<br>sheets.spreadsheet.sheet.filter_view.query<br>sheets.spreadsheet.sheet.filter.get<br>sheets.spreadsheet.sheet.find<br>sheets.spreadsheet.sheet.float_image.get<br>sheets.spreadsheet.sheet.float_image.query<br>sheets.spreadsheet.sheet.get<br>sheets.spreadsheet.sheet.query<br>sheets.values.batch_get<br>重叠或历史授权，不单独推导操作|
|235|sheets:spreadsheet:write_only|N|—|drive.files.patch|
|236|slides:presentation:create|N|—|slides.xml_presentation.create|
|237|slides:presentation:read|N|—|slides.xml_presentation.get<br>slides.xml_presentation.history.list<br>slides.xml_presentation.history.revert_status<br>slides.xml_presentation.slide.get|
|238|slides:presentation:screenshot|N|—|slides.xml_presentation.slide_image.list<br>slides.xml_presentation.slide_image.render|
|239|slides:presentation:update|N|—|slides.xml_presentation.history.revert<br>slides.xml_presentation.slide.create<br>slides.xml_presentation.slide.delete<br>slides.xml_presentation.slide.replace|
|240|slides:presentation:write_only|N|—|slides.xml_presentation.history.revert<br>slides.xml_presentation.slide.create<br>slides.xml_presentation.slide.delete<br>slides.xml_presentation.slide.replace|
|241|space:document.event:read|E|—|观察 drive.file.created_in_folder_v1|
|242|space:document:delete|R|—|drive.file.delete|
|243|space:document:move|R|—|drive.file.move|
|244|space:document:retrieve|N|—|drive.file.list|
|245|space:document:shortcut|N|—|drive.file.create_shortcut|
|246|space:folder:create|N|—|drive.file.create_folder|
|247|wiki:member:create|R|—|wiki.space.member.create|
|248|wiki:member:retrieve|R|—|wiki.space.member.list|
|249|wiki:member:update|R|—|wiki.space.member.delete|
|250|wiki:node:copy|N|—|wiki.space.node.copy|
|251|wiki:node:create|N|—|wiki.space.node.create|
|252|wiki:node:move|R|—|wiki.space.node.move<br>wiki.space.node.move_docs_to_wiki|
|253|wiki:node:read|I|read_linked_document|wiki.space.get_node|
|254|wiki:node:retrieve|N|—|wiki.space.node.list|
|255|wiki:node:update|N|—|wiki.space.node.update_title|
|256|wiki:setting:read|Q|—|仅证实更新设置<br>保留待证，不分派|
|257|wiki:setting:write_only|R|—|wiki.space.setting.update|
|258|wiki:space:read|N|—|wiki.space.get|
|259|wiki:space:retrieve|N|—|wiki.space.list|
|260|wiki:space:write_only|U|—|个人 wiki.space.create|
|261|wiki:wiki|L|—|wiki.task.get<br>重叠或历史授权，不单独推导操作|
|262|wiki:wiki:readonly|L|—|重叠或历史授权，不单独推导操作|

## 未包含在应用清单的个人授权

- im.message.search → search:message
- search.doc_wiki.search → search:docs:read
- search.message.create → search:message
- task.task.create → task:task:write
- task.task.get → task:task:read
- task.task.patch → task:task:write
- task.tasklist.tasks → task:tasklist:read
