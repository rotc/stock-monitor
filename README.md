[中文文档](README_CN.md) | **English**

# Stock Monitor - Chrome Extension

![Chrome Extension](https://img.shields.io/badge/Chrome-Extension-blue?logo=googlechrome&logoColor=white)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-green)
![License MIT](https://img.shields.io/badge/License-MIT-yellow)
![Zero Dependencies](https://img.shields.io/badge/Dependencies-Zero-brightgreen)

A lightweight Chrome extension for real-time stock monitoring across **A-shares (Shanghai & Shenzhen)**, **Hong Kong stocks**, and **US stocks**. Built with pure vanilla JavaScript — zero frameworks, zero dependencies, zero build tools.

<!-- 
## Screenshots

> Add your screenshots here after capturing them:
> ![Main View](screenshots/main.png)
> ![Detail View](screenshots/detail.png)
> ![Alert Settings](screenshots/alert.png)
-->

## Features

- **Multi-Market Support** — Monitor A-shares (SSE/SZSE), Hong Kong (HKEX), and US stocks (NASDAQ/NYSE) in one place
- **Real-Time Quotes** — Auto-refresh every 10s during trading hours, 60s during off-hours
- **Candlestick Charts** — Daily/Weekly/Monthly K-line charts rendered with native Canvas 2D
- **Price Alerts** — Set upper/lower price thresholds with dual notification channels:
  - Desktop notifications (Chrome Notifications API)
  - Email alerts (via EmailJS)
- **Market Cap Ranking** — Auto currency conversion to USD for unified sorting
- **Smart Search** — Fuzzy search by stock code or name across all markets
- **Badge Display** — Extension icon shows the stock with the largest price change
- **Background Monitoring** — Service Worker polls every 30s via Chrome Alarms
- **Minimal UI** — Clean dark theme, red/green color coding, smooth slide animations

## Installation

### From Source (Developer Mode)

1. Clone this repository:
   ```bash
   git clone https://github.com/user/stock-monitor.git
   ```

2. Open Chrome and navigate to `chrome://extensions/`

3. Enable **Developer mode** (top-right toggle)

4. Click **Load unpacked** and select the `stock-monitor` directory

5. The extension icon will appear in your toolbar — click to start using it

## Usage

### Adding Stocks

1. Click the **+** button in the header
2. Search by stock code (e.g., `600519`, `00700`, `AAPL`) or name
3. Click a search result to add it to your watchlist

### Setting Price Alerts

1. Click a stock to open the detail panel
2. Click the **bell icon** (top-right) to open alert settings
3. Set upper/lower price thresholds
4. Alerts trigger via desktop notification; optionally configure email alerts

### Email Alert Configuration

1. Sign up at [EmailJS](https://www.emailjs.com/) (free tier: 200 emails/month)
2. Create an email service and template
3. In the extension, click the **gear icon** → **Email Settings**
4. Enter your Service ID, Template ID, Public Key, and recipient email
5. Click **Test** to verify the configuration

## Project Structure

```
stock-monitor/
├── manifest.json              # Extension manifest (V3)
├── popup/
│   ├── index.html             # Popup page markup
│   ├── app.js                 # Core application logic (~1200 lines)
│   └── style.css              # Styles with CSS custom properties
├── utils/
│   ├── stock-api.js           # Stock API service (Sina/Tencent/Eastmoney)
│   └── storage.js             # Chrome Storage abstraction (sync/local)
├── background/
│   └── service-worker.js      # Background alert monitoring
├── rules/
│   └── referer-rules.json     # Declarative Net Request rules
└── assets/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

## Tech Stack

| Layer | Technology |
|---|---|
| Platform | Chrome Extension (Manifest V3) |
| Frontend | Vanilla JavaScript, HTML, CSS |
| Charts | Native Canvas 2D API |
| Storage | Chrome Storage API (sync with local fallback) |
| Background | Chrome Alarms + Service Worker |
| Notifications | Chrome Notifications API |
| Email | EmailJS |
| Network | Fetch API + Declarative Net Request |

## Data Sources

| Source | Usage |
|---|---|
| [Sina Finance](https://finance.sina.com.cn/) | Real-time quotes, stock search, A-share K-line data |
| [Tencent Finance](https://qt.gtimg.cn/) | Market capitalization data |
| [Eastmoney](https://www.eastmoney.com/) | HK & US stock K-line data |

> **Note:** These are publicly accessible finance data interfaces. This extension is for personal use and educational purposes only.

## Permissions

| Permission | Purpose |
|---|---|
| `storage` | Save watchlist, alerts, and settings |
| `alarms` | Schedule background price checks (every 30s) |
| `notifications` | Display desktop alerts when price thresholds are hit |
| `declarativeNetRequest` | Inject required `Referer` headers for finance API requests |
| `tabs` | Open stock detail pages in new tabs |

## Development

```bash
# Clone the repo
git clone https://github.com/rotc/stock-monitor.git
cd stock-monitor

# No build step needed — load directly in Chrome
# 1. Go to chrome://extensions/
# 2. Enable Developer mode
# 3. Click "Load unpacked" → select this directory

# After making changes:
# Click the refresh icon on the extension card in chrome://extensions/
```

## Contributing

Contributions are welcome! Please:

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

This project is licensed under the [MIT License](LICENSE).

## Acknowledgments

- [Sina Finance](https://finance.sina.com.cn/) — Real-time market data
- [Tencent Finance](https://qt.gtimg.cn/) — Market cap data
- [Eastmoney](https://www.eastmoney.com/) — K-line historical data
- [EmailJS](https://www.emailjs.com/) — Email notification service
