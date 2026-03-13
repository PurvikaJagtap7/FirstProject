// Digital Trust Score - content script (Manifest V3)
// Fully self-contained: trust engine utilities are inlined here.

// --- Trust Engine Utilities (inlined from utils/trustEngine.js) ---

function dtsClamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function dtsFormatNumberShort(num) {
  if (num >= 1000000) {
    return (num / 1000000).toFixed(1).replace(/\.0$/, "") + "M";
  }
  if (num >= 1000) {
    return (num / 1000).toFixed(1).replace(/\.0$/, "") + "K";
  }
  return String(num);
}

function calculateTrustScore(sellerData) {
  sellerData = sellerData || {};

  var rating = typeof sellerData.rating === "number" ? sellerData.rating : 4.0;
  var totalReviews = typeof sellerData.totalReviews === "number" ? sellerData.totalReviews : 0;
  var positivePercent = typeof sellerData.positivePercent === "number" ? sellerData.positivePercent : 80;
  var deliveryScoreInput = typeof sellerData.deliveryScore === "number" ? sellerData.deliveryScore : 80;
  var returnRate = typeof sellerData.returnRate === "number" ? sellerData.returnRate : 10;
  var responseTime = typeof sellerData.responseTime === "number" ? sellerData.responseTime : 24;
  var yearsActive = typeof sellerData.yearsActive === "number" ? sellerData.yearsActive : 1;
  var refundRate = typeof sellerData.refundRate === "number" ? sellerData.refundRate : 8;
  var disputeCount = typeof sellerData.disputeCount === "number" ? sellerData.disputeCount : 0;
  var ratingVelocity = typeof sellerData.ratingVelocity === "number" ? sellerData.ratingVelocity : 50;

  // Review Authenticity Score (25%)
  var reviewAuthenticityScore = positivePercent;
  if (positivePercent > 97) {
    reviewAuthenticityScore -= 15;
  }
  var disputePenalty = Math.min(disputeCount * 3, 20);
  reviewAuthenticityScore -= disputePenalty;
  reviewAuthenticityScore = dtsClamp(reviewAuthenticityScore, 0, 100);

  // Delivery Score (20%)
  var deliveryScore = dtsClamp(deliveryScoreInput, 0, 100);

  // Return & Refund Score (15%)
  var returnAndRefundScore = 100 - (returnRate * 2) - (refundRate * 1.5);
  if (isNaN(returnAndRefundScore)) {
    returnAndRefundScore = 0;
  }
  returnAndRefundScore = dtsClamp(returnAndRefundScore, 0, 100);

  // Response Score (15%)
  var responseScore;
  if (responseTime <= 2) {
    responseScore = 100;
  } else if (responseTime <= 6) {
    responseScore = 85;
  } else if (responseTime <= 12) {
    responseScore = 70;
  } else if (responseTime <= 24) {
    responseScore = 50;
  } else if (responseTime <= 48) {
    responseScore = 30;
  } else {
    responseScore = 10;
  }

  // Longevity Score (10%)
  var longevityScore = dtsClamp(yearsActive * 20, 0, 100);

  // Rating Score (15%)
  var ratingScore = dtsClamp((rating / 5) * 100, 0, 100);

  var breakdown = {
    reviewAuthenticity: { score: reviewAuthenticityScore, weight: 25, label: "Review Authenticity" },
    delivery: { score: deliveryScore, weight: 20, label: "Delivery Performance" },
    returnRefund: { score: returnAndRefundScore, weight: 15, label: "Return & Refund Rate" },
    responsiveness: { score: responseScore, weight: 15, label: "Seller Responsiveness" },
    longevity: { score: longevityScore, weight: 10, label: "Account Longevity" },
    rating: { score: ratingScore, weight: 15, label: "Overall Rating" }
  };

  var finalScoreRaw =
    breakdown.reviewAuthenticity.score * 0.25 +
    breakdown.delivery.score * 0.20 +
    breakdown.returnRefund.score * 0.15 +
    breakdown.responsiveness.score * 0.15 +
    breakdown.longevity.score * 0.10 +
    breakdown.rating.score * 0.15;

  var finalScore = Math.round(dtsClamp(finalScoreRaw, 0, 100));

  var riskLevel;
  var riskColor;
  var riskBg;
  if (finalScore >= 75) {
    riskLevel = "LOW";
    riskColor = "#22c55e";
    riskBg = "rgba(34,197,94,0.12)";
  } else if (finalScore >= 45) {
    riskLevel = "MODERATE";
    riskColor = "#f59e0b";
    riskBg = "rgba(245,158,11,0.12)";
  } else {
    riskLevel = "HIGH";
    riskColor = "#ef4444";
    riskBg = "rgba(239,68,68,0.12)";
  }

  // Stability index with small random variation
  var variation = (Math.random() * 10) - 5; // -5 to +5
  var stabilityIndex = Math.round(dtsClamp(finalScore + variation, 0, 100));

  var trend;
  var trendIcon;
  var trendColor;
  if (stabilityIndex >= finalScore + 3) {
    trend = "RISING";
    trendIcon = "↑";
    trendColor = "#22c55e";
  } else if (stabilityIndex <= finalScore - 3) {
    trend = "FALLING";
    trendIcon = "↓";
    trendColor = "#ef4444";
  } else {
    trend = "STABLE";
    trendIcon = "→";
    trendColor = "#94a3b8";
  }

  var burstDetected = ratingVelocity > 200;
  var tooPositive = positivePercent > 97;
  var suspiciousCount = 0;
  if (burstDetected) suspiciousCount++;
  if (tooPositive) suspiciousCount++;

  var suspiciousReviewFlags = {
    count: suspiciousCount,
    burstDetected: burstDetected,
    tooPositive: tooPositive,
    hasFakeSignals: suspiciousCount > 0
  };

  var aiVerdict;
  if (riskLevel === "LOW" && !suspiciousReviewFlags.hasFakeSignals) {
    aiVerdict = "Highly reliable seller with consistent delivery performance";
  } else if (riskLevel === "LOW" && suspiciousReviewFlags.hasFakeSignals) {
    aiVerdict = "Generally reliable seller but review patterns warrant a closer look";
  } else if (riskLevel === "MODERATE" && returnAndRefundScore < 60) {
    aiVerdict = "Moderate risk — high return or refund rates may signal quality issues";
  } else if (riskLevel === "MODERATE") {
    aiVerdict = "Moderate risk — mixed signals across delivery, reviews, and responsiveness";
  } else if (riskLevel === "HIGH" && suspiciousReviewFlags.hasFakeSignals) {
    aiVerdict = "High risk — suspicious review patterns and poor responsiveness detected";
  } else {
    aiVerdict = "High risk — significant issues across reliability and customer experience";
  }

  // Trend data over last 6 months
  var trendData = [];
  var now = new Date();
  var monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  for (var i = 5; i >= 0; i--) {
    var d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    var base = finalScore;
    var monthVariation = (Math.random() * 20) - 10; // -10 to +10
    var monthScore = Math.round(dtsClamp(base + monthVariation, 0, 100));
    trendData.push({
      month: monthNames[d.getMonth()],
      score: monthScore
    });
  }

  var responseTimeLabel;
  if (responseTime <= 2) {
    responseTimeLabel = "< 2 hrs";
  } else if (responseTime <= 6) {
    responseTimeLabel = "< 6 hrs";
  } else if (responseTime <= 12) {
    responseTimeLabel = "< 12 hrs";
  } else if (responseTime <= 24) {
    responseTimeLabel = "< 24 hrs";
  } else {
    responseTimeLabel = "2+ days";
  }

  var yearsLabel = yearsActive + " year" + (yearsActive === 1 ? "" : "s") + " active";
  var reviewsLabel = dtsFormatNumberShort(totalReviews) + " reviews";
  var returnRateLabel = returnRate + "% return rate";
  var refundRateLabel = refundRate + "% refund rate";

  var scoreGrade;
  if (finalScore >= 90) {
    scoreGrade = "A+";
  } else if (finalScore >= 80) {
    scoreGrade = "A";
  } else if (finalScore >= 70) {
    scoreGrade = "B+";
  } else if (finalScore >= 60) {
    scoreGrade = "B";
  } else if (finalScore >= 45) {
    scoreGrade = "C";
  } else {
    scoreGrade = "D";
  }

  return {
    finalScore: finalScore,
    breakdown: breakdown,
    riskLevel: riskLevel,
    riskColor: riskColor,
    riskBg: riskBg,
    stabilityIndex: stabilityIndex,
    trend: trend,
    trendIcon: trendIcon,
    trendColor: trendColor,
    suspiciousReviewFlags: suspiciousReviewFlags,
    aiVerdict: aiVerdict,
    trendData: trendData,
    metrics: {
      responseTimeLabel: responseTimeLabel,
      yearsLabel: yearsLabel,
      reviewsLabel: reviewsLabel,
      returnRateLabel: returnRateLabel,
      refundRateLabel: refundRateLabel
    },
    scoreGrade: scoreGrade,
    comparisonReady: true
  };
}

function getRiskEmoji(riskLevel) {
  if (riskLevel === "LOW") {
    return "🟢 LOW";
  }
  if (riskLevel === "MODERATE") {
    return "🟡 MODERATE";
  }
  return "🔴 HIGH";
}

function compareSellers(seller1Result, seller2Result) {
  if (!seller1Result || !seller2Result) {
    return null;
  }

  var score1 = seller1Result.finalScore || 0;
  var score2 = seller2Result.finalScore || 0;

  var winner;
  if (score1 > score2) {
    winner = 1;
  } else if (score2 > score1) {
    winner = 2;
  } else {
    winner = "tie";
  }

  var advantages = {
    seller1: [],
    seller2: []
  };

  function compareCategory(key, label) {
    var s1 = seller1Result.breakdown && seller1Result.breakdown[key] ? seller1Result.breakdown[key].score : 0;
    var s2 = seller2Result.breakdown && seller2Result.breakdown[key] ? seller2Result.breakdown[key].score : 0;
    if (s1 > s2) {
      advantages.seller1.push(label);
    } else if (s2 > s1) {
      advantages.seller2.push(label);
    }
  }

  compareCategory("reviewAuthenticity", "Review Authenticity");
  compareCategory("delivery", "Delivery Performance");
  compareCategory("returnRefund", "Return & Refund Rate");
  compareCategory("responsiveness", "Seller Responsiveness");
  compareCategory("longevity", "Account Longevity");
  compareCategory("rating", "Overall Rating");

  var scoreDiff = Math.abs(score1 - score2);

  var recommendation;
  if (winner === "tie") {
    recommendation = "Both sellers are similar in overall trust score — review individual metrics before deciding.";
  } else {
    var winnerIndex = winner === 1 ? "seller1" : "seller2";
    var winnerAdv = advantages[winnerIndex];
    var advSummary;
    if (winnerAdv.length === 0) {
      advSummary = "slightly stronger trust signals overall.";
    } else if (winnerAdv.length === 1) {
      advSummary = "better " + winnerAdv[0].toLowerCase() + ".";
    } else {
      advSummary = "better " + winnerAdv.slice(0, 2).map(function (s) { return s.toLowerCase(); }).join(" and ") + ".";
    }
    recommendation =
      "Seller " + winner + " is the safer choice — " +
      scoreDiff + " points higher with " + advSummary;
  }

  return {
    winner: winner,
    scoreDiff: scoreDiff,
    advantages: advantages,
    recommendation: recommendation
  };
}

var MOCK_SELLERS = {
  amazon_seller_1: {
    name: "TechZone Official",
    rating: 4.8,
    totalReviews: 12400,
    positivePercent: 96,
    deliveryScore: 92,
    returnRate: 4,
    refundRate: 3,
    responseTime: 4,
    yearsActive: 5,
    disputeCount: 2,
    ratingVelocity: 180
  },
  amazon_seller_2: {
    name: "QuickMart Store",
    rating: 3.9,
    totalReviews: 3200,
    positivePercent: 74,
    deliveryScore: 63,
    returnRate: 24,
    refundRate: 18,
    responseTime: 52,
    yearsActive: 1,
    disputeCount: 8,
    ratingVelocity: 90
  },
  amazon_seller_3: {
    name: "BestDeal Express",
    rating: 4.6,
    totalReviews: 28000,
    positivePercent: 98,
    deliveryScore: 78,
    returnRate: 8,
    refundRate: 5,
    responseTime: 10,
    yearsActive: 3,
    disputeCount: 1,
    ratingVelocity: 420
  },
  flipkart_seller_1: {
    name: "SmartBuy Hub",
    rating: 4.3,
    totalReviews: 8900,
    positivePercent: 88,
    deliveryScore: 80,
    returnRate: 9,
    refundRate: 7,
    responseTime: 18,
    yearsActive: 3,
    disputeCount: 3,
    ratingVelocity: 110
  },
  default: {
    name: "This Seller",
    rating: 4.1,
    totalReviews: 1500,
    positivePercent: 82,
    deliveryScore: 75,
    returnRate: 12,
    refundRate: 9,
    responseTime: 24,
    yearsActive: 2,
    disputeCount: 4,
    ratingVelocity: 60
  }
};

// --- Seller detection and badge injection ---

var dtsCurrentSellerId = null;
var dtsCurrentSellerData = null;
var dtsCurrentScoreResult = null;
var dtsBadgeMinimized = false;
var dtsReinjecting = false;

function dtsDetectMarketplace() {
  var host = window.location.hostname || "";
  if (/amazon\.(in|com)$/i.test(host) || /amazon\.(in|com)$/i.test(host.split(".").slice(-2).join("."))) {
    return "amazon";
  }
  if (/flipkart\.com$/i.test(host) || /flipkart\.com$/i.test(host.split(".").slice(-2).join("."))) {
    return "flipkart";
  }
  return null;
}

function dtsGetSellerName() {
  var marketplace = dtsDetectMarketplace();
  if (!marketplace) {
    return null;
  }

  var el;

  if (marketplace === "amazon") {
    el = document.querySelector("#sellerProfileTriggerId");
    if (el && el.textContent.trim()) return el.textContent.trim();

    el = document.querySelector(".a-profile-name");
    if (el && el.textContent.trim()) return el.textContent.trim();

    el = document.querySelector("#merchant-info a");
    if (el && el.textContent.trim()) return el.textContent.trim();

    el = document.querySelector(".tabular-buybox-text[tabindex='0']");
    if (el && el.textContent.trim()) return el.textContent.trim();
  } else if (marketplace === "flipkart") {
    el = document.querySelector("#sellerName span");
    if (el && el.textContent.trim()) return el.textContent.trim();

    el = document.querySelector(".seller-name-container");
    if (el && el.textContent.trim()) return el.textContent.trim();
  }

  return null;
}

function dtsMapSellerToMockKey(marketplace, sellerName) {
  var name = (sellerName || "").toLowerCase();
  if (marketplace === "amazon") {
    if (name.indexOf("techzone") !== -1) return "amazon_seller_1";
    if (name.indexOf("quickmart") !== -1) return "amazon_seller_2";
    if (name.indexOf("bestdeal") !== -1) return "amazon_seller_3";
    return "amazon_seller_1";
  }
  if (marketplace === "flipkart") {
    if (name.indexOf("smartbuy") !== -1) return "flipkart_seller_1";
    return "flipkart_seller_1";
  }
  return "default";
}

function dtsBuildBadge(scoreResult, marketplace, sellerName, sellerId) {
  var existing = document.getElementById("dts-badge");
  if (existing) {
    existing.parentNode.removeChild(existing);
  }

  var riskColor = scoreResult.riskColor;
  var riskLevel = scoreResult.riskLevel;
  var riskEmoji = getRiskEmoji(riskLevel);
  var verdict = scoreResult.aiVerdict;
  var metrics = scoreResult.metrics || {};
  var suspicious = scoreResult.suspiciousReviewFlags || { hasFakeSignals: false, count: 0 };

  var badge = document.createElement("div");
  badge.id = "dts-badge";
  badge.style.position = "fixed";
  badge.style.bottom = "20px";
  badge.style.right = "20px";
  badge.style.width = "280px";
  badge.style.background = "#0f172a";
  badge.style.color = "#ffffff";
  badge.style.borderRadius = "16px";
  badge.style.boxShadow = "0 8px 32px rgba(0,0,0,0.4)";
  badge.style.zIndex = "2147483647";
  badge.style.fontFamily = "-apple-system, system-ui, sans-serif";
  badge.style.borderTop = "4px solid " + riskColor;
  badge.style.overflow = "hidden";
  badge.style.animation = "dtsSlideIn 0.4s ease-out forwards";

  var style = document.createElement("style");
  style.textContent =
    "@keyframes dtsSlideIn { from { transform: translateX(120%); opacity: 0; } to { transform: translateX(0); opacity: 1; } }" +
    "#dts-badge-minimized { cursor:pointer; position:fixed; bottom:20px; right:20px; background:#0f172a; color:#fff; padding:8px 12px; border-radius:999px; box-shadow:0 8px 32px rgba(0,0,0,0.4); z-index:2147483647; font-family:-apple-system,system-ui,sans-serif; border:1px solid " + riskColor + "; display:flex; align-items:center; gap:6px; }" +
    "#dts-badge .dts-header { display:flex; align-items:center; justify-content:space-between; padding:8px 12px; border-bottom:1px solid #1f2937; font-size:12px; }" +
    "#dts-badge .dts-header-title { font-weight:600; display:flex; align-items:center; gap:6px; }" +
    "#dts-badge .dts-header-min { cursor:pointer; color:#9ca3af; font-size:12px; }" +
    "#dts-badge .dts-body { padding:10px 12px 4px; font-size:12px; }" +
    "#dts-badge .dts-seller-line { display:flex; align-items:center; justify-content:space-between; margin-bottom:6px; font-size:11px; color:#e5e7eb; }" +
    "#dts-badge .dts-score-main { text-align:center; margin:4px 0 4px; }" +
    "#dts-badge .dts-score-main-number { font-size:56px; font-weight:900; line-height:1; color:" + riskColor + "; }" +
    "#dts-badge .dts-score-main-sub { display:flex; align-items:center; justify-content:space-between; font-size:11px; margin-top:4px; color:#e5e7eb; }" +
    "#dts-badge .dts-ai-verdict { margin-top:8px; font-size:11px; color:#9ca3af; line-height:1.3; }" +
    "#dts-badge .dts-section { border-top:1px solid #1f2937; padding:8px 12px; font-size:11px; }" +
    "#dts-badge .dts-metrics-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; margin-top:6px; }" +
    "#dts-badge .dts-metric-tile { background:#020617; border-radius:8px; padding:6px; text-align:center; }" +
    "#dts-badge .dts-metric-label { font-size:10px; color:#9ca3af; }" +
    "#dts-badge .dts-metric-value { font-size:12px; font-weight:600; margin-top:2px; }" +
    "#dts-badge .dts-fake-alert { background:rgba(245,158,11,0.12); border-radius:8px; padding:6px; border:1px solid #f59e0b; color:#fbbf24; font-size:11px; }" +
    "#dts-badge .dts-pill-row { margin-top:4px; display:flex; flex-wrap:wrap; gap:4px; }" +
    "#dts-badge .dts-pill { padding:2px 6px; border-radius:999px; background:rgba(15,23,42,0.8); border:1px solid #f59e0b; font-size:10px; color:#fed7aa; }" +
    "#dts-badge .dts-breakdown-toggle { cursor:pointer; display:flex; justify-content:space-between; align-items:center; font-size:11px; color:#e5e7eb; }" +
    "#dts-badge .dts-breakdown-list { margin-top:6px; }" +
    "#dts-badge .dts-breakdown-row { display:flex; align-items:center; margin-bottom:4px; font-size:10px; gap:4px; }" +
    "#dts-badge .dts-breakdown-label { width:76px; color:#9ca3af; }" +
    "#dts-badge .dts-breakdown-bar { flex:1; height:6px; background:#020617; border-radius:999px; overflow:hidden; }" +
    "#dts-badge .dts-breakdown-bar-fill { height:100%; background:" + riskColor + "; }" +
    "#dts-badge .dts-breakdown-score { width:42px; text-align:right; color:#e5e7eb; }" +
    "#dts-badge .dts-breakdown-weight { width:30px; text-align:right; color:#6b7280; }" +
    "#dts-badge .dts-buttons { display:flex; gap:8px; margin-top:6px; }" +
    "#dts-badge .dts-btn { flex:1; border-radius:999px; padding:6px 8px; font-size:11px; cursor:pointer; border:none; }" +
    "#dts-badge .dts-btn-save { background:#6366f1; color:#ffffff; }" +
    "#dts-badge .dts-btn-dashboard { background:#020617; color:#e5e7eb; border:1px solid #4b5563; }" +
    "#dts-badge .dts-compare-panel { margin-top:8px; background:#020617; border-radius:10px; padding:8px; border:1px solid #334155; font-size:11px; }" +
    "#dts-badge .dts-compare-header { font-weight:600; margin-bottom:4px; display:flex; justify-content:space-between; align-items:center; }" +
    "#dts-badge .dts-compare-close { cursor:pointer; color:#9ca3af; font-size:11px; }" +
    "#dts-badge .dts-compare-row { display:flex; justify-content:space-between; margin-bottom:2px; }";
  document.head.appendChild(style);

  var breakdownRowsHtml = "";
  var bd = scoreResult.breakdown || {};
  function row(key) {
    var item = bd[key];
    if (!item) return "";
    var width = dtsClamp(item.score, 0, 100);
    return (
      '<div class="dts-breakdown-row">' +
      '<div class="dts-breakdown-label">' + item.label.split(" ")[0] + "</div>" +
      '<div class="dts-breakdown-bar"><div class="dts-breakdown-bar-fill" style="width:' + width + '%;"></div></div>' +
      '<div class="dts-breakdown-score">' + item.score + "/100</div>" +
      '<div class="dts-breakdown-weight">' + item.weight + "%</div>" +
      "</div>"
    );
  }
  breakdownRowsHtml += row("reviewAuthenticity");
  breakdownRowsHtml += row("delivery");
  breakdownRowsHtml += row("returnRefund");
  breakdownRowsHtml += row("responsiveness");
  breakdownRowsHtml += row("longevity");
  breakdownRowsHtml += row("rating");

  var fakeAlertHtml = "";
  if (suspicious.hasFakeSignals) {
    var pills = [];
    if (suspicious.burstDetected) {
      pills.push('<span class="dts-pill">Burst Detected</span>');
    }
    if (suspicious.tooPositive) {
      pills.push('<span class="dts-pill">Too Positive</span>');
    }
    fakeAlertHtml =
      '<div class="dts-section">' +
      '<div class="dts-fake-alert">' +
      '⚠️ ' + (suspicious.count || 0) + " suspicious pattern" + (suspicious.count === 1 ? "" : "s") + " detected" +
      '<div class="dts-pill-row">' + pills.join("") + "</div>" +
      "</div>" +
      "</div>";
  }

  // Extract metric values into variables before HTML string building
  // Safely get seller config from global state or reconstruct from scoreResult if needed
  var sellerConfig = null;
  if (dtsCurrentSellerData && dtsCurrentSellerData.config) {
    sellerConfig = dtsCurrentSellerData.config;
  }
  
  var metricDelivery = "--";
  if (scoreResult.breakdown && scoreResult.breakdown.delivery) {
    metricDelivery = scoreResult.breakdown.delivery.score + "%";
  }
  
  var metricReturns = "--";
  if (sellerConfig && typeof sellerConfig.returnRate === "number") {
    metricReturns = sellerConfig.returnRate + "%";
  } else if (metrics && metrics.returnRateLabel) {
    metricReturns = metrics.returnRateLabel;
  }
  
  var metricRating = "--";
  if (sellerConfig && typeof sellerConfig.rating === "number") {
    metricRating = sellerConfig.rating.toFixed(1);
  }
  
  var metricResponse = "--";
  if (metrics && metrics.responseTimeLabel) {
    metricResponse = metrics.responseTimeLabel;
  }
  
  var metricActive = "--";
  if (metrics && metrics.yearsLabel) {
    metricActive = metrics.yearsLabel;
  }
  
  var metricStability = "--";
  if (scoreResult.stabilityIndex !== undefined && scoreResult.stabilityIndex !== null) {
    metricStability = String(scoreResult.stabilityIndex);
  }
  
  // Extract other dynamic values for badge HTML
  var displaySellerName = sellerName || "This Seller";
  var displayGrade = scoreResult.scoreGrade || "";

  badge.innerHTML =
    '<div class="dts-header">' +
    '<div class="dts-header-title">🛡️ <span>Digital Trust Score</span></div>' +
    '<div class="dts-header-min" id="dts-min-toggle">− minimize</div>' +
    "</div>" +
    '<div class="dts-body">' +
    '<div class="dts-seller-line">' +
    '<span>' + displaySellerName + "</span>" +
    '<span>Grade: ' + displayGrade + "</span>" +
    "</div>" +
    '<div class="dts-score-main">' +
    '<div class="dts-score-main-number">' + scoreResult.finalScore + "</div>" +
    '<div class="dts-score-main-sub">' +
    '<span>' + riskEmoji + " RISK</span>" +
    '<span style="color:' + scoreResult.trendColor + ';">' + scoreResult.trendIcon + " " + scoreResult.trend + "</span>" +
    "</div>" +
    "</div>" +
    '<div class="dts-ai-verdict">' +
    '<div>AI Verdict:</div>' +
    '<div>"' + verdict + '"</div>' +
    "</div>" +
    "</div>" +
    '<div class="dts-section">' +
    '<div>Key Metrics</div>' +
    '<div class="dts-metrics-grid">' +
    '<div class="dts-metric-tile"><div class="dts-metric-label">📦 Delivery</div><div class="dts-metric-value">' + metricDelivery + "</div></div>" +
    '<div class="dts-metric-tile"><div class="dts-metric-label">🔄 Returns</div><div class="dts-metric-value">' + metricReturns + "</div></div>" +
    '<div class="dts-metric-tile"><div class="dts-metric-label">⭐ Rating</div><div class="dts-metric-value">' + metricRating + "</div></div>" +
    '<div class="dts-metric-tile"><div class="dts-metric-label">⚡ Response</div><div class="dts-metric-value">' + metricResponse + "</div></div>" +
    '<div class="dts-metric-tile"><div class="dts-metric-label">📅 Active</div><div class="dts-metric-value">' + metricActive + "</div></div>" +
    '<div class="dts-metric-tile"><div class="dts-metric-label">🛡️ Stability</div><div class="dts-metric-value">' + metricStability + "</div></div>" +
    "</div>" +
    "</div>" +
    fakeAlertHtml +
    '<div class="dts-section">' +
    '<div class="dts-breakdown-toggle" id="dts-breakdown-toggle">' +
    '<span id="dts-breakdown-label">▼ View Score Breakdown</span>' +
    "</div>" +
    '<div class="dts-breakdown-list" id="dts-breakdown-list" style="display:none;">' +
    breakdownRowsHtml +
    "</div>" +
    "</div>" +
    '<div class="dts-section">' +
    '<div class="dts-buttons">' +
    '<button class="dts-btn dts-btn-save" id="dts-save-btn">⭐ Save & Compare</button>' +
    '<button class="dts-btn dts-btn-dashboard" id="dts-dashboard-btn">📊 Full Dashboard</button>' +
    "</div>" +
    '<div id="dts-compare-panel" style="margin-top:6px;"></div>' +
    "</div>";

  document.body.appendChild(badge);

  var minToggle = document.getElementById("dts-min-toggle");
  if (minToggle) {
    minToggle.addEventListener("click", function () {
      dtsBadgeMinimized = true;
      badge.style.display = "none";
      dtsShowMinimizedPill(scoreResult, sellerName);
    });
  }

  var breakdownToggle = document.getElementById("dts-breakdown-toggle");
  var breakdownList = document.getElementById("dts-breakdown-list");
  var breakdownLabel = document.getElementById("dts-breakdown-label");
  if (breakdownToggle && breakdownList && breakdownLabel) {
    breakdownToggle.addEventListener("click", function () {
      var isHidden = breakdownList.style.display === "none";
      breakdownList.style.display = isHidden ? "block" : "none";
      breakdownLabel.textContent = (isHidden ? "▲ Hide" : "▼ View") + " Score Breakdown";
    });
  }

  var saveBtn = document.getElementById("dts-save-btn");
  if (saveBtn) {
    saveBtn.addEventListener("click", function () {
      var payload = {
        sellerId: sellerId,
        name: sellerName || "This Seller",
        scoreResult: scoreResult,
        marketplace: marketplace,
        savedAt: new Date().toISOString()
      };
      try {
        chrome.runtime.sendMessage(
          { action: "SAVE_SELLER", sellerData: payload },
          function (response) {
            if (chrome.runtime.lastError) {
              return;
            }
            if (!response) return;
            if (response.success) {
              var original = "⭐ Save & Compare";
              saveBtn.textContent = "✅ Saved!";
              saveBtn.disabled = true;
              setTimeout(function () {
                saveBtn.textContent = original;
                saveBtn.disabled = false;
              }, 2000);
            } else if (response.error === "NOT_LOGGED_IN") {
              var originalText = saveBtn.textContent;
              saveBtn.textContent = "🔒 Login in extension to save";
              setTimeout(function () {
                saveBtn.textContent = originalText;
              }, 3000);
            } else if (response.error === "ALREADY_SAVED") {
              var orig2 = saveBtn.textContent;
              saveBtn.textContent = "✅ Already Saved";
              setTimeout(function () {
                saveBtn.textContent = orig2;
              }, 2000);
            } else if (response.error === "LIMIT_REACHED") {
              var orig3 = saveBtn.textContent;
              saveBtn.textContent = "Limit reached (10 sellers)";
              setTimeout(function () {
                saveBtn.textContent = orig3;
              }, 3000);
            }
          }
        );
      } catch (e) {
        // ignore
      }
    });
  }

  var dashBtn = document.getElementById("dts-dashboard-btn");
  if (dashBtn) {
    dashBtn.addEventListener("click", function () {
      var url = "https://digital-trust-dashboard.vercel.app?seller=" + encodeURIComponent(sellerId);
      try {
        chrome.runtime.sendMessage({ action: "OPEN_TAB", url: url });
      } catch (e) {
        // ignore
      }
    });
  }
}

function dtsShowMinimizedPill(scoreResult, sellerName) {
  var existing = document.getElementById("dts-badge-minimized");
  if (existing) {
    existing.parentNode.removeChild(existing);
  }

  var pill = document.createElement("div");
  pill.id = "dts-badge-minimized";
  pill.textContent = scoreResult.finalScore + " • " + getRiskEmoji(scoreResult.riskLevel) + " • " + (sellerName || "Seller");
  pill.addEventListener("click", function () {
    dtsBadgeMinimized = false;
    var badge = document.getElementById("dts-badge");
    if (badge) {
      badge.style.display = "block";
    } else if (dtsCurrentScoreResult) {
      dtsBuildBadge(dtsCurrentScoreResult, dtsDetectMarketplace(), dtsCurrentSellerData ? dtsCurrentSellerData.name : null, dtsCurrentSellerId);
    }
    pill.parentNode.removeChild(pill);
  });
  document.body.appendChild(pill);
}

function dtsInjectComparisonPanel(savedSeller) {
  var container = document.getElementById("dts-compare-panel");
  if (!container || !dtsCurrentScoreResult) return;

  var currentName = dtsCurrentSellerData ? dtsCurrentSellerData.name : "Current Seller";
  var savedName = savedSeller.name || "Saved Seller";

  var compResult;
  try {
    compResult = compareSellers(dtsCurrentScoreResult, savedSeller.scoreResult || savedSeller.score || savedSeller);
  } catch (e) {
    compResult = null;
  }
  var winnerText = compResult && compResult.winner === 1 ? currentName :
    compResult && compResult.winner === 2 ? savedName :
    "Tie";
  var desc = compResult && compResult.recommendation ? compResult.recommendation : "";

  container.innerHTML =
    '<div class="dts-compare-panel">' +
    '<div class="dts-compare-header">' +
    '<span>⚖️ Quick Comparison</span>' +
    '<span class="dts-compare-close" id="dts-compare-close">Close</span>' +
    "</div>" +
    '<div class="dts-compare-row"><span>Current Seller</span><span>Saved Seller</span></div>' +
    '<div class="dts-compare-row"><span>' + currentName + " (" + dtsCurrentScoreResult.finalScore + ")</span><span>" + savedName + " (" + (savedSeller.scoreResult ? savedSeller.scoreResult.finalScore : (savedSeller.finalScore || "--")) + ")</span></div>" +
    '<div class="dts-compare-row"><span>' + getRiskEmoji(dtsCurrentScoreResult.riskLevel) + '</span><span>' + (savedSeller.scoreResult ? getRiskEmoji(savedSeller.scoreResult.riskLevel) : "") + "</span></div>" +
    '<div style="margin-top:4px;">🏆 Winner: ' + winnerText + "</div>" +
    (desc ? '<div style="margin-top:2px; color:#9ca3af;">"' + desc + '"</div>' : "") +
    "</div>";

  var closeBtn = document.getElementById("dts-compare-close");
  if (closeBtn) {
    closeBtn.addEventListener("click", function () {
      container.innerHTML = "";
    });
  }
}

function dtsInitBadge() {
  var marketplace = dtsDetectMarketplace();
  if (!marketplace) return;

  var sellerName = dtsGetSellerName() || "This Seller";
  var sellerKey = dtsMapSellerToMockKey(marketplace, sellerName);
  var sellerConfig = MOCK_SELLERS[sellerKey] || MOCK_SELLERS.default;

  dtsCurrentSellerId = marketplace + ":" + (sellerName || "default");
  dtsCurrentSellerData = {
    id: dtsCurrentSellerId,
    marketplace: marketplace,
    name: sellerName,
    config: sellerConfig
  };

  dtsCurrentScoreResult = calculateTrustScore(sellerConfig);

  dtsBuildBadge(dtsCurrentScoreResult, marketplace, sellerName, dtsCurrentSellerId);
}

// MutationObserver to re-inject badge if removed
function dtsSetupObserver() {
  if (!window.MutationObserver) return;
  var observer = new MutationObserver(function () {
    if (dtsReinjecting) return;
    var badge = document.getElementById("dts-badge");
    var pill = document.getElementById("dts-badge-minimized");
    if (!badge && !pill && dtsCurrentScoreResult) {
      dtsReinjecting = true;
      setTimeout(function () {
        try {
          dtsBuildBadge(dtsCurrentScoreResult, dtsDetectMarketplace(), dtsCurrentSellerData ? dtsCurrentSellerData.name : null, dtsCurrentSellerId);
        } finally {
          dtsReinjecting = false;
        }
      }, 500);
    }
  });
  observer.observe(document.documentElement || document.body, { childList: true, subtree: true });
}

// Message listener for popup/background
if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
    if (!message || !message.action) {
      return;
    }

    if (message.action === "GET_SELLER_DATA") {
      if (!dtsCurrentScoreResult) {
        dtsInitBadge();
      }
      sendResponse({
        sellerId: dtsCurrentSellerId,
        sellerData: dtsCurrentSellerData,
        scoreResult: dtsCurrentScoreResult
      });
      return true;
    }

    if (message.action === "COMPARE_WITH_SAVED" && message.savedSeller) {
      dtsInjectComparisonPanel(message.savedSeller);
      sendResponse({ success: true });
      return true;
    }
  });
}

// Initialize
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", function () {
    dtsInitBadge();
    dtsSetupObserver();
  });
} else {
  dtsInitBadge();
  dtsSetupObserver();
}

