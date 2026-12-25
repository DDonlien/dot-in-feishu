# 操作复查前后对照表

离线复核。输入、回执及权限分别见 [字段表](../site/lib/capabilities/contracts.json)、[样例](../site/tests/fixtures/operations.json)、[证据和修改前原值](operation-evidence.json)。
参数列和回执列仅计顶层字段，零表示仅有通用结构、空回执或专用传输。条件许可和身份须在实际调用时再查。

|操作|证据|身份|逐次确认|查询 / 请求体 / 回执|调整项|
|---|---|---|---|---|---|
|application.app_version.get|SDK + 接口页|应用|是|2 / 0 / 1|—|
|application.app_version.list|SDK + 接口页|应用|是|5 / 0 / 3|—|
|application.command.create|CLI|应用|是|0 / 3 / 3|—|
|application.command.delete|CLI|应用|是|0 / 0 / 0|—|
|application.command.list|CLI|应用|否|2 / 0 / 1|—|
|application.command.update|CLI|应用|是|0 / 2 / 3|—|
|application.self.get|SDK + 接口页|应用|是|2 / 0 / 1|—|
|base.app.create|CLI|应用|是|0 / 3 / 2|—|
|base.app.get|CLI|应用|否|0 / 0 / 3|—|
|base.app.role.create|SDK + 接口页|应用|是|0 / 4 / 1|fields|
|base.app.role.list|SDK + 接口页|应用|是|2 / 0 / 4|—|
|base.app.role.update|SDK + 接口页|应用|是|0 / 4 / 1|fields|
|base.block.create|CLI|应用|是|0 / 3 / 1|—|
|base.block.delete|CLI|应用|是|0 / 0 / 1|—|
|base.block.list|CLI|应用|否|0 / 1 / 1|—|
|base.block.move|CLI|应用|是|0 / 3 / 1|—|
|base.block.rename|CLI|应用|是|0 / 1 / 1|—|
|base.dashboard.arrange|CLI|应用|是|1 / 0 / 0|query|
|base.dashboard.block.create|CLI|应用|是|1 / 4 / 3|query|
|base.dashboard.block.data|CLI|应用|否|0 / 0 / 1|—|
|base.dashboard.block.delete|CLI|应用|是|0 / 0 / 0|—|
|base.dashboard.block.get|CLI|应用|否|1 / 0 / 3|query|
|base.dashboard.block.list|CLI|应用|否|2 / 0 / 3|—|
|base.dashboard.block.update|CLI|应用|是|1 / 3 / 3|query|
|base.dashboard.create|CLI|应用|是|0 / 2 / 2|—|
|base.dashboard.delete|CLI|应用|是|0 / 0 / 0|—|
|base.dashboard.get|CLI|应用|否|0 / 0 / 2|—|
|base.dashboard.list|CLI|应用|否|2 / 0 / 3|—|
|base.dashboard.share.get|CLI|应用|是|0 / 0 / 3|scopes|
|base.dashboard.share.update|CLI|应用|是|0 / 3 / 2|fields|
|base.dashboard.update|CLI|应用|是|0 / 2 / 2|—|
|base.form.create|CLI|应用|是|0 / 2 / 3|—|
|base.form.delete|CLI|应用|是|0 / 0 / 0|—|
|base.form.detail|CLI|应用|否|0 / 1 / 2|—|
|base.form.get|CLI|应用|否|0 / 0 / 3|—|
|base.form.list|CLI|应用|否|2 / 0 / 3|—|
|base.form.questions.create|CLI|应用|是|0 / 1 / 1|—|
|base.form.questions.delete|CLI|应用|是|0 / 2 / 0|—|
|base.form.questions.list|CLI|应用|否|2 / 0 / 2|—|
|base.form.questions.update|CLI|应用|是|0 / 1 / 2|—|
|base.form.share.get|CLI|应用|是|0 / 0 / 2|scopes|
|base.form.share.update|CLI|应用|是|0 / 3 / 1|fields|
|base.form.submit|CLI|应用|是|0 / 2 / 1|optional|
|base.form.update|CLI|应用|是|0 / 2 / 3|—|
|base.history|CLI|应用|否|4 / 0 / 2|—|
|base.page.block.create|CLI|应用|是|0 / 4 / 1|—|
|base.page.block.data|CLI|应用|否|1 / 0 / 1|query|
|base.page.block.get|CLI|应用|否|0 / 0 / 6|—|
|base.page.block.list|CLI|应用|否|2 / 0 / 3|—|
|base.page.block.update|CLI|应用|是|0 / 2 / 1|—|
|base.page.create|CLI|应用|是|0 / 1 / 0|—|
|base.page.delete|CLI|应用|是|0 / 0 / 0|—|
|base.page.get|CLI|应用|否|0 / 0 / 6|—|
|base.page.list|CLI|应用|否|2 / 0 / 3|—|
|base.page.rename|CLI|应用|是|0 / 1 / 0|—|
|base.template.categories|CLI|应用|否|0 / 0 / 1|—|
|base.template.list|CLI|应用|否|3 / 0 / 3|query|
|base.template.search|CLI|应用|否|3 / 0 / 3|—|
|base.workflow.create|CLI|应用|是|0 / 2 / 1|fields|
|base.workflow.disable|CLI|应用|是|0 / 0 / 1|—|
|base.workflow.enable|CLI|应用|是|0 / 0 / 0|—|
|base.workflow.get|CLI|应用|否|0 / 0 / 2|—|
|base.workflow.list|CLI|应用|否|0 / 3 / 3|—|
|base.workflow.update|CLI|应用|是|0 / 2 / 2|fields|
|base.workspace.create|CLI|应用|是|0 / 1 / 1|—|
|base.workspace.entities|CLI|应用|否|3 / 0 / 1|—|
|base.workspace.move_in|CLI|应用|是|0 / 1 / 0|—|
|bitable.app.block_workflow.list|SDK + 接口页|应用|否|0 / 0 / 1|scopes|
|bitable.app.copy|SDK + 接口页|应用|是|0 / 4 / 1|—|
|bitable.app.create|SDK + 接口页|应用|是|4 / 3 / 1|—|
|bitable.app.dashboard.copy|SDK + 接口页|应用|是|0 / 1 / 2|—|
|bitable.app.dashboard.list|SDK + 接口页|应用|否|3 / 0 / 4|—|
|bitable.app.get|SDK + 接口页|应用|否|0 / 0 / 1|—|
|bitable.app.role.create|SDK + 接口页|应用|是|0 / 3 / 1|fields|
|bitable.app.role.delete|SDK + 接口页|应用|是|0 / 0 / 0|—|
|bitable.app.role.list|SDK + 接口页|应用|是|2 / 0 / 4|—|
|bitable.app.role.member.batch_create|SDK + 接口页|应用|是|0 / 1 / 0|—|
|bitable.app.role.member.batch_delete|SDK + 接口页|应用|是|0 / 1 / 0|—|
|bitable.app.role.member.create|SDK + 接口页|应用|是|1 / 1 / 0|fields|
|bitable.app.role.member.delete|SDK + 接口页|应用|是|1 / 0 / 0|—|
|bitable.app.role.member.list|SDK + 接口页|应用|是|2 / 0 / 4|—|
|bitable.app.role.update|SDK + 接口页|应用|是|0 / 3 / 1|fields|
|bitable.app.table.batch_create|SDK + 接口页|应用|是|0 / 1 / 1|—|
|bitable.app.table.batch_delete|SDK + 接口页|应用|是|0 / 1 / 0|—|
|bitable.app.table.create|SDK + 接口页|应用|是|0 / 1 / 3|—|
|bitable.app.table.delete|SDK + 接口页|应用|是|0 / 0 / 0|—|
|bitable.app.table.field_group.create|SDK + 接口页|应用|是|0 / 1 / 1|—|
|bitable.app.table.field.create|SDK + 接口页|应用|是|1 / 8 / 1|—|
|bitable.app.table.field.delete|SDK + 接口页|应用|是|0 / 0 / 2|—|
|bitable.app.table.field.list|SDK + 接口页|应用|否|4 / 0 / 4|—|
|bitable.app.table.field.update|SDK + 接口页|应用|是|1 / 7 / 1|fields|
|bitable.app.table.form.field.list|SDK + 接口页|应用|否|2 / 0 / 4|—|
|bitable.app.table.form.field.patch|SDK + 接口页|应用|是|0 / 6 / 1|—|
|bitable.app.table.form.get|SDK + 接口页|应用|否|0 / 0 / 1|—|
|bitable.app.table.form.patch|SDK + 接口页|应用|是|0 / 5 / 1|fields|
|bitable.app.table.form.upgrade|SDK + 接口页|应用|是|0 / 2 / 1|—|
|bitable.app.table.list|SDK + 接口页|应用|否|2 / 0 / 4|—|
|bitable.app.table.patch|SDK + 接口页|应用|是|0 / 1 / 1|—|
|bitable.app.table.record.batch_create|SDK + 接口页|应用|是|3 / 1 / 1|—|
|bitable.app.table.record.batch_delete|SDK + 接口页|应用|是|1 / 1 / 1|—|
|bitable.app.table.record.batch_get|SDK + 接口页|应用|否|0 / 4 / 3|—|
|bitable.app.table.record.batch_update|SDK + 接口页|应用|是|3 / 1 / 1|—|
|bitable.app.table.record.create|SDK + 接口页|应用|是|3 / 2 / 1|fields|
|bitable.app.table.record.delete|SDK + 接口页|应用|是|1 / 0 / 2|—|
|bitable.app.table.record.get|SDK + 接口页|应用|否|5 / 0 / 1|scopes|
|bitable.app.table.record.list|SDK + 接口页|应用|否|10 / 0 / 4|scopes|
|bitable.app.table.record.search|SDK + 接口页|应用|否|3 / 5 / 4|—|
|bitable.app.table.record.update|SDK + 接口页|应用|是|3 / 1 / 1|fields|
|bitable.app.table.view.create|SDK + 接口页|应用|是|0 / 2 / 1|—|
|bitable.app.table.view.delete|SDK + 接口页|应用|是|0 / 0 / 0|—|
|bitable.app.table.view.get|SDK + 接口页|应用|否|1 / 0 / 1|—|
|bitable.app.table.view.list|SDK + 接口页|应用|否|3 / 0 / 4|—|
|bitable.app.table.view.patch|SDK + 接口页|应用|是|1 / 2 / 1|—|
|bitable.app.update|SDK + 接口页|应用|是|0 / 2 / 1|—|
|bitable.app.workflow.list|SDK + 接口页|应用|否|0 / 0 / 1|—|
|bitable.app.workflow.update|SDK + 接口页|应用|是|0 / 1 / 0|—|
|board.whiteboard.download_as_image|SDK + 接口页|应用|是|0 / 0 / 0|—|
|board.whiteboard.node.batch_delete|SDK + 接口页|应用|是|1 / 1 / 1|—|
|board.whiteboard.node.create|SDK + 接口页|应用|是|2 / 2 / 2|—|
|board.whiteboard.node.create_plantuml|SDK + 接口页|应用|是|0 / 7 / 2|—|
|board.whiteboard.node.list|SDK + 接口页|应用|否|1 / 0 / 1|—|
|board.whiteboard.theme|SDK + 接口页|应用|否|0 / 0 / 1|—|
|board.whiteboard.update_theme|SDK + 接口页|应用|是|0 / 1 / 0|—|
|bot.menu.delete|接口页|应用|是|1 / 1 / 0|query, fields|
|bot.menu.set|接口页|应用|是|1 / 2 / 1|query, fields|
|calendar.acl.create|SDK + 接口页|应用|是|1 / 2 / 3|fields|
|calendar.acl.delete|SDK + 接口页|应用|是|0 / 0 / 0|—|
|calendar.acl.list|SDK + 接口页|应用|是|3 / 0 / 3|—|
|calendar.acl.subscription|SDK + 接口页|本人|是|0 / 0 / 0|—|
|calendar.acl.unsubscription|SDK + 接口页|本人|是|0 / 0 / 0|—|
|calendar.create|SDK + 接口页|应用|是|0 / 5 / 1|fields|
|calendar.delete|SDK + 接口页|应用|是|0 / 0 / 0|—|
|calendar.event.attendee.batch_delete|SDK + 接口页|应用|是|1 / 5 / 0|—|
|calendar.event.attendee.chat_member.list|SDK + 接口页|应用|是|4 / 0 / 3|—|
|calendar.event.attendee.create|SDK + 接口页|应用|是|1 / 5 / 1|—|
|calendar.event.attendee.list|SDK + 接口页|应用|是|5 / 0 / 3|—|
|calendar.event.create|SDK + 接口页|应用|是|2 / 18 / 1|fields|
|calendar.event.delete|SDK + 接口页|应用|是|1 / 0 / 0|—|
|calendar.event.get|SDK + 接口页|应用|否|5 / 0 / 1|—|
|calendar.event.instance_view|SDK + 接口页|应用|否|3 / 0 / 1|—|
|calendar.event.instances|SDK + 接口页|应用|否|4 / 0 / 3|—|
|calendar.event.list|SDK + 接口页|应用|否|8 / 0 / 4|—|
|calendar.event.meeting_chat.create|SDK + 接口页|应用|是|0 / 0 / 2|—|
|calendar.event.meeting_chat.delete|SDK + 接口页|应用|是|1 / 0 / 0|—|
|calendar.event.meeting_minute.create|SDK + 接口页|应用|是|0 / 0 / 1|—|
|calendar.event.patch|SDK + 接口页|应用|是|1 / 18 / 1|fields|
|calendar.event.reply|SDK + 接口页|应用|是|0 / 1 / 0|—|
|calendar.event.search|SDK + 接口页|应用|否|3 / 2 / 2|—|
|calendar.event.share_info|目录|应用|是|0 / 0 / 1|—|
|calendar.event.subscription|SDK + 接口页|应用 → 本人|是|2 / 0 / 0|as|
|calendar.event.unsubscription|SDK + 接口页|应用 → 本人|是|2 / 0 / 0|as|
|calendar.exchange_binding.create|SDK + 接口页|本人|是|1 / 3 / 5|fields|
|calendar.exchange_binding.delete|SDK + 接口页|本人|是|0 / 0 / 0|—|
|calendar.exchange_binding.get|SDK + 接口页|本人|是|1 / 0 / 5|—|
|calendar.freebusy.batch|SDK + 接口页|应用|是|1 / 6 / 1|—|
|calendar.freebusy.list|SDK + 接口页|应用|是|1 / 7 / 1|—|
|calendar.get|SDK + 接口页|应用|否|0 / 0 / 10|—|
|calendar.join|CLI|应用|是|0 / 1 / 0|—|
|calendar.list|SDK + 接口页|应用|否|3 / 0 / 4|—|
|calendar.mget|SDK + 接口页|应用|否|1 / 1 / 1|—|
|calendar.patch|SDK + 接口页|应用|是|0 / 5 / 1|fields|
|calendar.primary|SDK + 接口页|应用|是|2 / 0 / 1|—|
|calendar.primarys|SDK + 接口页|应用|是|1 / 1 / 1|—|
|calendar.search|SDK + 接口页|应用|否|2 / 1 / 2|—|
|calendar.setting.generate_caldav_conf|SDK + 接口页|本人|是|0 / 1 / 4|—|
|calendar.subscribe|SDK + 接口页|应用|是|0 / 0 / 1|—|
|calendar.subscription|SDK + 接口页|本人|是|0 / 0 / 0|—|
|calendar.timeoff_event.create|SDK + 接口页|应用|是|1 / 6 / 7|fields|
|calendar.timeoff_event.delete|SDK + 接口页|应用|是|0 / 0 / 0|—|
|calendar.transfer|CLI|应用|是|1 / 2 / 0|optional|
|calendar.unsubscribe|SDK + 接口页|应用|是|0 / 0 / 0|—|
|calendar.unsubscription|SDK + 接口页|本人|是|0 / 0 / 0|—|
|cardkit.card.batch_update|SDK + 接口页|应用|是|0 / 3 / 0|—|
|cardkit.card.create|SDK + 接口页|应用|是|0 / 2 / 1|—|
|cardkit.card.element.content|SDK + 接口页|应用|是|0 / 3 / 0|—|
|cardkit.card.element.create|SDK + 接口页|应用|是|0 / 5 / 0|—|
|cardkit.card.element.delete|SDK + 接口页|应用|是|0 / 2 / 0|—|
|cardkit.card.element.patch|SDK + 接口页|应用|是|0 / 3 / 0|—|
|cardkit.card.element.update|SDK + 接口页|应用|是|0 / 3 / 0|—|
|cardkit.card.id_convert|SDK|应用|否|0 / 1 / 1|—|
|cardkit.card.settings|SDK + 接口页|应用|是|0 / 3 / 0|—|
|cardkit.card.update|SDK + 接口页|应用|是|0 / 3 / 0|—|
|contact.custom_attr.list|SDK + 接口页|应用|是|2 / 0 / 3|—|
|contact.department.batch|SDK + 接口页|应用|是|3 / 0 / 1|—|
|contact.department.children|SDK + 接口页|应用|是|5 / 0 / 3|—|
|contact.department.get|SDK + 接口页|应用|是|2 / 0 / 1|—|
|contact.department.list|SDK + 接口页|应用|是|6 / 0 / 3|—|
|contact.department.parent|SDK + 接口页|应用|是|5 / 0 / 3|—|
|contact.department.search|SDK + 接口页|本人|是|4 / 1 / 3|—|
|contact.user.batch|SDK + 接口页|应用|是|3 / 0 / 1|—|
|contact.user.find_by_department|SDK + 接口页|应用|是|5 / 0 / 3|—|
|contact.user.get|SDK + 接口页|应用|是|2 / 0 / 1|—|
|contact.user.list|SDK + 接口页|应用|是|5 / 0 / 3|—|
|docs.fetch|CLI|应用|否|0 / 6 / 1|fields, also|
|docx.chat.announcement.block.batch_update|SDK + 接口页|应用|是|3 / 1 / 3|—|
|docx.chat.announcement.block.children.batch_delete|SDK + 接口页|应用|是|2 / 2 / 2|—|
|docx.chat.announcement.block.children.create|SDK + 接口页|应用|是|3 / 2 / 3|—|
|docx.chat.announcement.block.children.get|SDK + 接口页|应用|否|4 / 0 / 3|—|
|docx.chat.announcement.block.get|SDK + 接口页|应用|否|2 / 0 / 1|—|
|docx.chat.announcement.block.list|SDK + 接口页|应用|否|4 / 0 / 3|—|
|docx.chat.announcement.get|SDK + 接口页|应用|否|1 / 0 / 10|—|
|docx.document.block.batch_update|SDK + 接口页|应用|是|3 / 1 / 3|—|
|docx.document.block.children.batch_delete|SDK + 接口页|应用|是|2 / 2 / 2|scopes|
|docx.document.block.children.create|SDK + 接口页|应用|是|3 / 2 / 3|—|
|docx.document.block.children.get|SDK + 接口页|应用|否|5 / 0 / 3|—|
|docx.document.block.descendant.create|SDK + 接口页|应用|是|3 / 3 / 4|—|
|docx.document.block.get|SDK + 接口页|应用|否|2 / 0 / 1|—|
|docx.document.block.list|SDK + 接口页|应用|否|4 / 0 / 3|—|
|docx.document.block.patch|SDK + 接口页|应用|是|3 / 16 / 3|fields|
|docx.document.convert|SDK + 接口页|应用|否|1 / 2 / 3|—|
|docx.document.create|SDK + 接口页|应用|是|0 / 2 / 1|—|
|docx.document.get|SDK + 接口页|应用|否|0 / 0 / 1|—|
|docx.document.raw_content|SDK + 接口页|应用|否|1 / 0 / 1|—|
|drive.export_task.create|SDK + 接口页|应用|是|0 / 5 / 1|fields|
|drive.export_task.download|SDK + 接口页|应用|是|0 / 0 / 0|—|
|drive.export_task.get|SDK + 接口页|应用|否|1 / 0 / 1|—|
|drive.file.comment.batch_query|SDK + 接口页|应用|否|2 / 3 / 1|—|
|drive.file.comment.create|SDK + 接口页|应用|是|2 / 1 / 12|fields|
|drive.file.comment.get|SDK + 接口页|应用|否|3 / 0 / 12|—|
|drive.file.comment.list|SDK + 接口页|应用|否|8 / 0 / 3|—|
|drive.file.comment.patch|SDK + 接口页|应用|是|1 / 1 / 1|—|
|drive.file.comment.reply.create|SDK + 接口页|应用|是|2 / 2 / 7|—|
|drive.file.comment.reply.delete|SDK + 接口页|应用|是|1 / 0 / 1|—|
|drive.file.comment.reply.list|SDK + 接口页|应用|否|5 / 0 / 3|—|
|drive.file.comment.reply.update|SDK + 接口页|应用|是|2 / 1 / 1|—|
|drive.file.copy|SDK + 接口页|应用|是|1 / 4 / 1|—|
|drive.file.create_folder|SDK + 接口页|应用|是|0 / 2 / 2|—|
|drive.file.create_shortcut|SDK + 接口页|应用|是|1 / 2 / 1|—|
|drive.file.delete|SDK + 接口页|应用|是|2 / 0 / 1|—|
|drive.file.delete_subscribe|SDK + 接口页|应用|是|2 / 0 / 1|—|
|drive.file.download|SDK + 接口页|应用|是|1 / 0 / 0|—|
|drive.file.get_subscribe|SDK + 接口页|应用|否|2 / 0 / 1|—|
|drive.file.list|SDK + 接口页|应用|否|7 / 0 / 3|—|
|drive.file.move|SDK + 接口页|应用|是|0 / 2 / 1|—|
|drive.file.statistics.get|SDK + 接口页|应用|否|1 / 0 / 3|—|
|drive.file.subscribe|SDK + 接口页|应用|是|2 / 0 / 0|—|
|drive.file.subscription.create|SDK + 接口页|本人|是|0 / 4 / 4|—|
|drive.file.subscription.get|SDK + 接口页|本人|是|0 / 1 / 4|—|
|drive.file.subscription.patch|SDK + 接口页|本人|是|0 / 2 / 4|—|
|drive.file.task_check|SDK + 接口页|应用|否|1 / 0 / 1|—|
|drive.file.upload_all|SDK + 接口页|应用|是|0 / 3 / 1|—|
|drive.file.upload_parts|SDK + 接口页|应用|是|0 / 3 / 1|—|
|drive.file.version.create|SDK + 接口页|应用|是|1 / 10 / 10|—|
|drive.file.version.delete|SDK + 接口页|应用|是|2 / 0 / 0|—|
|drive.file.version.get|SDK + 接口页|应用|否|4 / 0 / 10|—|
|drive.file.version.list|SDK + 接口页|应用|否|4 / 0 / 3|—|
|drive.file.view_record.list|SDK + 接口页|应用|是|4 / 0 / 3|—|
|drive.files.patch|目录|应用|是|1 / 1 / 0|—|
|drive.import_task.create|SDK + 接口页|应用|是|0 / 6 / 1|fields|
|drive.import_task.get|SDK + 接口页|应用|否|0 / 0 / 1|—|
|drive.media.download|SDK + 接口页|应用|是|1 / 0 / 0|—|
|drive.media.upload_all|SDK + 接口页|应用|是|0 / 3 / 1|—|
|drive.media.upload_parts|SDK + 接口页|应用|是|0 / 3 / 1|—|
|drive.meta.batch_query|SDK + 接口页|应用|是|1 / 2 / 2|—|
|drive.permission.member.auth|SDK + 接口页|应用|是|2 / 0 / 1|—|
|drive.permission.member.batch_create|SDK + 接口页|应用|是|2 / 1 / 1|—|
|drive.permission.member.create|SDK + 接口页|应用|是|2 / 5 / 1|—|
|drive.permission.member.delete|SDK + 接口页|应用|是|2 / 2 / 0|—|
|drive.permission.member.list|SDK + 接口页|应用|是|3 / 0 / 1|—|
|drive.permission.member.transfer_owner|SDK + 接口页|应用|是|5 / 2 / 0|—|
|drive.permission.member.update|SDK + 接口页|应用|是|2 / 4 / 1|fields|
|drive.permission.public.get|SDK + 接口页|应用|是|1 / 0 / 1|—|
|drive.permission.public.password.create|SDK + 接口页|应用|是|1 / 0 / 1|—|
|drive.permission.public.password.delete|SDK + 接口页|应用|是|1 / 0 / 0|—|
|drive.permission.public.password.update|SDK + 接口页|应用|是|1 / 0 / 1|—|
|drive.permission.public.patch|SDK + 接口页|应用|是|1 / 6 / 1|—|
|drive.user.remove_subscription|SDK + 接口页|应用|是|1 / 0 / 0|scopes|
|drive.user.subscription|SDK + 接口页|应用|是|0 / 1 / 0|scopes|
|drive.user.subscription_status|SDK + 接口页|应用|否|1 / 0 / 1|scopes|
|drive2.comment_reaction.update_reaction|SDK|应用|是|1 / 3 / 0|—|
|drive2.file.like.list|SDK + 接口页|应用|是|4 / 0 / 3|—|
|drive2.permission.public.get|SDK + 接口页|应用|是|1 / 0 / 1|—|
|drive2.permission.public.patch|SDK + 接口页|应用|是|1 / 8 / 1|fields|
|im.batch_message.delete|SDK + 接口页|应用|是|0 / 0 / 0|—|
|im.batch_message.get_progress|SDK + 接口页|应用|是|0 / 0 / 2|—|
|im.batch_message.read_user|SDK + 接口页|应用|是|0 / 0 / 1|—|
|im.batch.send|接口页|应用|是|0 / 5 / 5|fields|
|im.chat.announcement.get|SDK + 接口页|应用|否|1 / 0 / 8|—|
|im.chat.announcement.patch|SDK + 接口页|应用|是|0 / 2 / 0|—|
|im.chat.create|SDK + 接口页|应用|是|3 / 23 / 28|—|
|im.chat.delete|SDK + 接口页|应用|是|0 / 0 / 0|—|
|im.chat.get|SDK + 接口页|应用|否|1 / 0 / 32|—|
|im.chat.link|SDK + 接口页|应用|是|0 / 1 / 3|—|
|im.chat.list|SDK + 接口页|应用|否|5 / 0 / 3|—|
|im.chat.managers.add_managers|SDK + 接口页|应用|是|1 / 1 / 2|—|
|im.chat.managers.delete_managers|SDK + 接口页|应用|是|1 / 1 / 2|—|
|im.chat.members.bots|目录|应用|是|0 / 0 / 1|—|
|im.chat.members.create|SDK + 接口页|应用|是|2 / 1 / 3|—|
|im.chat.members.delete|SDK + 接口页|应用|是|1 / 1 / 1|—|
|im.chat.members.get|SDK + 接口页|应用|是|4 / 0 / 6|—|
|im.chat.members.is_in_chat|SDK + 接口页|应用|是|0 / 0 / 1|—|
|im.chat.members.me_join|SDK + 接口页|应用|是|0 / 0 / 0|—|
|im.chat.menu_item.patch|SDK + 接口页|应用|是|0 / 2 / 1|—|
|im.chat.menu_tree.create|SDK + 接口页|应用|是|0 / 1 / 1|—|
|im.chat.menu_tree.delete|SDK + 接口页|应用|是|0 / 1 / 1|—|
|im.chat.menu_tree.get|SDK + 接口页|应用|否|0 / 0 / 1|—|
|im.chat.menu_tree.sort|SDK + 接口页|应用|是|0 / 1 / 1|—|
|im.chat.moderation.get|SDK + 接口页|应用|是|3 / 0 / 4|—|
|im.chat.moderation.update|SDK + 接口页|应用|是|1 / 3 / 0|—|
|im.chat.nickname.delete|目录|本人|是|0 / 0 / 0|—|
|im.chat.nickname.get|目录|本人|是|0 / 0 / 1|—|
|im.chat.nickname.update|目录|本人|是|0 / 1 / 0|—|
|im.chat.search|SDK + 接口页|应用|否|4 / 0 / 3|—|
|im.chat.tab.create|SDK + 接口页|应用|是|0 / 1 / 1|—|
|im.chat.tab.delete_tabs|SDK + 接口页|应用|是|0 / 1 / 1|—|
|im.chat.tab.list_tabs|SDK + 接口页|应用|否|0 / 0 / 1|—|
|im.chat.tab.sort_tabs|SDK + 接口页|应用|是|0 / 1 / 1|—|
|im.chat.tab.update_tabs|SDK + 接口页|应用|是|0 / 1 / 1|—|
|im.chat.top_notice.delete_top_notice|SDK + 接口页|应用|是|0 / 0 / 0|—|
|im.chat.top_notice.put_top_notice|SDK + 接口页|应用|是|0 / 1 / 0|—|
|im.chat.update|SDK + 接口页|应用|是|1 / 21 / 0|—|
|im.chat.user_setting.batch_query|目录|本人|是|0 / 1 / 2|—|
|im.chat.user_setting.batch_update|目录|本人|是|0 / 1 / 1|—|
|im.chats.batch_query|CLI|应用|否|1 / 1 / 1|—|
|im.files.folder|目录|应用|否|3 / 0 / 2|—|
|im.follow_up|SDK + 接口页|应用|是|0 / 1 / 0|—|
|im.message.forward|SDK + 接口页|应用|是|2 / 1 / 17|—|
|im.message.get|SDK + 接口页|应用|是|3 / 0 / 1|—|
|im.message.list|SDK + 接口页|应用|是|10 / 0 / 3|query|
|im.message.merge_forward|SDK + 接口页|应用|是|2 / 2 / 2|—|
|im.message.patch|SDK + 接口页|应用|是|0 / 1 / 0|—|
|im.message.reaction.batch_query|SDK + 接口页|应用|是|1 / 3 / 3|—|
|im.message.read_users|SDK + 接口页|应用|是|3 / 0 / 3|—|
|im.message.search|SDK + 接口页|本人|是|3 / 2 / 5|—|
|im.message.system|接口页|应用|是|1 / 4 / 14|—|
|im.message.update|SDK + 接口页|应用|是|0 / 2 / 17|—|
|im.message.urgent_app|SDK + 接口页|应用|是|1 / 1 / 1|—|
|im.message.urgent_phone|SDK + 接口页|应用|是|1 / 1 / 1|—|
|im.message.urgent_sms|SDK + 接口页|应用|是|1 / 1 / 1|—|
|im.messages.mget|CLI|应用|是|4 / 0 / 1|also|
|im.messages.read_status|目录|本人|是|0 / 1 / 2|—|
|im.pin.create|SDK + 接口页|应用|是|0 / 1 / 1|—|
|im.pin.delete|SDK + 接口页|应用|是|0 / 0 / 0|—|
|im.pin.list|SDK + 接口页|应用|否|5 / 0 / 3|—|
|im.reply.rich|SDK + 接口页|应用|是|0 / 4 / 17|—|
|im.send.rich|SDK + 接口页|应用|是|1 / 4 / 17|—|
|im.thread.forward|SDK + 接口页|应用|是|2 / 1 / 17|—|
|im2.app_feed_card.batch.delete|SDK + 接口页|应用|是|1 / 1 / 1|—|
|im2.app_feed_card.batch.update|SDK + 接口页|应用|是|1 / 1 / 1|—|
|im2.app_feed_card.create|SDK + 接口页|应用|是|1 / 2 / 2|—|
|im2.biz_entity_tag_relation.create|SDK + 接口页|应用|是|0 / 4 / 0|—|
|im2.biz_entity_tag_relation.get|SDK + 接口页|应用|是|3 / 0 / 1|—|
|im2.biz_entity_tag_relation.update|SDK + 接口页|应用|是|0 / 4 / 0|—|
|im2.chat_button.update|SDK + 接口页|应用|是|1 / 4 / 1|—|
|im2.chat.search|SDK + 接口页|应用|是|3 / 3 / 5|—|
|im2.feed_card.bot_time_sentive|SDK + 接口页|应用|是|1 / 3 / 1|—|
|im2.feed_card.patch|SDK + 接口页|应用|是|1 / 2 / 1|—|
|im2.tag.create|SDK + 接口页|应用|是|0 / 2 / 2|—|
|im2.tag.patch|SDK + 接口页|应用|是|0 / 2 / 2|—|
|im2.url_preview.batch_update|SDK + 接口页|应用|是|0 / 2 / 0|—|
|mindnotes.mindnote.node.create|目录|应用|是|1 / 2 / 2|—|
|mindnotes.mindnote.node.list|目录|应用|否|1 / 0 / 1|—|
|search.doc_wiki.search|SDK|本人|是|0 / 5 / 5|—|
|search.message.create|SDK + 接口页|本人|是|3 / 9 / 3|—|
|sheets.append|接口页|应用|是|1 / 1 / 4|—|
|sheets.batch_sheets|接口页|应用|是|0 / 1 / 1|—|
|sheets.batch_write|接口页|应用|是|0 / 1 / 3|—|
|sheets.dimension.add|接口页|应用|是|0 / 1 / 2|—|
|sheets.dimension.delete|接口页|应用|是|0 / 1 / 2|—|
|sheets.dimension.insert|接口页|应用|是|0 / 2 / 0|—|
|sheets.dimension.update|接口页|应用|是|0 / 2 / 0|—|
|sheets.format.create|接口页|应用|是|0 / 1 / 1|—|
|sheets.format.delete|接口页|应用|是|0 / 1 / 1|—|
|sheets.format.get|接口页|应用|否|1 / 0 / 1|—|
|sheets.format.update|接口页|应用|是|0 / 1 / 1|—|
|sheets.image|接口页|应用|是|0 / 1 / 3|—|
|sheets.merge|接口页|应用|是|0 / 2 / 1|—|
|sheets.prepend|接口页|应用|是|0 / 1 / 4|—|
|sheets.protected.create|接口页|应用|是|1 / 1 / 1|—|
|sheets.protected.delete|接口页|应用|是|0 / 1 / 1|—|
|sheets.protected.get|接口页|应用|是|3 / 0 / 1|—|
|sheets.protected.update|接口页|应用|是|1 / 1 / 1|—|
|sheets.spreadsheet.create|SDK + 接口页|应用|是|0 / 3 / 1|fields|
|sheets.spreadsheet.get|SDK + 接口页|应用|否|1 / 0 / 1|also|
|sheets.spreadsheet.patch|SDK + 接口页|应用|是|0 / 1 / 0|also|
|sheets.spreadsheet.sheet.filter_view.condition.create|SDK + 接口页|应用|是|0 / 4 / 1|—|
|sheets.spreadsheet.sheet.filter_view.condition.delete|SDK + 接口页|应用|是|0 / 0 / 0|—|
|sheets.spreadsheet.sheet.filter_view.condition.get|SDK + 接口页|应用|否|0 / 0 / 1|—|
|sheets.spreadsheet.sheet.filter_view.condition.query|SDK + 接口页|应用|否|0 / 0 / 1|—|
|sheets.spreadsheet.sheet.filter_view.condition.update|SDK + 接口页|应用|是|0 / 3 / 1|fields|
|sheets.spreadsheet.sheet.filter_view.create|SDK + 接口页|应用|是|0 / 3 / 1|—|
|sheets.spreadsheet.sheet.filter_view.delete|SDK + 接口页|应用|是|0 / 0 / 0|—|
|sheets.spreadsheet.sheet.filter_view.get|SDK + 接口页|应用|否|0 / 0 / 1|—|
|sheets.spreadsheet.sheet.filter_view.patch|SDK + 接口页|应用|是|0 / 2 / 1|fields|
|sheets.spreadsheet.sheet.filter_view.query|SDK + 接口页|应用|否|0 / 0 / 1|—|
|sheets.spreadsheet.sheet.filter.create|SDK + 接口页|应用|是|0 / 3 / 0|—|
|sheets.spreadsheet.sheet.filter.delete|SDK + 接口页|应用|是|0 / 0 / 0|—|
|sheets.spreadsheet.sheet.filter.get|SDK + 接口页|应用|否|0 / 0 / 1|—|
|sheets.spreadsheet.sheet.filter.update|SDK + 接口页|应用|是|0 / 2 / 0|—|
|sheets.spreadsheet.sheet.find|SDK + 接口页|应用|否|0 / 2 / 1|scopes|
|sheets.spreadsheet.sheet.float_image.create|SDK + 接口页|应用|是|0 / 7 / 1|—|
|sheets.spreadsheet.sheet.float_image.delete|SDK + 接口页|应用|是|0 / 0 / 0|—|
|sheets.spreadsheet.sheet.float_image.get|SDK + 接口页|应用|否|0 / 0 / 1|—|
|sheets.spreadsheet.sheet.float_image.patch|SDK + 接口页|应用|是|0 / 6 / 1|fields|
|sheets.spreadsheet.sheet.float_image.query|SDK + 接口页|应用|否|0 / 0 / 1|—|
|sheets.spreadsheet.sheet.get|SDK + 接口页|应用|否|0 / 0 / 1|scopes|
|sheets.spreadsheet.sheet.move_dimension|SDK + 接口页|应用|是|0 / 2 / 0|scopes|
|sheets.spreadsheet.sheet.query|SDK + 接口页|应用|否|0 / 0 / 1|scopes|
|sheets.spreadsheet.sheet.replace|SDK + 接口页|应用|是|0 / 3 / 1|scopes|
|sheets.style|接口页|应用|是|0 / 1 / 1|—|
|sheets.style.batch|接口页|应用|是|0 / 1 / 6|—|
|sheets.unmerge|接口页|应用|是|0 / 1 / 1|—|
|sheets.validation.create|接口页|应用|是|0 / 3 / 0|—|
|sheets.validation.delete|接口页|应用|是|0 / 1 / 1|—|
|sheets.validation.get|接口页|应用|否|2 / 0 / 4|—|
|sheets.validation.update|接口页|应用|是|0 / 3 / 3|—|
|sheets.values.batch_get|接口页|应用|否|4 / 0 / 4|—|
|sheets.write|接口页|应用|是|0 / 1 / 6|—|
|slides.xml_presentation.create|目录|应用|是|0 / 1 / 5|—|
|slides.xml_presentation.get|目录|应用|否|2 / 0 / 1|—|
|slides.xml_presentation.history.list|目录|应用|否|2 / 0 / 3|—|
|slides.xml_presentation.history.revert|目录|应用|是|0 / 1 / 4|—|
|slides.xml_presentation.history.revert_status|目录|应用|否|1 / 0 / 3|—|
|slides.xml_presentation.slide_image.list|目录|应用|否|0 / 2 / 3|—|
|slides.xml_presentation.slide_image.render|目录|应用|否|0 / 1 / 1|—|
|slides.xml_presentation.slide.create|目录|应用|是|2 / 2 / 3|—|
|slides.xml_presentation.slide.delete|目录|应用|是|3 / 0 / 1|—|
|slides.xml_presentation.slide.get|目录|应用|否|3 / 0 / 2|—|
|slides.xml_presentation.slide.replace|目录|应用|是|2 / 3 / 3|—|
|task.task.create|SDK + 接口页|本人|是|1 / 21 / 1|—|
|task.task.get|SDK + 接口页|本人|是|1 / 0 / 1|—|
|task.task.patch|SDK + 接口页|本人|是|1 / 2 / 1|—|
|task.tasklist.tasks|SDK + 接口页|本人|是|6 / 0 / 3|—|
|wiki.space.create|SDK + 接口页|本人|是|0 / 3 / 1|fields|
|wiki.space.get|SDK + 接口页|应用|否|1 / 0 / 1|—|
|wiki.space.get_node|SDK + 接口页|应用|否|2 / 0 / 1|—|
|wiki.space.list|SDK + 接口页|应用|否|3 / 0 / 3|—|
|wiki.space.member.create|SDK + 接口页|应用|是|1 / 4 / 1|fields|
|wiki.space.member.delete|SDK + 接口页|应用|是|0 / 4 / 1|fields|
|wiki.space.member.list|SDK + 接口页|应用|是|2 / 0 / 3|—|
|wiki.space.node.copy|SDK + 接口页|应用|是|0 / 3 / 1|—|
|wiki.space.node.create|SDK + 接口页|应用|是|0 / 5 / 1|fields|
|wiki.space.node.list|SDK + 接口页|应用|否|3 / 0 / 3|—|
|wiki.space.node.move|SDK + 接口页|应用|是|0 / 2 / 1|—|
|wiki.space.node.move_docs_to_wiki|SDK + 接口页|应用|是|0 / 4 / 3|—|
|wiki.space.node.update_title|SDK + 接口页|应用|是|0 / 1 / 0|—|
|wiki.space.setting.update|SDK + 接口页|应用|是|0 / 3 / 1|—|
|wiki.task.get|SDK + 接口页|应用|否|1 / 0 / 1|—|
