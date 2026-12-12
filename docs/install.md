# 安装：Mac + NetBird + iPhone

你的 Mac 运行 Herdr 和 CCDriver 电脑端服务，iPhone 通过同一个 NetBird 网络访问它。首次设置完成后，日常只需保持两端在线，再打开手机 App。

[产品介绍与使用](introduction.md) · [为什么选择 NetBird](introduction.md#为什么这样设计) · [返回 README](../README.md)

本指南推荐接入自己管理的 NetBird 部署，由部署者掌握设备接入、访问策略与中继配置。组名、设备名称和示例 IP 都是可替换的配置；已有自建 NetBird 网络时直接复用，不要求加入项目维护者的网络。

## 准备工作

| 在哪里                 | 需要准备什么                                                   |
| ---------------------- | -------------------------------------------------------------- |
| Mac                    | 已运行的 Herdr 桌面版 / Herdr Core，能够在电脑上查看和操作会话 |
| Mac 和 iPhone          | NetBird 已安装，加入同一个 NetBird 网络，设备间策略允许访问    |
| Mac                    | Node.js 24+、pnpm 10.12.1、Git                                 |
| 编译 iPhone App 的 Mac | Xcode、CocoaPods、Apple Account，以及可连接的 iPhone           |
| iPhone                 | iOS 18 或更高版本；通过 Xcode 安装时启用开发者模式             |

本项目已验证 Mac + iPhone 的源码安装流程，使用过 Node.js 24.22.2 和 Xcode 26.3。请选择与你的 macOS 兼容、并支持手机 iOS 版本的 Xcode；若 Xcode 提示设备系统不受支持，应先解决工具链兼容性。

还没安装相关软件时，可从官方入口开始：[Herdr 桌面版](https://herdr.dev/download/)、[NetBird macOS](https://docs.netbird.io/get-started/install/macos)、[NetBird iOS](https://docs.netbird.io/get-started/install/ios)、[Node.js](https://nodejs.org/en/download)、[pnpm](https://pnpm.io/installation)、[Xcode](https://developer.apple.com/xcode/)。这里连接的是 Herdr Core，不是旧版 `herdr` TUI 的另一套 socket。

如果尚未安装 pnpm，可在安装好 Node.js 后安装项目使用的版本：

```sh
npm install --global pnpm@10.12.1
node --version
pnpm --version
```

iPhone 构建还需要 CocoaPods，可按其[官方安装指南](https://guides.cocoapods.org/using/getting-started.html)准备；在终端运行 `pod --version` 确认可用。

如果电脑服务和手机 App 已经安装好，直接跳到[填写连接信息](#4-填写连接信息)。

## 1. 确认 NetBird 连接

### 接入自己的 NetBird 管理服务

如果尚未部署 NetBird，先按[官方自建指南](https://docs.netbird.io/selfhosted/selfhosted-quickstart)准备管理、信令和中继服务。这部分由你自己或你的网络管理员维护，CCDriver 不会替你创建一套网络。

在 Mac 和 iPhone 的 NetBird 客户端中选择自托管服务，填写自己部署的管理服务地址，完成登录并确认两台设备属于同一网络、显示 Connected。已有正常工作的自建连接无需重新配置。

两种地址用途不同，请分开填写：

| 填在哪里       | 地址示例                      | 用途                               |
| -------------- | ----------------------------- | ---------------------------------- |
| NetBird 客户端 | `https://netbird.example.com` | 登录自己的网络管理服务，让设备入网 |
| CCDriver App   | `http://100.80.10.20:8787`    | 访问运行在电脑上的 CCDriver 服务   |

这里的域名和 IP 都是示例。网络管理员应核对客户端实际使用的管理、信令、中继和 STUN 地址；若要求中继也由自己管理，需要实际部署并下发自建节点配置。设备优先直连，并非所有会话数据都经过管理端。

### 找到电脑的私网地址

在 Mac 的 NetBird 界面，或者后台的设备详情中，找到 **Mac 的 NetBird IPv4 地址**。安装了命令行工具时，也可以运行：

```sh
netbird status
```

记下 `NetBird IP` 中的 IPv4，不带 `/12` 等网段后缀。下面统一用 `100.80.10.20` 举例，**所有命令和手机输入都要替换成你自己的 Mac 地址**。

手机也会有一个 NetBird IP，但服务器地址应填写运行电脑端服务的那台 Mac 的 IP。

### 已经有访问权限，可以跳过配置

NetBird 的 Connected 表示设备已连入网络；两台设备能否互访，还取决于访问策略。同一网络不会让 CCDriver 自动发现服务器，App 当前仍需手动填写地址。

如果策略已经允许手机访问 Mac 的 TCP `8787` 端口，无需新增规则。若手机的 Peers 列表看不到 Mac，或后面的连通性检查超时，请让管理员在访问控制中检查以下配置：

| 项目     | 配置                                      |
| -------- | ----------------------------------------- |
| 来源组   | 包含你的手机，例如 `ccdriver-phones`      |
| 目标组   | 包含运行服务的 Mac，例如 `ccdriver-hosts` |
| 协议     | TCP                                       |
| 目标端口 | `8787`，或你实际选择的端口                |
| 发起方向 | 来源组 → 目标组                           |

把手机和 Mac 加入对应组，再启用该策略即可。已有组和策略可以复用；新设备加入这些组后，也可以复用这条规则，不需要每次使用都重新配置。组织可按自己的管理方式设置设备自动入组。

具体界面以你使用的后台版本为准，参见 [NetBird 组与访问策略](https://docs.netbird.io/manage/access-control/manage-network-access)。不需要为了本 App 修改其他设备的访问权限。

## 2. 启动电脑端服务

在 Mac 上打开终端，获取项目并安装依赖：

```sh
git clone https://github.com/ryzn0518/ccdriver-mobile.git
cd ccdriver-mobile
pnpm install --frozen-lockfile
```

保持 Herdr 正在运行，然后启动服务。把示例 IP 换成这台 Mac 的 NetBird IP：

```sh
pnpm gateway --bind 100.80.10.20
```

启动后，终端会打印三项信息：

| 信息                                             | 用途                                               |
| ------------------------------------------------ | -------------------------------------------------- |
| `herdr 网关：http://100.80.10.20:8787`           | 手机填写的服务器地址                               |
| `访问令牌保存在：…/.ccdriver/herdr-access-token` | 手机连接时使用的令牌文件                           |
| `herdr socket：…`                                | 服务连接的本机 Herdr Core 路径，排查会话问题时使用 |

“网关”就是这条命令启动的电脑端服务，和你的 Herdr 运行在同一台机器上。

**保留这个终端窗口。** 当前命令在前台运行；停止进程后手机会断开。项目目前没有提供登录自启安装器，电脑重启后需要再次运行启动命令。

### 获取访问令牌

首次启动时，服务会自动生成随机令牌并保存到 `.ccdriver/herdr-access-token`；再次启动会沿用该文件。

另开一个终端窗口，进入同一仓库目录后查看：

```sh
cat .ccdriver/herdr-access-token
```

把完整的一行填入手机 App 的“访问令牌”。它是这台 CCDriver 服务的令牌，不是 NetBird 的登录凭据、Setup Key 或 API Token。令牌文件已被 Git 忽略，请不要把真实令牌放进截图或提交到仓库。

已有连接的用户继续使用原令牌文件；如果服务原本正在运行，无需再启动第二个实例。

### 使用其他端口或 Herdr Core 路径

只有默认值与你的环境不一致时，才需要指定：

```sh
pnpm gateway --bind 100.80.10.20 --port 8787 \
  --socket /absolute/path/to/herdr-core.sock \
  --token-file /absolute/path/to/herdr-access-token
```

默认 socket 使用 `HC_SOCKET`；未设置时，按 `XDG_STATE_HOME`、`HC_SESSION` 寻找。常规 macOS 默认路径为：

```text
~/.local/state/herdr-core/default/default.sock
```

`--socket` 应指向当前 Herdr 使用的 Core。自定义端口后，手机地址和 NetBird 访问策略也要使用同一个端口。所有参数可通过 `pnpm gateway --help` 查看。

## 3. 安装到 iPhone

当前通过 Xcode 从源码安装，没有提供 App Store / TestFlight 下载入口。安装完成后，手机桌面上的名称是 **CCDriver**，App 内显示 **ccdriver-mobile**。

### 生成原生工程

如果你是其他开发者，**首次生成工程前**，先在 `app.config.ts` 中把 `ios.bundleIdentifier` 改成自己可使用的唯一标识，例如以自己名字或域名开头的标识。仓库中的标识属于现有安装，不适合所有人共用。已经安装过本 App 的用户应保留原来的标识和签名团队，更新时覆盖安装，以继续使用原来的设备存储。

在仓库根目录运行：

```sh
pnpm ios:generate
```

该命令生成 iOS 工程并安装原生依赖。项目保持 Expo 原生模块源码编译，以兼容当前工具链。

### 连接手机并签名

1. 用数据线连接 iPhone，解锁，并在出现提示时选择“信任此电脑”。
2. 打开 `ios/CCDriver.xcworkspace`，不要打开同名 `.xcodeproj`。
3. 在 Xcode 的 Settings → Accounts 中登录自己的 Apple Account。
4. 选择 CCDriver target，在 Signing & Capabilities 中启用 Automatically manage signing，选择自己的 Team。
5. 在运行目标中选择这台 iPhone，等待 Xcode 完成设备准备。
6. 按 Xcode 提示在 iPhone 上启用开发者模式；通常位于“设置 → 隐私与安全性 → 开发者模式”，启用后需要重启确认。

自动签名会由 Xcode 创建和管理所需证书及描述文件；“使用个人账号”并不代表完全不需要签名。参见 Apple 的[真机运行指南](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices)和[开发者模式说明](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device)。

### 安装可独立运行的版本

在 Xcode 选择 Product → Scheme → Edit Scheme，在 Run 的 Info 中把 Build Configuration 设为 **Release**，然后运行到 iPhone。

Release 构建会把前端代码打包进 App。安装后可以断开数据线，不需要运行 `pnpm start` 或 Metro；通过 NetBird 连接电脑端服务即可。Debug 构建用于开发，可能需要 Metro。

如果 iPhone 提示开发者尚未受信任，按系统提示到“设置 → 通用 → VPN 与设备管理”中检查开发者 App 的信任状态。

### 免费个人账号的有效期

可以使用免费的 Personal Team 安装到自己的设备。按 [Apple 当前说明](https://developer.apple.com/help/account/basics/about-your-developer-account/)，此类描述文件自签发起有效期为 7 天，过期后需要重新构建并安装。

不必等到过期才重新安装；重新签名安装可以在到期前完成，但现有 App 不会自行续签。更新时使用相同的 bundle ID 和签名团队，直接覆盖安装。

## 4. 填写连接信息

先在 iPhone 上打开 NetBird 并连接，再打开 CCDriver：

| App 中的字段 | 填写内容                                                      |
| ------------ | ------------------------------------------------------------- |
| 服务器地址   | 电脑启动服务时打印的完整地址，例如 `http://100.80.10.20:8787` |
| 访问令牌     | 电脑上令牌文件中的完整一行                                    |

地址包含 `http://` 和端口，不加 `/12`，也不加 `/api/herdr/agents` 等路径。这个流程使用 NetBird 内的 HTTP 地址，请与服务打印的协议保持一致。

点击“连接 Herdr”。首次遇到本地网络访问提示时，允许访问。连接成功后，工作台会列出当前 Herdr Core 中的会话，可以点开查看终端内容。新版的历史查看和 Claude 点选功能需要电脑端服务也更新到同一版本。

地址和令牌会保存在设备 Keychain，下次打开时恢复连接。当前没有扫码配对或自动发现服务器的步骤。

## 5. 验证一次完整操作

1. 在电脑 Herdr 中打开一个你能操作的会话。
2. 在手机工作台找到它并打开，核对实际终端内容。
3. 会话空闲时发送一条普通消息，确认电脑上也收到。
4. 下次遇到支持的授权或单选题时，先看清上方内容，再直接点选答案。

不要为了测试连接而批准陌生命令。完整操作说明见[产品介绍与使用](introduction.md)。

## 保持电脑可访问

手机可用的前提是：Mac 保持唤醒、网络正常、NetBird 在线，Herdr 和电脑端服务都在运行。

长时间运行任务时，可在接通电源的 Mac 上调整睡眠设置；临时需要保持唤醒时，可另开终端运行：

```sh
caffeinate -s
```

该选项在接通交流电时防止系统睡眠，结束后可按 Ctrl+C。它不会替你启动 Herdr 或电脑端服务。

服务支持通过 NetBird 跨网络访问，两端不必连接同一个 Wi-Fi，但设备之间仍需能通过 NetBird 建立连接。

## 更新

在仓库目录获取新代码并安装对应依赖：

```sh
git pull --ff-only
pnpm install --frozen-lockfile
```

需要更新电脑端功能时，先正常停止原来的服务，再使用相同 IP、端口、socket 和令牌文件重新启动。保留 `.ccdriver/herdr-access-token`，手机就能继续使用原令牌。

需要更新手机端时，按[安装到 iPhone](#3-安装到-iphone)重新生成工程、构建 Release 并覆盖安装。原生工程重新生成后，检查 Xcode 的签名团队和 Release 配置；保持原来的 bundle ID，不要先卸载旧 App。

## 故障排查

### 先区分网络问题和令牌问题

在手机 Safari 打开以下地址，把 IP 和端口换成自己的：

```text
http://100.80.10.20:8787/api/herdr/agents
```

Safari 不会自动携带 App 保存的令牌，因此看到“访问令牌不正确”或 HTTP 401，表示已经能访问这台服务；这只是连通性检查。接下来在 App 中填写正确令牌。

如果浏览器也超时，则先排查 NetBird、访问策略、Mac 是否唤醒，以及服务是否正在监听正确的 IP 和端口。

| 现象                                 | 检查与处理                                                                                          |
| ------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `fetch failed`、请求被取消或连接超时 | 先做上面的 Safari 检查；确认两端 NetBird 在线、手机 → Mac 的 TCP 端口已允许、Mac 未睡眠、服务未退出 |
| 手机 Peers 看不到 Mac                | 检查是否同一 NetBird 网络，以及设备是否属于策略覆盖的组；Connected 本身不保证两台设备互访           |
| App 提示访问令牌不正确               | 从当前服务实际使用的 `--token-file` 重新复制完整一行，确认没有填成 NetBird 的令牌                   |
| App 提示网关已重启                   | 刷新后再操作，让 App 获取新的服务状态                                                               |
| 已连接但没有预期会话                 | 在电脑确认会话确实由当前 Herdr Core 管理；检查服务的 `--socket`，清除手机端的机器、状态和搜索筛选   |
| 看不到远程机器会话                   | 先在电脑的 `hc machine ls` 和 Herdr 中确认远程机器在线、会话可见；手机沿用这些已有连接              |
| 终端内容有文字但没有电脑上的颜色     | Herdr Core 可能返回纯文本；可以在“更多 → 会话配色”调整背景和文字颜色，但不会恢复未传来的高亮        |
| 没有直接点选按钮                     | 只有受支持且已识别的提示会显示；先确认手机与电脑服务均已更新，其余提示使用终端按键                  |
| 提示已变化或已处理                   | 查看刷新后的提示再决定；不要重复点击旧选项                                                          |
| 上次发送结果未确认                   | 先看电脑或手机的最新输出，核对是否已执行，再点“已核对输出”；App 不会自动重发                        |
| 服务提示端口已被占用                 | 检查是否已有服务在运行；不要重复启动。改用新端口时同步修改 NetBird 策略和手机地址                   |
| Xcode 找不到手机                     | 解锁并重新连接，确认信任关系，在 Devices and Simulators 中等待设备就绪                              |
| Xcode 无法注册 bundle ID             | 首次安装的新开发者改用自己的唯一标识，重新生成工程并检查 Team                                       |
| Debug App 提示找不到开发服务器       | 日常使用请安装 Release 构建，避免依赖 Metro                                                         |
| 个人签名 App 到期后无法打开          | 使用原来的 bundle ID 和团队，重新签名并覆盖安装                                                     |

需要反馈问题时，请附上 App 提示、系统和工具版本，以及打码后的服务启动信息。不要附访问令牌或包含私人会话内容的完整输出。
