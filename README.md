# CCDriver Mobile

独立的 Herdr 手机客户端。React Native + Expo，复用原项目已经可用的 NetBird 地址和访问令牌，不依赖 T3 Code 工作区。

## 使用

手机保持 NetBird 已连接。打开 App，填入原来的服务器地址（例如 `http://100.x.x.x:8787`）和访问令牌。工作台固定显示 Needs you、Working、Done、Idle 四个状态入口和数量，数量为 0 时仍可切换。支持按机器和关键词筛选，未知状态单独放在“其他终端”；点开会话可查看实际终端屏幕、调整字号、复制输出和发送消息。机器筛选包括 `hc machine` 返回的远程会话。

点击星标可置顶，再点一次取消。终端标题可以打开会话切换器，也可以用“上一个 / 下一个”连续查看。输入草稿按服务器和会话分别保存在本机，切换会话或重启 App 后仍会恢复；Working 时可以先写草稿，Agent 空闲后手动发送。

沿用原安装的 bundle ID 和凭据存储键，可读取之前保存的连接。令牌保存在设备 Keychain，不在源码内。

在“设置 → 外观”选择浅色、深色或跟随系统。在会话顶部工具栏点“会话配色”，可选择海蓝、森林、葡萄等预设，也可输入六位背景色和文字色（如 `#102136`）。可预览、一键恢复默认；会话列表会显示相应背景，配色与主题在本机保存。已有终端高亮会按背景适配；纯文本输出不会恢复电脑端未传来的颜色。

## 开发

需要 Node 24+、pnpm，以及构建 iOS 时使用的 Xcode / CocoaPods。

```sh
pnpm install
pnpm typecheck
pnpm test
pnpm ios:generate
```

开发调试时先执行 `pnpm start`。打开生成的 `ios/CCDriver.xcworkspace`，选择自己的 Apple Team 和手机后运行；选择 Release 构建可脱离 Metro 独立运行。iOS 原生依赖从源码编译，适配当前 Xcode。`pnpm.overrides` 固定 ExpoModulesCore 58.0.22 / ExpoModulesJSI 58.0.15，后续版本使用了当前 Swift 6.2 编译器不能通过的并发检查写法。项目没有推送、关联域名、Widget、登录云服务等个人团队不支持的能力。

`scripts/herdr-gateway.ts` 保留原有本机服务的源码，供迁移或单独部署使用。需要终端按键或授权选择时，电脑端也要运行这个版本的网关；继续使用原地址和原令牌即可：

```sh
pnpm gateway --bind <本机 NetBird IP> --token-file <现有令牌文件>
```

第一版显示终端当前屏幕，并非完整聊天历史。普通消息在 Agent 等待输入或完成时发送。已识别的 Codex 授权、Codex 单选题，以及 Claude 授权、单选题和目录信任提示会显示可直接点击的选项。点选会按对应提示的实际按键规则提交，发送前重新读取终端核对提示；同一提示不会重复确认。可展开“键盘与文字输入”处理补充文字。暂未识别的菜单（包括 Claude 计划确认、多选和多步骤表单）继续使用终端按键：↑ / ↓ 移动、回车确认、Esc 取消，也支持 Tab、空格、数字、y / n。文字输入会按回车提交；Shell 也可以直接输入。按钮只发送你手动选择的按键。发送结果不确定时保留待确认标记，不自动重发。后台暂停同步。

## 来源

- 通信客户端、控制器与本机服务从原 `t3code` 工作区的 Herdr 功能拆出，保留 MIT 许可：`licenses/t3code-MIT.txt`。
- 授权和单选解析、相应捕获样本以及 ANSI 解析器直接复用 [AltanS/collie](https://github.com/AltanS/collie) 的 `d7d7ca2`，状态和 Agent 名称映射也取自其 Herdr 适配层。保留 MIT 许可：`licenses/collie-MIT.txt`。`src/vendor/collie` 只提取所需的纯函数和类型；Claude 计划分类暂未接入，溢出行规则固定为该版本的 Claude 配置，React 页面改为原生选项卡。
- 移动端状态分组、终端占据主体、底部固定输入和跟随最新输出的交互参考 [tuan3w/herdr-mobile](https://github.com/tuan3w/herdr-mobile)。没有复制其 GPL Dart 代码。
