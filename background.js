// Digital Trust Score - background service worker (Manifest V3)
// Handles storage, authentication state, and tab interactions.

/* global chrome */

function dtsGetStorage(keys, callback) {
  try {
    chrome.storage.local.get(keys, function (items) {
      if (chrome.runtime.lastError) {
        callback({});
      } else {
        callback(items || {});
      }
    });
  } catch (e) {
    callback({});
  }
}

function dtsSetStorage(data, callback) {
  try {
    chrome.storage.local.set(data, function () {
      if (callback) {
        callback(!chrome.runtime.lastError);
      }
    });
  } catch (e) {
    if (callback) callback(false);
  }
}

if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
    if (!message || !message.action) {
      return;
    }

    if (message.action === "SAVE_SELLER") {
      dtsGetStorage(["dts_user", "dts_saved_sellers"], function (items) {
        var user = items.dts_user || null;
        if (!user) {
          sendResponse({ success: false, error: "NOT_LOGGED_IN" });
          return;
        }

        var sellers = items.dts_saved_sellers || [];
        var sellerData = message.sellerData || {};
        var sellerId = sellerData.sellerId;

        if (!sellerId) {
          sendResponse({ success: false, error: "INVALID_SELLER" });
          return;
        }

        if (sellers.length >= 10) {
          sendResponse({ success: false, error: "LIMIT_REACHED" });
          return;
        }

        var exists = sellers.some(function (s) { return s.sellerId === sellerId; });
        if (exists) {
          sendResponse({ success: false, error: "ALREADY_SAVED" });
          return;
        }

        sellers.push({
          sellerId: sellerId,
          name: sellerData.name,
          marketplace: sellerData.marketplace,
          scoreResult: sellerData.scoreResult,
          savedAt: sellerData.savedAt
        });

        dtsSetStorage({ dts_saved_sellers: sellers }, function () {
          sendResponse({ success: true });
        });
      });
      return true;
    }

    if (message.action === "REMOVE_SELLER") {
      var removeId = message.sellerId;
      dtsGetStorage(["dts_saved_sellers"], function (items) {
        var sellers = items.dts_saved_sellers || [];
        var filtered = sellers.filter(function (s) { return s.sellerId !== removeId; });
        dtsSetStorage({ dts_saved_sellers: filtered }, function () {
          sendResponse({ success: true });
        });
      });
      return true;
    }

    if (message.action === "GET_SAVED_SELLERS") {
      dtsGetStorage(["dts_saved_sellers"], function (items) {
        sendResponse({ sellers: items.dts_saved_sellers || [] });
      });
      return true;
    }

    if (message.action === "SET_USER") {
      var userObj = message.user || null;
      dtsSetStorage({ dts_user: userObj }, function () {
        sendResponse({ success: true });
      });
      return true;
    }

    if (message.action === "GET_USER") {
      dtsGetStorage(["dts_user"], function (items) {
        sendResponse({ user: items.dts_user || null });
      });
      return true;
    }

    if (message.action === "LOGOUT") {
      try {
        chrome.storage.local.remove("dts_user", function () {
          sendResponse({ success: true });
        });
      } catch (e) {
        sendResponse({ success: false });
      }
      return true;
    }

    if (message.action === "OPEN_TAB" && message.url) {
      try {
        chrome.tabs.create({ url: message.url });
      } catch (e) {
        // ignore
      }
      sendResponse({ success: true });
      return true;
    }

    if (message.action === "COMPARE_WITH_SAVED") {
      var targetSellerId = message.sellerId;
      dtsGetStorage(["dts_saved_sellers"], function (items) {
        var sellers = items.dts_saved_sellers || [];
        var savedSeller = null;
        for (var i = 0; i < sellers.length; i++) {
          if (sellers[i].sellerId === targetSellerId) {
            savedSeller = sellers[i];
            break;
          }
        }
        if (!savedSeller) {
          sendResponse({ success: false, error: "NOT_FOUND" });
          return;
        }

        chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
          if (!tabs || !tabs.length) {
            sendResponse({ success: false, error: "NO_ACTIVE_TAB" });
            return;
          }
          var tabId = tabs[0].id;
          try {
            chrome.tabs.sendMessage(tabId, { action: "COMPARE_WITH_SAVED", savedSeller: savedSeller }, function () {
              // Ignore response errors
            });
            sendResponse({ success: true });
          } catch (e) {
            sendResponse({ success: false, error: "SEND_FAILED" });
          }
        });
      });
      return true;
    }
  });
}

