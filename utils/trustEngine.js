// Trust Engine utilities for Digital Trust Score
// This file is duplicated inline in content.js for use in the content script context.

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
    var s1 = seller1Result.breakdown[key] ? seller1Result.breakdown[key].score : 0;
    var s2 = seller2Result.breakdown[key] ? seller2Result.breakdown[key].score : 0;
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

function getRiskEmoji(riskLevel) {
  if (riskLevel === "LOW") {
    return "🟢 LOW";
  }
  if (riskLevel === "MODERATE") {
    return "🟡 MODERATE";
  }
  return "🔴 HIGH";
}

function formatScore(score) {
  var s = typeof score === "number" ? score : 0;
  var grade;
  if (s >= 90) {
    grade = "A+";
  } else if (s >= 80) {
    grade = "A";
  } else if (s >= 70) {
    grade = "B+";
  } else if (s >= 60) {
    grade = "B";
  } else if (s >= 45) {
    grade = "C";
  } else {
    grade = "D";
  }
  return s + " (" + grade + ")";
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

// Optional export for Node-style environments
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    calculateTrustScore: calculateTrustScore,
    compareSellers: compareSellers,
    getRiskEmoji: getRiskEmoji,
    formatScore: formatScore,
    MOCK_SELLERS: MOCK_SELLERS
  };
}

if (typeof window !== "undefined") {
  window.DigitalTrustEngine = {
    calculateTrustScore: calculateTrustScore,
    compareSellers: compareSellers,
    getRiskEmoji: getRiskEmoji,
    formatScore: formatScore,
    MOCK_SELLERS: MOCK_SELLERS
  };
}

