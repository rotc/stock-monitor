/**
 * Stock Monitor - Service Worker 后台脚本
 * 负责定时轮询行情数据、检测预警条件、发送通知
 */

'use strict';

importScripts('../utils/stock-api.js', '../utils/storage.js');

const ALARM_NAME = 'stock-monitor-check';
const ALARM_INTERVAL = 0.5; // 30 秒

// ===== 初始化 =====

chrome.runtime.onInstalled.addListener(() => {
  console.log('[StockMonitor] 插件已安装');
  setupAlarm();
});

chrome.runtime.onStartup.addListener(() => {
  setupAlarm();
});

function setupAlarm() {
  chrome.alarms.create(ALARM_NAME, {
    delayInMinutes: 0.5,
    periodInMinutes: ALARM_INTERVAL,
  });
  console.log('[StockMonitor] 定时 Alarm 已创建');
}

// ===== Alarm 回调 =====

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_NAME) return;

  try {
    await checkAndNotify();
  } catch (err) {
    console.error('[StockMonitor] 检查行情出错:', err);
  }
});

/**
 * 检查行情并发送预警通知
 */
async function checkAndNotify() {
  const stocks = await StorageService.getStocks();
  const alerts = await StorageService.getAlerts();

  if (stocks.length === 0) return;

  const alertCodes = Object.keys(alerts).filter(code => {
    const alert = alerts[code];
    return alert && !alert.triggered && (alert.upper !== null || alert.lower !== null);
  });

  if (alertCodes.length === 0) {
    await updateBadge(stocks, null);
    return;
  }

  const targetStocks = stocks.filter(s => alertCodes.includes(s.code));
  const allCodes = stocks.map(s => StockAPI.toFullCode(s.market, s.code));

  let quotes;
  try {
    quotes = await StockAPI.fetchQuotes(allCodes);
  } catch (err) {
    console.error('[StockMonitor] 获取行情失败:', err);
    return;
  }

  if (!quotes) return;

  await updateBadge(stocks, quotes);

  for (const stock of targetStocks) {
    const fullCode = StockAPI.toFullCode(stock.market, stock.code);
    const quote = quotes[fullCode];
    const alert = alerts[stock.code];

    if (!quote || !alert) continue;

    let triggered = false;
    let condition = '';

    if (alert.upper !== null && quote.currentPrice >= alert.upper) {
      triggered = true;
      condition = `股价已达到上限 ¥${alert.upper}（当前 ¥${quote.currentPrice.toFixed(2)}）`;
    } else if (alert.lower !== null && quote.currentPrice <= alert.lower) {
      triggered = true;
      condition = `股价已跌至下限 ¥${alert.lower}（当前 ¥${quote.currentPrice.toFixed(2)}）`;
    }

    if (triggered) {
      console.log(`[StockMonitor] 预警触发: ${stock.name} ${condition}`);

      alert.triggered = true;
      await StorageService.setAlert(stock.code, alert);

      if (alert.notifyLocal !== false) {
        sendLocalNotification(stock, quote, condition);
      }

      if (alert.notifyEmail) {
        sendEmailAlert(stock, quote, condition);
      }
    }
  }
}

/**
 * 发送本地桌面通知
 */
function sendLocalNotification(stock, quote, condition) {
  chrome.notifications.create(`stock-alert-${stock.code}-${Date.now()}`, {
    type: 'basic',
    iconUrl: '../assets/icon128.png',
    title: `📈 股价预警 - ${stock.name}`,
    message: condition,
    priority: 2,
    requireInteraction: true,
  });
}

/**
 * 通过 EmailJS 发送邮件预警
 */
async function sendEmailAlert(stock, quote, condition) {
  try {
    const config = await StorageService.getEmailConfig();
    if (!config || !config.emailTo) {
      console.warn('[StockMonitor] 未配置邮件，跳过邮件发送');
      return;
    }

    const payload = {
      service_id: config.serviceId,
      template_id: config.templateId,
      user_id: config.publicKey,
      template_params: {
        to_email: config.emailTo,
        stock_name: stock.name,
        stock_code: stock.code,
        current_price: quote.currentPrice.toFixed(2),
        change_percent: (quote.changePercent >= 0 ? '+' : '') + quote.changePercent.toFixed(2) + '%',
        trigger_condition: condition,
      },
    };

    const resp = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (resp.ok) {
      console.log(`[StockMonitor] 预警邮件已发送: ${stock.name}`);
    } else {
      console.error('[StockMonitor] 邮件发送失败:', await resp.text());
    }
  } catch (err) {
    console.error('[StockMonitor] 邮件发送出错:', err);
  }
}

/**
 * 更新扩展图标 Badge
 */
async function updateBadge(stocks, quotes) {
  if (!quotes) {
    try {
      const codes = stocks.map(s => StockAPI.toFullCode(s.market, s.code));
      quotes = await StockAPI.fetchQuotes(codes);
    } catch (e) {
      return;
    }
  }

  if (!quotes) return;

  let maxChange = -Infinity;
  let maxCode = '';

  for (const stock of stocks) {
    const fullCode = StockAPI.toFullCode(stock.market, stock.code);
    const quote = quotes[fullCode];
    if (quote && Math.abs(quote.changePercent) > Math.abs(maxChange)) {
      maxChange = quote.changePercent;
      maxCode = stock.code;
    }
  }

  if (maxCode) {
    const text = (maxChange >= 0 ? '+' : '') + maxChange.toFixed(1) + '%';
    const color = maxChange > 0 ? '#ef4444' : maxChange < 0 ? '#22c55e' : '#6b7280';

    chrome.action.setBadgeText({ text });
    chrome.action.setBadgeBackgroundColor({ color });
    chrome.action.setBadgeTextColor({ color: '#ffffff' });
  }
}

// ===== Fetch 代理 =====
// popup 中无法自定义 Referer 头，通过 service worker 代理请求
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'FETCH_PROXY' && message.url) {
    const encoding = message.encoding || 'gbk';
    fetch(message.url)
      .then(resp => resp.arrayBuffer())
      .then(buffer => {
        const decoder = new TextDecoder(encoding);
        const text = decoder.decode(buffer);
        sendResponse({ ok: true, text });
      })
      .catch(err => sendResponse({ ok: false, error: err.message }));
    return true; // 保持消息通道开放以进行异步响应
  }
});

// ===== 通知点击 =====
chrome.notifications.onClicked.addListener((notificationId) => {
  chrome.notifications.clear(notificationId);
});
