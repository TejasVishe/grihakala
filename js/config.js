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
  modelsPerMonth: 3,
  whatsapp: "919167236874",
  email: "griharambha@gmail.com"
};
