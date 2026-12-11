<p align="center">
  <img src="assets/icon.png" width="96" alt="CCDriver Mobile 图标" />
</p>

# CCDriver Mobile

**在手机上查看 Herdr 会话，给 Agent 发消息，点一下处理授权。**

离开电脑后，仍然可以知道哪个任务在工作、哪个任务需要你。CCDriver Mobile 是原生手机客户端，通过 NetBird 连接你自己的电脑，接着使用已有的 Herdr 会话。

[了解功能与日常使用](docs/introduction.md) · [为什么这样设计](#为什么这样设计) · [安装：Mac + NetBird + iPhone](docs/install.md) · [连接故障排查](docs/install.md#故障排查)

## 可以做什么

- **看进度**：Needs you、Working、Done、Idle 四个状态入口，快速找到需要处理的会话。
- **看内容**：读取终端当前屏幕，调整字号、复制输出、跟随最新内容。
- **直接操作**：给 Agent 发消息；已识别的授权和单选题可直接点选，其他提示可用终端按键处理。
- **切换会话**：按机器或关键词筛选、置顶会话，并保留每个会话的输入草稿。
- **查看远程任务**：显示这台 Herdr 已通过 `hc machine` 接入的远程会话。
- **调整外观**：浅色、深色、跟随系统，以及每个会话单独设置背景和文字颜色。

## 怎么连接

```mermaid
flowchart LR
  Phone[手机 App] <-->|NetBird · HTTP + 访问令牌| Service[电脑端服务 :8787]
  Service <--> Core[已有的 Herdr Core]
  Core <--> Local[本机会话]
  Core <--> Remote[hc machine 远程会话]
```

电脑端服务和本仓库一起提供，负责把手机的操作交给已有的 Herdr。Agent 继续在电脑或远程机器上运行。手机只需保存一次服务器地址与访问令牌，日常使用时保持 NetBird 连接。

## 为什么这样设计

目标是让手机接着操作已有的 Herdr 会话，同时把组网、会话管理和触屏交互的职责分开：

| 部分                | 负责什么                                       |
| ------------------- | ---------------------------------------------- |
| NetBird             | 设备入网、加密通信，以及哪些设备能访问哪些端口 |
| Herdr               | 运行 Agent，管理本机与已接入的远程会话         |
| CCDriver 电脑端服务 | 把手机的读取、输入和点选操作交给 Herdr Core    |
| 手机 App            | 展示会话、保存草稿，提供适合触屏的操作         |

### 为什么选择 NetBird

NetBird 提供设备间的私有地址、加密隧道和访问策略，管理服务可以使用托管部署，也可以自建。项目复用这套组网能力，把开发重点放在手机上的会话展示和操作上。相关机制见 [NetBird 工作原理](https://docs.netbird.io/about-netbird/how-netbird-works)。

已经使用 NetBird 的读者，可以直接复用自己的设备网络和访问策略；首次使用的读者则建立自己的 NetBird 网络。App 不需要接入项目维护者的网络，也不依赖某个组织的域名、账号或登录入口。

### 为什么没有再引入 Tailscale

[Tailscale 同样能提供设备间的私网访问](https://tailscale.com/docs/how-to/quickstart)。选择 NetBird 是确定当前安装方案的取舍，不是因为 Tailscale 无法完成通信。

对于已经使用 NetBird 的部署，再加入 Tailscale 会多出一套客户端、设备登录和访问策略。CCDriver 当前统一使用 NetBird，安装与验证也以这条路径为准。

### 为什么使用私网 HTTP 地址

当前服务监听电脑的 NetBird IPv4，手机通过该地址和访问令牌连接。HTTP 本身未启用 TLS，设备之间的链路加密由 NetBird 隧道提供；此部署的使用范围是受控的 NetBird 网络。

因此，这条安装路径无需先准备公网域名、HTTPS 证书或公网入口。NetBird 无法直连时可能使用它自己的中继，通信仍在加密隧道中；这和另外部署一个 CCDriver 公网入口是两件事。详见 [NetBird 的连接与中继说明](https://docs.netbird.io/about-netbird/how-netbird-works)。

### 为什么还需要电脑端服务

NetBird 解决设备能否互访的问题。Herdr Core 的本机 socket 则需要一个手机可调用的接口，所以电脑端仍运行一个轻量服务，转发读取和操作请求。

它沿用已有的 Herdr 会话，不另建一套 Agent 运行环境。已通过 `hc machine` 接入的远程会话，也继续由 Herdr 管理；手机不必逐台填写这些远程机器的连接凭据。

### 为什么连上网络后，还要填写地址和令牌

这三项信息回答不同的问题：

| 信息                   | 解决的问题                           |
| ---------------------- | ------------------------------------ |
| NetBird 设备与访问策略 | 这台手机是否能访问目标电脑的服务端口 |
| 服务器地址             | 手机要连接哪台电脑、哪个端口         |
| CCDriver 访问令牌      | 这次请求是否允许操作该电脑端服务     |

NetBird 已连接不会自动替 App 选择服务器，也不会替代服务的访问令牌。当前使用手动录入；扫码只是另一种传入地址和凭据的交互方式，与选择 NetBird 还是 Tailscale 没有必然关系，当前 App 尚未实现扫码配对。

### 哪些只是部署配置

NetBird 管理后台地址、组织登录方式、设备域名、设备名称和分组，都由部署者自己的 NetBird 环境决定，不是 CCDriver 的固定配置。文档中的 IP 和组名均为通用示例，使用时替换为自己的值；不同组织可以按同一份指南部署。

## 从这里开始

| 你的情况                       | 下一步                                                                 |
| ------------------------------ | ---------------------------------------------------------------------- |
| 第一次安装                     | 按[安装指南](docs/install.md)准备电脑、安装 iPhone App，再填写连接信息 |
| 电脑服务和 App 已经装好        | 手机连接 NetBird，打开 App，从 Needs you 或会话列表开始                |
| 想了解实际操作                 | 阅读[产品介绍与使用](docs/introduction.md)                             |
| 能连接但看不到会话，或一直超时 | 查看[故障排查](docs/install.md#故障排查)                               |

**当前安装方式**：iPhone 通过 Xcode 从源码安装，已完成真机验证；目前没有提供 App Store / TestFlight 下载入口。Android 有工程配置，尚未完成安装与使用验证。本指南以 Mac + iPhone 为准。

**当前显示范围**：终端当前屏幕，不是完整聊天历史。授权按钮目前覆盖已识别的 Codex、Claude 提示；复杂多选、分步表单等仍使用终端按键。App 当前手动填写地址，不会自动发现服务器或扫码配对。

## 开发

使用 Node.js 24+ 和 pnpm 10.12.1，在独立目录中运行：

```sh
git clone https://github.com/ryzn0518/ccdriver-mobile.git
cd ccdriver-mobile
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm format:check
```

iOS 工程生成、签名及脱离 Metro 运行的方法见[安装指南](docs/install.md#3-安装到-iphone)。开发调试时使用 `pnpm start`；电脑端服务使用 `pnpm gateway --bind <电脑的 NetBird IPv4>`。完整参数见 `pnpm gateway --help`。

iOS 原生模块保持源码编译。当前 ExpoModulesCore / ExpoModulesJSI 的固定版本用于兼容已验证的 Xcode 工具链，调整依赖时请同时验证真机 Release 构建。

## 开源与来源

本项目采用 [MIT 许可](LICENSE)。

- 通信客户端、控制器与电脑端服务从原 T3 Code 工作区的 Herdr 功能拆出，保留 [T3 Code MIT 许可](licenses/t3code-MIT.txt)。运行本项目不需要 T3 Code 工作区。
- 授权、单选解析、相应终端捕获样本以及 ANSI 解析直接复用 [AltanS/collie](https://github.com/AltanS/collie) 的 `d7d7ca2`，保留 [Collie MIT 许可](licenses/collie-MIT.txt)。仅提取所需纯函数和类型，界面适配为 React Native；Claude 计划确认分类暂未接入，溢出行规则使用该版本的 Claude 配置。
- 状态分组、触屏回答卡片、会话切换和终端交互参考 [tuan3w/herdr-mobile](https://github.com/tuan3w/herdr-mobile)，没有复制其 GPL Dart 代码。
