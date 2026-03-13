// Firebase configuration for Digital Trust Score extension
// Replace the placeholder values below with your actual Firebase project config.

// This file assumes Firebase compat SDKs are loaded via CDN in popup.html:
// - firebase-app-compat.js
// - firebase-auth-compat.js
// - firebase-firestore-compat.js

/* global firebase */

var dtsFirebaseConfig = {
  apiKey: "AIzaSyCxyVCpuputw9h0SVsXiWXTCY331c_O4SI",
  authDomain: "digital-trust-score.firebaseapp.com",
  projectId: "digital-trust-score",
  storageBucket: "digital-trust-score.firebasestorage.app",
  messagingSenderId: "1090427578025",
  appId: "1:1090427578025:web:e2567f30895d852da66bb8"
};

if (typeof firebase !== "undefined" && !firebase.apps.length) {
  firebase.initializeApp(dtsFirebaseConfig);
}

var dtsAuth = typeof firebase !== "undefined" ? firebase.auth() : null;
var dtsDb = typeof firebase !== "undefined" ? firebase.firestore() : null;

// Expose on window for easy access inside popup.js
if (typeof window !== "undefined") {
  window.dtsFirebase = {
    auth: dtsAuth,
    db: dtsDb
  };
}

