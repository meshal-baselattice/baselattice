/* STUDENTS module: the test after each course video (Paid marketing, baselattice-videos/video-05,
   parts 1–10; the partN-quiz.json files, exported with video-05/tools/portal-export.mjs, 24 Dec 2026).
   Each test: 5 questions (answer = the index of the right choice; why_ml = the explanation in
   Malayalam, every term in English) and one written task with 5 criteria of 1 mark each, plus the
   trainer’s model answer. Server only: the answers, criteria and model answer never go to a learner’s
   browser before they answer (students-quizzes.js). The written task’s cover is what the learner sees
   with the task: the 5 points it is marked on, one for each criterion and in the same order, without
   the answers (24 Dec 2026: a task that only said "write a note" was marked on points it never named).
   25 Dec 2026: the explanations of tests 5–9 in Malayalam like the others; test 1's numbers repeat
   nothing from video 1 (its report: frequency 2.00, CTR 2.50%); test 5's point 4 names the 7 fields;
   test 9's point 3 asks an owner and a date for the top two weak points, as its model answer does;
   QAR everywhere; test 6 question 5 and test 7's ad (Shop C's) said plainly. */
export const QUIZZES = {
 "pm-01-reach-frequency": {
  "mcq": [
   {
    "q": "Mariam sees the same Halamama ad 3 times in one day. What does the report count for her?",
    "choices": [
     "3 impressions, reach 3",
     "3 impressions, reach 1",
     "1 impression, reach 3",
     "1 impression, reach 1"
    ],
    "answer": 1,
    "why_ml": "Ad screen-ൽ show ആയ every time = 1 impression. Reach unique people count ചെയ്യുന്നു: Mariam = 1. So 3 impressions, reach 1."
   },
   {
    "q": "Training example: 20,000 impressions and 10,000 reach. What is the average frequency?",
    "choices": [
     "0.5",
     "10,000",
     "2",
     "30,000"
    ],
    "answer": 2,
    "why_ml": "Frequency = impressions ÷ reach = 20,000 ÷ 10,000 = 2."
   },
   {
    "q": "In the same week, Meta shows reach 10,000 and Google shows reach 8,000. How many different people saw the ads?",
    "choices": [
     "Exactly 18,000",
     "Exactly 2,000",
     "We can't know exactly: somewhere between 10,000 and 18,000",
     "Exactly 10,000"
    ],
    "answer": 2,
    "why_ml": "Same person 2 platforms-ലും കണ്ടിട്ടുണ്ടാവാം (overlap). Each platform സ്വന്തം users-നെ മാത്രം count ചെയ്യുന്നു, അതുകൊണ്ട് reach add ചെയ്യരുത്."
   },
   {
    "q": "Daily reach was 3,000 on Monday, Tuesday and Wednesday. What is the right way to get the reach for the three days?",
    "choices": [
     "Select the three days together in the report",
     "Add them: 9,000",
     "Take the average: 3,000",
     "Multiply 3,000 by the frequency"
    ],
    "answer": 0,
    "why_ml": "Monday കണ്ട many people Tuesday-യും കണ്ടിട്ടുണ്ടാവാം. Daily reach add ചെയ്യരുത്; date range together select ചെയ്യുക."
   },
   {
    "q": "A campaign got 500 link clicks. Which sentence is correct?",
    "choices": [
     "Exactly 500 people clicked",
     "500 orders were made",
     "500 people saw the ad",
     "At most 500 different people clicked, because one person can click more than once"
    ],
    "answer": 3,
    "why_ml": "1 person-ന് multiple times click ചെയ്യാം. Clicks orders അല്ല, reach-ഉം അല്ല."
   }
  ],
  "written": {
   "q": "Training example. A toy campaign ran on Meta for the last 7 days: 36,000 impressions, 12,000 reach and 540 link clicks. In the same 7 days, Google Ads showed reach 9,000. Write a short note to your manager (English or Malayalam, 4 to 8 sentences): what happened, in plain words, and what you will check next.",
   "marks": 5,
   "cover": [
    "How many times each person saw the Meta ad, on average, worked out from the numbers",
    "How many people saw the Meta ad, and how many times it was shown",
    "Whether the Meta and Google reach can be added together",
    "What the 540 link clicks tell you (how many people clicked, or the CTR)",
    "The period, what these numbers cannot show yet, and what you will check next"
   ],
   "criteria": [
    "Gives the Meta average frequency correctly: 36,000 ÷ 12,000 = 3 times per person on average.",
    "Uses reach as people and impressions as times shown (about 12,000 people saw the Meta ad).",
    "Keeps the Meta and Google reach as two separate numbers and does not add them into 21,000 different people. Saying why (the same person may have seen both) is good, but not needed for this mark.",
    "Reads the clicks correctly: at most 540 different people clicked, or CTR = 540 ÷ 36,000 = 1.5%, with no wrong claim such as 540 buyers.",
    "Says these numbers do not show sales, names the 7-day period, and says the next check (website visits and orders)."
   ]
  },
  "trainer_answer": "Model answer: \"In the last 7 days our toy ad on Meta was shown 36,000 times to about 12,000 people, so each person saw it about 3 times on average. It got 540 link clicks, which is a CTR of 1.5% (540 ÷ 36,000 = 0.015, and 0.015 × 100 = 1.5%); at most 540 different people clicked, since one person can click twice. Google Ads reached 9,000 people in the same week, but we cannot add this to Meta's 12,000, because some mothers saw both. So the real number of different people is between 12,000 and 21,000. These figures only show that the ad was seen and clicked, not that it sold anything. Next I will check website visits and orders for these 7 days.\" One mark per criterion; half marks are not given. Answers in Malayalam are marked the same way."
 },
 "pm-02-clicks-conversion": {
  "mcq": [
   {
    "q": "In a Meta report, which metric counts the people who clicked the ad's link (one person counted once)?",
    "choices": [
     "Clicks (all)",
     "Unique link clicks",
     "Impressions",
     "Outbound clicks"
    ],
    "answer": 1,
    "why_ml": "Unique link clicks = link click ചെയ്ത unique people. Clicks (all)-ൽ likes, comments, photo expand എല്ലാം count ആകും."
   },
   {
    "q": "Training example: 500 link clicks but only 450 landing page views. What should you do first?",
    "choices": [
     "Decide the website is broken",
     "Check several possible causes: page speed, pixel, redirects, consent, accidental clicks",
     "Stop the campaign at once",
     "Ignore it: the numbers are always the same"
    ],
    "answer": 1,
    "why_ml": "Single reason guess ചെയ്യരുത്. Each possible reason check ചെയ്യുക, previous weeks-മായി compare ചെയ്യുക."
   },
   {
    "q": "Noor visits the website on Monday and comes back on Wednesday on the same phone. What does GA4 usually count?",
    "choices": [
     "1 user, 2 sessions",
     "2 users, 1 session",
     "2 users, 2 sessions",
     "1 user, 1 session"
    ],
    "answer": 0,
    "why_ml": "User = person (device). Session = 1 visit. 2 days visit ചെയ്താൽ 2 sessions, 1 user."
   },
   {
    "q": "Training example: 10 purchases, 500 link clicks and 400 sessions. Which statement is correct?",
    "choices": [
     "The conversion rate is 10%",
     "The click-based purchase rate is 2.5%",
     "2% of link clicks and 2.5% of sessions purchased",
     "The two rates must be equal"
    ],
    "answer": 2,
    "why_ml": "10 ÷ 500 = 2% of link clicks. 10 ÷ 400 = 2.5% of sessions. Denominator different, rate different."
   },
   {
    "q": "The conversion rate went from 2% to 3%. Which is correct?",
    "choices": [
     "It rose by 1%, and that is the only answer",
     "It rose by 50 percentage points",
     "It rose by 1 percentage point, which is a 50% relative increase",
     "It rose by 3 percentage points"
    ],
    "answer": 2,
    "why_ml": "3% − 2% = 1 percentage point. 1 ÷ 2 = 0.5, so 50% relative increase."
   }
  ],
  "written": {
   "q": "Training example. Last week a Halamama toy campaign had 800 link clicks and 680 landing page views. GA4 shows 640 sessions from the campaign, and there were 16 purchases. This week the session conversion rate rose to 3.75%. Write a short note to your manager (English or Malayalam, 4 to 8 sentences).",
   "marks": 5,
   "cover": [
    "What happened between the 800 link clicks and the 680 landing page views, and at least two possible causes to check",
    "The purchase rate out of the link clicks",
    "Last week’s session conversion rate",
    "How much the session conversion rate changed this week, in percentage points and in percent",
    "For every rate, what it is out of (link clicks, landing page views or sessions), keeping the three apart"
   ],
   "criteria": [
    "Says that 120 link clicks did not become landing page views (800 − 680) and lists at least two causes to check, without claiming one certain cause.",
    "Gives the click-based purchase rate correctly: 16 ÷ 800 = 2% of link clicks.",
    "Gives last week's session conversion rate correctly: 16 ÷ 640 = 2.5% of sessions.",
    "Describes the change from 2.5% to 3.75% correctly as +1.25 percentage points and a 50% relative increase.",
    "States the denominator with every rate and does not treat clicks, landing page views and sessions as the same thing."
   ]
  },
  "trainer_answer": "Model answer: \"Last week we had 800 link clicks, but only 680 landing page views, so 120 clicks did not show a loaded page. I will check page speed on mobile, whether the pixel fires on the page, redirects, and accidental clicks, and compare this gap with earlier weeks. GA4 shows 640 sessions and 16 purchases: that is 2% of link clicks (16 ÷ 800) or 2.5% of sessions (16 ÷ 640). This week the session conversion rate is 3.75%, which is 1.25 percentage points higher, a 50% relative increase.\" One mark per criterion; half marks are not given. Answers in Malayalam are marked the same way."
 },
 "pm-03-aov-economics": {
  "mcq": [
   {
    "q": "Training example: 100 orders and QAR 20,000 product revenue (after discounts, no tax, no delivery fee). What is the AOV on this basis?",
    "choices": [
     "QAR 2,000",
     "QAR 200",
     "QAR 20",
     "QAR 100"
    ],
    "answer": 1,
    "why_ml": "AOV = revenue ÷ orders = 20,000 ÷ 100 = QAR 200."
   },
   {
    "q": "This week's AOV includes the delivery fee, but last week's did not. What is the problem?",
    "choices": [
     "No problem: AOV is AOV",
     "The weeks use different revenue bases, so the change may not be a real business change",
     "Delivery fees should always be added",
     "AOV can only be compared month to month"
    ],
    "answer": 1,
    "why_ml": "Every week same revenue basis വേണം: discounts, delivery fee, tax, returns same രീതിയിൽ."
   },
   {
    "q": "Ads Manager shows an AOV of QAR 220, but the store's adjusted net revenue per order is QAR 190 for the same week. Which is the best explanation?",
    "choices": [
     "One of them must be a mistake",
     "Meta is always wrong",
     "They use different definitions: the platform value may include delivery fees and ignores returns and cancellations",
     "The store forgot some orders"
    ],
    "answer": 2,
    "why_ml": "Platform-native AOV-യും adjusted net revenue per order-ഉം definition different ആണ്. 2 numbers-ഉം label ചെയ്ത് പറയുക."
   },
   {
    "q": "Original order: revenue QAR 200, variable costs QAR 130. Bundle order: revenue QAR 240, variable costs QAR 180. Which order earns more before advertising?",
    "choices": [
     "The bundle order, because its AOV is higher",
     "Both earn the same",
     "We can't tell without the ROAS",
     "The original order: QAR 70 against QAR 60"
    ],
    "answer": 3,
    "why_ml": "Contribution = revenue − variable costs. 200 − 130 = QAR 70. 240 − 180 = QAR 60."
   },
   {
    "q": "A customer has a kit for ages 8 and above in the cart, QAR 25 short of free delivery. Which suggestion fits best?",
    "choices": [
     "A newborn rattle, because it is cheap",
     "A relevant craft add-on for the same age, checked against the maker's age guidance",
     "Any product over QAR 25",
     "Nothing: thresholds never work"
    ],
    "answer": 1,
    "why_ml": "Relevant complementary product, manufacturer age guidance check ചെയ്ത്. Contribution-ഉം check ചെയ്യുക."
   }
  ],
  "written": {
   "q": "Training example. Halamama tests a craft bundle. Without the bundle: 300 orders, product revenue QAR 54,000, variable costs QAR 36,000. With the bundle: 300 orders, product revenue QAR 66,000, variable costs QAR 51,000. Product revenue is after discounts, with no tax and no delivery fee. Write a short note to your manager (English or Malayalam, 4 to 8 sentences): should the bundle stay?",
   "marks": 5,
   "cover": [
    "The AOV without the bundle and with it",
    "The contribution before advertising without the bundle and with it, in total and per order",
    "Whether the bundle should stay as it is, and why",
    "One likely reason for the result, as something to check",
    "Which revenue you used for your sums, and a next step"
   ],
   "criteria": [
    "Calculates both AOVs correctly on the stated basis: QAR 180 without and QAR 220 with the bundle.",
    "Calculates contribution before advertising correctly: QAR 18,000 (QAR 60 per order) without and QAR 15,000 (QAR 50 per order) with the bundle.",
    "Concludes that the bundle earns less even though AOV is higher, and does not recommend keeping it as it is.",
    "Gives at least one likely reason (bundle discount, low-margin add-on, delivery or packing cost, returns) as something to check, not a certain fact.",
    "States the revenue basis and proposes a next step (for example a smaller discount or a different complementary product)."
   ]
  },
  "trainer_answer": "Model answer: \"On product revenue after discounts (no tax, no delivery fee), AOV rose from QAR 180 (54,000 ÷ 300) to QAR 220 (66,000 ÷ 300) with the bundle. But contribution before advertising fell from QAR 18,000 to QAR 15,000, that is from QAR 60 to QAR 50 per order. So the bigger basket earns less. I would check whether the bundle discount or the extra delivery and packing cost causes this. I don't recommend keeping the bundle as it is; next we can test a smaller discount or a different add-on.\" One mark per criterion; half marks are not given. Answers in Malayalam are marked the same way."
 },
 "pm-04-business-terms": {
  "mcq": [
   {
    "q": "Training example: spend QAR 8,000, 400,000 impressions, 4,000 link clicks. Which set is correct?",
    "choices": [
     "CTR 10%, CPC QAR 20, CPM QAR 2",
     "CTR 1%, CPC QAR 2, CPM QAR 20",
     "CTR 1%, CPC QAR 20, CPM QAR 2",
     "CTR 0.1%, CPC QAR 2, CPM QAR 200"
    ],
    "answer": 1,
    "why_ml": "CTR = 4,000 ÷ 400,000 = 1%. CPC = 8,000 ÷ 4,000 = QAR 2. CPM = 8,000 ÷ 400,000 × 1,000 = QAR 20."
   },
   {
    "q": "Spend QAR 8,000 brought 120 orders, of which 80 were from new customers. What is the new-customer CAC on ad spend alone?",
    "choices": [
     "QAR 66.67",
     "QAR 200",
     "QAR 100",
     "QAR 40"
    ],
    "answer": 2,
    "why_ml": "CAC = spend ÷ new customers = 8,000 ÷ 80 = QAR 100. Cost per order (QAR 66.67) CAC അല്ല."
   },
   {
    "q": "A campaign has a ROAS of 3.3. What can you say for sure?",
    "choices": [
     "The campaign is profitable",
     "Each riyal of ad spend was credited with QAR 3.3 of revenue; profit still needs costs taken off",
     "Profit is 3.3 times the spend",
     "All these sales were caused by the ads"
    ],
    "answer": 1,
    "why_ml": "ROAS revenue ആണ്, profit അല്ല. Attributed sales എല്ലാം incremental ആകണമെന്നില്ല."
   },
   {
    "q": "12-month LTV is QAR 300 on revenue and QAR 90 on contribution. CAC is QAR 100. What does this mean?",
    "choices": [
     "Each new customer brings QAR 200 profit",
     "Within 12 months, a new customer's contribution (90) does not cover the CAC (100)",
     "LTV is always bigger than CAC, so all is fine",
     "The time horizon does not matter"
    ],
    "answer": 1,
    "why_ml": "LTV-യുടെ basis-ഉം time horizon-ഉം പറയണം. Contribution LTV 90 < CAC 100, so 12 months-ൽ loss."
   },
   {
    "q": "A ride-on toy has 60 units in stock and sells 4 a day. New stock arrives in 21 days. What should the marketer do?",
    "choices": [
     "Double its ad budget now",
     "Ignore stock: it is not marketing's job",
     "Avoid pushing its ads: stock cover is 15 days, shorter than the 21-day replenishment",
     "Stop all ads for every product"
    ],
    "answer": 2,
    "why_ml": "Stock cover = 60 ÷ 4 = 15 days. New stock 21 days-ന് after. Out of stock product-ന് ad spend waste ആകും."
   }
  ],
  "written": {
   "q": "Training example. One week: ad spend QAR 6,000, 75 orders from ads, 50 of them new customers. Net sales credited to ads QAR 18,000. COGS QAR 10,800. Delivery, payment and packing QAR 900. Write a short note to a non-technical manager (English or Malayalam, 4 to 8 sentences) explaining these numbers.",
   "marks": 5,
   "cover": [
    "The cost per order and the CAC for new customers, and how the two differ",
    "The ROAS",
    "The contribution before advertising and after advertising",
    "What ROAS and contribution do not tell you about profit",
    "Whether all the sales credited to ads really came from the ads, in plain words a manager can follow"
   ],
   "criteria": [
    "Gives cost per order (QAR 80) and new-customer CAC (QAR 120) correctly and says they are not the same thing.",
    "Gives ROAS correctly: 18,000 ÷ 6,000 = 3.",
    "Gives contribution before advertising (QAR 6,300) and after advertising (QAR 300) correctly.",
    "Says ROAS is not profit and contribution after advertising is not final profit (fixed overheads are not included).",
    "Says the attributed sales may not all be incremental, and writes in plain words a manager can follow."
   ]
  },
  "trainer_answer": "Model answer: \"This week we spent QAR 6,000 on ads and got 75 orders, so each order cost QAR 80. Only 50 were new customers, so each new customer cost QAR 120; that is not the same as cost per order. Ads were credited with QAR 18,000 of net sales, a ROAS of 3. After product cost (QAR 10,800) and delivery, payment and packing (QAR 900), contribution before advertising is QAR 6,300, and after the ad spend only QAR 300. That is before salaries, rent and other fixed costs, so it is not our final profit. Also, some of these sales might have happened without the ads.\" One mark per criterion; half marks are not given. Answers in Malayalam are marked the same way."
 },
 "pm-05-wasted-spend": {
  "mcq": [
   {
    "q": "Training example: this week Ads Manager shows 150 purchases, but the store's own records show only 100 orders in total. What should you do first?",
    "choices": [
     "Validate measurement: compare purchases with store orders and look for duplicate purchase events",
     "Raise the budget, because the ads are clearly working",
     "Cut the budget by half to be safe",
     "Change the targeting and the creative"
    ],
    "answer": 0,
    "why_ml": "Store-ലെ total orders-നേക്കാൾ കൂടുതൽ purchases ads-ൽ നിന്ന് മാത്രം വരില്ല. അതുകൊണ്ട് എവിടെയോ count തെറ്റിയിട്ടുണ്ട്, മിക്കവാറും purchase event 2 തവണ fire ആകുന്നതാണ് (ഉദാഹരണം: thank-you page refresh ചെയ്യുമ്പോൾ). തെറ്റായ numbers വെച്ച് എടുക്കുന്ന ഓരോ decision-ഉം തെറ്റും, അതുകൊണ്ട് measurement ആണ് step 1."
   },
   {
    "q": "Training example: in the Google Ads search terms report, “ride on car repair”, “free toys giveaway” and “toy shop jobs doha” used QAR 210 with 0 orders. What is the best action?",
    "choices": [
     "Raise the bids so these searches get more clicks",
     "Stop all search ads",
     "Lower the price of the ride-on car",
     "Add them as negative keywords so the ads stop showing for these searches"
    ],
    "answer": 3,
    "why_ml": "ഈ searches ചെയ്യുന്നവർ toy വാങ്ങാൻ നോക്കുന്നവരല്ല (repair, free items, jobs). Negative keywords add ചെയ്താൽ ഈ searches-ന് ads show ആകില്ല. “ride on car qatar” പോലുള്ള relevant search തുടർന്നും run ചെയ്യും."
   },
   {
    "q": "Training example: Campaign A has CPC QAR 2 and a conversion rate of 2%. Campaign B has CPC QAR 1 and a conversion rate of 0.5%. What is the cost per order of each?",
    "choices": [
     "A: QAR 200, B: QAR 100. B is better",
     "A: QAR 100, B: QAR 100. They are the same",
     "A: QAR 100, B: QAR 200. A is better",
     "A: QAR 4, B: QAR 2. B is better"
    ],
    "answer": 2,
    "why_ml": "Cost per order = CPC ÷ conversion rate (2% = 0.02, 0.5% = 0.005). A: 2 ÷ 0.02 = QAR 100. B: 1 ÷ 0.005 = QAR 200. B-യുടെ clicks cheap ആണ്, പക്ഷേ ഓരോ order-നും double cost ആകുന്നു."
   },
   {
    "q": "Training example: before, 5,000 clicks at a 2% conversion rate. After narrowing the targeting, 2,000 clicks at a 4% conversion rate. What happened to orders?",
    "choices": [
     "Orders fell from 100 to 80, even though the conversion rate doubled",
     "Orders doubled from 100 to 200",
     "Orders stayed at 100",
     "Orders rose from 80 to 100"
    ],
    "answer": 0,
    "why_ml": "Before: 5,000 × 2% = 100 orders. After: 2,000 × 4% = 80 orders. Conversion rate കൂടിയാൽ എപ്പോഴും orders കൂടണമെന്നില്ല. Rate മാത്രം നോക്കാതെ orders-ഉം contribution after advertising-ഉം നോക്കി decide ചെയ്യുക."
   },
   {
    "q": "Training example: a new ad creative went live on 1 December, and December sales were 30% higher than November. What can you correctly tell the manager?",
    "choices": [
     "The new creative caused the 30% increase",
     "The creative did not work, because December is always busy",
     "We should double the budget straight away",
     "Sales increased after the change, but that does not prove the creative caused it; a control group test is needed"
    ],
    "answer": 3,
    "why_ml": "December-ൽ gifting season, Qatar National Day (18 December), website offers എല്ലാം ഉണ്ട്; ഇതിൽ ഏതും sales കൂട്ടാം. Before-and-after comparison കൊണ്ട് ഇവയെ വേർതിരിക്കാൻ പറ്റില്ല. Same time-ൽ ഒരു control group (old creative vs new creative) ഉണ്ടെങ്കിൽ പറ്റും."
   }
  ],
  "written": {
   "q": "Training example. This week Ads Manager shows 90 purchases, but the store recorded 60 orders in total. The ride-on car you advertise has 40 units in stock, sells 5 a day, and new stock takes 20 days to arrive. In the search terms report, “ride on toy repair” and “used ride on car” used QAR 300 with 0 orders. Write your plan in order (4 to 8 sentences, English or Malayalam): what you check or do first, second and so on, and one controlled test you would run.",
   "marks": 5,
   "cover": [
    "First: what 90 purchases against 60 store orders tells you, and what you check before any budget change",
    "The ride-on car’s stock cover, and what it means for its ads",
    "What you do about the two search terms that used QAR 300 with 0 orders",
    "One controlled test, with a control group and at least 5 of these 7 fields: hypothesis, main change, success metric, guardrails, spending boundary, owner, review condition",
    "How you will decide after the test, and which number you judge it by"
   ],
   "criteria": [
    "Starts with measurement: 90 purchases cannot be more than 60 total orders, so checks for duplicate purchase events (or another tracking cause) before any budget decision.",
    "Works out stock cover: 40 ÷ 5 = 8 days, less than the 20 days new stock needs, so does not push more ad spend on the ride-on car (or lowers it) until stock is safe.",
    "Adds the irrelevant searches (repair, used) as negative keywords, because they used QAR 300 with 0 orders.",
    "Describes one controlled test with at least 5 of the 7 record fields (hypothesis, main change (one change only), success metric, guardrails, spending boundary, owner, review condition) and a control group.",
    "Says the decision after the test (continue, change, stop or increase allocation) will be judged by contribution after advertising, not by cheaper clicks or a before-and-after comparison."
   ]
  },
  "trainer_answer": "Model answer: \"First I check measurement: Ads Manager shows 90 purchases but the store has only 60 orders, so the purchase event is probably counted twice, for example on a thank-you page refresh. I ask the web team to fix it and use store orders until then. Second, stock: 40 units at 5 a day is 8 days of stock cover, but new stock takes 20 days, so I do not raise ads on the ride-on car; I may lower its budget so we do not sell out and keep paying for clicks. Third, I add 'repair' and 'used' as negative keywords, because those searches used QAR 300 with no orders. Then I run one controlled test: hypothesis, showing the QAR 100 free-delivery bar on product pages will raise the checkout → purchase rate; one change only; success metric, checkout → purchase rate; guardrails, contribution per order not lower and return rate not higher; max spend QAR 2,000; owner, me; review after 14 days or 400 checkouts, whichever is later, with a 50/50 A/B split. After the test I decide to continue, change, stop or increase allocation by contribution after advertising, not by cheaper clicks.\" One mark per criterion; half marks are not given. Answers in Malayalam are marked the same way."
 },
 "pm-06-toy-frameworks": {
  "mcq": [
   {
    "q": "In toy advertising, who should segmentation usually start from?",
    "choices": [
     "The child, because the child plays with the toy",
     "Only the toy brand",
     "The adult purchaser (parent, grandparent, relative or friend), with the buying occasion, budget, play category and verified product benefit",
     "Anyone who has ever visited the website"
    ],
    "answer": 2,
    "why_ml": "Toy കൊണ്ട് കളിക്കുന്നത് child ആണ്, പക്ഷേ മിക്കവാറും വാങ്ങുന്നത് ഒരു adult ആണ്. അതുകൊണ്ട് adult purchaser, buying occasion, budget, play category, verified product benefit എന്നിവ വെച്ച് segment ചെയ്യുക."
   },
   {
    "q": "Which ad message for the 4M Tea Set Painting Kit follows the rule on verified product information?",
    "choices": [
     "Makes your child smarter in two weeks",
     "Paint your own mini tea set · ages 8+ · QAR 75 (price on 24 Dec 2026)",
     "Perfect for ages 3 and up",
     "The best toy in Qatar"
    ],
    "answer": 1,
    "why_ml": "Maker-ന്റെ box-ലോ product page-ലോ ഉള്ളത് മാത്രം ad-ൽ പറയുക. Product page-ൽ “Recommended Age: 8 years and above” എന്നാണ്, അതുകൊണ്ട് “ages 3 and up” തെറ്റാണ്. “Smarter”, “best in Qatar” എന്നിവ prove ചെയ്യാൻ പറ്റില്ല."
   },
   {
    "q": "Training example: creative kits make QAR 45 contribution per order with 60 days of stock cover. A popular ride-on toy makes QAR 90, but has 6 days of stock cover and 30 days replenishment. Discounted toys make QAR 8. Cost per order from ads is about QAR 30 for all three. Which category should you investigate first?",
    "choices": [
     "The ride-on toy, because it has the highest contribution",
     "Discounted toys, because they have the most stock",
     "All three equally",
     "Creative kits: positive contribution after ads (QAR 15) and enough stock to deliver extra orders"
    ],
    "answer": 3,
    "why_ml": "After ads: creative kits 45 − 30 = QAR 15. Ride-on 90 − 30 = QAR 60, പക്ഷേ stock 6 days-ന് മാത്രം, replenishment-ന് 30 days വേണം. Discounted toys 8 − 30 = −QAR 22, ഓരോ ad order-ലും loss. Extra orders എടുത്താലും profit കിട്ടുന്നതും deliver ചെയ്യാൻ stock ഉള്ളതും creative kits-ന് മാത്രമാണ്."
   },
   {
    "q": "Training example: impressions are the same, frequency rose from 2 to 5, CTR fell from 1.5% to 0.8%, and every later step (landing-page views, cart, checkout, purchase) stayed about the same. Where is the problem, and what is a sensible fix?",
    "choices": [
     "At the clicks step: creative fatigue. Try a new creative or a wider audience",
     "At checkout: change the payment options",
     "On the product page: rewrite the description",
     "Nowhere: raise the budget"
    ],
    "answer": 0,
    "why_ml": "Funnel-ൽ മുകളിൽ നിന്ന് താഴേക്ക് പോയി ആദ്യം change ആയ step കണ്ടെത്തുക. ഇവിടെ അത് clicks ആണ്: ഒരേ ആളുകൾ ഒരേ ad വീണ്ടും വീണ്ടും കാണുന്നു (frequency 2 → 5), അതുകൊണ്ട് CTR കുറഞ്ഞു. Later steps change ആയിട്ടില്ല, അതുകൊണ്ട് product page-ഉം checkout-ഉം മാറ്റേണ്ട."
   },
   {
    "q": "Training example: bought separately, the two kits together normally bring QAR 40 contribution. You sell the pair as a bundle with a QAR 25 discount. What happens?",
    "choices": [
     "Contribution rises to QAR 65, because the basket is bigger",
     "Contribution falls to QAR 15: the basket is bigger, but each bundle earns less",
     "Nothing changes, because discounts do not affect contribution",
     "Contribution falls to QAR 0"
    ],
    "answer": 1,
    "why_ml": "Discount നേരെ contribution-ൽ നിന്നാണ് പോകുന്നത്: 40 − 25 = QAR 15. Contribution after advertising കൂടുമ്പോൾ മാത്രമാണ് bigger basket നല്ലത്."
   }
  ],
  "written": {
   "q": "Training example. Three categories, with cost per order from ads about QAR 25 for each. Learning toys: contribution per order QAR 35 before ads, stock cover 45 days, replenishment 10 days, returns low. Trampolines: contribution per order QAR 120, stock cover 5 days, replenishment 40 days, delivered and installed. Clearance plush toys: contribution per order QAR 6, stock cover 120 days. This week the learning-toys campaign had the same impressions, frequency went from 2 to 6, CTR fell from 1.4% to 0.7%, and all later steps did not change. Write a short plan for your manager (4 to 8 sentences, English or Malayalam): which category you investigate first and why, what you do with the other two, what the funnel shows, and one test with a spending boundary and a decision rule.",
   "marks": 5,
   "cover": [
    "The contribution after ads for each of the three categories",
    "Which category you investigate first, and why",
    "What you do with the other two categories, and why",
    "What the funnel shows: the first step that changed, the likely cause and the fix",
    "One test with a spending boundary and a decision rule agreed before it starts"
   ],
   "criteria": [
    "Works out contribution after ads correctly: learning toys 35 − 25 = QAR 10, trampolines 120 − 25 = QAR 95, clearance plush toys 6 − 25 = −QAR 19.",
    "Chooses learning toys first, because contribution after ads is positive and stock cover (45 days) is longer than replenishment (10 days).",
    "Does not push trampoline ads until stock is safe (5 days of stock against 40 days to restock), and pauses or reviews the plush-toy ads or discount because every ad order loses money.",
    "Reads the funnel: the first changed step is clicks (frequency up, CTR down), so the likely cause is creative fatigue and the fix is a new creative or a wider audience, not the product page or checkout.",
    "Proposes one test with a spending boundary and a decision rule agreed before the test (for example: new creative A/B, max QAR 1,000, 7 days; increase allocation if CTR is 1.2% or more and cost per order is QAR 25 or less)."
   ]
  },
  "trainer_answer": "Model answer: \"After ads, learning toys make about QAR 10 per order (35 − 25), trampolines QAR 95 (120 − 25), and clearance plush toys lose QAR 19 (6 − 25). I will investigate learning toys first: they make money after ads and have 45 days of stock against a 10-day restock. Trampolines earn the most per order, but we have only 5 days of stock and new stock takes 40 days, so I will not raise their ads until stock is safe. Plush toys lose money on every ad order, so I suggest pausing their ads and reviewing the discount. In the learning-toys funnel, the first step that changed is clicks: frequency went from 2 to 6 and CTR fell from 1.4% to 0.7%, while the later steps did not change, so this looks like creative fatigue. I will test a new creative against the old one (A/B), max spend QAR 1,000, for 7 days; if CTR is 1.2% or more and cost per order stays at QAR 25 or less, we increase allocation by 20%, otherwise we change or stop.\" One mark per criterion; half marks are not given. Answers in Malayalam are marked the same way."
 },
 "pm-07-competitors": {
  "mcq": [
   {
    "q": "Your manager says: “Competitor B's ad shows painting kits from QAR 59, so they are cheaper than us.” What should you check first?",
    "choices": [
     "Nothing: the ad price is enough",
     "Their number of followers",
     "Whether their ad has been running for a long time",
     "The exact same product, variant and pack, its real price, and the date you saw it"
    ],
    "answer": 3,
    "why_ml": "“From QAR 59” സാധാരണ ഏറ്റവും cheap ആയ item-ന്റെ price ആണ്. Fair comparison-ന് exact same product, variant, pack വേണം, കൂടെ source-ഉം observation date-ഉം (എവിടെ, എന്ന് കണ്ടു)."
   },
   {
    "q": "Training example: Shop A sells a kit for QAR 80, with free delivery from QAR 100. Shop B sells the same kit for QAR 72, with QAR 25 delivery below QAR 200. The customer buys 2 kits. Which basket is cheaper?",
    "choices": [
     "Shop A: QAR 160 against QAR 169 at Shop B",
     "Shop B: QAR 144 against QAR 160 at Shop A",
     "They cost the same",
     "Shop B, because its headline price is lower"
    ],
    "answer": 0,
    "why_ml": "Shop A: 2 × 80 = QAR 160, free delivery. Shop B: 2 × 72 = 144 + 25 delivery = QAR 169. Headline price അല്ല, total basket cost ആണ് compare ചെയ്യേണ്ടത്."
   },
   {
    "q": "A banner says “Up to 70% off”. What does it mean?",
    "choices": [
     "Every product is 70% off",
     "Every product is at least 70% off",
     "70% is the maximum discount, on some products; read the conditions",
     "Prices will go up by 70% after the sale"
    ],
    "answer": 2,
    "why_ml": "“Up to” എന്നാൽ maximum discount ആണ്, അത് ചില items-ന് മാത്രം. Promotions compare ചെയ്യുന്നതിന് മുമ്പ് conditions-ഉം end date-ഉം note ചെയ്യുക."
   },
   {
    "q": "You see a competitor's ad every day, and a public ad library shows it started three months ago. What can you conclude?",
    "choices": [
     "The ad is profitable, so we should copy their discount",
     "Only that the ad is running and what it says; its spend, conversion rate, ROAS and profit are not visible",
     "Their ROAS is higher than ours",
     "They spend more on ads than we do"
    ],
    "answer": 1,
    "why_ml": "ഒരു ad-ൽ നിന്ന് message, offer, creative, landing page എന്നിവ കാണാം; ad library-ൽ അത് എന്ന് start ചെയ്തു എന്നും കാണാം. Spend, CTR, conversion rate, ROAS, profit ഒന്നും കാണില്ല. മാസങ്ങളായി run ചെയ്യുന്നു എന്നത് profit-ന്റെ proof അല്ല."
   },
   {
    "q": "Training example: a marketplace has a GMV of QAR 800,000 in a month. Its commissions and seller fees total QAR 96,000. What are the take rate and the platform's own revenue?",
    "choices": [
     "Take rate 96%; platform revenue QAR 800,000",
     "Take rate 8%; platform revenue QAR 64,000",
     "Take rate 12%; platform revenue QAR 800,000",
     "Take rate 12%; platform revenue QAR 96,000"
    ],
    "answer": 3,
    "why_ml": "Take rate = platform revenue ÷ GMV = 96,000 ÷ 800,000 = 0.12 = 12%. GMV എന്നാൽ platform വഴി വിറ്റ എല്ലാ goods-ന്റെയും value ആണ്; platform-ന്റെ സ്വന്തം revenue QAR 96,000 മാത്രം."
   }
  ],
  "written": {
   "q": "Training example. Your manager forwards an ad from Shop C: “Creative kits from QAR 49!”. You check on 24 December. The same 4M Tea Set Painting Kit costs QAR 75 at Halamama (free delivery from QAR 100, delivery today, returns within 14 days) and QAR 70 at Shop C (delivery QAR 15 below QAR 120, delivery in 3 days, returns within 7 days). The customer buys the tea set and a mini plate painting kit: QAR 35 at Halamama, QAR 32 at Shop C. Write a short note to your manager (4 to 8 sentences, English or Malayalam).",
   "marks": 5,
   "cover": [
    "Whether the “from QAR 49” ad is a fair comparison, and what you compare instead",
    "The total cost of the same basket at Halamama and at Shop C, with delivery",
    "At least two other points from the competitor checklist, besides price",
    "What the competitor’s ad cannot tell you, and whether to copy their discount",
    "Where and when you checked, and your recommendation or next step"
   ],
   "criteria": [
    "Compares the exact same product and basket, not the “from QAR 49” headline, which is a different, cheaper kit.",
    "Works out the basket totals correctly: Halamama 75 + 35 = QAR 110 with free delivery; Shop C 70 + 32 + 15 = QAR 117.",
    "Mentions at least two other checklist rows, such as delivery promise (today against 3 days), returns (14 against 7 days), product information or stock.",
    "Says the ad does not show the competitor's spend, conversion rate, ROAS or profit, so their discount should not be copied because of the ad alone.",
    "Gives the source and observation date, and a clear recommendation or next step (for example, repeat the check every week)."
   ]
  },
  "trainer_answer": "Model answer: \"On 24 December I compared the 4M Tea Set Painting Kit. Shop C's ad says 'from QAR 49', but that is a cheaper kit; the same tea set is QAR 70 there and QAR 75 with us. For the same basket, the tea set plus the mini plate painting kit, Shop C costs 70 + 32 + 15 delivery = QAR 117, and we cost 75 + 35 = QAR 110 with free delivery. We also deliver today against their 3 days, and our returns window is 14 days against their 7. Their ad does not show their spend, conversion rate or profit, so I do not recommend copying their discount. Sources: halamama.com and Shop C's website, both checked on 24 December; I will repeat the check every Monday.\" One mark per criterion; half marks are not given. Answers in Malayalam are marked the same way."
 },
 "pm-08-weekly-report": {
  "mcq": [
   {
    "q": "Training example: this week you spent QAR 8,000 and got 120 attributed orders with QAR 26,400 attributed product revenue. What are the cost per order and the ROAS?",
    "choices": [
     "Cost per order QAR 220; ROAS 0.3",
     "Cost per order QAR 66.67; ROAS 3.3",
     "Cost per order QAR 66.67; ROAS 2.0",
     "Cost per order QAR 100; ROAS 3.3"
    ],
    "answer": 1,
    "why_ml": "Cost per order = spend ÷ orders = 8,000 ÷ 120 = QAR 66.67. ROAS = attributed product revenue ÷ spend = 26,400 ÷ 8,000 = 3.3."
   },
   {
    "q": "The click-based purchase rate rose from 2% to 3%. How should the report describe the change?",
    "choices": [
     "Up 1%",
     "Up 3 percentage points",
     "Up 1 percentage point, which is 50% relative",
     "Up 50 percentage points"
    ],
    "answer": 2,
    "why_ml": "3% − 2% = 1 percentage point. Relative change = 1 ÷ 2 = 0.5 = 50%. ആരും confuse ആകാതിരിക്കാൻ report-ൽ 2-ഉം എഴുതുക."
   },
   {
    "q": "Training example: contribution after advertising is QAR 1,240 this week. What does this number mean?",
    "choices": [
     "It is before fixed overheads such as salaries and rent, so it is not final profit",
     "It is the final net profit of the week",
     "It is revenue after tax",
     "It is the fee the ad platform keeps"
    ],
    "answer": 0,
    "why_ml": "Contribution after advertising = contribution before advertising − spend. Salaries, rent പോലുള്ള fixed overheads ഇതിൽ കുറച്ചിട്ടില്ല, അതുകൊണ്ട് ഇത് final profit അല്ല. ഈ limit report-ൽ പറയുക."
   },
   {
    "q": "Which of these belongs in the report's “Remaining uncertainty” section?",
    "choices": [
     "The reporting period",
     "The currency",
     "The formula for cost per order",
     "Qatar National Day fell in this week, so part of the lift may be seasonal"
    ],
    "answer": 3,
    "why_ml": "Result യഥാർത്ഥത്തിൽ ഉള്ളതിനേക്കാൾ നല്ലതോ മോശമോ ആയി തോന്നിക്കാൻ കാരണമാകുന്നതാണ് uncertainty: holiday അല്ലെങ്കിൽ season, extra sales ആണെന്ന് prove ചെയ്യാത്ത attributed orders, 1 week-ന്റെ data മാത്രം, assumptions, ഇനിയും final ആകാത്ത returns."
   },
   {
    "q": "What is the best way to end a one-minute presentation to management?",
    "choices": [
     "“What do you think?”",
     "“Decision needed: approve a 20% budget increase for 2 weeks, maximum QAR 9,600 per week.”",
     "“Let's discuss it next month.”",
     "Show every chart from the ad platform"
    ],
    "answer": 1,
    "why_ml": "ഒരു clear decision request-ൽ അവസാനിപ്പിക്കുക: എന്ത് approve ചെയ്യണം, എത്ര, എത്ര കാലത്തേക്ക്. “What do you think?” എന്ന് ചോദിച്ചാൽ management-ന് എടുക്കാൻ ഒരു decision ഇല്ല."
   }
  ],
  "written": {
   "q": "Training example. This week: spend QAR 6,000, attributed orders 80, attributed product revenue QAR 19,200. Contribution before advertising = 35% of product revenue. Creative kits: contribution before ads QAR 45 per order, stock cover 50 days, replenishment 14 days. Ride-on toys: contribution before ads QAR 90 per order, stock cover 5 days, replenishment 30 days. Write the results, next action and decision part of this week's report (6 to 10 sentences, English or Malayalam).",
   "marks": 5,
   "cover": [
    "The cost per order and the ROAS",
    "The contribution before and after advertising, what it leaves out, and which number is an assumption",
    "Which category comes first, which you hold back, and why",
    "One measurable next action, with a spending boundary and a stop rule",
    "An owner, a review date, at least one uncertainty, and a clear decision you ask for"
   ],
   "criteria": [
    "Works out cost per order = 6,000 ÷ 80 = QAR 75 and ROAS = 19,200 ÷ 6,000 = 3.2.",
    "Works out contribution before advertising = 35% × 19,200 = QAR 6,720 and after advertising = 6,720 − 6,000 = QAR 720, and says it is before fixed overheads (not final profit) and that 35% is an assumption.",
    "Puts creative kits first because they have stock (50 days of cover, 14 days to replenish), and holds ride-on toys despite the higher contribution per order, because 5 days of stock is less than the 30 days needed to replenish.",
    "Gives one measurable next action with a spending boundary and a stop rule (for example: +15% on creative kits only, maximum QAR 6,900 per week for 2 weeks, stop if cost per order goes above QAR 80 or contribution after advertising goes below zero).",
    "Names an owner, a review date and at least one uncertainty, and ends with a clear decision request."
   ]
  },
  "trainer_answer": "Model answer: \"This week we spent QAR 6,000 and got 80 attributed orders and QAR 19,200 product revenue, so cost per order is QAR 75 and ROAS is 3.2. Contribution before advertising is 35% × 19,200 = QAR 6,720, so contribution after advertising is QAR 720; this is before fixed overheads, so it is not final profit, and the 35% is an assumption. Ride-on toys earn more per order (QAR 90), but we have only 5 days of stock and replenishment takes 30 days, so ride-on ads stay paused. Creative kits (QAR 45 per order, 50 days of stock, 14 days to replenish) can take more budget. Next action: +15% weekly budget on creative kits only, maximum QAR 6,900 per week for 2 weeks; stop if cost per order goes above QAR 80 or contribution after advertising goes below zero. Owner: performance marketer; review on 11 January. Uncertainty: one week of data, attributed orders are not proven extra sales, and returns are final only after 14 days. Decision needed: please approve the +15% for 2 weeks.\" One mark per criterion; half marks are not given. Answers in Malayalam are marked the same way. Other sensible budget limits and review dates are fine if they are specific."
 },
 "pm-09-discovery": {
  "mcq": [
   {
    "q": "You need data from the ad account for your first weekly report. What is the right way to get it?",
    "choices": [
     "Ask your manager for their password, because it is faster",
     "Ask for admin access to every tool, so you never need to ask again",
     "Ask for your own named login with only the access you need, for example view access first",
     "Create a new ad account of your own"
    ],
    "answer": 2,
    "why_ml": "നിങ്ങളുടെ സ്വന്തം named login ഉപയോഗിക്കുക, least privilege: ആവശ്യമുള്ള access മാത്രം. Password ഒരിക്കലും share ചെയ്യരുത്. ആര്, ഏത് access, എന്ന് തന്നു എന്ന് note ചെയ്യുക."
   },
   {
    "q": "What should you do most in a discovery meeting?",
    "choices": [
     "Present your 30-day plan in detail",
     "Ask questions, listen, and write down their exact words",
     "Promise a better ROAS within one week",
     "Explain what the current team is doing wrong"
    ],
    "answer": 1,
    "why_ml": "Discovery-യുടെ ലക്ഷ്യം ആദ്യം problem മനസ്സിലാക്കുക എന്നതാണ്: സംസാരിക്കുന്നതിനേക്കാൾ കൂടുതൽ കേൾക്കുക, അവരുടെ words അതുപോലെ എഴുതുക, അവസാനം summarize ചെയ്യുക (“This is what I heard. Is that correct?”). Meeting-ൽ promise ചെയ്യുകയോ ആരെയും blame ചെയ്യുകയോ അരുത്."
   },
   {
    "q": "Training example: the business wants contribution after advertising every week, but finance has not given you a contribution percentage yet. What do you write in your gap map?",
    "choices": [
     "Need: the contribution % from finance. Until then, report cost per order and ROAS, and say that contribution is pending",
     "Use 35%, because the course used it",
     "Use ROAS as profit",
     "Leave contribution out of the report for good"
    ],
    "answer": 0,
    "why_ml": "ഒരിക്കലും assumption സ്വയം ഉണ്ടാക്കരുത്. Gap-ഉം അത് ആര് fill ചെയ്യും എന്നും gap map-ൽ എഴുതുക, അതുവരെ എന്ത് തരാൻ പറ്റും എന്ന് business-നോട് പറയുക. 35% ഒരു training example മാത്രമായിരുന്നു."
   },
   {
    "q": "The ad platform counts 90 purchases, but the store has 60 orders. How should you raise it with the web team?",
    "choices": [
     "“Your tracking is broken. Fix it.”",
     "Ignore it, because the ROAS looks good",
     "“The store shows 60 orders and the platform counts 90. Can we check the purchase event together this week?”",
     "Tell the manager that the web team made a mistake"
    ],
    "answer": 2,
    "why_ml": "Weak point ഒരു process problem ആണ്, ഒരു person-ന്റെ കുറ്റമല്ല. Facts കൊണ്ടുവരിക, ഒരു check suggest ചെയ്യുക, help ചോദിക്കുക, fix ആയാൽ credit share ചെയ്യുക."
   },
   {
    "q": "Which of these is a quick win (high impact, low effort)?",
    "choices": [
     "Rebuild the whole website",
     "Change the colours of the weekly report",
     "A new customer report that needs a developer for a month",
     "Review the search terms every week and add irrelevant ones as negative keywords"
    ],
    "answer": 3,
    "why_ml": "Weekly search terms review-ന് കുറച്ച് time മതി, wasted spend നിർത്തുകയും ചെയ്യും. Website rebuild ചെയ്യലും 1 month developer work-ഉം വലിയ projects ആണ്; report colours മാറ്റുന്നതിന് impact കുറവാണ്."
   }
  ],
  "written": {
   "q": "Training example. You have finished your first week at a toy shop. You found: (a) the ad platform counts 90 purchases, but the store has 60 orders; (b) the manager wants a weekly report with contribution after advertising, but finance has not given you a contribution percentage; (c) ride-on toy ads are running with only 4 days of stock cover, and replenishment takes 30 days; (d) nobody reviews the search terms. Write a follow-up note to your manager (6 to 10 sentences, English or Malayalam).",
   "marks": 5,
   "cover": [
    "What you heard, what you can give now, and what has to wait for data",
    "The data or access you need and from whom, with your own login and only the access you need",
    "The weak points in order of impact and effort, and for the top two: a solution, an owner and a date",
    "A team tone: facts, not blame, an offer to help, and a request to correct you if you misunderstood",
    "A clear next step"
   ],
   "criteria": [
    "Says what you heard, what you can give now (for example a weekly report with spend, orders, cost per order and ROAS) and what stays pending until the data arrives (contribution after advertising).",
    "Asks for specific data or access from the right people: the contribution % from finance, a weekly stock list from operations, a purchase event check with the web team; with your own login and only the access you need.",
    "Puts the weak points in order of impact and effort, for example pausing ride-on ads first (a quick win) and the purchase count mismatch (high impact), and gives the top two a solution, an owner and a date.",
    "Uses a team tone: facts, not blame; offers help; asks to be corrected if something was misunderstood.",
    "Ends with a clear next step, such as a short meeting to agree the priorities or a decision to confirm."
   ]
  },
  "trainer_answer": "Model answer: \"Thank you for your time this week. What I heard: the main goal is more profitable orders, and you want a weekly report with contribution after advertising. What I can give now: from Monday, a weekly report with spend, orders, cost per order and ROAS; contribution after advertising will follow when finance shares the contribution percentage. Two weak points first: ride-on ads are running with only 4 days of stock and 30 days to replenish, so I suggest we pause them today (owner: me); and the platform counts 90 purchases against 60 store orders, so I would like to check the purchase event with the web team by Thursday (owner: web developer, I will help). I will also start a weekly search terms review. Could you ask finance for the contribution percentage, and operations for a weekly stock list? Please correct anything I misunderstood. Can we meet for 15 minutes on Monday to agree the priorities?\" One mark per criterion; half marks are not given. Answers in Malayalam are marked the same way. Other sensible owners and dates are fine if they are specific."
 },
 "pm-10-request-to-report": {
  "mcq": [
   {
    "q": "Your manager writes: “Send me last week’s sales.” What do you do first?",
    "choices": [
     "Send the ad platform’s purchase value, because it is the biggest number",
     "Find the decision behind it, then write back the same day what you understood and when you will deliver",
     "Wait until you have every number, then reply",
     "Send all three numbers with no explanation"
    ],
    "answer": 1,
    "why_ml": "ഓരോ request-ന്റെ പിന്നിലും ഒരു decision ഉണ്ട്. ആദ്യം decision കണ്ടെത്തുക, പിന്നെ same day request note അയക്കുക: what you understood, the deadline, your questions."
   },
   {
    "q": "Training example: for the same week, gross sales are QAR 48,000, net sales QAR 41,500 and the ad platform’s purchase value QAR 62,000. Why can the ad platform’s number be the biggest?",
    "choices": [
     "The store forgot to count some orders",
     "Net sales include returns",
     "The platform counts the purchases it gives itself credit for (attribution), and some can be counted twice",
     "The ad platform adds tax to every order"
    ],
    "answer": 2,
    "why_ml": "Ad platform attribution വെച്ച് purchases-ന് credit എടുക്കുന്നു. ഒരേ order 2 platforms count ചെയ്യാം, purchase event duplicate ആകാം. Store orders ആണ് real orders. അതുകൊണ്ട് ഏത് number വേണം എന്ന് ചോദിക്കുക."
   },
   {
    "q": "You agreed to deliver a report on Wednesday. On Tuesday the store export still has not arrived. What is the best thing to do?",
    "choices": [
     "Say nothing and send it late",
     "Use last month’s export and don’t mention it",
     "Send the report on Wednesday with guessed store numbers",
     "Tell your manager on Tuesday: send what you can, marked “ad platform numbers only”, and give a new date for the full report"
    ],
    "answer": 3,
    "why_ml": "Deadline miss ആകും എന്ന് തോന്നിയാൽ deadline-ന് മുമ്പ് തന്നെ പറയുക. ചെയ്യാൻ പറ്റുന്നത് give ചെയ്യുക, “ad platform numbers only” എന്ന് mark ചെയ്യുക, full report-ന് ഒരു new date പറയുക. Numbers guess ചെയ്യരുത്."
   },
   {
    "q": "You have the Viewer role in GA4, but revenue shows 0 on every day. What is the most likely reason, and what do you do?",
    "choices": [
     "A data restriction (No Revenue Metrics) may be on: ask the GA4 admin, and use the store’s sales report meanwhile",
     "The shop sold nothing: report 0 sales",
     "Viewer can never see any numbers: ask for the Administrator role",
     "Change the date range until revenue appears"
    ],
    "answer": 0,
    "why_ml": "GA4-ൽ No Revenue Metrics എന്ന data restriction on ആണെങ്കിൽ revenue 0 ആയി കാണിക്കും. Sales 0 എന്ന് report ചെയ്യരുത്. Admin-നോട് ചോദിക്കുക, അതുവരെ store-ന്റെ sales report use ചെയ്യുക. Report-ന് Viewer role മതി, Administrator വേണ്ട."
   },
   {
    "q": "Which reply follows “answer first” (BLUF: bottom line up front)?",
    "choices": [
     "A 6-page export with every number, and the answer on the last page",
     "“Numbers attached.”",
     "“Keep next week’s ad budget the same: net sales went up 8% and cost per order fell from QAR 22 to QAR 20.” Then the table, what it shows, what it doesn’t, and the next step",
     "A chart with no title, so the manager can decide"
    ],
    "answer": 2,
    "why_ml": "BLUF: bottom line up front. ആദ്യം decision-ന്റെ answer, പിന്നെ numbers, അവ എന്ത് കാണിക്കുന്നു, എന്ത് കാണിക്കുന്നില്ല, next step. ഇങ്ങനെയുള്ള reply കണ്ടാൽ manager-ന് 10 seconds-ൽ decide ചെയ്യാം."
   }
  ],
  "written": {
   "q": "Training example. On Thursday at 17:00 your manager writes: “How did the toys offer do? I need it for the meeting with the owner.” You cannot open the store reports yet. Write your reply to the manager, sent the same day (5 to 8 sentences, English or Malayalam).",
   "marks": 5,
   "cover": [
    "The request in your own words, and the decision behind it (or a question about it)",
    "The period and the numbers you will use, and where they come from",
    "The format, and when you will send it so it is ready for the meeting",
    "Your blocker: what you need and from whom, and what you can give meanwhile",
    "At least one useful question, in a calm team tone, with no guessed numbers"
   ],
   "criteria": [
    "Restates the request and names the decision behind it, or asks for it (for example: whether to extend the offer or stop it).",
    "Agrees the period and the numbers, with where they come from: for example net sales and orders of the toys in the offer, during the offer against the weeks before, from the store’s orders report, and the ad spend from the ad platforms.",
    "Agrees a format and a deadline that fit the meeting (for example a one-page summary with the answer first, before the meeting), or offers a first answer.",
    "Raises the blocker with what is needed and from whom: read-only access (for example the Reports permission) or an export of the orders, and says what can be given meanwhile (for example ad platform numbers only, clearly marked).",
    "Asks at least one useful question (for example: which dates the offer ran, which products were in it, when the meeting is) and keeps a calm team tone, with no guessed numbers."
   ]
  },
  "trainer_answer": "Model answer: \"Thanks, I'm on it. Just to check I understood: you want to know how the toys offer did, to decide with the owner whether to extend it or stop it. I suggest net sales and orders of the toys in the offer, during the offer against the 2 weeks before, from the store's orders report, plus the ad spend on the offer from the ad platforms. I will send a one-page summary with the answer first by Sunday 10:00, before the meeting. One blocker: I can't open the store reports yet. Could someone export the orders for those dates, or give me the Reports permission? Until then I will use the ad platform numbers only, clearly marked. Two questions: which dates did the offer run, and when is the meeting?\" One mark per criterion; half marks are not given. Answers in Malayalam are marked the same way. Other sensible periods, formats and deadlines are fine if they are specific."
 }
};
