// Griharambha 3D plan service: settings you fill in.
// The Firebase web config is public by design (it is not a password).
// Access is protected by firestore.rules, not by hiding these values.
window.GR_CONFIG = {
  // Firebase console > Project settings > Your apps > Web app > SDK config
  // Firebase web config (public by design: security comes from firestore.rules). Project: griharambha-3a8f7, owner griharambha@gmail.com
  firebase: {
    apiKey: "AIzaSyB55Ohhy6rC_Daz9ZD53eOBjC1NV1-4z4E",
    authDomain: "griharambha-3a8f7.firebaseapp.com",
    projectId: "griharambha-3a8f7",
    storageBucket: "griharambha-3a8f7.firebasestorage.app",
    messagingSenderId: "788703394865",
    appId: "1:788703394865:web:e72604a08e1cb07f6d2910"
  },
  // Google Drive upload (Google Picker). clientId = the OAuth web client Firebase created; apiKey = a key
  // limited to the Picker API and griharambha.com; appId = the project number. Empty clientId/apiKey = "Coming soon".
  drive: { clientId: "788703394865-d1qjlomu0jdmnbmiavg473o9t9scjbna.apps.googleusercontent.com", apiKey: "AIzaSyDhqe9PIRMSGi67ds0Zd8dukkcj3CfdlIE", appId: "788703394865" },
  // Accounts that may open admin.html (must match firestore.rules)
  adminEmails: ["griharambha@gmail.com"],
  // Razorpay > Payment Pages (or Payment Links): paste the two page URLs
  // Only the two subscriptions are accepted (Read me rule 40). Keep these empty: an open-amount link
  // such as razorpay.me lets people pay any amount and create false entries.
  payLinks: {
    monthly: "",
    yearly: ""
  },
  // true while payLinks is razorpay.me: the customer types the amount, and renewals are paid by hand
  // (Read me rule 40). Set false once fixed-amount Payment Pages / Subscriptions replace it.
  payAmountTyped: false,
  // Razorpay Subscription Button (Payment Button > Subscription Buttons). Holds both plans:
  // Monthly plan_UJ8RlObBNfPaYZ (Rs 399) and Yearly plan_UJ8T2sjZ8m7Kyv (Rs 2,999). Cards only; renews automatically.
  // Empty = no subscribe button (razorpay.me only).
  subscribeButtonId: "pl_UJ8hcICfwi5zMz",
  // What customers pay now (must match the Razorpay pages above)
  prices: { monthly: 399, yearly: 2999 },
  // Festive offer: regular prices shown struck through until the end date
  offer: {
    label: "Christmas & New Year Offer",
    ends: "2027-01-31",            // last day of the offer (YYYY-MM-DD)
    was: { monthly: 800, yearly: 9600 }
  },
  // Subscription foundations (see readme.html). The pool cap is saved on each subscription when you
  // activate it, and firestore.rules checks top-ups against that saved number.
  plans: {
    monthly: { perMonth: 20, months: 1, cap: 50 },    // 20 models, for 1 month; pool holds up to 50
    yearly:  { perMonth: 35, months: 12, cap: 250 }   // 35 models added every month, for 12 months; pool up to 250
  },
  poolCap: 250,          // largest pool on any plan (used for subscriptions saved before per-plan caps)
  cancelNoticeHours: 48, // cancel auto-renewal at least this long before the plan ends (readme rule 31)
  // Who makes the 3D plans (Read me rule 26). "studio": the studio laptop's engine (a watcher that starts the AI engine within
  // about a minute, plus a 30-minute backup run 8 am to 11 pm), at no API cost. "cloud": the Firebase cloud function
  // (needs a paid AI API key).
  engine: { mode: "studio", every: 30, hours: "8 am to 11 pm" },
  graceMonths: 1,        // renew within this long after the plan ends, or the pool is lost
  keepYears: 3,          // delivered models are saved this long after the plan ends
  // Walkthrough videos (rendered on the studio laptop): paid plans only, monthly, no carry-forward
  videos: { perMonth: 3, paidOnly: true, carryForward: false, launched: false },
  usdToInr: 86,          // only for showing the engine's server cost in rupees on the admin page
  whatsapp: "919167236874",
  email: "griharambha@gmail.com"
};
