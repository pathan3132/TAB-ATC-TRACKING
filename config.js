// Deploy karne ke baad sirf API_URL badalna hai.
window.TAB_CONFIG = {
  // Apps Script > Deploy > Web app ka URL (…/exec par khatam hota hai)
  API_URL: "https://script.google.com/macros/s/AKfycbwouqiTx6ezP3rBYuglLGKfUzm2O0dJWilSCP_tvfnU6UhT3BfEWTdXs_pTduVSwL-e/exec",

  // Driver page har kitne second mein location bhejega
  PING_INTERVAL_SEC: 30,

  // Itne minute se purani location "stale" (orange) maani jayegi
  STALE_AFTER_MIN: 5,

  // Dashboard kitne second mein auto-refresh ho
  ADMIN_REFRESH_SEC: 15,

  // ---- Smart alerts + ETA (dashboard) ----
  // Is speed (km/h) se tez chalne par "overspeed" alert
  OVERSPEED_KMH: 80,
  // Itne minute se zyada ek hi jagah ruki ho (In Transit trip) to "lamba halt" alert
  LONG_HALT_MIN: 60,
  // Raat ko chalne ka alert (NIGHT_ALERT: false karke band kar sakte hain). 23 = raat 11 baje, 5 = subah 5 baje
  NIGHT_ALERT: true,
  NIGHT_FROM: 23,
  NIGHT_TO: 5,
  // ETA: gaadi ki speed pata na ho to itni speed maanta hai; sadak seedhi doori se itni zyada lambi maani jati hai
  ETA_SPEED_KMH: 45,
  ETA_ROAD_FACTOR: 1.25,
  // Alert par X dabane se itne minute ke liye band
  ALERT_SNOOZE_MIN: 60,

  // Optional: agar tracking page alag domain par ho to poora URL likhein
  // e.g. "https://track.tabsolutions.in/track.html". Khali chhodne par
  // admin.html wale folder ka track.html use hoga.
  TRACK_PAGE_URL: "",

  // Optional: Android app (APK) ka download link. Set karne par Android phone par
  // driver page par "App download karein" button dikhta hai.
  ANDROID_APK_URL: ""
};