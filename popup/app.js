/**
 * Stock Monitor - Popup 主入口脚本
 * 负责初始化应用、管理界面交互与数据刷新
 */

'use strict';

// ===== 全局状态 =====
const AppState = {
  stocks: [],
  quotes: {},
  alerts: {},
  klines: {},
  marketCaps: {},      // code -> { capUSD: number(亿) }
  exchangeRates: null, // { usdcny, hkdcny }
  sortField: null,    // 'cap' | 'price' | 'change' | null
  sortMode: 'default', // 'default' | 'desc' | 'asc'
  marketFilter: 'all',
  globalRanking: [],     // 全球市值排名数据
  globalRankLoaded: false,
  refreshTimer: null,
  isLoading: false,
  currentAlertCode: '',
  currentDetailStock: null,
};

// ===== DOM 引用 =====
const DOM = {};

// ===== 初始化 =====
document.addEventListener('DOMContentLoaded', async () => {
  initDOMRefs();
  bindEvents();
  await loadData();
  renderStockList();
  startAutoRefresh();
  updateMarketStatus();
});

function initDOMRefs() {
  DOM.searchInput = document.getElementById('search-input');
  DOM.searchSuggestions = document.getElementById('search-suggestions');
  DOM.stockList = document.getElementById('stock-list');
  DOM.loadingSpinner = document.getElementById('loading-spinner');
  DOM.emptyTip = document.getElementById('empty-tip');
  DOM.marketStatus = document.getElementById('market-status');
  DOM.sortCap = document.getElementById('sort-cap');
  DOM.sortCapIcon = document.getElementById('sort-cap-icon');
  DOM.sortPrice = document.getElementById('sort-price');
  DOM.sortPriceIcon = document.getElementById('sort-price-icon');
  DOM.sortChange = document.getElementById('sort-change');
  DOM.sortChangeIcon = document.getElementById('sort-change-icon');
  DOM.btnRefresh = document.getElementById('btn-refresh');
  DOM.btnSettings = document.getElementById('btn-settings');
  DOM.toast = document.getElementById('toast');
  DOM.marketTabs = document.getElementById('market-tabs');
  DOM.btnSearchToggle = document.getElementById('btn-search-toggle');
  DOM.searchWrapper = document.getElementById('search-wrapper');
  DOM.stockListHeader = document.getElementById('stock-list-header');
  DOM.globalRankHeader = document.getElementById('global-rank-header');
  DOM.globalRankList = document.getElementById('global-rank-list');

  DOM.alertPanel = document.getElementById('alert-panel');
  DOM.alertStockName = document.getElementById('alert-stock-name');
  DOM.alertUpper = document.getElementById('alert-upper');
  DOM.alertLower = document.getElementById('alert-lower');
  DOM.alertNotify = document.getElementById('alert-notify');
  DOM.alertEmail = document.getElementById('alert-email');
  DOM.alertSave = document.getElementById('alert-save');
  DOM.alertDelete = document.getElementById('alert-delete');
  DOM.alertReset = document.getElementById('alert-reset');
  DOM.alertPanelClose = document.getElementById('alert-panel-close');
  DOM.alertPanelOverlay = document.querySelector('.alert-panel-overlay');

  DOM.settingsPanel = document.getElementById('settings-panel');
  DOM.emailTo = document.getElementById('email-to');
  DOM.emailjsService = document.getElementById('emailjs-service');
  DOM.emailjsTemplate = document.getElementById('emailjs-template');
  DOM.emailjsPubkey = document.getElementById('emailjs-pubkey');
  DOM.emailTest = document.getElementById('email-test');
  DOM.emailSave = document.getElementById('email-save');
  DOM.settingsPanelClose = document.getElementById('settings-panel-close');
  DOM.settingsPanelOverlay = document.querySelector('.settings-panel-overlay');

  // 详情面板
  DOM.detailPanel = document.getElementById('detail-panel');
  DOM.detailBack = document.getElementById('detail-back');
  DOM.detailName = document.getElementById('detail-name');
  DOM.detailCode = document.getElementById('detail-code');
  DOM.detailAlertBtn = document.getElementById('detail-alert-btn');
  DOM.detailExternal = document.getElementById('detail-external');
  DOM.detailPrice = document.getElementById('detail-price');
  DOM.detailChange = document.getElementById('detail-change');
  DOM.detailCurrency = document.getElementById('detail-currency');
  DOM.detailQuoteGrid = document.getElementById('detail-quote-grid');
  DOM.klineCanvas = document.getElementById('kline-canvas');
  DOM.klineNoData = document.getElementById('kline-no-data');
}

function bindEvents() {
  DOM.searchInput.addEventListener('input', debounce(handleSearchInput, 400));
  DOM.searchInput.addEventListener('focus', () => {
    if (DOM.searchSuggestions.children.length > 0) {
      DOM.searchSuggestions.classList.remove('hidden');
    }
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-box')) {
      DOM.searchSuggestions.classList.add('hidden');
    }
  });

  DOM.btnRefresh.addEventListener('click', handleRefreshClick);
  DOM.sortCap.addEventListener('click', () => toggleSort('cap'));
  DOM.sortPrice.addEventListener('click', () => toggleSort('price'));
  DOM.sortChange.addEventListener('click', () => toggleSort('change'));

  // 搜索按钮切换
  DOM.btnSearchToggle.addEventListener('click', () => {
    const isHidden = DOM.searchWrapper.classList.contains('hidden');
    if (isHidden) {
      DOM.searchWrapper.classList.remove('hidden');
      DOM.searchInput.focus();
    } else {
      DOM.searchWrapper.classList.add('hidden');
      DOM.searchSuggestions.classList.add('hidden');
      DOM.searchInput.value = '';
    }
  });

  // 市场 Tab 切换
  DOM.marketTabs.querySelectorAll('.market-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      DOM.marketTabs.querySelectorAll('.market-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const market = tab.dataset.market;
      AppState.marketFilter = market;

      if (market === 'global') {
        // 切换到全球排名视图
        DOM.stockListHeader.classList.add('hidden');
        DOM.globalRankHeader.classList.remove('hidden');
        DOM.stockList.classList.add('hidden');
        DOM.globalRankList.classList.remove('hidden');
        DOM.emptyTip.classList.add('hidden');
        loadGlobalRanking();
      } else {
        // 切换回自选股视图
        DOM.stockListHeader.classList.remove('hidden');
        DOM.globalRankHeader.classList.add('hidden');
        DOM.stockList.classList.remove('hidden');
        DOM.globalRankList.classList.add('hidden');
        renderStockList();
      }
    });
  });

  DOM.btnSettings.addEventListener('click', openSettingsPanel);
  DOM.settingsPanelClose.addEventListener('click', closeSettingsPanel);
  DOM.settingsPanelOverlay.addEventListener('click', closeSettingsPanel);
  DOM.emailSave.addEventListener('click', saveEmailConfig);
  DOM.emailTest.addEventListener('click', testEmailSend);

  DOM.alertPanelClose.addEventListener('click', closeAlertPanel);
  DOM.alertPanelOverlay.addEventListener('click', closeAlertPanel);
  DOM.alertSave.addEventListener('click', saveAlert);
  DOM.alertDelete.addEventListener('click', deleteAlert);
  DOM.alertReset.addEventListener('click', resetAlert);

  // 详情面板
  DOM.detailBack.addEventListener('click', closeDetailPanel);
  DOM.detailAlertBtn.addEventListener('click', () => {
    if (AppState.currentDetailStock) {
      openAlertPanel(AppState.currentDetailStock.code);
    }
  });
  document.querySelectorAll('.detail-kline-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.detail-kline-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const period = tab.dataset.period;
      loadDetailKline(AppState.currentDetailStock, period);
    });
  });
}

// ===== 数据加载 =====

async function loadData() {
  showLoading(true);
  try {
    AppState.stocks = await StorageService.getStocks();
    AppState.alerts = await StorageService.getAlerts();
    if (AppState.stocks.length > 0) {
      await refreshQuotes(false);
      loadAllMarketCaps();
      fetchAllKlines();
    }
  } catch (err) {
    console.error('加载数据失败:', err);
    showToast('数据加载失败');
  }
  showLoading(false);
}

/**
 * 批量加载所有股票的市值（美元），异步不阻塞
 */
async function loadAllMarketCaps() {
  try {
    const rates = await StockAPI.fetchExchangeRate();
    AppState.exchangeRates = rates;

    await Promise.all(AppState.stocks.map(async (stock) => {
      try {
        const capData = await StockAPI.fetchMarketCap(stock.market, stock.code);
        if (!capData) return;

        let capUSD = capData.marketCap;
        if (capData.currency === 'CNY' && rates.usdcny) {
          capUSD = capData.marketCap / rates.usdcny;
        } else if (capData.currency === 'HKD' && rates.hkdcny && rates.usdcny) {
          capUSD = capData.marketCap * rates.hkdcny / rates.usdcny;
        }
        AppState.marketCaps[stock.code] = { capUSD };
      } catch (e) {
        // ignore single stock error
      }
    }));

    renderStockList();
  } catch (err) {
    console.error('加载市值失败:', err);
  }
}

/**
 * 加载单只股票市值
 */
async function loadSingleMarketCap(stock) {
  try {
    if (!AppState.exchangeRates) {
      AppState.exchangeRates = await StockAPI.fetchExchangeRate();
    }
    const rates = AppState.exchangeRates;
    const capData = await StockAPI.fetchMarketCap(stock.market, stock.code);
    if (!capData) return;

    let capUSD = capData.marketCap;
    if (capData.currency === 'CNY' && rates.usdcny) {
      capUSD = capData.marketCap / rates.usdcny;
    } else if (capData.currency === 'HKD' && rates.hkdcny && rates.usdcny) {
      capUSD = capData.marketCap * rates.hkdcny / rates.usdcny;
    }
    AppState.marketCaps[stock.code] = { capUSD };
    renderStockList();
  } catch (e) {
    // ignore
  }
}

/**
 * 格式化市值为简短的美元文字（用于列表）
 * @param {number} capUSD - 亿美元
 * @returns {string}
 */
function formatMarketCapShort(capUSD) {
  if (capUSD >= 10000) {
    return '$' + (capUSD / 10000).toFixed(1) + '万亿';
  } else if (capUSD >= 1) {
    return '$' + capUSD.toFixed(0) + '亿';
  } else {
    return '$' + (capUSD * 10000).toFixed(0) + '万';
  }
}

// ===== 搜索与添加 =====

let searchAbortController = null;

async function handleSearchInput() {
  const keyword = DOM.searchInput.value.trim();
  if (!keyword) {
    DOM.searchSuggestions.classList.add('hidden');
    DOM.searchSuggestions.innerHTML = '';
    return;
  }

  if (searchAbortController) {
    searchAbortController.abort();
  }
  searchAbortController = new AbortController();

  try {
    const results = await StockAPI.search(keyword);
    renderSearchSuggestions(results);
  } catch (err) {
    if (err.name !== 'AbortError') {
      console.error('搜索失败:', err);
    }
  }
}

function renderSearchSuggestions(results) {
  DOM.searchSuggestions.innerHTML = '';

  if (!results || results.length === 0) {
    const keyword = DOM.searchInput.value.trim();
    if (keyword) {
      const div = document.createElement('div');
      div.className = 'suggestion-item suggestion-empty';
      div.innerHTML = `<span style="color:#9ca3af;font-size:12px;">未找到"${keyword}"，试试输入股票代码如 600519、港股 00700 或美股 AAPL</span>`;
      DOM.searchSuggestions.appendChild(div);
      DOM.searchSuggestions.classList.remove('hidden');
    } else {
      DOM.searchSuggestions.classList.add('hidden');
    }
    return;
  }

  results.forEach(item => {
    const div = document.createElement('div');
    div.className = 'suggestion-item';
    const marketLabel = item.market === 'hk' ? '港' : item.market === 'sh' ? '沪' : item.market === 'us' ? '美' : '深';
    div.innerHTML = `
      <span class="stock-name">${item.name}</span>
      <span class="stock-code"><span class="market-tag market-${item.market}">${marketLabel}</span>${item.code}</span>
    `;
    div.addEventListener('click', () => addStock(item));
    DOM.searchSuggestions.appendChild(div);
  });

  DOM.searchSuggestions.classList.remove('hidden');
}

async function addStock(stockInfo) {
  const { code, name, market } = stockInfo;

  if (AppState.stocks.some(s => s.code === code)) {
    showToast('该股票已在自选列表中');
    DOM.searchSuggestions.classList.add('hidden');
    DOM.searchInput.value = '';
    return;
  }

  const stock = { code, name, market };
  AppState.stocks.push(stock);
  await StorageService.addStock(stock);

  try {
    const fullCode = StockAPI.toFullCode(market, code);
    const quote = await StockAPI.fetchQuote(fullCode);
    if (quote) {
      AppState.quotes[code] = quote;
    }
  } catch (err) {
    console.error('获取行情失败:', err);
  }

  renderStockList();
  loadSingleMarketCap(stock);
  showToast(`已添加 ${name}`);

  DOM.searchInput.value = '';
  DOM.searchSuggestions.classList.add('hidden');
  DOM.searchSuggestions.innerHTML = '';
  DOM.searchWrapper.classList.add('hidden');
}

async function removeStock(code) {
  const stock = AppState.stocks.find(s => s.code === code);
  AppState.stocks = AppState.stocks.filter(s => s.code !== code);
  delete AppState.quotes[code];
  delete AppState.alerts[code];
  delete AppState.marketCaps[code];

  await StorageService.removeStock(code);
  await StorageService.removeAlert(code);
  renderStockList();
  showToast(`已删除${stock ? ' ' + stock.name : ''}`);
}

// ===== 行情刷新 =====

async function refreshQuotes(showTip = false) {
  if (AppState.stocks.length === 0) return;
  if (AppState.isLoading) return;

  AppState.isLoading = true;
  try {
    const codes = AppState.stocks.map(s => StockAPI.toFullCode(s.market, s.code));
    const quotes = await StockAPI.fetchQuotes(codes);

    if (quotes) {
      Object.keys(quotes).forEach(fullCode => {
        const parsed = StockAPI.parseFullCode(fullCode);
        if (parsed) {
          AppState.quotes[parsed.code] = quotes[fullCode];
        }
      });

      const errorBar = document.querySelector('.error-bar');
      if (errorBar) errorBar.remove();
    }

    renderStockList();
    if (showTip) showToast('行情已刷新');
  } catch (err) {
    console.error('刷新行情失败:', err);
    showErrorBar('数据获取失败，使用缓存数据');
    renderStockList();
    if (showTip) showToast('刷新失败，使用缓存数据');
  }
  AppState.isLoading = false;
}

function handleRefreshClick() {
  const btn = DOM.btnRefresh;
  btn.classList.add('spinning');
  refreshQuotes(true).finally(() => {
    setTimeout(() => btn.classList.remove('spinning'), 500);
  });
}

/**
 * 批量获取所有股票的分时 K 线数据
 */
async function fetchAllKlines() {
  for (const stock of AppState.stocks) {
    try {
      const prices = await StockAPI.fetchKline(stock.market, stock.code);
      if (prices.length > 0) {
        AppState.klines[stock.code] = prices;
      }
    } catch (e) {
      // 忽略单只失败
    }
  }
  renderStockList();
}

/**
 * 生成 SVG 迷你走势图
 * @param {number[]} prices - 收盘价数组
 * @param {string} colorClass - up/down/flat
 * @returns {string} SVG HTML
 */
function generateSparkline(prices, colorClass) {
  if (!prices || prices.length < 2) return '';

  const width = 60;
  const height = 24;
  const padding = 2;

  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const range = max - min || 1;

  const points = prices.map((p, i) => {
    const x = padding + (i / (prices.length - 1)) * (width - padding * 2);
    const y = padding + (1 - (p - min) / range) * (height - padding * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const strokeColor = colorClass === 'up' ? 'var(--color-up)' : colorClass === 'down' ? 'var(--color-down)' : 'var(--color-flat)';

  return `<svg class="sparkline" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
    <polyline points="${points.join(' ')}" fill="none" stroke="${strokeColor}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

function startAutoRefresh() {
  stopAutoRefresh();
  const interval = StockAPI.isTradingTime() ? 10000 : 60000;
  AppState.refreshTimer = setInterval(() => {
    refreshQuotes(false);
    updateMarketStatus();
  }, interval);
}

function stopAutoRefresh() {
  if (AppState.refreshTimer) {
    clearInterval(AppState.refreshTimer);
    AppState.refreshTimer = null;
  }
}

// ===== 排序 =====

function toggleSort(field) {
  const modes = ['default', 'desc', 'asc'];
  const icons = { default: '', desc: '↓', asc: '↑' };

  if (AppState.sortField === field) {
    const idx = modes.indexOf(AppState.sortMode);
    AppState.sortMode = modes[(idx + 1) % 3];
    if (AppState.sortMode === 'default') AppState.sortField = null;
  } else {
    AppState.sortField = field;
    AppState.sortMode = 'desc';
  }

  // 更新图标
  DOM.sortCapIcon.textContent = AppState.sortField === 'cap' ? icons[AppState.sortMode] : '';
  DOM.sortPriceIcon.textContent = AppState.sortField === 'price' ? icons[AppState.sortMode] : '';
  DOM.sortChangeIcon.textContent = AppState.sortField === 'change' ? icons[AppState.sortMode] : '';

  // 更新高亮
  DOM.sortCap.classList.toggle('active', AppState.sortField === 'cap' && AppState.sortMode !== 'default');
  DOM.sortPrice.classList.toggle('active', AppState.sortField === 'price' && AppState.sortMode !== 'default');
  DOM.sortChange.classList.toggle('active', AppState.sortField === 'change' && AppState.sortMode !== 'default');

  renderStockList();
}

function getSortedStocks() {
  let stocks = [...AppState.stocks];

  // 按市场筛选
  if (AppState.marketFilter !== 'all') {
    stocks = stocks.filter(s => {
      if (AppState.marketFilter === 'a') return s.market === 'sh' || s.market === 'sz';
      return s.market === AppState.marketFilter;
    });
  }

  if (!AppState.sortField || AppState.sortMode === 'default') return stocks;

  return stocks.sort((a, b) => {
    const quoteA = AppState.quotes[a.code];
    const quoteB = AppState.quotes[b.code];

    let valA, valB;
    if (AppState.sortField === 'cap') {
      valA = AppState.marketCaps[a.code] ? AppState.marketCaps[a.code].capUSD : 0;
      valB = AppState.marketCaps[b.code] ? AppState.marketCaps[b.code].capUSD : 0;
    } else if (AppState.sortField === 'price') {
      valA = quoteA ? quoteA.currentPrice : 0;
      valB = quoteB ? quoteB.currentPrice : 0;
    } else {
      valA = quoteA ? quoteA.changePercent : 0;
      valB = quoteB ? quoteB.changePercent : 0;
    }

    return AppState.sortMode === 'desc' ? valB - valA : valA - valB;
  });
}

/**
 * 更新市场 Tab 上的数量
 */
function updateTabCounts() {
  const counts = { all: 0, a: 0, hk: 0, us: 0 };
  AppState.stocks.forEach(s => {
    counts.all++;
    if (s.market === 'sh' || s.market === 'sz') counts.a++;
    else if (s.market === 'hk') counts.hk++;
    else if (s.market === 'us') counts.us++;
  });

  DOM.marketTabs.querySelectorAll('.market-tab').forEach(tab => {
    const market = tab.dataset.market;
    if (market === 'global') return; // 全球排名 Tab 不显示数量
    const count = counts[market] || 0;
    const countEl = tab.querySelector('.tab-count');
    if (countEl) {
      countEl.textContent = count;
    } else {
      const span = document.createElement('span');
      span.className = 'tab-count';
      span.textContent = count;
      tab.appendChild(span);
    }
  });
}

// ===== 渲染 =====

function renderStockList() {
  updateTabCounts();

  if (AppState.stocks.length === 0) {
    DOM.stockList.innerHTML = '';
    DOM.emptyTip.classList.remove('hidden');
    return;
  }

  const sortedStocks = getSortedStocks();

  if (sortedStocks.length === 0) {
    DOM.stockList.innerHTML = '';
    DOM.emptyTip.classList.remove('hidden');
    const filterName = { a: 'A股', hk: '港股', us: '美股' }[AppState.marketFilter] || '';
    DOM.emptyTip.querySelector('.empty-title').textContent = `暂无${filterName}自选`;
    DOM.emptyTip.querySelector('.empty-sub').textContent = '点击右上角搜索按钮添加，或切换其他市场';
    return;
  }

  DOM.emptyTip.classList.add('hidden');
  DOM.emptyTip.querySelector('.empty-title').textContent = '暂无自选股票';
  DOM.emptyTip.querySelector('.empty-sub').textContent = '点击右上角搜索按钮添加股票';

  DOM.stockList.innerHTML = sortedStocks.map(stock => {
    const quote = AppState.quotes[stock.code];
    const alert = AppState.alerts[stock.code];
    return renderStockItem(stock, quote, alert);
  }).join('');

  // 点击股票行打开内部详情页
  DOM.stockList.querySelectorAll('.stock-item').forEach(item => {
    item.addEventListener('click', () => {
      const code = item.dataset.code;
      if (code) openDetailPanel(code);
    });

    // 右键菜单：设置预警 / 删除
    item.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const code = item.dataset.code;
      if (!code) return;
      showContextMenu(e.clientX, e.clientY, code);
    });
  });
}

function renderStockItem(stock, quote, alert) {
  const capData = AppState.marketCaps[stock.code];
  const capText = capData ? formatMarketCapShort(capData.capUSD) : '--';
  const price = quote ? quote.currentPrice.toFixed(2) : '--';
  const changePercent = quote
    ? (quote.changePercent >= 0 ? '+' : '') + quote.changePercent.toFixed(2) + '%'
    : '--';

  let colorClass = 'flat';
  if (quote) {
    if (quote.changePercent > 0) colorClass = 'up';
    else if (quote.changePercent < 0) colorClass = 'down';
  }

  const marketLabel = stock.market === 'hk' ? '港' : stock.market === 'sh' ? '沪' : stock.market === 'us' ? '美' : '深';
  const detailUrl = StockAPI.getDetailUrl(stock.market, stock.code);

  return `
    <div class="stock-item" data-url="${detailUrl}" data-code="${stock.code}" title="点击查看详情">
      <div class="stock-info">
        <div class="stock-name">${stock.name}</div>
        <div class="stock-code"><span class="market-tag market-${stock.market}">${marketLabel}</span>${stock.code}</div>
      </div>
      <div class="stock-cap">${capText}</div>
      <div class="stock-price ${colorClass}">${price}</div>
      <div class="stock-change ${colorClass}">
        <div class="stock-change-badge">${changePercent}</div>
      </div>
    </div>
  `;
}

// ===== 预警面板 =====

function openAlertPanel(code) {
  AppState.currentAlertCode = code;
  const stock = AppState.stocks.find(s => s.code === code);
  DOM.alertStockName.textContent = stock ? `${stock.name} (${stock.code})` : code;

  const alert = AppState.alerts[code];
  if (alert) {
    DOM.alertUpper.value = alert.upper !== null && alert.upper !== undefined ? alert.upper : '';
    DOM.alertLower.value = alert.lower !== null && alert.lower !== undefined ? alert.lower : '';
    DOM.alertNotify.checked = alert.notifyLocal !== false;
    DOM.alertEmail.checked = alert.notifyEmail || false;
    DOM.alertDelete.classList.remove('hidden');
    DOM.alertReset.classList.toggle('hidden', !alert.triggered);
  } else {
    DOM.alertUpper.value = '';
    DOM.alertLower.value = '';
    DOM.alertNotify.checked = true;
    DOM.alertEmail.checked = false;
    DOM.alertDelete.classList.add('hidden');
    DOM.alertReset.classList.add('hidden');
  }

  // 显示当前价格作为参考
  const quote = AppState.quotes[code];
  if (quote) {
    DOM.alertUpper.placeholder = `当前价 ${quote.currentPrice.toFixed(2)}，留空不设置`;
    DOM.alertLower.placeholder = `当前价 ${quote.currentPrice.toFixed(2)}，留空不设置`;
  } else {
    DOM.alertUpper.placeholder = '留空表示不设置';
    DOM.alertLower.placeholder = '留空表示不设置';
  }

  DOM.alertPanel.classList.remove('hidden');
}

function closeAlertPanel() {
  DOM.alertPanel.classList.add('hidden');
  AppState.currentAlertCode = '';
}

async function saveAlert() {
  const code = AppState.currentAlertCode;
  if (!code) return;

  const upper = DOM.alertUpper.value ? parseFloat(DOM.alertUpper.value) : null;
  const lower = DOM.alertLower.value ? parseFloat(DOM.alertLower.value) : null;

  if (upper === null && lower === null) {
    showToast('请至少设置一个价格上限或下限');
    return;
  }

  if (upper !== null && lower !== null && upper <= lower) {
    showToast('价格上限应大于下限');
    return;
  }

  if (DOM.alertEmail.checked) {
    const emailConfig = await StorageService.getEmailConfig();
    if (!emailConfig || !emailConfig.emailTo) {
      showToast('请先配置邮件设置');
      openSettingsPanel();
      closeAlertPanel();
      return;
    }
  }

  const alertConfig = {
    upper,
    lower,
    notifyLocal: DOM.alertNotify.checked,
    notifyEmail: DOM.alertEmail.checked,
    triggered: false,
    createdAt: Date.now(),
  };

  AppState.alerts[code] = alertConfig;
  await StorageService.setAlert(code, alertConfig);

  closeAlertPanel();
  renderStockList();
  showToast('预警已保存');
}

async function deleteAlert() {
  const code = AppState.currentAlertCode;
  if (!code) return;

  delete AppState.alerts[code];
  await StorageService.removeAlert(code);

  closeAlertPanel();
  renderStockList();
  showToast('预警已删除');
}

async function resetAlert() {
  const code = AppState.currentAlertCode;
  if (!code || !AppState.alerts[code]) return;

  AppState.alerts[code].triggered = false;
  await StorageService.setAlert(code, AppState.alerts[code]);

  closeAlertPanel();
  renderStockList();
  showToast('预警已重新激活');
}

// ===== 邮件设置面板 =====

async function openSettingsPanel() {
  const config = await StorageService.getEmailConfig();
  if (config) {
    DOM.emailTo.value = config.emailTo || '';
    DOM.emailjsService.value = config.serviceId || '';
    DOM.emailjsTemplate.value = config.templateId || '';
    DOM.emailjsPubkey.value = config.publicKey || '';
  }
  DOM.settingsPanel.classList.remove('hidden');
}

function closeSettingsPanel() {
  DOM.settingsPanel.classList.add('hidden');
}

async function saveEmailConfig() {
  const config = {
    emailTo: DOM.emailTo.value.trim(),
    serviceId: DOM.emailjsService.value.trim(),
    templateId: DOM.emailjsTemplate.value.trim(),
    publicKey: DOM.emailjsPubkey.value.trim(),
  };

  if (!config.emailTo || !config.serviceId || !config.templateId || !config.publicKey) {
    showToast('请填写所有配置项');
    return;
  }

  await StorageService.setEmailConfig(config);
  showToast('邮件配置已保存');
}

async function testEmailSend() {
  const config = {
    emailTo: DOM.emailTo.value.trim(),
    serviceId: DOM.emailjsService.value.trim(),
    templateId: DOM.emailjsTemplate.value.trim(),
    publicKey: DOM.emailjsPubkey.value.trim(),
  };

  if (!config.emailTo || !config.serviceId || !config.templateId || !config.publicKey) {
    showToast('请先填写所有配置项');
    return;
  }

  DOM.emailTest.disabled = true;
  DOM.emailTest.textContent = '发送中...';

  try {
    await sendEmail(config, {
      stockName: '测试股票',
      stockCode: '000001',
      currentPrice: '10.00',
      triggerCondition: '这是一封测试邮件，验证邮件提醒功能是否正常。',
    });
    showToast('测试邮件发送成功！');
    await StorageService.setEmailConfig(config);
  } catch (err) {
    showToast('发送失败: ' + (err.message || '未知错误'));
  }

  DOM.emailTest.disabled = false;
  DOM.emailTest.textContent = '测试发送';
}

async function sendEmail(config, templateParams) {
  const payload = {
    service_id: config.serviceId,
    template_id: config.templateId,
    user_id: config.publicKey,
    template_params: {
      to_email: config.emailTo,
      stock_name: templateParams.stockName,
      stock_code: templateParams.stockCode,
      current_price: templateParams.currentPrice,
      trigger_condition: templateParams.triggerCondition,
    },
  };

  const resp = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(text || `HTTP ${resp.status}`);
  }
}

// ===== 右键菜单 =====

function showContextMenu(x, y, code) {
  // 移除已有菜单
  const old = document.querySelector('.context-menu');
  if (old) old.remove();

  const stock = AppState.stocks.find(s => s.code === code);
  const alert = AppState.alerts[code];
  const alertLabel = alert ? '编辑预警' : '设置预警';

  const menu = document.createElement('div');
  menu.className = 'context-menu';
  menu.innerHTML = `
    <div class="context-menu-item" data-action="alert">
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
        <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
      </svg>
      ${alertLabel}
    </div>
    <div class="context-menu-item danger" data-action="delete">
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
        <polyline points="3 6 5 6 21 6"></polyline>
        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
      </svg>
      删除
    </div>
  `;

  // 定位
  const appEl = document.getElementById('app');
  const appRect = appEl.getBoundingClientRect();
  let left = x - appRect.left;
  let top = y - appRect.top;
  if (left + 140 > appRect.width) left = appRect.width - 140;
  if (top + 80 > appRect.height) top = appRect.height - 80;

  menu.style.left = left + 'px';
  menu.style.top = top + 'px';
  appEl.appendChild(menu);

  // 事件
  menu.querySelector('[data-action="alert"]').addEventListener('click', () => {
    menu.remove();
    openAlertPanel(code);
  });
  menu.querySelector('[data-action="delete"]').addEventListener('click', () => {
    menu.remove();
    removeStock(code);
  });

  // 点击外部关闭
  const closeMenu = (e) => {
    if (!menu.contains(e.target)) {
      menu.remove();
      document.removeEventListener('click', closeMenu);
    }
  };
  setTimeout(() => document.addEventListener('click', closeMenu), 0);
}

// ===== UI 辅助 =====

function updateMarketStatus() {
  const isTrading = StockAPI.isTradingTime();
  DOM.marketStatus.innerHTML = isTrading
    ? '<span class="status-dot trading"></span> 交易中'
    : '<span class="status-dot closed"></span> 已休市';
  DOM.marketStatus.className = 'market-status ' + (isTrading ? 'trading' : 'closed');
}

function showLoading(show) {
  DOM.loadingSpinner.classList.toggle('hidden', !show);
}

function showErrorBar(msg) {
  let bar = document.querySelector('.error-bar');
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'error-bar';
    DOM.marketStatus.after(bar);
  }
  bar.textContent = msg;
}

function showToast(msg, duration = 2000) {
  DOM.toast.textContent = msg;
  DOM.toast.classList.remove('hidden');

  requestAnimationFrame(() => {
    DOM.toast.classList.add('show');
  });

  setTimeout(() => {
    DOM.toast.classList.remove('show');
    setTimeout(() => DOM.toast.classList.add('hidden'), 300);
  }, duration);
}

function debounce(fn, delay) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
}

// ===== 股票详情面板 =====

async function openDetailPanel(code) {
  const stock = AppState.stocks.find(s => s.code === code);
  if (!stock) return;

  AppState.currentDetailStock = stock;
  const quote = AppState.quotes[code];

  // 标题
  DOM.detailName.textContent = stock.name;
  const marketLabel = stock.market === 'hk' ? '港' : stock.market === 'sh' ? '沪' : stock.market === 'us' ? '美' : '深';
  DOM.detailCode.innerHTML = `<span class="market-tag market-${stock.market}">${marketLabel}</span>${stock.code}`;
  DOM.detailExternal.href = StockAPI.getDetailUrl(stock.market, stock.code);

  // 更新预警按钮状态
  const alert = AppState.alerts[code];
  DOM.detailAlertBtn.classList.remove('alert-active', 'alert-triggered');
  if (alert) {
    if (alert.triggered) {
      DOM.detailAlertBtn.classList.add('alert-triggered');
    } else {
      DOM.detailAlertBtn.classList.add('alert-active');
    }
  }

  // 价格与涨跌
  if (quote) {
    const colorClass = quote.changePercent > 0 ? 'up' : quote.changePercent < 0 ? 'down' : 'flat';
    DOM.detailPrice.textContent = quote.currentPrice.toFixed(2);
    DOM.detailPrice.className = 'detail-current-price ' + colorClass;
    const sign = quote.changePercent >= 0 ? '+' : '';
    DOM.detailChange.innerHTML = `${sign}${quote.changeAmount.toFixed(2)}&nbsp;&nbsp;${sign}${quote.changePercent.toFixed(2)}%`;
    DOM.detailChange.className = 'detail-change ' + colorClass;
  } else {
    DOM.detailPrice.textContent = '--';
    DOM.detailPrice.className = 'detail-current-price flat';
    DOM.detailChange.textContent = '--';
    DOM.detailChange.className = 'detail-change flat';
  }

  // 行情详细数据
  if (quote) {
    DOM.detailQuoteGrid.innerHTML = `
      <div class="quote-grid-item"><div class="quote-grid-label">开盘</div><div class="quote-grid-value">${quote.openPrice.toFixed(2)}</div></div>
      <div class="quote-grid-item"><div class="quote-grid-label">最高</div><div class="quote-grid-value up">${quote.highPrice.toFixed(2)}</div></div>
      <div class="quote-grid-item"><div class="quote-grid-label">最低</div><div class="quote-grid-value down">${quote.lowPrice.toFixed(2)}</div></div>
      <div class="quote-grid-item"><div class="quote-grid-label">昨收</div><div class="quote-grid-value">${quote.yesterdayClose.toFixed(2)}</div></div>
      <div class="quote-grid-item"><div class="quote-grid-label">振幅</div><div class="quote-grid-value">${(quote.yesterdayClose > 0 ? ((quote.highPrice - quote.lowPrice) / quote.yesterdayClose * 100).toFixed(2) : '--')}%</div></div>
      <div class="quote-grid-item"><div class="quote-grid-label">涨跌额</div><div class="quote-grid-value ${quote.changeAmount >= 0 ? 'up' : 'down'}">${(quote.changeAmount >= 0 ? '+' : '') + quote.changeAmount.toFixed(2)}</div></div>
    `;
  } else {
    DOM.detailQuoteGrid.innerHTML = '';
  }

  // 市值
  DOM.detailCurrency.innerHTML = '<span style="color:var(--text-muted);font-size:11px;">加载市值...</span>';
  DOM.detailPanel.classList.remove('hidden');

  // 异步加载市值
  loadMarketCapDisplay(stock);

  // K 线：重置为日 K tab
  document.querySelectorAll('.detail-kline-tab').forEach(t => t.classList.remove('active'));
  document.querySelector('.detail-kline-tab[data-period="day"]').classList.add('active');
  loadDetailKline(stock, 'day');
}

function closeDetailPanel() {
  DOM.detailPanel.classList.add('hidden');
  AppState.currentDetailStock = null;
}

async function loadMarketCapDisplay(stock) {
  try {
    const capData = await StockAPI.fetchMarketCap(stock.market, stock.code);
    if (!capData) {
      DOM.detailCurrency.innerHTML = '<span style="color:var(--text-muted);font-size:11px;">市值数据不可用</span>';
      return;
    }

    let marketCapUSD = capData.marketCap; // 亿
    let originalCapText = '';

    if (capData.currency === 'USD') {
      originalCapText = formatMarketCap(capData.marketCap, 'USD');
    } else {
      // 需要汇率换算
      const rates = await StockAPI.fetchExchangeRate();
      if (capData.currency === 'CNY' && rates.usdcny) {
        marketCapUSD = capData.marketCap / rates.usdcny;
        originalCapText = formatMarketCap(capData.marketCap, 'CNY');
      } else if (capData.currency === 'HKD' && rates.hkdcny && rates.usdcny) {
        marketCapUSD = capData.marketCap * rates.hkdcny / rates.usdcny;
        originalCapText = formatMarketCap(capData.marketCap, 'HKD');
      } else {
        marketCapUSD = capData.marketCap;
      }
    }

    const usdCapText = formatMarketCap(marketCapUSD, 'USD');

    let html = `<div class="currency-item"><span class="currency-label">市值</span><span class="currency-value">${usdCapText}</span></div>`;
    if (capData.currency !== 'USD' && originalCapText) {
      html += `<div class="currency-item"><span class="currency-label">原始</span><span class="currency-value">${originalCapText}</span></div>`;
    }

    DOM.detailCurrency.innerHTML = html;
  } catch (err) {
    console.error('加载市值失败:', err);
    DOM.detailCurrency.innerHTML = '<span style="color:var(--text-muted);font-size:11px;">市值加载失败</span>';
  }
}

/**
 * 格式化市值（亿为单位 -> 展示友好的文字）
 * @param {number} cap - 亿为单位的市值
 * @param {string} currency - 'USD'/'CNY'/'HKD'
 * @returns {string}
 */
function formatMarketCap(cap, currency) {
  const symbol = currency === 'USD' ? '$' : currency === 'CNY' ? '¥' : 'HK$';
  if (cap >= 10000) {
    return `${symbol}${(cap / 10000).toFixed(2)}万亿`;
  } else if (cap >= 1) {
    return `${symbol}${cap.toFixed(2)}亿`;
  } else {
    return `${symbol}${(cap * 10000).toFixed(0)}万`;
  }
}

async function loadDetailKline(stock, period) {
  if (!stock) return;

  const canvas = DOM.klineCanvas;
  const noData = DOM.klineNoData;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  canvas.classList.remove('hidden');
  noData.classList.add('hidden');

  const data = await StockAPI.fetchDetailKline(stock.market, stock.code, period, 60);
  if (!data || data.length === 0) {
    canvas.classList.add('hidden');
    noData.textContent = '暂无K线数据';
    noData.classList.remove('hidden');
    return;
  }

  drawKlineChart(ctx, canvas, data);
}

/**
 * Canvas 绘制 K 线图（蜡烛图）
 */
function drawKlineChart(ctx, canvas, data) {
  const dpr = window.devicePixelRatio || 1;
  const cssW = canvas.clientWidth;
  const cssH = canvas.clientHeight;
  canvas.width = cssW * dpr;
  canvas.height = cssH * dpr;
  ctx.scale(dpr, dpr);

  const W = cssW;
  const H = cssH;
  const padTop = 10;
  const padBottom = 20;
  const padLeft = 2;
  const padRight = 2;
  const chartH = H - padTop - padBottom;
  const chartW = W - padLeft - padRight;

  // 找 min/max
  let minPrice = Infinity, maxPrice = -Infinity;
  for (const d of data) {
    if (d.low < minPrice) minPrice = d.low;
    if (d.high > maxPrice) maxPrice = d.high;
  }
  const range = maxPrice - minPrice || 1;
  const priceToY = (p) => padTop + (1 - (p - minPrice) / range) * chartH;

  const n = data.length;
  const barW = Math.max(1, (chartW / n) * 0.7);
  const gap = chartW / n;

  // 背景网格线
  ctx.strokeStyle = 'rgba(0,0,0,0.06)';
  ctx.lineWidth = 0.5;
  for (let i = 0; i <= 4; i++) {
    const y = padTop + (chartH / 4) * i;
    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(W - padRight, y);
    ctx.stroke();
  }

  // 价格标签
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.font = '9px SF Mono, monospace';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const price = maxPrice - (range / 4) * i;
    const y = padTop + (chartH / 4) * i;
    ctx.fillText(price.toFixed(2), W - padRight, y - 2);
  }

  // 绘制蜡烛
  for (let i = 0; i < n; i++) {
    const d = data[i];
    const x = padLeft + gap * i + gap / 2;
    const isUp = d.close >= d.open;

    const color = isUp ? '#ef4444' : '#22c55e';
    ctx.strokeStyle = color;
    ctx.fillStyle = color;

    // 上下影线
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, priceToY(d.high));
    ctx.lineTo(x, priceToY(d.low));
    ctx.stroke();

    // 实体
    const bodyTop = priceToY(Math.max(d.open, d.close));
    const bodyBottom = priceToY(Math.min(d.open, d.close));
    const bodyH = Math.max(1, bodyBottom - bodyTop);

    if (isUp) {
      ctx.fillRect(x - barW / 2, bodyTop, barW, bodyH);
    } else {
      ctx.fillRect(x - barW / 2, bodyTop, barW, bodyH);
    }
  }

  // 底部日期标签
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.font = '8px SF Mono, monospace';
  ctx.textAlign = 'center';
  const dateStep = Math.max(1, Math.floor(n / 5));
  for (let i = 0; i < n; i += dateStep) {
    const x = padLeft + gap * i + gap / 2;
    const label = data[i].day.substring(5); // MM-DD
    ctx.fillText(label, x, H - 4);
  }
}

// ===== 全球市值排名 =====

async function loadGlobalRanking() {
  if (AppState.globalRankLoaded && AppState.globalRanking.length > 0) {
    renderGlobalRanking();
    return;
  }

  DOM.globalRankList.innerHTML = `
    <div class="global-rank-loading">
      <div class="spinner"></div>
      <span>加载全球市值排名...</span>
    </div>
  `;

  try {
    const ranking = await StockAPI.fetchGlobalRanking();
    AppState.globalRanking = ranking;
    AppState.globalRankLoaded = true;
    renderGlobalRanking();
  } catch (err) {
    console.error('加载全球排名失败:', err);
    DOM.globalRankList.innerHTML = `
      <div class="global-rank-loading">
        <span>加载失败，请稍后重试</span>
      </div>
    `;
  }
}

function renderGlobalRanking() {
  const ranking = AppState.globalRanking;
  if (!ranking || ranking.length === 0) {
    DOM.globalRankList.innerHTML = `
      <div class="global-rank-loading">
        <span>暂无排名数据</span>
      </div>
    `;
    return;
  }

  DOM.globalRankList.innerHTML = ranking.map((item, index) => {
    const rank = index + 1;
    const rankClass = rank <= 3 ? 'top3' : '';
    const marketLabel = item.market === 'hk' ? '港' : item.market === 'sh' ? '沪' : item.market === 'us' ? '美' : '深';
    const capText = formatGlobalCap(item.capUSD);

    return `
      <div class="global-rank-item">
        <div class="rank-number ${rankClass}">${rank}</div>
        <div class="rank-company">
          <div class="rank-company-name">${item.name}</div>
          <div class="rank-company-code"><span class="market-tag market-${item.market}">${marketLabel}</span>${item.code}</div>
        </div>
        <div class="rank-marketcap">${capText}</div>
      </div>
    `;
  }).join('');
}

/**
 * 格式化全球排名市值（亿美元 -> 友好展示）
 * @param {number} capUSD - 亿美元
 * @returns {string}
 */
function formatGlobalCap(capUSD) {
  if (capUSD >= 10000) {
    return '$' + (capUSD / 10000).toFixed(2) + 'T';
  } else if (capUSD >= 1) {
    return '$' + capUSD.toFixed(0) + '亿';
  } else {
    return '$' + (capUSD * 10000).toFixed(0) + '万';
  }
}
