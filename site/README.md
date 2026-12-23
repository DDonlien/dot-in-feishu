# FeishuDot

An owner-bound bridge with a native MCP event subscription on ChatGPT Sites. The recommended path uses Feishu HTTP event delivery to `/feishu/webhook`. The previously deployed receiver continues to work until live delivery is verified and `FEISHU_DIRECT_ONLY=true` is set. Keep the current D1 database and apply all pending migrations before deploying.

Read [the operator guide](plugin/skills/use-feishudot/SKILL.md). Run `npm run typecheck`, `npm test` and `npm run build` before publishing. The owner-only MCP endpoint exposes permissions and ingress counts. The public health route cannot establish end-to-end delivery. The user and app have separate permissions. User grants are encrypted at rest. No message bodies are stored in D1.

Event transport adapted from SlackDot under the included license.
