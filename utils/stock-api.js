/**
 * Stock Monitor - 股票行情 API 服务
 * 支持沪深 A 股 + 港股 + 美股，使用新浪财经接口
 * popup 中通过 chrome.runtime.sendMessage 代理请求到 background service worker
 */

'use strict';

const StockAPI = (() => {
  const SINA_QUOTE_URL = 'https://hq.sinajs.cn/list=';
  // type: 11=上海A股, 12=深圳A股, 31=港股, 41=美股
  const SINA_SUGGEST_URL = 'https://suggest3.sinajs.cn/suggest/type=11,12,31,41&key=';

  const MIN_REQUEST_INTERVAL = 2000;
  let lastRequestTime = 0;

  const quoteCache = {};
  const CACHE_TTL = 60000;

  const isServiceWorker = typeof ServiceWorkerGlobalScope !== 'undefined';

  /**
   * 通过 background 代理发送 fetch 请求（popup 使用）
   */
  function proxyFetch(url, isGBK = true) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type: 'FETCH_PROXY', url, encoding: isGBK ? 'gbk' : 'utf-8' }, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (response && response.ok) {
          resolve(response.text);
        } else {
          reject(new Error(response ? response.error : '代理请求失败'));
        }
      });
    });
  }

  /**
   * 根据环境选择 fetch 方式
   */
  async function apiFetch(url) {
    // 判断是否需要 GBK 解码（新浪 API）
    const isGBK = url.includes('sinajs.cn') || url.includes('sina.com.cn');
    if (isServiceWorker) {
      const resp = await fetch(url);
      const buffer = await resp.arrayBuffer();
      const decoder = new TextDecoder(isGBK ? 'gbk' : 'utf-8');
      return decoder.decode(buffer);
    } else {
      return await proxyFetch(url, isGBK);
    }
  }

  /**
   * 将存储的 {market, code} 转换为新浪行情 API 的 fullCode
   * 沪市: sh600519, 深市: sz000001, 港股: rt_hk00700, 美股: gb_aapl
   */
  function toFullCode(market, code) {
    if (market === 'hk') {
      return 'rt_hk' + code;
    }
    if (market === 'us') {
      return 'gb_' + code;
    }
    return market + code;
  }

  /**
   * 从新浪行情 fullCode 解析出 {market, code}
   */
  function parseFullCode(fullCode) {
    if (fullCode.startsWith('rt_hk')) {
      return { market: 'hk', code: fullCode.substring(5) };
    }
    if (fullCode.startsWith('gb_')) {
      return { market: 'us', code: fullCode.substring(3) };
    }
    const m = fullCode.match(/^(sh|sz)(\d+)$/);
    if (m) {
      return { market: m[1], code: m[2] };
    }
    return null;
  }

  /**
   * 搜索股票（模糊匹配，支持 A 股 + 港股 + 美股）
   */
  async function search(keyword) {
    if (!keyword || keyword.trim().length === 0) return [];

    const url = SINA_SUGGEST_URL + encodeURIComponent(keyword.trim());
    try {
      const text = await apiFetch(url);
      const results = parseSuggestResponse(text);

      if (results.length === 0) {
        return await tryDirectCodeLookup(keyword);
      }
      return results;
    } catch (err) {
      console.error('[StockAPI] 搜索失败:', err);
      try {
        return await tryDirectCodeLookup(keyword);
      } catch (e) {
        return [];
      }
    }
  }

  /**
   * 直接用股票代码查询行情
   * 支持: sh600519, sz000001, hk00700, us_aapl, 600519, 000001, 00700, aapl 等格式
   */
  async function tryDirectCodeLookup(keyword) {
    const trimmed = keyword.trim().toLowerCase();
    const codesToTry = []; // [{market, code, fullCode}]

    if (/^(sh|sz)\d{6}$/.test(trimmed)) {
      const market = trimmed.substring(0, 2);
      const code = trimmed.substring(2);
      codesToTry.push({ market, code, fullCode: trimmed });
    } else if (/^hk\d{5}$/.test(trimmed)) {
      const code = trimmed.substring(2);
      codesToTry.push({ market: 'hk', code, fullCode: 'rt_hk' + code });
    } else if (/^\d{6}$/.test(trimmed)) {
      if (trimmed.startsWith('6')) {
        codesToTry.push({ market: 'sh', code: trimmed, fullCode: 'sh' + trimmed });
      } else if (trimmed.startsWith('0') || trimmed.startsWith('3')) {
        codesToTry.push({ market: 'sz', code: trimmed, fullCode: 'sz' + trimmed });
      } else {
        codesToTry.push({ market: 'sh', code: trimmed, fullCode: 'sh' + trimmed });
        codesToTry.push({ market: 'sz', code: trimmed, fullCode: 'sz' + trimmed });
      }
    } else if (/^\d{5}$/.test(trimmed)) {
      // 5 位数字，尝试港股
      codesToTry.push({ market: 'hk', code: trimmed, fullCode: 'rt_hk' + trimmed });
    } else if (/^[a-z]{1,5}$/.test(trimmed)) {
      // 纯字母 1-5 位，尝试美股
      codesToTry.push({ market: 'us', code: trimmed, fullCode: 'gb_' + trimmed });
    } else {
      return [];
    }

    const results = [];
    for (const item of codesToTry) {
      try {
        const url = SINA_QUOTE_URL + item.fullCode;
        const text = await apiFetch(url);
        const quotes = parseQuoteResponse(text);

        if (quotes[item.fullCode]) {
          results.push({
            code: item.code,
            name: quotes[item.fullCode].name,
            market: item.market,
          });
        }
      } catch (e) {
        // 忽略
      }
    }
    return results;
  }

  /**
   * 获取单只股票行情
   */
  async function fetchQuote(fullCode) {
    const quotes = await fetchQuotes([fullCode]);
    return quotes ? quotes[fullCode] : null;
  }

  /**
   * 批量获取股票行情
   * @param {string[]} fullCodes - 完整股票代码数组 (sh600519, rt_hk00700, ...)
   */
  async function fetchQuotes(fullCodes) {
    if (!fullCodes || fullCodes.length === 0) return null;

    await throttle();

    const url = SINA_QUOTE_URL + fullCodes.join(',');
    try {
      const text = await apiFetch(url);
      const quotes = parseQuoteResponse(text);

      Object.keys(quotes).forEach(code => {
        quoteCache[code] = { data: quotes[code], timestamp: Date.now() };
      });

      return quotes;
    } catch (err) {
      console.error('[StockAPI] 获取行情失败:', err);

      const cachedQuotes = {};
      let hasCache = false;
      fullCodes.forEach(code => {
        const cached = quoteCache[code];
        if (cached && (Date.now() - cached.timestamp < CACHE_TTL * 10)) {
          cachedQuotes[code] = cached.data;
          hasCache = true;
        }
      });

      if (hasCache) return cachedQuotes;
      throw err;
    }
  }

  /**
   * 判断当前是否为交易时间（北京时间，取各市场并集）
   * A股: 工作日 9:15-11:30, 13:00-15:00（含集合竞价）
   * 港股: 工作日 9:00-12:00, 13:00-16:10（含竞价时段）
   * 美股: 工作日 21:30-05:00（北京时间，含盘前盘后）
   */
  function isTradingTime() {
    const now = new Date();
    const day = now.getDay();
    if (day === 0 || day === 6) return false;

    const hours = now.getHours();
    const minutes = now.getMinutes();
    const time = hours * 60 + minutes;

    // 港股 9:00 竞价，A股 9:15 集合竞价 -> 取 9:00 开始
    // 港股上午到 12:00，A股到 11:30 -> 取 12:00
    if (time >= 540 && time <= 720) return true;  // 9:00 - 12:00
    // A股下午 13:00-15:00，港股 13:00-16:10 -> 取 16:10
    if (time >= 780 && time <= 970) return true;   // 13:00 - 16:10
    // 美股: 21:30-次日 05:00（覆盖盘前盘后）
    if (time >= 1290) return true;   // 21:30+
    if (time <= 300) return true;    // 00:00-05:00
    return false;
  }

  /**
   * 解析新浪搜索建议响应
   * type 11=上海A股, 12=深圳A股, 31=港股, 41=美股
   */
  function parseSuggestResponse(text) {
    const results = [];
    // 可能有多个 suggestvalue，取第一个有效的
    const match = text.match(/"([^"]+)"/);
    if (!match || !match[1]) return results;

    const items = match[1].split(';');
    for (const item of items) {
      if (!item) continue;
      const parts = item.split(',');
      if (parts.length < 4) continue;

      const name = parts[0]; // 股票名称在第一个字段
      const typeStr = parts[1]; // 类型: 11/12/31/41
      const rawCode = parts[2]; // 原始代码

      if (!rawCode) continue;

      let market = '';
      if (typeStr === '11') {
        market = 'sh';
      } else if (typeStr === '12') {
        market = 'sz';
      } else if (typeStr === '31') {
        market = 'hk';
      } else if (typeStr === '41') {
        market = 'us';
      } else {
        continue;
      }

      results.push({ code: rawCode, name, market });
    }
    return results;
  }

  /**
   * 统一解析行情响应（自动识别 A 股、港股和美股格式）
   */
  function parseQuoteResponse(text) {
    const quotes = {};
    const lines = text.trim().split('\n');

    for (const line of lines) {
      const codeMatch = line.match(/hq_str_([\w]+)="(.*)"/);
      if (!codeMatch) continue;

      const fullCode = codeMatch[1];
      const dataStr = codeMatch[2];
      if (!dataStr) continue;

      const parts = dataStr.split(',');

      if (fullCode.startsWith('gb_')) {
        // 美股格式: 名称,当前价,涨跌幅%,时间,涨跌额,开盘,最高,最低,...,昨收(idx26)
        if (parts.length < 27) continue;

        const name = parts[0];
        const currentPrice = parseFloat(parts[1]);
        const changePercent = parseFloat(parts[2]);
        const changeAmount = parseFloat(parts[4]);
        const openPrice = parseFloat(parts[5]);
        const highPrice = parseFloat(parts[6]);
        const lowPrice = parseFloat(parts[7]);
        const yesterdayClose = parseFloat(parts[26]);

        if (isNaN(currentPrice) || currentPrice === 0) continue;

        quotes[fullCode] = {
          name,
          openPrice,
          yesterdayClose,
          currentPrice,
          highPrice,
          lowPrice,
          changeAmount: isNaN(changeAmount) ? 0 : changeAmount,
          changePercent: isNaN(changePercent) ? 0 : changePercent,
        };
      } else if (fullCode.startsWith('rt_hk')) {
        // 港股格式: ENG_NAME,中文名,开盘,昨收,最高,最低,最新价,涨跌额,涨跌幅%,买入,卖出,成交额,成交量,...
        if (parts.length < 10) continue;

        const name = parts[1]; // 中文名
        const openPrice = parseFloat(parts[2]);
        const yesterdayClose = parseFloat(parts[3]);
        const highPrice = parseFloat(parts[4]);
        const lowPrice = parseFloat(parts[5]);
        const currentPrice = parseFloat(parts[6]);
        const changeAmount = parseFloat(parts[7]);
        const changePercent = parseFloat(parts[8]);

        if (isNaN(currentPrice) || currentPrice === 0) continue;

        quotes[fullCode] = {
          name,
          openPrice,
          yesterdayClose,
          currentPrice,
          highPrice,
          lowPrice,
          changeAmount: isNaN(changeAmount) ? currentPrice - yesterdayClose : changeAmount,
          changePercent: isNaN(changePercent) ? (yesterdayClose > 0 ? ((currentPrice - yesterdayClose) / yesterdayClose) * 100 : 0) : changePercent,
        };
      } else {
        // 沪深 A 股格式
        if (parts.length < 32) continue;

        const name = parts[0];
        const openPrice = parseFloat(parts[1]);
        const yesterdayClose = parseFloat(parts[2]);
        const currentPrice = parseFloat(parts[3]);
        const highPrice = parseFloat(parts[4]);
        const lowPrice = parseFloat(parts[5]);

        if (isNaN(currentPrice) || currentPrice === 0) continue;

        const changeAmount = currentPrice - yesterdayClose;
        const changePercent = yesterdayClose > 0
          ? (changeAmount / yesterdayClose) * 100
          : 0;

        quotes[fullCode] = {
          name,
          openPrice,
          yesterdayClose,
          currentPrice,
          highPrice,
          lowPrice,
          changeAmount,
          changePercent,
        };
      }
    }
    return quotes;
  }

  /**
   * 请求节流
   */
  async function throttle() {
    const now = Date.now();
    const elapsed = now - lastRequestTime;
    if (elapsed < MIN_REQUEST_INTERVAL) {
      await new Promise(resolve => setTimeout(resolve, MIN_REQUEST_INTERVAL - elapsed));
    }
    lastRequestTime = Date.now();
  }

  /**
   * 获取 K 线数据（用于迷你走势图）
   * A 股使用新浪 5 分钟 K 线接口，港股不支持此接口
   * @param {string} market - sh/sz/hk
   * @param {string} code - 股票代码
   * @returns {Promise<number[]>} close 价格数组
   */
  async function fetchKline(market, code) {
    // 港股和美股暂不支持分钟 K 线
    if (market === 'hk' || market === 'us') return [];

    const symbol = market + code;
    const url = `https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol=${symbol}&scale=5&ma=no&datalen=48`;

    try {
      const text = await apiFetch(url);
      const cleaned = text.trim();
      if (!cleaned || cleaned === 'null') return [];

      const data = JSON.parse(cleaned);
      if (!Array.isArray(data)) return [];

      return data.map(item => parseFloat(item.close));
    } catch (err) {
      console.error('[StockAPI] 获取K线失败:', err);
      return [];
    }
  }

  /**
   * 获取详情页 K 线数据（日K/周K/月K）
   * A 股使用新浪接口，港股/美股使用腾讯接口
   * @param {string} market - sh/sz/hk/us
   * @param {string} code - 股票代码
   * @param {string} period - 'day'/'week'/'month'
   * @param {number} datalen - 数据条数
   * @returns {Promise<Array<{day,open,high,low,close,volume}>>}
   */
  async function fetchDetailKline(market, code, period = 'day', datalen = 60) {
    if (market === 'hk' || market === 'us') {
      return fetchDetailKlineEastmoney(market, code, period, datalen);
    }

    const symbol = market + code;
    // scale: 240=日K, 1200=周K, 7200=月K
    const scaleMap = { day: 240, week: 1200, month: 7200 };
    const scale = scaleMap[period] || 240;
    const url = `https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol=${symbol}&scale=${scale}&ma=no&datalen=${datalen}`;

    try {
      const text = await apiFetch(url);
      const cleaned = text.trim();
      if (!cleaned || cleaned === 'null') return [];
      const data = JSON.parse(cleaned);
      if (!Array.isArray(data)) return [];
      return data.map(item => ({
        day: item.day,
        open: parseFloat(item.open),
        high: parseFloat(item.high),
        low: parseFloat(item.low),
        close: parseFloat(item.close),
        volume: parseInt(item.volume, 10),
      }));
    } catch (err) {
      console.error('[StockAPI] 获取详情K线失败:', err);
      return [];
    }
  }

  /**
   * 通过东方财富接口获取港股/美股 K 线数据
   * API: https://push2his.eastmoney.com/api/qt/stock/kline/get
   * 港股 secid: 116.{code}, 美股 secid: 105.{CODE}
   * klt: 101=日K, 102=周K, 103=月K
   */
  async function fetchDetailKlineEastmoney(market, code, period = 'day', datalen = 60) {
    let secid;
    if (market === 'hk') {
      secid = `116.${code}`;
    } else {
      secid = `105.${code.toUpperCase()}`;
    }

    const kltMap = { day: 101, week: 102, month: 103 };
    const klt = kltMap[period] || 101;

    const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${secid}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56&klt=${klt}&fqt=1&end=20500101&lmt=${datalen}`;

    try {
      const text = await apiFetch(url);
      const json = JSON.parse(text);
      if (!json.data || !json.data.klines) return [];

      return json.data.klines.map(line => {
        const parts = line.split(',');
        return {
          day: parts[0],
          open: parseFloat(parts[1]),
          close: parseFloat(parts[2]),
          high: parseFloat(parts[3]),
          low: parseFloat(parts[4]),
          volume: parseInt(parts[5], 10) || 0,
        };
      });
    } catch (err) {
      console.error('[StockAPI] 获取东方财富K线失败:', err);
      return [];
    }
  }

  /**
   * 获取市值数据（通过腾讯 qt.gtimg.cn 接口）
   * A股返回亿元(CNY)，港股返回亿港元(HKD)，美股返回亿美元(USD)
   * @param {string} market - sh/sz/hk/us
   * @param {string} code - 股票代码
   * @returns {Promise<{marketCap: number, currency: string}|null>} marketCap 单位：亿
   */
  async function fetchMarketCap(market, code) {
    let symbol;
    if (market === 'hk') {
      symbol = 'hk' + code;
    } else if (market === 'us') {
      symbol = 'us' + code.toUpperCase();
    } else {
      symbol = market + code;
    }

    const url = `https://qt.gtimg.cn/q=${symbol}`;
    try {
      const text = await apiFetch(url);
      const parts = text.split('~');
      if (parts.length < 46) return null;

      const totalMarketCap = parseFloat(parts[45]); // 总市值（亿）
      if (isNaN(totalMarketCap) || totalMarketCap <= 0) return null;

      let currency;
      if (market === 'hk') {
        currency = 'HKD';
      } else if (market === 'us') {
        currency = 'USD';
      } else {
        currency = 'CNY';
      }

      return { marketCap: totalMarketCap, currency };
    } catch (err) {
      console.error('[StockAPI] 获取市值失败:', err);
      return null;
    }
  }

  /**
   * 获取全球公司市值排名（通过腾讯接口批量获取）
   * 预定义全球知名大公司列表，实时获取市值数据
   * @returns {Promise<Array<{name, code, market, capUSD}>>} 按市值降序排列
   */
  async function fetchGlobalRanking() {
    // 全球知名大公司列表（code 为腾讯接口格式）
    const GLOBAL_COMPANIES = [
      { symbol: 'usAAPL', name: 'Apple', market: 'us', code: 'AAPL' },
      { symbol: 'usNVDA', name: 'NVIDIA', market: 'us', code: 'NVDA' },
      { symbol: 'usMSFT', name: 'Microsoft', market: 'us', code: 'MSFT' },
      { symbol: 'usAMZN', name: 'Amazon', market: 'us', code: 'AMZN' },
      { symbol: 'usGOOGL', name: 'Alphabet', market: 'us', code: 'GOOGL' },
      { symbol: 'usMETA', name: 'Meta', market: 'us', code: 'META' },
      { symbol: 'usTSLA', name: 'Tesla', market: 'us', code: 'TSLA' },
      { symbol: 'usBRK.B', name: 'Berkshire Hathaway', market: 'us', code: 'BRK.B' },
      { symbol: 'usAVGO', name: 'Broadcom', market: 'us', code: 'AVGO' },
      { symbol: 'usLLY', name: 'Eli Lilly', market: 'us', code: 'LLY' },
      { symbol: 'usJPM', name: 'JPMorgan Chase', market: 'us', code: 'JPM' },
      { symbol: 'usV', name: 'Visa', market: 'us', code: 'V' },
      { symbol: 'usWMT', name: 'Walmart', market: 'us', code: 'WMT' },
      { symbol: 'usUNH', name: 'UnitedHealth', market: 'us', code: 'UNH' },
      { symbol: 'usXOM', name: 'Exxon Mobil', market: 'us', code: 'XOM' },
      { symbol: 'usMA', name: 'Mastercard', market: 'us', code: 'MA' },
      { symbol: 'usCOST', name: 'Costco', market: 'us', code: 'COST' },
      { symbol: 'usORCL', name: 'Oracle', market: 'us', code: 'ORCL' },
      { symbol: 'usNFLX', name: 'Netflix', market: 'us', code: 'NFLX' },
      { symbol: 'usCRM', name: 'Salesforce', market: 'us', code: 'CRM' },
      { symbol: 'hk00700', name: '腾讯控股', market: 'hk', code: '00700' },
      { symbol: 'hk09988', name: '阿里巴巴-W', market: 'hk', code: '09988' },
      { symbol: 'hk09888', name: '百度集团-SW', market: 'hk', code: '09888' },
      { symbol: 'hk03690', name: '美团-W', market: 'hk', code: '03690' },
      { symbol: 'hk09618', name: '京东集团-SW', market: 'hk', code: '09618' },
      { symbol: 'hk01810', name: '小米集团-W', market: 'hk', code: '01810' },
      { symbol: 'hk09999', name: '网易-S', market: 'hk', code: '09999' },
      { symbol: 'hk00941', name: '中国移动', market: 'hk', code: '00941' },
      { symbol: 'sh601398', name: '工商银行', market: 'sh', code: '601398' },
      { symbol: 'sh600519', name: '贵州茅台', market: 'sh', code: '600519' },
      { symbol: 'sh601857', name: '中国石油', market: 'sh', code: '601857' },
      { symbol: 'sh601288', name: '农业银行', market: 'sh', code: '601288' },
      { symbol: 'sh601939', name: '建设银行', market: 'sh', code: '601939' },
      { symbol: 'sh601988', name: '中国银行', market: 'sh', code: '601988' },
      { symbol: 'sh600036', name: '招商银行', market: 'sh', code: '600036' },
      { symbol: 'sh601318', name: '中国平安', market: 'sh', code: '601318' },
      { symbol: 'sz000858', name: '五粮液', market: 'sz', code: '000858' },
      { symbol: 'usTSM', name: 'TSMC', market: 'us', code: 'TSM' },
      { symbol: 'usNVO', name: 'Novo Nordisk', market: 'us', code: 'NVO' },
      { symbol: 'usSAP', name: 'SAP SE', market: 'us', code: 'SAP' },
    ];

    const rates = await fetchExchangeRate();
    const results = [];

    // 批量获取，每次最多 20 个
    for (let i = 0; i < GLOBAL_COMPANIES.length; i += 20) {
      const batch = GLOBAL_COMPANIES.slice(i, i + 20);
      const symbols = batch.map(c => c.symbol).join(',');
      const url = `https://qt.gtimg.cn/q=${symbols}`;

      try {
        const text = await apiFetch(url);
        const lines = text.trim().split('\n');

        for (let j = 0; j < lines.length; j++) {
          const line = lines[j];
          const parts = line.split('~');
          if (parts.length < 46) continue;

          const totalCap = parseFloat(parts[45]); // 亿
          if (isNaN(totalCap) || totalCap <= 0) continue;

          const company = batch[j];
          if (!company) continue;

          let capUSD = totalCap;
          if (company.market === 'sh' || company.market === 'sz') {
            if (rates.usdcny) capUSD = totalCap / rates.usdcny;
          } else if (company.market === 'hk') {
            if (rates.hkdcny && rates.usdcny) capUSD = totalCap * rates.hkdcny / rates.usdcny;
          }

          results.push({
            name: company.name,
            code: company.code,
            market: company.market,
            capUSD,
          });
        }
      } catch (err) {
        console.error('[StockAPI] 获取全球排名批次失败:', err);
      }
    }

    results.sort((a, b) => b.capUSD - a.capUSD);
    return results;
  }

  /**
   * 获取汇率数据
   * @returns {Promise<{usdcny: number, hkdcny: number}>}
   */
  async function fetchExchangeRate() {
    try {
      const text = await apiFetch(SINA_QUOTE_URL + 'USDCNY,HKDCNY');
      const rates = {};
      const lines = text.trim().split('\n');
      for (const line of lines) {
        const m = line.match(/hq_str_(\w+)="([^"]+)"/);
        if (!m) continue;
        const parts = m[2].split(',');
        if (m[1] === 'USDCNY') rates.usdcny = parseFloat(parts[1]);
        if (m[1] === 'HKDCNY') rates.hkdcny = parseFloat(parts[1]);
      }
      return rates;
    } catch (err) {
      console.error('[StockAPI] 获取汇率失败:', err);
      return { usdcny: 7.25, hkdcny: 0.93 };
    }
  }

  /**
   * 获取股票详情页 URL（新浪财经，支持 K 线图）
   */
  function getDetailUrl(market, code) {
    if (market === 'hk') {
      return `https://stock.finance.sina.com.cn/hkstock/quotes/${code}.html`;
    }
    if (market === 'us') {
      return `https://stock.finance.sina.com.cn/usstock/quotes/${code}.html`;
    }
    // A 股: sh/sz
    return `https://finance.sina.com.cn/realstock/company/${market}${code}/nc.shtml`;
  }

  return {
    search,
    fetchQuote,
    fetchQuotes,
    fetchKline,
    fetchDetailKline,
    fetchGlobalRanking,
    fetchExchangeRate,
    fetchMarketCap,
    isTradingTime,
    toFullCode,
    parseFullCode,
    getDetailUrl,
  };
})();
