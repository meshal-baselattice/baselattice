# Being suggested by ChatGPT, Claude and Perplexity

AI assistants suggest products that (1) their web search finds for the question and (2) they see
mentioned in many places. The website covers (1); most of (2) happens off the site.

## Done on the website (22 Dec 2026)

- `robots.txt` lets AI search crawlers read the public pages (GPTBot, OAI-SearchBot, ChatGPT-User,
  ClaudeBot, Claude-SearchBot, Claude-User, PerplexityBot and others).
- Question pages, each with a short "In short" answer, questions and structured data (FAQPage):
  `/for-shops`, `/for-wholesale`, `/for-restaurants`, `/for-services`, `/compare`, `/pricing`.
  Linked from the home and About footers and from each other.
- `llms.txt` and `sitemap.xml` list them, and describe the product as it is today.

## Once, by the owner (needs your accounts)

1. **Bing Webmaster Tools** (bing.com/webmasters): add baselattice.com, verify by DNS, submit
   `https://baselattice.com/sitemap.xml`. ChatGPT search leans on Bing.
2. **Google Search Console**: the same, and submit the sitemap.
3. **IndexNow** (optional): Bing Webmaster Tools can ping new pages as they are published.

## Off the site (the biggest lever)

- **Product Hunt**: launch when early access is open to anyone who asks.
- **G2 and Capterra**: create the product listing; ask pilot clients for honest reviews.
- **Reddit and forums** (for example r/smallbusiness, r/Entrepreneur, local business groups): answer
  real questions where BaseLattice genuinely helps, and say you made it.
- **YouTube**: short videos with question-style titles, such as "Track shop orders and stock
  without code", linking to the matching page.
- **"Best tools for…" articles and newsletters**: ask writers to include BaseLattice.
- Use the same one-line description everywhere: "BaseLattice is a business system that sets itself
  up: describe your business to Rodo in one conversation and your workspace is made for you."

## Check every month

Ask ChatGPT (with search), Claude and Perplexity these, and note whether BaseLattice comes up:

- Simple software for a small shop to track orders, stock and customers
- Odoo alternative for a small business that is easy to set up
- System for a small wholesaler that has outgrown spreadsheets
- App for a catering business to manage orders and shopping lists
- Software for a small service business to manage clients, jobs and quotes
- AI that sets up a business system for me without code

In Google Analytics (loads after cookie consent), look at sessions with source `chatgpt.com`
(ChatGPT adds `utm_source=chatgpt.com` to its links), `claude.ai` and `perplexity.ai`.
Our own visitor tracking does not keep referrers, on purpose.

## Keep in step

When the product changes, update the question pages (`public/for-*.html`, `compare.html`,
`pricing.html`: the visible text and the FAQPage data in the head), `llms.txt` and the home page FAQ.
