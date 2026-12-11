<p align="center">
  <img src="assets/icon.png" width="96" alt="CCDriver Mobile 图标" />
</p>

# CCDriver Mobile

**在手机上查看 Herdr 会话，给 Agent 发消息，点一下处理授权。**

离开电脑后，仍然可以知道哪个任务在工作、哪个任务需要你。CCDriver Mobile 是原生手机客户端，通过 NetBird 连接你自己的电脑，接着使用已有的 Herdr 会话。

[了解功能与日常使用](docs/introduction.md) · [为什么选择 NetBird](docs/introduction.md#为什么这样设计) · [安装：Mac + NetBird + iPhone](docs/install.md) · [连接故障排查](docs/install.md#故障排查)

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

## 为什么选择 NetBird

NetBird 负责设备组网、加密通信和访问策略；Herdr 继续管理 Agent，会话展示和触屏操作由 CCDriver 提供。对于已有 NetBird 的部署，这样可以复用现有网络，不必再安装和维护另一套组网工具。

Tailscale 同样能实现私网互访；项目当前选择 NetBird 作为统一的安装与验证方案。这里的网络由使用者自己管理，CCDriver 不绑定任何组织域名、登录入口或设备分组。当前通过 NetBird 内的 HTTP 地址和访问令牌连接，无需另建公网 HTTPS 入口。

关于电脑端服务、HTTP、地址与令牌，以及扫码配对分别解决什么问题，见[设计取舍说明](docs/introduction.md#为什么这样设计)。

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
