# 在一台主机运行多个 FeishuDot

每名用户独占一个飞书自建应用、一个 Site、一条原生订阅和一个容器。容器主动连接飞书，只向该用户的 Site 投递加密事件。主机无需开放入站端口。机器关机、Docker 停止或网络长时间不可用时会漏收，未提供离线队列。宿主机管理员能访问挂载的密钥，仅在可信主机部署。

## 首次安装

使用 Node.js 24 和 Docker Compose v2。在 Windows 上客户端仍可使用原生 PowerShell 单实例桥接；多实例生成器要求 Linux/macOS 或 WSL Linux 文件系统的 POSIX 权限（不在 NTFS 挂载目录运行）。在独立的私有目录部署，例如 `~/.config/feishudot`。从仓库根目录复制下列文件。每台主机独立管理，勿把整个部署目录放进 Git。

```sh
umask 077
dest="$HOME/.config/feishudot"
mkdir -p "$dest"
chmod 700 "$dest"
cp bridge/bridge.cjs bridge/compose-users.cjs bridge/test.cjs bridge/package*.json "$dest/"
cd "$dest"
mkdir -p instances
chmod 700 instances
npm ci --ignore-scripts
node test.cjs
test -f .env || printf 'BRIDGE_UID=%s\nBRIDGE_GID=%s\n' "$(id -u)" "$(id -g)" > .env
```

默认镜像为 node:24-bookworm-slim，可在 .env 中设置 BRIDGE_IMAGE 指向本机已验证的 Node 24 镜像。没有安装 Node 的 Linux 主机可用同版镜像执行生成器，见下方命令。

## 添加一个人

1. 先按 [部署指南](../DEPLOY.md) 的飞书、Site 和订阅步骤核实身份。直连模式跳过 Vercel 部署，把配对程序的 endpoint 设为该用户的 `https://站点名.用户名.chatgpt.site/feishu/webhook`。每次新配对在独立目录执行。已有配对只需核对身份并更新部署副本的 endpoint。
2. 在部署目录建 `instances/alice/`，权限 0700。放入该用户的 `config.json`（appId、sender、bot 和 endpoint）和 `secret`（只含该应用的 App Secret），两个文件均设为 0600。通过受保护的输入流写入密钥。别将密钥放入环境变量、命令行或聊天。目录名使用小写字母开头的短名称，可含数字及连字符。
3. 在部署目录生成整份 Compose，校验后仅启动新增服务。将 alice 换成实际目录名。

```sh
set -e
umask 077
node compose-users.cjs > compose.next
docker compose -f compose.next config -q
mv compose.next compose.yaml
docker compose run --rm -T --no-deps dot-alice node bridge.cjs --check
docker compose up -d --no-deps dot-alice
docker compose logs --tail 10 dot-alice
```

未安装 Node 时，生成步骤可改用下列命令。运行镜像必须可信，生成器只检查密钥文件属性。

```sh
docker run --rm --network none --user "$(id -u):$(id -g)" -v "$PWD:/app:ro" -w /app node:24-bookworm-slim node compose-users.cjs > compose.next
```

## 切换与恢复

先确认仅一台主机接收这个应用，日志出现 subscription_active 和 connected，再在飞书事件配置选择长连接并保留接收消息事件。确认是否需要发布。由本人私聊测试，核对该容器 event_202、Site 记录的 bridge 来源及原会话回复。其他用户的容器不应出现本次投递。状态码 202 只代表 Site 接受请求。

若自检报 403 或连接重置，请保留原接收方式并检查网络。需回退时恢复先前的飞书订阅配置，验证原路径后执行 `docker compose stop dot-alice`。切换到另一台长连接主机前先停止旧实例，避免飞书随机分发。移除单个用户时先停止并移除对应容器，将其目录移出 instances 后重新生成配置，勿对整个项目执行 down。

可选事件观察默认禁用；如独立审批启用，按 [能力说明](capabilities.md) 将 bridge/observations.cjs 和 site/lib/capabilities/events.json 分别复制到部署目录的 observations.cjs、events.json，并为每个实例独立配置核实的观察策略。生成器只为显式非空策略挂载这两个只读文件。
