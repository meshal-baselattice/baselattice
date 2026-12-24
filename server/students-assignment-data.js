/* STUDENTS module: the assignments of a free course (24 Dec 2026, Paid marketing). Real work for the
   learner's job, done in the portal and marked by Rodo (students-assignments.js): explain an ad report,
   make the weekly report, a gap map with the access request, a request turned into a report, and three
   reports to suggest. Each opens when the test of its `after` video is passed.
   - brief, data, hand_in: what the learner reads. data is a training-example table (head, rows) with
     notes; every figure is invented and says so. The two assignments about the learner's real work
     (gap map, three reports) ask for no figures, customer details or passwords.
   - criteria (5, 2 marks each: 8 of 10 marks it done) and model: for Rodo and the team only; they
     never go to the learner's browser.
   The numbers follow the course's own definitions (videos 1 to 10): frequency = impressions ÷ reach,
   CTR = link clicks ÷ impressions, cost per order = spend ÷ orders, AOV = net revenue ÷ orders,
   ROAS = net revenue ÷ spend, contribution after advertising = contribution % × net revenue − spend. */
const TE = 'Every figure is a training example, not a real shop’s.';

export const ASSIGNMENTS = {
  marketing: [
    {
      id: 'pm-a1-explain-report', after: 'pm-04-business-terms', minutes: 30, min_words: 60,
      title: 'Explain an ad report to your manager', short: 'Explain a report',
      brief: 'Your manager forwards last week’s report for one campaign of a toy shop and asks: “What does this mean?” Write a short note back that explains it in business words, with the numbers worked out.',
      data: {
        caption: 'Last week, Sunday to Saturday · one campaign · training example',
        head: ['Number', 'Value', 'From'],
        rows: [['Impressions', '60,000', 'ad platform'], ['Reach', '24,000', 'ad platform'], ['Link clicks', '1,200', 'ad platform'],
          ['Sessions from the campaign', '1,000', 'GA4'], ['Orders from the campaign', '30', 'store, matched to the campaign'],
          ['Net revenue of those orders', 'QAR 4,500', 'store'], ['Purchase value', 'QAR 6,300', 'ad platform, attributed'], ['Ad spend', 'QAR 1,800', 'ad platform']],
        notes: [TE],
      },
      hand_in: [
        'A note to your manager in English, 6 to 10 sentences.',
        'Work out frequency, CTR, CPC, a conversion rate (say per session or per click), cost per order, AOV and ROAS, and show each calculation, for example 60,000 ÷ 24,000 = 2.5.',
        'Say what the numbers do not show, and end with a next step or a question.',
      ],
      criteria: [
        'Says the period and the level (last week, one campaign) and works out frequency (60,000 ÷ 24,000 = 2.5) and CTR (1,200 ÷ 60,000 = 2%) correctly.',
        'Works out CPC (1,800 ÷ 1,200 = QAR 1.50) and a conversion rate with its denominator (30 ÷ 1,000 sessions = 3%, or 30 ÷ 1,200 link clicks = 2.5%) correctly.',
        'Works out cost per order (1,800 ÷ 30 = QAR 60), AOV (4,500 ÷ 30 = QAR 150) and ROAS on the store’s revenue (4,500 ÷ 1,800 = 2.5) correctly.',
        'Says what the numbers do not show: the platform’s purchase value (QAR 6,300) is its own attributed figure and bigger than the store’s QAR 4,500; ROAS is not profit (contribution is needed); attributed sales are not proof of extra sales.',
        'Reads as a clear note to a manager: the main point first, the business terms used correctly, and a next step or a question at the end.',
      ],
      model: 'Model answer: "Last week, for this campaign: the ad was shown 60,000 times to 24,000 people, so each person saw it 2.5 times on average (60,000 ÷ 24,000). 1,200 people clicked the link, a CTR of 2% (1,200 ÷ 60,000), at a CPC of QAR 1.50 (1,800 ÷ 1,200). GA4 counted 1,000 sessions and the store matched 30 orders to the campaign: a conversion rate of 3% per session. Each order cost QAR 60 in ads (1,800 ÷ 30), the AOV was QAR 150 (4,500 ÷ 30), and ROAS on the store’s revenue was 2.5 (4,500 ÷ 1,800). The ad platform shows QAR 6,300, but that is its own attributed figure; the store’s net revenue is QAR 4,500, so I report the store’s number. These numbers do not show profit: for that I need our contribution percentage. Shall I ask finance for it, so next week’s report shows contribution after advertising?" Any clear wording is fine if the numbers are right.',
    },
    {
      id: 'pm-a2-weekly-report', after: 'pm-08-weekly-report', minutes: 45, min_words: 120,
      title: 'Make the one-page weekly report', short: 'Weekly report',
      brief: 'It is Sunday morning. Your manager wants last week’s paid marketing report before the 10:00 meeting. Use the numbers below to make the one-page weekly report from video 8.',
      data: {
        caption: 'Paid marketing · last week against the week before · training example',
        head: ['', 'The week before', 'Last week', 'Target'],
        rows: [['Ad spend', 'QAR 10,000', 'QAR 9,000', 'QAR 10,000 or less'], ['Link clicks', '4,000', '4,500', ''],
          ['Orders from ads (store, matched)', '100', '126', '110'], ['Net revenue of those orders', 'QAR 26,000', 'QAR 32,760', ''],
          ['Cost per order', '', '', 'QAR 80 or less']],
        notes: ['Contribution before advertising: 35% of net revenue (finance’s assumption).', 'Ride-on toys: 5 days of stock cover; a new delivery takes 30 days. Ride-on ads had QAR 2,000 of last week’s spend.',
          'Customers can return orders within 14 days, so last week’s returns are not final yet.', TE],
      },
      hand_in: [
        'The one-page report in English. Start with the answer: one line your manager can act on.',
        'Then, in this order: the period, currency and definitions; the results against the week before and the targets; cost per order, AOV, ROAS and the purchase rate, worked out; contribution before and after advertising; operations; evidence and what is still uncertain; the next action with its owner, spending boundary and review date; the decision you need.',
      ],
      criteria: [
        'States the period, the currency (QAR) and the definitions: orders and net revenue from the store, matched to the ads, and the 35% contribution assumption.',
        'Works out correctly, for both weeks, cost per order (QAR 100 → QAR 71.43), AOV (QAR 260 both weeks), ROAS (2.6 → 3.64) and the purchase rate (2.5% → 2.8%), and compares them with the targets (126 orders against 110: met; QAR 71.43 against QAR 80 or less: met).',
        'Works out contribution after advertising with the 35% assumption (QAR 9,100 − 10,000 = −QAR 900 the week before; QAR 11,466 − 9,000 = QAR 2,466 last week) and says its limits: an assumption, and before fixed costs such as salaries and rent.',
        'Flags operations and uncertainty: ride-on toys have 5 days of stock against 30 days to replenish; matched orders are not proof of extra sales; returns are not final for 14 days; one week only.',
        'Gives the answer first and ends with a next action (for example pause the ride-on ads and move their QAR 2,000 to categories with enough stock) with an owner, a spending boundary and a review date, and the decision needed from the manager.',
      ],
      model: 'Model answer: "Answer: paid marketing made a positive contribution last week; I suggest we keep the budget and move the QAR 2,000 on ride-on toys to categories with enough stock. Period: Sunday to Saturday last week, against the week before; in QAR; orders and net revenue from the store, matched to the ads; contribution before advertising = 35% of net revenue (finance’s assumption). Results: spend QAR 9,000 (target QAR 10,000 or less: met); orders 126 against 100 (target 110: met); purchase rate 2.8% (126 ÷ 4,500) against 2.5%; cost per order QAR 71.43 (9,000 ÷ 126) against QAR 100 (target QAR 80 or less: met); AOV QAR 260 both weeks; ROAS 3.64 (32,760 ÷ 9,000) against 2.6. Contribution: QAR 11,466 before advertising, so QAR 2,466 after advertising, against −QAR 900 the week before; this uses an assumption and is before fixed costs. Operations: ride-on toys have 5 days of stock and need 30 days to replenish. Uncertainty: matched orders are not proof of extra sales, returns are not final for 14 days, and this is one week only. Next action: pause the ride-on ads today and move their QAR 2,000 to categories with enough stock (owner: me; boundary: total spend QAR 9,000 or less; review: next Sunday). Decision needed: do you approve moving the ride-on budget this week?"',
    },
    {
      id: 'pm-a3-gap-map', after: 'pm-09-discovery', minutes: 40, min_words: 100,
      title: 'Your access request and gap map', short: 'Gap map',
      brief: 'This one is about your real work. Use video 9 to prepare for a talk with your manager. Do not write real sales figures, customer details or passwords: describe the work, not the numbers.',
      data: null,
      hand_in: [
        'Your access request: a short message to your manager that names each tool you need (for example the store admin, GA4 and the ad platforms), the level (read-only first), your own login, and the report it is for. Add what you will ask for if access is not possible.',
        'Your gap map: at least 4 rows, each with what the business needs, what you have now, and what you must learn or set up, with who can help and by when.',
        'Three questions for your discovery chat with your manager.',
      ],
      criteria: [
        'The access request names each tool and the level needed (read-only or Viewer first), asks for the learner’s own login, and says which report it is for.',
        'It gives a way forward if access is not possible (an export or a short screen-share) and never asks for anyone’s password.',
        'The gap map has at least 4 rows, each with all three parts (the business needs · I have · I must learn or set up), and they are specific, not general (“learn the GA4 reports” is fine; “learn marketing” is not).',
        'Each gap has a next step with who can help and a date.',
        'Three discovery questions that find the decisions behind the reports: for example the goals, the decision each report supports, the numbers the business trusts, and its limits.',
      ],
      model: 'Model answer (one possible version): "Access: Hi, to prepare the weekly paid marketing report, I need read-only access with my own login: a staff account in the store admin that sees reports and orders only, the Viewer role in GA4, and view access to the ad accounts. If that is not possible, a weekly export of orders and sales would work too. Gap map: (1) the business needs a weekly report it trusts · I have the ad platform numbers · I must set up a weekly check against the store’s orders, with the e-commerce team, by Thursday; (2) the business needs contribution after advertising · I have spend and revenue · I need the contribution % from finance, this week; (3) the business needs to know which categories to push · I have orders by category · I need a weekly stock list from operations, by Sunday; (4) the business needs clean search spend · I have view access to Google Ads · I must learn the search terms report on Skillshop, by next week. Questions: What does success look like for paid marketing in 3 months? Which report do you read every week, and what do you decide with it? Which numbers do you trust most: the store’s or the ad platform’s?" The learner’s own tools, people and dates will differ: mark the structure and how specific it is.',
    },
    {
      id: 'pm-a4-request-to-report', after: 'pm-10-request-to-report', minutes: 45, min_words: 100,
      title: 'From request to report', short: 'Request to report',
      brief: 'Monday 10:00. Your manager writes: “Which ads are not working? I want to cut something this week.” You can see the ad platforms, and the store matched its orders to each campaign for the last 14 days.',
      data: {
        caption: 'Last 14 days · by campaign · training example',
        head: ['Campaign', 'Ad spend', 'Orders (store)', 'Net revenue (store)', 'Stock'],
        rows: [['Ride-on toys', 'QAR 3,000', '6', 'QAR 3,600', '4 days of cover'], ['Puzzles & games', 'QAR 2,000', '40', 'QAR 6,400', 'enough'],
          ['Baby gear', 'QAR 2,500', '20', 'QAR 9,000', 'enough'], ['Brand search', 'QAR 500', '30', 'QAR 6,000', 'enough']],
        notes: ['Contribution before advertising: 35% of net revenue (finance’s assumption).', TE],
      },
      hand_in: [
        'First, the request note you send the same day: You asked · It will help you decide · Period and numbers (which tool) · Format and deadline · My questions and blockers.',
        'Then your answer, answer first: what to cut, then the numbers worked out for each campaign (cost per order, ROAS and contribution after advertising), what they show, what they do not show, and the next step.',
      ],
      criteria: [
        'The request note has all 5 lines: what was asked, the decision (what to cut this week), the period and the numbers with their source (14 days; ad spend from the ad platforms, orders and net revenue from the store), a format and a deadline, and at least one question or blocker.',
        'Works out cost per order and ROAS for each campaign correctly: ride-on toys QAR 500 and 1.2; puzzles QAR 50 and 3.2; baby gear QAR 125 and 3.6; brand search QAR 16.67 and 12.',
        'Uses contribution, not ROAS alone, with the 35% assumption: ride-on toys lose QAR 1,740 after advertising (1,260 − 3,000), puzzles make QAR 240, baby gear QAR 650 and brand search QAR 1,600; and says the 35% is an assumption.',
        'Answer first: recommends cutting or pausing the ride-on toys ads, with the 4 days of stock as a second reason, and gives a spending boundary or a review date.',
        'Says what the numbers do not show: many brand search orders would come anyway, so its ROAS is not proof of extra sales; 14 days only; returns are not final.',
      ],
      model: 'Model answer: "Request note. You asked: which ads are not working, to cut something this week. It will help you decide: which campaign to cut. Period and numbers: the last 14 days; ad spend from the ad platforms, and orders and net revenue from the store, by campaign. Format and deadline: a short table and my recommendation, by 14:00 today. Questions: should I use finance’s 35% contribution, and is there a campaign we must keep? Answer: cut the ride-on toys ads this week. In 14 days they cost QAR 3,000 for 6 orders: QAR 500 per order and a ROAS of 1.2, so after advertising they lost QAR 1,740 (35% of 3,600 = 1,260, minus 3,000). Ride-on toys also have only 4 days of stock. The others make money after advertising: puzzles QAR 240 (cost per order QAR 50, ROAS 3.2), baby gear QAR 650 (QAR 125, ROAS 3.6) and brand search QAR 1,600 (QAR 16.67, ROAS 12). What this does not show: brand search reaches people who already look for us, so many of those orders would come anyway; it is 14 days only; returns are not final; the 35% is an assumption. Next step: pause the ride-on ads today, keep the other three within their QAR 5,000 for the next 14 days, and review the results next Monday."',
    },
    {
      id: 'pm-a5-three-reports', after: 'pm-10-request-to-report', minutes: 40, min_words: 100,
      title: 'Three reports I can give', short: 'Three reports',
      brief: 'This one is about your real work. Suggest three reports you can give your business. Do not write real figures, customer details or passwords: describe the reports, not the numbers.',
      data: null,
      hand_in: [
        'For each report: its name; the decision it helps the business make; the numbers in it and where they come from (the store, the ad platforms, GA4, finance, operations); how often and in what format; and what you need to make it (access, data or a person), or that you can make it now.',
        'Then put the three in order: which one you start first and why (think of impact and effort), and when you can send a first version.',
      ],
      criteria: [
        'Three reports, each tied to a clear business decision (for example where to move next week’s budget, which campaigns to pause, which categories to push).',
        'Each names its numbers and where they come from: the store’s orders, the ad platforms, GA4, finance or operations.',
        'Each says how often and in what format (for example every week, one page with the answer first).',
        'Each says what is needed to make it (access, data, a person) or that it can be made now.',
        'Puts the three in order, says which comes first and why (impact and effort), and offers a first version by a date.',
      ],
      model: 'Model answer (one possible version): "1. Weekly paid marketing report: helps decide next week’s budget; spend from the ad platforms, orders and net revenue from the store, the contribution % from finance; every Monday, one page with the answer first; I can make it now without contribution and add contribution when finance shares the %. 2. Campaigns to pause: helps decide what to cut; cost per order, ROAS and contribution after advertising by campaign, plus stock cover from operations; every 2 weeks, a short table and one recommendation; I need the weekly stock list. 3. Category push list: helps decide which categories to advertise; orders and AOV by category from the store, stock cover from operations, margins from finance; every month, a ranked list; I need read-only store reports and the stock list. Order: the weekly report first (high impact, low effort, I can start now), then the campaigns to pause, then the category list. I can send the first weekly report this Monday." The learner’s own reports will differ: mark the structure and how specific it is.',
    },
  ],
};
