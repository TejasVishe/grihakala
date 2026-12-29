// Griharambha 3D plan service: settings you fill in.
// The Firebase web config is public by design (it is not a password).
// Access is protected by firestore.rules, not by hiding these values.
window.GR_CONFIG = {
  // Firebase console > Project settings > Your apps > Web app > SDK config
  firebase: {
    apiKey: "",
    authDomain: "",
    projectId: "",
    appId: ""
  },
  // Accounts that may open admin.html (must match firestore.rules)
  adminEmails: ["griharambha@gmail.com"],
  // Razorpay > Payment Pages (or Payment Links): paste the two page URLs
  payLinks: {
    monthly: "",
    yearly: ""
  },
  // What customers pay now (must match the Razorpay pages above)
  prices: { monthly: 399, yearly: 2999 },
  // Festive offer: regular prices shown struck through until the end date
  offer: {
    label: "Christmas & New Year Offer",
    ends: "2027-01-31",            // last day of the offer (YYYY-MM-DD)
    was: { monthly: 800, yearly: 9600 }
  },
  // Subscription foundations (see readme.html). If you change perMonth or
  // poolCap, change the same numbers in firestore.rules and publish the rules.
  plans: {
    monthly: { perMonth: 20, months: 1 },   // 20 models, for 1 month
    yearly:  { perMonth: 35, months: 12 }   // 35 models added every month, for 12 months
  },
  poolCap: 250,          // most unused models a pool can hold
  graceMonths: 1,        // renew within this long after the plan ends, or the pool is lost
  keepYears: 3,          // delivered models are saved this long after the plan ends
  // Walkthrough videos (rendered on the studio laptop): paid plans only, monthly, no carry-forward
  videos: { perMonth: 3, paidOnly: true, carryForward: false, launched: false },
  usdToInr: 86,          // only for showing the engine's Claude cost in rupees on the admin page
  whatsapp: "919167236874",
  email: "griharambha@gmail.com"
};
