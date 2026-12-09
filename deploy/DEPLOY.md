# Putting BaseLattice live

Follow the parts in order. Part A first, because AWS email approval can take about a day.
Use **one AWS region** for everything (top-right of the AWS console). Example below: Asia Pacific (Mumbai) = `ap-south-1`.

Never paste passwords, API keys or AWS keys into chat or email. They go only in the server's `.env` file.

---

## Part A. Email sending (Amazon SES), about 20 minutes + waiting

1. AWS console → choose your region → search **Amazon SES** → **Identities** → **Create identity**.
2. Choose **Domain**, enter `baselattice.com`. Keep **Easy DKIM**, **RSA 2048**. Create.
3. SES shows **3 CNAME records**. In GoDaddy → DNS → **Add record** for each:
   - Type: **CNAME**
   - Name: the part **before** `.baselattice.com` (e.g. `abc123._domainkey`)
   - Value: the full value SES shows (ends in `dkim.amazonses.com`)
4. Wait until SES shows the domain as **Verified** (minutes to a few hours).
   You do not need to change your SPF record. DKIM is enough, and it keeps your Microsoft 365 email working.
5. SES → **Account dashboard** → **Request production access**:
   - Mail type: **Transactional**
   - Website: `https://baselattice.com`
   - Use case (copy this): *We send one-to-one transactional emails only: a confirmation when a business requests onboarding, and a single invite code when we approve them. Recipients have asked for these emails through our website form. Expected volume is under 100 emails a month. We do not send marketing email.*
   Until approved, SES only sends to addresses you verify in SES → Identities.
6. Make a sending-only key. AWS console → **IAM** → **Users** → **Create user**:
   - Name: `baselattice-mailer`. No console access.
   - Permissions: **Attach policies directly** → **Create policy** → JSON → paste the policy below (replace `REGION` and `ACCOUNT_ID`, shown top-right in AWS) → name it `BaseLatticeSendEmail` → attach it to the user.
   - Open the user → **Security credentials** → **Create access key** → *Application running outside AWS*. Save both values for Part D. AWS shows the secret only once.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": ["ses:SendEmail"],
    "Resource": "arn:aws:ses:REGION:ACCOUNT_ID:identity/baselattice.com"
  }]
}
```

---

## Part B. The server (Amazon Lightsail), about 15 minutes

1. AWS console → **Lightsail** → **Create instance**.
   - Region: the same one as SES.
   - Platform **Linux/Unix** → **OS only** → **Ubuntu 24.04 LTS**.
   - Plan: the **1 GB** plan or larger.
   - Name: `baselattice`. Create.
2. Instance → **Networking**:
   - **Create static IP** and attach it to `baselattice`. Note the IP.
   - Firewall (IPv4): keep SSH (22) and HTTP (80), **add HTTPS (443)**.
3. Lightsail → **Account** (top right) → **SSH keys** → download the **default key** for your region (a `.pem` file). On your laptop:
   ```bash
   chmod 400 ~/Downloads/LightsailDefaultKey-*.pem
   ```

---

## Part C. Point the domain at the server, 5 minutes

GoDaddy → baselattice.com → **DNS**:
1. Edit the **A** record with Name `@` (it says *Parked*) → Value: your **static IP** → TTL 600.
2. Keep the **CNAME `www` → `baselattice.com.`** record as it is.
3. Do not touch the Microsoft 365 records (MX, autodiscover, SPF, DKIM).

Check after a few minutes: `ping baselattice.com` should show your static IP.

---

## Part D. Install the site, about 15 minutes

On your laptop, in the project folder:
```bash
bash deploy/package.sh
scp -i ~/Downloads/LightsailDefaultKey-*.pem baselattice.tar.gz ubuntu@YOUR_IP:/tmp/
ssh -i ~/Downloads/LightsailDefaultKey-*.pem ubuntu@YOUR_IP
```

Now on the server:
```bash
cd /tmp && tar -xzf baselattice.tar.gz
sudo bash /tmp/baselattice/deploy/setup.sh
```

The first run creates `/opt/baselattice/.env` and stops. Make two new secrets:
```bash
openssl rand -base64 24   # use as ADMIN_PASSWORD (save it in your password manager)
openssl rand -hex 32      # use as SESSION_SECRET
```

Fill in the file:
```bash
sudo nano /opt/baselattice/.env
```
- `ADMIN_PASSWORD`, `SESSION_SECRET`: the two values above
- `ANTHROPIC_API_KEY`: your Anthropic key
- `AWS_REGION`: e.g. `ap-south-1`
- `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`: from Part A step 6

Save (Ctrl+O, Enter, Ctrl+X), then run the setup again:
```bash
sudo bash /tmp/baselattice/deploy/setup.sh
```

Open **https://baselattice.com**. The first visit can take up to a minute while the HTTPS certificate is created.

---

## Part E. Test before inviting anyone, about 30 minutes

1. AI test call (costs about 2 cents):
   ```bash
   cd /opt/baselattice && sudo -u baselattice npm run smoke
   ```
2. On your phone, open https://baselattice.com/start.html and request onboarding with **your own email**.
   You should get a confirmation email, and meshal@ should get a "New request" email.
3. Open https://baselattice.com/admin → log in → click **Invite** on your request. You should get the code by email.
4. Use the code. Do the full interview, create the plan, confirm it.
5. In admin, check the cost of your onboarding. Then delete your test onboarding.

When all of that works, invite your 3 companies from the admin page.

---

## Everyday tasks

| Task | Command (on the server) |
|---|---|
| See live logs | `sudo journalctl -u baselattice -f` |
| Restart the site | `sudo systemctl restart baselattice` |
| Change a setting | `sudo nano /opt/baselattice/.env` then restart |
| Pause all AI at once | Admin page → **AI enabled** off |
| Backups | Daily at 02:30, last 14 days in `/var/backups/baselattice` |

**Update the site** after changes: on your laptop run `bash deploy/package.sh` and the `scp` command, then on the server run the `tar` and `setup.sh` commands again. Your `.env` and database are kept.

**Extra safety:** in Lightsail → instance → **Snapshots**, turn on **automatic snapshots** (a few cents a month).
