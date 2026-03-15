**中文文档** | [English](README.md)

# Stock Monitor - 自选股监控

![Chrome Extension](https://img.shields.io/badge/Chrome-扩展插件-blue?logo=googlechrome&logoColor=white)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-green)
![License MIT](https://img.shields.io/badge/许可证-MIT-yellow)
![Zero Dependencies](https://img.shields.io/badge/依赖-零依赖-brightgreen)

一款轻量级 Chrome 扩展插件，支持 **A 股（沪深）**、**港股** 和 **美股** 的实时行情监控。纯原生 JavaScript 开发 — 零框架、零依赖、零构建工具。

<!-- 
## 截图展示

> 截图后替换以下路径：
> ![主界面](screenshots/main.png)
> ![详情页](screenshots/detail.png)
> ![预警设置](screenshots/alert.png)
-->

## 功能特性

- **多市场支持** — 在一个界面监控 A 股（上交所/深交所）、港股（联交所）和美股（纳斯达克/纽交所）
- **实时行情** — 交易时段每 10 秒自动刷新，休市时段每 60 秒刷新
- **K 线图表** — 日 K / 周 K / 月 K 蜡烛图，原生 Canvas 2D 绘制
- **股价预警** — 设置价格上限/下限，双通道提醒：
  - 桌面通知（Chrome Notifications API）
  - 邮件提醒（通过 EmailJS）
- **市值排名** — 自动汇率换算为美元，统一排序
- **智能搜索** — 支持股票代码、名称模糊搜索，覆盖全市场
- **Badge 显示** — 扩展图标实时显示涨跌幅最大的股票
- **后台监控** — Service Worker 通过 Chrome Alarms 每 30 秒轮询
- **极简界面** — 简洁暗色主题，红涨绿跌配色，流畅滑动动画

## 安装方式

### 从源码安装（开发者模式）

1. 克隆本仓库：
   ```bash
   git clone https://github.com/user/stock-monitor.git
   ```

2. 打开 Chrome，访问 `chrome://extensions/`

3. 开启右上角的 **开发者模式**

4. 点击 **加载已解压的扩展程序**，选择 `stock-monitor` 目录

5. 扩展图标将出现在工具栏 — 点击即可使用

## 使用指南

### 添加自选股

1. 点击顶部 **+** 按钮
2. 输入股票代码（如 `600519`、`00700`、`AAPL`）或名称进行搜索
3. 点击搜索结果即可添加到自选列表

### 设置股价预警

1. 点击某只股票进入详情页
2. 点击右上角 **铃铛图标** 打开预警设置
3. 设置价格上限/下限
4. 触发后将收到桌面通知；也可配置邮件提醒

### 邮件提醒配置

1. 注册 [EmailJS](https://www.emailjs.com/)（免费版：每月 200 封）
2. 创建邮件服务和模板
3. 在扩展中，点击 **齿轮图标** → **邮件设置**
4. 填入 Service ID、Template ID、Public Key 和收件邮箱
5. 点击 **测试** 验证配置

## 项目结构

```
stock-monitor/
├── manifest.json              # 扩展清单文件（V3）
├── popup/
│   ├── index.html             # 弹出页面
│   ├── app.js                 # 核心应用逻辑（约 1200 行）
│   └── style.css              # 样式表（CSS 自定义属性）
├── utils/
│   ├── stock-api.js           # 行情 API 服务（新浪/腾讯/东方财富）
│   └── storage.js             # Chrome Storage 封装（sync/local 自动降级）
├── background/
│   └── service-worker.js      # 后台预警监控
├── rules/
│   └── referer-rules.json     # 声明式网络请求规则
└── assets/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

## 技术栈

| 层面 | 技术 |
|---|---|
| 平台 | Chrome Extension（Manifest V3） |
| 前端 | 原生 JavaScript、HTML、CSS |
| 图表 | 原生 Canvas 2D API |
| 存储 | Chrome Storage API（sync 优先，local 降级） |
| 后台 | Chrome Alarms + Service Worker |
| 通知 | Chrome Notifications API |
| 邮件 | EmailJS |
| 网络 | Fetch API + Declarative Net Request |

## 数据源

| 来源 | 用途 |
|---|---|
| [新浪财经](https://finance.sina.com.cn/) | 实时行情、股票搜索、A 股 K 线数据 |
| [腾讯财经](https://qt.gtimg.cn/) | 市值数据 |
| [东方财富](https://www.eastmoney.com/) | 港股/美股 K 线数据 |

> **提示：** 以上为公开的财经数据接口。本扩展仅供个人使用和学习交流。

## 权限说明

| 权限 | 用途 |
|---|---|
| `storage` | 保存自选股列表、预警设置和配置 |
| `alarms` | 定时后台检查股价（每 30 秒） |
| `notifications` | 股价触及阈值时弹出桌面通知 |
| `declarativeNetRequest` | 为财经 API 请求注入所需的 `Referer` 头 |
| `tabs` | 在新标签页打开股票详情页 |

## 开发说明

```bash
# 克隆仓库
git clone https://github.com/rotc/stock-monitor.git
cd stock-monitor

# 无需构建 — 直接在 Chrome 中加载
# 1. 访问 chrome://extensions/
# 2. 开启开发者模式
# 3. 点击"加载已解压的扩展程序" → 选择本目录

# 修改代码后：
# 在 chrome://extensions/ 页面点击扩展卡片上的刷新按钮
```

## 参与贡献

欢迎贡献代码！请按以下步骤操作：

1. Fork 本仓库
2. 创建功能分支（`git checkout -b feature/amazing-feature`）
3. 提交更改（`git commit -m 'Add amazing feature'`）
4. 推送到分支（`git push origin feature/amazing-feature`）
5. 发起 Pull Request

## 许可证

本项目基于 [MIT 许可证](LICENSE) 开源。

## 致谢

- [新浪财经](https://finance.sina.com.cn/) — 实时行情数据
- [腾讯财经](https://qt.gtimg.cn/) — 市值数据
- [东方财富](https://www.eastmoney.com/) — K 线历史数据
- [EmailJS](https://www.emailjs.com/) — 邮件通知服务
