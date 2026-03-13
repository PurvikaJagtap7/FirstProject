// Popup script for Digital Trust Score
/* global firebase, chrome, dtsFirebase */

var dtsCurrentUser = null;
var dtsCurrentSeller = null;
var dtsSavedSellersCache = [];

// --- Utility: comparison logic (inline) ---
function dtsCompareSellers(result1, result2) {
  if (!result1 || !result2) return null;

  var score1 = result1.finalScore || 0;
  var score2 = result2.finalScore || 0;

  var winner;
  if (score1 > score2) {
    winner = 1;
  } else if (score2 > score1) {
    winner = 2;
  } else {
    winner = "tie";
  }

  var advantages = { seller1: [], seller2: [] };

  function cmp(key, label) {
    var b1 = result1.breakdown && result1.breakdown[key] ? result1.breakdown[key].score : 0;
    var b2 = result2.breakdown && result2.breakdown[key] ? result2.breakdown[key].score : 0;
    if (b1 > b2) advantages.seller1.push(label);
    else if (b2 > b1) advantages.seller2.push(label);
  }

  cmp("reviewAuthenticity", "Review Authenticity");
  cmp("delivery", "Delivery Performance");
  cmp("returnRefund", "Return & Refund Rate");
  cmp("responsiveness", "Seller Responsiveness");
  cmp("longevity", "Account Longevity");
  cmp("rating", "Overall Rating");

  var scoreDiff = Math.abs(score1 - score2);

  var recommendation;
  if (winner === "tie") {
    recommendation = "Both sellers are similar in overall trust score — review individual metrics before deciding.";
  } else {
    var winnerKey = winner === 1 ? "seller1" : "seller2";
    var winnerAdv = advantages[winnerKey];
    var advSummary;
    if (!winnerAdv.length) {
      advSummary = "slightly stronger trust signals overall.";
    } else if (winnerAdv.length === 1) {
      advSummary = "better " + winnerAdv[0].toLowerCase() + ".";
    } else {
      advSummary = "better " + winnerAdv.slice(0, 2).map(function (s) { return s.toLowerCase(); }).join(" and ") + ".";
    }
    recommendation = "Winner is " + (winner === 1 ? "current seller" : "saved seller") +
      " — " + scoreDiff + " points higher with " + advSummary;
  }

  return {
    winner: winner,
    scoreDiff: scoreDiff,
    advantages: advantages,
    recommendation: recommendation
  };
}

function dtsGetRiskEmoji(level) {
  if (level === "LOW") return "🟢 LOW RISK";
  if (level === "MODERATE") return "🟡 MODERATE RISK";
  return "🔴 HIGH RISK";
}

function dtsFormatScoreWithGrade(score, grade) {
  var s = typeof score === "number" ? score : 0;
  var g = grade || (s >= 90 ? "A+" : s >= 80 ? "A" : s >= 70 ? "B+" : s >= 60 ? "B" : s >= 45 ? "C" : "D");
  return s + " (" + g + ")";
}

// --- View helpers ---
function $(id) {
  return document.getElementById(id);
}

function showLoginView() {
  $("login-view").classList.remove("dts-hidden");
  $("main-view").classList.add("dts-hidden");
}

function showMainView(user) {
  dtsCurrentUser = user;
  $("login-view").classList.add("dts-hidden");
  $("main-view").classList.remove("dts-hidden");

  $("user-name").textContent = user.name || user.displayName || "User";
  $("user-email").textContent = user.email || "";
  $("user-avatar").src = user.photo || user.photoURL || "https://ui-avatars.com/api/?name=" + encodeURIComponent(user.name || "User");

  loadCurrentSeller();
  loadSavedSellers();
}

// --- Init ---
document.addEventListener("DOMContentLoaded", function () {
  chrome.runtime.sendMessage({ action: "GET_USER" }, function (res) {
    if (chrome.runtime.lastError) {
      showLoginView();
      return;
    }
    if (res && res.user) {
      showMainView(res.user);
    } else {
      showLoginView();
    }
  });

  // Login
  var googleBtn = $("google-btn");
  if (googleBtn) {
    googleBtn.addEventListener("click", function () {
      if (!firebase || !firebase.auth) {
        return;
      }
      var provider = new firebase.auth.GoogleAuthProvider();
      firebase.auth().signInWithPopup(provider).then(function (result) {
        var user = result.user;
        var userData = {
          uid: user.uid,
          name: user.displayName,
          email: user.email,
          photo: user.photoURL
        };
        chrome.runtime.sendMessage({ action: "SET_USER", user: userData }, function () {
          showMainView(userData);
        });
      }).catch(function () {
        // ignore errors for now
      });
    });
  }

  // Logout
  var logoutBtn = $("logout-btn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", function () {
      if (firebase && firebase.auth) {
        firebase.auth().signOut().catch(function () { /* ignore */ });
      }
      chrome.runtime.sendMessage({ action: "LOGOUT" }, function () {
        showLoginView();
      });
    });
  }

  // Save button
  $("save-btn").addEventListener("click", function () {
    if (!dtsCurrentSeller || !dtsCurrentSeller.scoreResult) return;
    chrome.runtime.sendMessage({ action: "SAVE_SELLER", sellerData: dtsCurrentSeller }, function (response) {
      if (chrome.runtime.lastError || !response) return;
      var btn = $("save-btn");
      if (response.success) {
        btn.textContent = "✅ Saved!";
        btn.disabled = true;
        loadSavedSellers();
      } else if (response.error === "ALREADY_SAVED") {
        btn.textContent = "✅ Already Saved";
      } else if (response.error === "NOT_LOGGED_IN") {
        btn.textContent = "Please login first";
      } else if (response.error === "LIMIT_REACHED") {
        btn.textContent = "Max 10 sellers — remove one first";
      }
      setTimeout(function () {
        if (btn.disabled && response && response.success) {
          btn.textContent = "✅ Already Saved";
        } else {
          btn.textContent = "⭐ Save for Comparison";
          btn.disabled = false;
        }
      }, 2000);
    });
  });

  // Dashboard button
  $("dashboard-btn").addEventListener("click", function () {
    if (!dtsCurrentSeller) return;
    var url = "https://digital-trust-dashboard.vercel.app?seller=" + encodeURIComponent(dtsCurrentSeller.sellerId);
    chrome.runtime.sendMessage({ action: "OPEN_TAB", url: url });
  });

  // Saved list events
  $("saved-list").addEventListener("click", function (e) {
    var target = e.target;
    if (!target.dataset || !target.dataset.action) {
      target = target.closest("[data-action]");
      if (!target) return;
    }
    var action = target.dataset.action;
    var sellerId = target.dataset.sellerId;
    if (!sellerId) return;

    if (action === "remove") {
      chrome.runtime.sendMessage({ action: "REMOVE_SELLER", sellerId: sellerId }, function () {
        loadSavedSellers();
      });
    } else if (action === "compare") {
      var saved = dtsSavedSellersCache.find(function (s) { return s.sellerId === sellerId; });
      if (saved && dtsCurrentSeller && dtsCurrentSeller.scoreResult) {
        openComparisonModal(dtsCurrentSeller, saved);
      }
    }
  });

  // Compare all button
  $("compare-all-btn").addEventListener("click", function () {
    if (!dtsSavedSellersCache.length) return;
    var ids = dtsSavedSellersCache.map(function (s) { return s.sellerId; }).join(",");
    var url = "https://digital-trust-dashboard.vercel.app/compare?sellers=" + encodeURIComponent(ids);
    chrome.runtime.sendMessage({ action: "OPEN_TAB", url: url });
  });

  // Comparison modal close
  $("compare-modal-close").addEventListener("click", closeComparisonModal);
});

// --- Load current seller from content script ---
function loadCurrentSeller() {
  chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
    if (!tabs || !tabs.length) return;
    var tab = tabs[0];
    var url = tab.url || "";
    var isMarketplace = /amazon\.(in|com)/i.test(url) || /flipkart\.com/i.test(url);
    if (!isMarketplace) {
      $("no-seller-view").classList.remove("dts-hidden");
      renderCurrentSeller(null);
      loadSavedSellers();
      return;
    }

    $("no-seller-view").classList.add("dts-hidden");

    try {
      chrome.tabs.sendMessage(tab.id, { action: "GET_SELLER_DATA" }, function (response) {
        if (chrome.runtime.lastError || !response) {
          renderCurrentSeller(null);
          return;
        }
        var sellerId = response.sellerId;
        var sellerData = response.sellerData || {};
        var scoreResult = response.scoreResult || {};

        dtsCurrentSeller = {
          sellerId: sellerId,
          name: sellerData.name || "This Seller",
          marketplace: sellerData.marketplace || (url.indexOf("amazon") !== -1 ? "amazon" : "flipkart"),
          scoreResult: scoreResult,
          savedAt: new Date().toISOString()
        };

        renderCurrentSeller(dtsCurrentSeller);
        // After rendering, check saved list for already saved state
        loadSavedSellers(true);
      });
    } catch (e) {
      renderCurrentSeller(null);
    }
  });
}

function renderCurrentSeller(wrapper) {
  if (!wrapper || !wrapper.scoreResult) {
    $("current-seller-name").textContent = "No seller detected";
    $("current-score").textContent = "--";
    $("current-grade").textContent = "--";
    $("current-risk").textContent = "--";
    $("current-trend").textContent = "--";
    $("current-verdict").textContent = "Open a product page on Amazon or Flipkart to see trust analytics.";
    ["metric-delivery", "metric-rating", "metric-returns", "metric-response", "metric-active", "metric-stability"].forEach(function (id) {
      $(id).textContent = "--";
    });
    $("fake-warning").classList.add("dts-hidden");
    $("save-btn").disabled = true;
    return;
  }

  var result = wrapper.scoreResult;
  $("current-seller-name").textContent = wrapper.name;
  $("current-score").textContent = result.finalScore;
  $("current-score").style.color = result.riskColor || "#e5e7eb";
  $("current-grade").textContent = result.scoreGrade || "--";

  $("current-risk").textContent = dtsGetRiskEmoji(result.riskLevel);
  $("current-risk").style.borderColor = result.riskColor || "#334155";
  $("current-risk").style.background = result.riskBg || "transparent";

  $("current-trend").textContent = (result.trendIcon || "") + " " + (result.trend || "");
  $("current-trend").style.color = result.trendColor || "#9ca3af";

  $("current-verdict").textContent = result.aiVerdict || "";

  var bd = result.breakdown || {};
  var metrics = result.metrics || {};

  $("metric-delivery").textContent = bd.delivery ? bd.delivery.score + "%" : "--";
  $("metric-rating").textContent = bd.rating ? Math.round(bd.rating.score / 20 * 10) / 10 : "--";
  $("metric-returns").textContent = metrics.returnRateLabel || "--";
  $("metric-response").textContent = metrics.responseTimeLabel || "--";
  $("metric-active").textContent = metrics.yearsLabel || "--";
  $("metric-stability").textContent = typeof result.stabilityIndex === "number" ? result.stabilityIndex : "--";

  var flags = result.suspiciousReviewFlags || {};
  if (flags.hasFakeSignals) {
    $("fake-warning").classList.remove("dts-hidden");
  } else {
    $("fake-warning").classList.add("dts-hidden");
  }

  $("save-btn").disabled = false;
}

// --- Saved sellers ---
function loadSavedSellers(keepSaveButtonState) {
  chrome.runtime.sendMessage({ action: "GET_SAVED_SELLERS" }, function (res) {
    if (chrome.runtime.lastError || !res) return;
    var sellers = res.sellers || [];
    dtsSavedSellersCache = sellers;

    $("saved-count-badge").textContent = sellers.length;

    var list = $("saved-list");
    list.innerHTML = "";
    if (!sellers.length) {
      var empty = document.createElement("div");
      empty.className = "dts-empty-state";
      empty.innerHTML =
        '<div class="dts-empty-icon">📋</div>' +
        '<div class="dts-empty-title">No saved sellers yet</div>' +
        '<div class="dts-empty-sub">Save sellers while browsing to compare them side by side.</div>';
      list.appendChild(empty);
    } else {
      sellers.forEach(function (s) {
        list.insertAdjacentHTML("beforeend", renderSavedSellerCard(s));
      });
    }

    if (sellers.length >= 2) {
      $("compare-all-btn").classList.remove("dts-hidden");
    } else {
      $("compare-all-btn").classList.add("dts-hidden");
    }

    if (!keepSaveButtonState && dtsCurrentSeller) {
      var exists = sellers.some(function (s) { return s.sellerId === dtsCurrentSeller.sellerId; });
      var btn = $("save-btn");
      if (exists) {
        btn.textContent = "✅ Already Saved";
        btn.disabled = true;
      } else {
        btn.textContent = "⭐ Save for Comparison";
        btn.disabled = false;
      }
    }
  });
}

function renderSavedSellerCard(s) {
  var marketplaceIcon = s.marketplace === "amazon" ? "🛒 Amazon" : s.marketplace === "flipkart" ? "🛍️ Flipkart" : "🛒";
  var score = s.scoreResult ? s.scoreResult.finalScore : "--";
  var grade = s.scoreResult ? s.scoreResult.scoreGrade : "--";
  var risk = s.scoreResult ? s.scoreResult.riskLevel : "";
  var stability = s.scoreResult && typeof s.scoreResult.stabilityIndex === "number" ? s.scoreResult.stabilityIndex : "--";

  return (
    '<div class="dts-saved-card">' +
    '<div class="dts-saved-top">' +
    '<div>' +
    '<div class="dts-saved-name">' + (s.name || "Seller") + '</div>' +
    '<div class="dts-saved-market">' + marketplaceIcon + '</div>' +
    '</div>' +
    '<div>' +
    '<div class="dts-saved-score" style="color:' + (s.scoreResult ? s.scoreResult.riskColor : "#e5e7eb") + ';">' + score + '</div>' +
    '<div class="dts-saved-grade">' + grade + '</div>' +
    '</div>' +
    '</div>' +
    '<div class="dts-saved-meta">Risk: ' + (risk || "--") + ' • Stability: ' + stability + '</div>' +
    '<div class="dts-saved-actions">' +
    '<button class="dts-compare-btn" data-action="compare" data-seller-id="' + s.sellerId + '">⚖️ Compare</button>' +
    '<button class="dts-remove-btn" data-action="remove" data-seller-id="' + s.sellerId + '">🗑️</button>' +
    '</div>' +
    '</div>'
  );
}

// --- Comparison modal ---
function openComparisonModal(currentWrapper, savedWrapper) {
  var result = dtsCompareSellers(currentWrapper.scoreResult, savedWrapper.scoreResult);
  if (!result) return;

  $("cmp-current-name").textContent = currentWrapper.name;
  $("cmp-current-score").textContent = dtsFormatScoreWithGrade(
    currentWrapper.scoreResult.finalScore,
    currentWrapper.scoreResult.scoreGrade
  );
  $("cmp-current-score").style.color = currentWrapper.scoreResult.riskColor || "#e5e7eb";
  $("cmp-current-risk").textContent = dtsGetRiskEmoji(currentWrapper.scoreResult.riskLevel);

  $("cmp-saved-name").textContent = savedWrapper.name;
  $("cmp-saved-score").textContent = dtsFormatScoreWithGrade(
    savedWrapper.scoreResult.finalScore,
    savedWrapper.scoreResult.scoreGrade
  );
  $("cmp-saved-score").style.color = savedWrapper.scoreResult.riskColor || "#e5e7eb";
  $("cmp-saved-risk").textContent = dtsGetRiskEmoji(savedWrapper.scoreResult.riskLevel);

  var rowsContainer = $("cmp-breakdown-rows");
  rowsContainer.innerHTML = "";

  var keys = [
    ["reviewAuthenticity", "Review Auth"],
    ["delivery", "Delivery"],
    ["returnRefund", "Returns"],
    ["responsiveness", "Response"],
    ["longevity", "Longevity"],
    ["rating", "Rating"]
  ];

  keys.forEach(function (pair) {
    var key = pair[0];
    var label = pair[1];
    var b1 = currentWrapper.scoreResult.breakdown[key] || { score: 0 };
    var b2 = savedWrapper.scoreResult.breakdown[key] || { score: 0 };
    var maxScore = Math.max(b1.score, b2.score, 1);
    var win1 = b1.score >= b2.score;

    var row = document.createElement("div");
    row.className = "dts-compare-breakdown-row";
    row.innerHTML =
      '<div class="dts-compare-breakdown-label">' + label + '</div>' +
      '<div class="dts-compare-breakdown-bars">' +
      '<div class="dts-compare-bar"><div class="' + (win1 ? "dts-compare-bar-fill-win" : "dts-compare-bar-fill-lose") + '" style="width:' + (b1.score / maxScore * 100) + '%;"></div></div>' +
      '<div class="dts-compare-bar"><div class="' + (!win1 ? "dts-compare-bar-fill-win" : "dts-compare-bar-fill-lose") + '" style="width:' + (b2.score / maxScore * 100) + '%;"></div></div>' +
      '</div>' +
      '<div class="dts-compare-breakdown-score">' + b1.score + ' vs ' + b2.score + '</div>';
    rowsContainer.appendChild(row);
  });

  var winnerName;
  if (result.winner === 1) winnerName = currentWrapper.name;
  else if (result.winner === 2) winnerName = savedWrapper.name;
  else winnerName = "Tie";

  $("cmp-winner-banner").textContent = "🏆 Winner: " + winnerName;
  $("cmp-recommendation").textContent = '"' + result.recommendation + '"';

  $("cmp-dashboard-btn").onclick = function () {
    var url = "https://digital-trust-dashboard.vercel.app/compare?sellers=" +
      encodeURIComponent(currentWrapper.sellerId + "," + savedWrapper.sellerId);
    chrome.runtime.sendMessage({ action: "OPEN_TAB", url: url });
  };

  $("comparison-modal").classList.remove("dts-hidden");
}

function closeComparisonModal() {
  $("comparison-modal").classList.add("dts-hidden");
}

