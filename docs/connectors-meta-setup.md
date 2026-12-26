# Connectors: setting up BaseLattice's Meta app (once)

Owners connect WhatsApp and Instagram by themselves, in Meta's own windows (SPEC 5h). For that, BaseLattice needs
one Meta app, approved by Meta. This is done once for BaseLattice, never for each customer. Until it is done, the
Connect step offers "Ask BaseLattice to connect" instead, and everything else works.

You need: the BaseLattice Facebook account (a Meta Business portfolio for BaseLattice), the business documents for
Meta's business check, and access to the Terminal on this Mac.

## 1. The Meta app

1. Go to developers.facebook.com › My apps › **Create app**. Type: **Business**. Name: BaseLattice. Link it to the
   BaseLattice business portfolio.
2. **Business verification** (business.facebook.com › Settings › Security centre): Meta checks BaseLattice's
   company documents. Usually a few days.
3. Become a **Tech Provider** (App dashboard › the prompt to become one): needed so owners can connect their own
   WhatsApp. Meta asks for the business check and the app review below.

## 2. WhatsApp

1. App dashboard › **Add product › WhatsApp**.
2. **Facebook Login for Business › Configurations › Create configuration**: login variation *WhatsApp Embedded
   Signup*, permissions `whatsapp_business_management` and `whatsapp_business_messaging`. Copy the
   **configuration ID**.
3. **Facebook Login for Business › Settings**: allowed domains for the JavaScript SDK: `baselattice.com` and the
   test site `dyfqaevkdgoel.cloudfront.net`. Turn on "Login with the JavaScript SDK".
4. **WhatsApp › Configuration › Webhook**:
   - Callback URL: the pilot server's own address, **not** baselattice.com (the site's front door does not pass
     Meta's signature header):
     - live: `https://jqxxcbc3p7.execute-api.us-east-1.amazonaws.com/api/pilot/meta/webhook`
     - test: `https://8xtpx6wld3.execute-api.us-east-1.amazonaws.com/api/pilot/meta/webhook`
   - Verify token: the one `npm run setup:meta` makes (step 5).
   - Subscribe to the field **messages**.

## 3. Instagram

1. App dashboard › **Add product › Instagram › API setup with Instagram login**.
2. Copy the **Instagram app ID** and **Instagram app secret** from that page.
3. **Business login settings › Redirect URLs**:
   - `https://baselattice.com/api/pilot/meta/instagram/callback`
   - `https://dyfqaevkdgoel.cloudfront.net/api/pilot/meta/instagram/callback`
4. **Webhooks**: the same callback URL and verify token as WhatsApp; subscribe to **messages**.

## 4. App review

Ask Meta for **Advanced access** to: `whatsapp_business_management`, `whatsapp_business_messaging`,
`instagram_business_basic`, `instagram_business_manage_messages`. Meta wants a short screen recording of the
Connectors page: the guide, Connect, a customer message and Rodo's reply. Until approved, only people with a role
on the Meta app (you, testers you add) can connect, and replies reach only test numbers. That is enough to try it
on your own WhatsApp Business number and Instagram first.

## 5. Save the keys and deploy

In your own Terminal (the keys are typed without showing):

```sh
cd ~/Documents/MY-PROJECTS/BaseLattice
npm run setup:meta:test      # the test site first
npm run deploy:pilot:test
npm run setup:meta           # then the live site
npm run deploy:pilot
```

`setup:meta` asks for the Meta app ID and secret, the WhatsApp configuration ID, the Instagram app ID and secret,
and makes the webhook verify token (paste it into both webhook settings). Once deployed, the Connect buttons appear
for every owner by themselves.

## Costs

- Meta charges per message for some WhatsApp messages. Replies to a customer who wrote in the last 24 hours are
  free (customer service window). Rodo only replies to customers who wrote, so most replies cost nothing.
- Instagram messaging is free.
- Each customer message is one Rodo check (AI), counted in the workspace's daily AI limit.

## How it works (for the code)

- `server/meta.js`: Meta's calls (Embedded Signup code swap, Instagram Login, sending, the webhook's signature).
- `server/connectors.js`: the routes, Rodo's check of each message and the flow (record, reply, task).
- The business's key is kept apart from the workspace's records (`X#KEY#<kind>` in the store) and never reaches
  the page or the app. Customer messages are kept apart too (`X#MSG#`), so teammates never receive them.
- Locally (no keys, not on AWS) it runs in **practice mode**: Connect works without Meta, and "Pretend a customer
  wrote" under Messages runs the whole path with canned AI.
