/**
 * Stock Monitor - Chrome Storage 数据持久化服务
 * 封装 Chrome Storage API，提供自选股、预警规则、邮件配置的增删查改
 */

'use strict';

const StorageService = (() => {
  const KEYS = {
    STOCKS: 'sm_stocks',
    ALERTS: 'sm_alerts',
    EMAIL_CONFIG: 'sm_email',
    QUOTE_CACHE: 'sm_cache',
  };

  const SYNC_LIMIT = 90 * 1024;
  let storage = chrome.storage.sync;

  function get(key) {
    return new Promise((resolve, reject) => {
      storage.get(key, (result) => {
        if (chrome.runtime.lastError) {
          reject(chrome.runtime.lastError);
        } else {
          resolve(result[key] || null);
        }
      });
    });
  }

  async function set(key, value) {
    const data = { [key]: value };
    const dataSize = new Blob([JSON.stringify(data)]).size;

    if (storage === chrome.storage.sync && dataSize > SYNC_LIMIT) {
      console.warn('[Storage] Sync storage 容量不足，切换到 local storage');
      await migrateToLocal();
    }

    return new Promise((resolve, reject) => {
      storage.set(data, () => {
        if (chrome.runtime.lastError) {
          if (storage === chrome.storage.sync) {
            console.warn('[Storage] Sync 写入失败，尝试 local:', chrome.runtime.lastError);
            migrateToLocal().then(() => {
              chrome.storage.local.set(data, () => {
                if (chrome.runtime.lastError) {
                  reject(chrome.runtime.lastError);
                } else {
                  resolve();
                }
              });
            });
          } else {
            reject(chrome.runtime.lastError);
          }
        } else {
          resolve();
        }
      });
    });
  }

  function remove(key) {
    return new Promise((resolve, reject) => {
      storage.remove(key, () => {
        if (chrome.runtime.lastError) {
          reject(chrome.runtime.lastError);
        } else {
          resolve();
        }
      });
    });
  }

  async function migrateToLocal() {
    return new Promise((resolve) => {
      chrome.storage.sync.get(null, (syncData) => {
        if (Object.keys(syncData).length > 0) {
          chrome.storage.local.set(syncData, () => {
            storage = chrome.storage.local;
            resolve();
          });
        } else {
          storage = chrome.storage.local;
          resolve();
        }
      });
    });
  }

  // ===== 自选股操作 =====

  async function getStocks() {
    return (await get(KEYS.STOCKS)) || [];
  }

  async function addStock(stock) {
    const stocks = await getStocks();
    if (stocks.some(s => s.code === stock.code)) return;
    stocks.push({
      code: stock.code,
      name: stock.name,
      market: stock.market,
      addedAt: Date.now(),
    });
    await set(KEYS.STOCKS, stocks);
  }

  async function removeStock(code) {
    const stocks = await getStocks();
    await set(KEYS.STOCKS, stocks.filter(s => s.code !== code));
  }

  // ===== 预警规则操作 =====

  async function getAlerts() {
    return (await get(KEYS.ALERTS)) || {};
  }

  async function setAlert(code, alertConfig) {
    const alerts = await getAlerts();
    alerts[code] = alertConfig;
    await set(KEYS.ALERTS, alerts);
  }

  async function removeAlert(code) {
    const alerts = await getAlerts();
    if (alerts[code]) {
      delete alerts[code];
      await set(KEYS.ALERTS, alerts);
    }
  }

  async function resetAlert(code) {
    const alerts = await getAlerts();
    if (alerts[code]) {
      alerts[code].triggered = false;
      await set(KEYS.ALERTS, alerts);
    }
  }

  // ===== 邮件配置操作 =====

  async function getEmailConfig() {
    return await get(KEYS.EMAIL_CONFIG);
  }

  async function setEmailConfig(config) {
    await set(KEYS.EMAIL_CONFIG, config);
  }

  // ===== 行情缓存操作 =====

  async function getQuoteCache() {
    return await get(KEYS.QUOTE_CACHE);
  }

  async function setQuoteCache(quotes) {
    await set(KEYS.QUOTE_CACHE, { data: quotes, timestamp: Date.now() });
  }

  return {
    getStocks,
    addStock,
    removeStock,
    getAlerts,
    setAlert,
    removeAlert,
    resetAlert,
    getEmailConfig,
    setEmailConfig,
    getQuoteCache,
    setQuoteCache,
  };
})();
