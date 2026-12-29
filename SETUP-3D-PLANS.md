# Setting up the 3D plan service (free demo + subscriptions)

The pages are built: `plan.html` (customers), `admin.html` (you), `terms.html`, `privacy.html`, `refund.html`.
Until Firebase is connected, the live `plan.html` shows a "sign-up opens soon" message with a WhatsApp button.
Two accounts are needed, both free to start. You create them yourself.

## 1. Firebase (accounts + database), about 15 minutes

1. Go to https://console.firebase.google.com and sign in with **griharambha@gmail.com**.
2. **Add project**, name it `griharambha`, and turn Google Analytics off. Create it.
3. **Build › Authentication › Get started**, then enable:
   - **Email/Password**
   - **Google** (set the support email to griharambha@gmail.com)
4. **Authentication › Settings › Authorized domains**: add `griharambha.com` and `www.griharambha.com`.
5. **Build › Firestore Database › Create database**: choose **Production mode** and location **asia-south1 (Mumbai)**.
6. **Firestore › Rules**: delete everything, paste the whole of `firestore.rules` from this folder, and press **Publish**.
7. **Project settings (gear) › Your apps › Web (</>)**: register an app called `griharambha-web`. You don't need Hosting.
8. Copy the four values `apiKey`, `authDomain`, `projectId` and `appId`, and send them to Claude. Or paste them into `js/config.js` yourself.
   These values are public by design. Access is protected by the rules from step 6.

The free Spark plan is enough to start: 50,000 reads and 20,000 writes a day, and 1 GB of storage.
Floor plans are compressed in the browser and saved in the database, so Firebase Storage (a paid feature) isn't needed.

## 2. Razorpay (payments)

1. Sign up at https://razorpay.com with griharambha@gmail.com, as an **Individual / Proprietorship** in the **Services** category.
2. Have your **PAN**, **Aadhaar** and **bank proof** (cancelled cheque or passbook) ready. The PAN name must match the bank account name.
3. Website: `https://griharambha.com`. The terms, privacy and refund pages it checks for are already live.
4. After activation: **Payment Pages › Create**. Make two fixed-amount pages:
   - "Griharambha Monthly 3D Plan": **₹399**
   - "Griharambha Yearly 3D Plan": **₹2,999**
   Add a required **Email** field so you can match payments to customers.
5. Send Claude the two page links, or paste them into `payLinks` in `js/config.js`.

## How it works day to day

- A customer registers, verifies their email and fills in the 4-step KYC form. They can then request **one free demo**.
- To subscribe, they pay on Razorpay and type the payment ID (`pay_…`) into the site.
- You open **https://griharambha.com/admin.html** and sign in with griharambha@gmail.com:
  - **Payments**: check the ID in your Razorpay dashboard, then press **Activate**. The plan runs 1 month or 12 months.
  - **Requests**: view the floor plan, set the status, and paste the link to the finished 3D model. The customer sees it in their account.
  - **Customers**: all KYC details. Use **+1 month** or **+1 year** for plans paid offline (cash or UPI).
- Limits enforced by the database rules: 1 free demo per account and per mobile number, KYC required first, and paid models come from the customer's pool (20 a month on the monthly plan, 35 a month on the yearly plan, carry forward up to 50 on monthly and 250 on yearly).

## Changing prices or the offer

Everything is in `js/config.js`:
- `prices`: what customers pay. Keep it equal to the Razorpay pages.
- `offer.ends`: the last day of the Christmas & New Year offer. After it, the strike-through prices and badges hide automatically.
- `plans` (20 monthly with a pool cap of 50, 35 a month yearly with a cap of 250), `graceMonths` (1) and `keepYears` (3). Each subscription saves its cap when you activate it, and the rules check top-ups against it.
- Every rule is explained for customers on `readme.html`. Update it whenever a rule changes.


## Automatic 3D engine (studio laptop)

Customer sketches are turned into draft 3D plans by the engine in `../griharambha-engine/`.
Set it up with `griharambha-engine/SETUP-ENGINE.md`. After setting up Firebase, publish `firestore.rules` again:
it includes the `models` and `costs` collections the engine uses. Review drafts in admin.html (Requests tab)
and press **Approve & deliver**. The Dashboard tab shows customers, plans, payments, engine cost and leads.
