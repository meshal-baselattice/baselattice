# Going live on AWS

Everything runs on AWS in **us-east-1 (N. Virginia)**. You set it up once in the AWS console and on GitHub. After that, every push to `main` tests the code and deploys it.

## How it fits together

| Part | AWS service |
|---|---|
| Website pages | S3 (private) behind CloudFront |
| Interview, admin and API | Lambda + API Gateway |
| Plan drafting (about a minute) | A second Lambda that runs in the background |
| Data | DynamoDB (on-demand, encrypted, 35-day point-in-time backups) |
| Passwords and keys | SSM Parameter Store (encrypted) |
| Email | SES, sent with the Lambda's own permissions (no AWS keys) |
| Domain and HTTPS | Route 53 + a free ACM certificate |
| Deploys | GitHub Actions → `sam build` → `sam deploy`, using a short-lived role (no AWS keys stored in GitHub) |

At pilot scale this costs about **$1–2 a month** plus **$0.50** for the Route 53 zone. AI is separate: about $0.30–0.50 per onboarding, capped by the limits in the admin panel.

Every step below happens in a browser. You do not need the AWS CLI.

---

## 1. Put the code on GitHub

1. Create the repository `meshal-baselattice/baselattice` and set it to **Private**.
2. Push the code. In VS Code, open Source Control and choose **Publish Branch** or **Sync**. Sign in to GitHub when asked.

## 2. Store the secrets in AWS

Use **new** values for production. Don't reuse the ones on your laptop.

1. In the AWS console, switch the region (top right) to **US East (N. Virginia)**.
2. Open **Systems Manager → Parameter Store → Create parameter**. Create these three. For each, set the **Type** to **SecureString** and keep the default key.

| Name | Value |
|---|---|
| `/baselattice/anthropic_api_key` | A new API key from console.anthropic.com. Name it "production". |
| `/baselattice/admin_password` | A long password for `/admin`, 20 or more characters, from your password manager |
| `/baselattice/session_secret` | 64 random characters (see the command below) |

To make a random value on your Mac, run this in Terminal:

```
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## 3. Let GitHub deploy to AWS

1. Open **CloudFormation → Create stack → With new resources**.
2. Choose **Upload a template file** and select `deploy/github-oidc.yaml`.
3. Name the stack `baselattice-github`. Keep the defaults, tick the IAM acknowledgement box, and choose **Submit**.
4. When it shows **CREATE_COMPLETE**, open **Outputs** and copy **DeployRoleArn**.

## 4. Tell GitHub the settings

In the GitHub repository, open **Settings → Secrets and variables → Actions → Variables → New repository variable**. These are settings, not secrets.

| Variable | Value | Needed |
|---|---|---|
| `AWS_DEPLOY_ROLE_ARN` | The ARN from step 3 | Yes |
| `AI_MODE` | `mock` for the first test, then `live` | Optional (default `live`) |
| `ALARM_EMAIL` | Your email, to hear about errors | Recommended |
| `DOMAIN_NAME` | `baselattice.com` | Step 6 |
| `HOSTED_ZONE_ID` | From Route 53 | Step 6 |
| `MAIL_FROM` | `hello@baselattice.com` | Step 7 |
| `MAIL_REPLY_TO` | `meshal@baselattice.com` | Step 7 |
| `MAIL_ADMIN_TO` | `meshal@baselattice.com` | Step 7 |
| `GTM_ID` | `GTM-XXXXXXX` | Step 8 |
| `META_PIXEL_ID` | Numbers only | Step 8 |

## 5. First deploy

1. Push to `main`, or open **Actions → Test and deploy → Run workflow**.
2. The run takes about 5–10 minutes the first time, because CloudFront is slow to create. The last step prints **Live at https://dxxxx.cloudfront.net**.
3. Open that address and check that:
   - the home page loads
   - `/admin` accepts your new admin password
   - you can create a code, use it on the start page, and finish an interview (with `AI_MODE=mock` this costs nothing)
4. If you set `ALARM_EMAIL`, AWS sends you a "Subscription confirmation" email. Click the link in it.

## 6. Connect baselattice.com (Route 53)

GoDaddy can't point the bare `baselattice.com` at CloudFront, so the domain's DNS moves to Route 53. The domain itself stays registered at GoDaddy.

**Before you switch, copy your Microsoft 365 email records, or your email stops working.**

1. **Route 53 → Hosted zones → Create hosted zone.** Enter `baselattice.com`, choose Public, and create it.
2. Copy the email records into the new zone:
   - In the Microsoft 365 admin center, open **Settings → Domains → baselattice.com → DNS records**. It lists every record you need: MX, the `autodiscover` CNAME, the SPF TXT `v=spf1 include:spf.protection.outlook.com -all`, any `MS=` TXT, and the DKIM `selector1` and `selector2` CNAMEs if you turned DKIM on.
   - Add each one in Route 53 (**Create record**).
   - Also copy the `_dmarc` TXT record from GoDaddy.
   - Leave out GoDaddy's `@` "Parked" A record and the `www` CNAME. The deploy creates its own.
3. Copy the **Hosted zone ID** (it starts with `Z`). Set the GitHub variables `DOMAIN_NAME` = `baselattice.com` and `HOSTED_ZONE_ID` = that ID.
4. Run the workflow again. It creates the HTTPS certificate, the `baselattice.com` and `www` records, and the email signing records. The certificate step can take 5–30 minutes.
5. In GoDaddy, open **My Products → baselattice.com → DNS → Nameservers → Change → I'll use my own nameservers**. Enter the four `ns-…` names from the Route 53 zone's NS record.
6. Within a few hours, `https://baselattice.com` shows the site, `www` redirects to it, and email keeps working. To check email, send a test message to `meshal@baselattice.com` from another account.

## 7. Turn on email

1. Set `MAIL_FROM`, `MAIL_REPLY_TO` and `MAIL_ADMIN_TO`, then run the workflow. With Route 53 in place, it verifies the domain in SES and adds the DKIM records for you.
2. **SES → Account dashboard → Request production access.** Choose Transactional and describe the use: "Invite codes and confirmations for people who request onboarding on our website. About 50 emails a month." Until AWS approves, SES only sends to addresses you have verified.
3. Test it by requesting a code on the start page with your own email.

## 8. Google Tag Manager and Meta Pixel

These tags load only on the public pages (home, start, privacy), and only after a visitor clicks **Accept** on the cookie banner. They never load on the onboarding or admin pages.

1. **Google Tag Manager:** create a Web container for `baselattice.com` and copy its ID (`GTM-…`). Inside GTM, add a **Google Analytics: GA4 Configuration** tag (or "Google tag") with your GA4 measurement ID, set to fire on All Pages, then publish. You can also turn these site events into GTM triggers (Custom Event):
   - `lead_submitted`: someone requested a code
   - `code_redeemed`: someone started onboarding
2. **Meta Pixel:** in Events Manager, create a dataset or pixel and copy its ID (numbers only). The site sends **PageView**, **Lead** (code requested) and **CompleteRegistration** (onboarding started). No names, emails or answers are ever sent.
3. Set `GTM_ID` and `META_PIXEL_ID` in GitHub and run the workflow. The banner then appears on the site.
4. Don't add the Meta Pixel inside GTM as well, or events count twice.

## 9. Go live with real AI

1. Set `AI_MODE` = `live` and run the workflow.
2. In `/admin`, check the limits (monthly, daily, per onboarding). You can pause AI there at any time.
3. Run one full onboarding yourself, then create codes for your pilot companies.

---

## Day to day

- **Deploy a change:** push to `main`. Tests run first. If they fail, nothing is deployed.
- **See what is happening:** `/admin` shows:
  - the funnel (requests → codes → interviews → plans → confirmed)
  - AI spend against your limits
  - every onboarding and every AI call

  Page visits and ad results are in Google Analytics and Meta Events Manager.
- **Errors:** you get an email if `ALARM_EMAIL` is set. Details are in **CloudWatch → Log groups → /aws/lambda/baselattice-…**. Logs are kept for 30 days.
- **Restore data:** DynamoDB → Tables → baselattice-Table… → Backups → Point-in-time recovery.
- **Rotate a secret:** change it in Parameter Store. Then, so running copies pick it up, open **Lambda**, and for each `baselattice-…` function open **Configuration → Environment variables → Edit → Save**. Saving restarts the function.
- **Run on your laptop:** `npm start`. Data is kept in memory there and is lost when you stop it.
  - `npm test` runs the full API test.
  - `npm run test:dynamodb` runs the same test against DynamoDB Local on port 8765.
- **Deploy from your laptop instead of GitHub** (optional): install the AWS CLI and sign in, then run `PATH="$PWD/node_modules/.bin:$PATH" sam build && sam deploy`. The settings are in `samconfig.toml`. You would also need to upload `public/` yourself, so GitHub is simpler.
