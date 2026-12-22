# FeishuDot
Independent Feishu bridge using the SlackDot event transport under the included license.
The owner-authenticated MCP endpoint exposes one event (feishu.message.created) and three tools for identity, replies and UTF-8 text attachments. Only messages from the configured sender in private chats or direct group mentions pass the local and hosted filters. Signed ingress requires the correct timestamp, app credential and Sites access. Delivery claims retain opaque identifiers for three hours. No message bodies are persisted in D1. A successful ingress is not confirmation of a chat reply.

Run npm test and npm run typecheck before deploying. Keep this deployment isolated from the original SlackDot project.
