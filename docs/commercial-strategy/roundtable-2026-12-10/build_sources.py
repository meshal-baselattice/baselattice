"""Auditable source ledger. Sources support background, never simulated conclusions."""
import csv
import re
from urllib.parse import urlparse
from build_strategy_data import ROOT, SCHEMAS

EXTRA='''
Competitor capital|OpenAI|Accelerating the next phase of AI|2026; checked2026-12-10|https://openai.com/index/accelerating-the-next-phase-ai/|Issuer announces USD122bn committed capital round|Competitor financial backing context|Commitments are not assumed drawn cash; not a comprehensive current cap-table or total-funding review
Competitor capital|Anthropic|Anthropic raises USD30bn SeriesG|2026; checked2026-12-10|https://www.anthropic.com/news/anthropic-raises-30-billion-series-g-funding-380-billion-post-money-valuation|Issuer announces USD30bn SeriesG|Competitor backing context|Historical issuer announcement; no claim it is latest round or total funding
Competitor capital|Sintra|About Sintra: milestones|2025-06-10 milestone; live page checked2026-12-10|https://sintra.ai/about|Company records USD17m seed led byEarlybird|Direct competitor funding background|Issuer milestone; no later funding total inferred
Competitor capital|Motion|Motion raises USD60m across B/C/C2|2025 announcement; checked2026-12-10|https://www.usemotion.com/blog/motion-raises-60m-to-build-the-agentic-work-suite-for-businesses|Issuer states USD60m across three rounds and USD75m total raised at announcement|Business assistant competitive capital context|Historical issuer claim; no valuation forecast or later total inferred
Competitor ownership|Reclaim|Reclaim is joining Dropbox|2024-08-20|https://reclaim.ai/blog/dropbox-acquires-reclaim|Company announces acquisition byDropbox|Executive-assistant strategic context|Terms not verified; historical announcement not proof of every later ownership detail
Competitor ownership|Riskonnect|About Us|Undated live page; checked2026-12-10|https://riskonnect.com/about-us/|Official current page lists TA Associates andThomaBravo backing|Risk-platform ownership context|No ticket value inferred; portfolio ownership not BaseLattice buyer interest
Competitor ownership|Fathom|Fathom joins The Access Group|2022-08-23|https://www.fathomhq.com/blog/fathom-joins-the-access-group|Company announces joiningTheAccessGroup|SME finance competitor backing context|No transaction amount or latest group ownership inferred from announcement alone
Competitor capital|Notion issuer via GlobeNewswire|Notion expands its international reach|2021-10-12|https://www.globenewswire.com/news-release/2021/10/12/2313042/0/en/Notion-Expands-Its-International-Reach-Launching-a-Localized-Japanese-Product-to-Help-More-Businesses-Grow.html|Company-issued release states USD275m fundraise fromSequoia andCoatue|Startup-workspace competitor funding history|Historical primary issuer release; not latest total or current valuation
Competitor capital|Palo Alto Software / LivePlan|LivePlan About Us|Undated live page; checked2026-12-10|https://www.liveplan.com/about-us|Company describes beginning without outside investment|Bootstrapped competitor context|Founder history does not prove current financing/cap table or profitability
Competitor capital|Upmetrics|About Upmetrics|Undated live page; checked2026-12-10|https://upmetrics.co/about|Company describes starting self-funded and serving founders/advisers/educators|Planning competitor business model and funding history|Self-description; not current cap table or independent efficacy evidence
Demand|European Commission|EU Payment Observatory analysis / Annual Report 2026|2026-12-07|https://single-market-economy.ec.europa.eu/smes/challenges-and-resilience/late-payment/eu-payment-observatory/observatory-analysis_en|Reports continuing late-payment difficulties in EU businesses; evidence for a real problem not BaseLattice demand|Supports concrete payment-decision entry point|EU data; not UAE demand or software efficacy; methodology not independently replicated; checked2026-12-10
AI economics|Anthropic|Pricing - Claude Platform Docs|Undated live page; checked2026-12-10|https://platform.claude.com/docs/en/about-claude/pricing|Published token/cache rates and USD10 per1000 web searches plus tokens|Cost formula and local rate-card cross-check|Provider rates can change; actual workload not supplied; taxes hosting and human review extra
Payment economics|Stripe|UAE Payments Pricing|Undated live page; checked2026-12-10|https://stripe.com/ae/payments/pricing|Domestic card standard2.9% plus AED1; international/FX extras|Illustrative payment expense|UAE domestic standard only; invoice and account terms may differ; not full subscription cost
Billing economics|Stripe|Subscription management pricing|Undated live page; checked2026-12-10|https://stripe.com/ae/billing/subscriptions/pricing|Pay-as-you-go Billing0.7% of volume|Model combined domestic payment and Billing rate3.6% plus AED1|Additional products FX disputes tax or negotiated terms excluded
FX|Central Bank of UAE|Exchange rates against UAE Dirham for VAT obligations|2026-12-09 displayed update|https://centralbank.ae/umbraco/Surface/Exchange/GetExchangeRateAllCurrency|USD reference rate3.6725 AED|USD API cost conversion assumption|Reference not bank conversion quote; any provider FX fee extra
Data rights|UAE Government|Data protection laws|Undated live page; checked2026-12-10|https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws|Summarises Federal PDPL processing safeguards and cross-border requirements|Privacy governance and data-transfer diligence|General official summary; applicable jurisdiction contracts free-zone rules and third-party rights need actual review
Anonymisation|European Commission|Data protection explained|Undated live page; checked2026-12-10|https://commission.europa.eu/law/law-topic/data-protection/data-protection-explained_en|Re-identifiable pseudonymised data remains personal data|Research publication and transfer limitations|General EU guidance; not confirmation a BaseLattice dataset is anonymous or lawfully transferable
Intellectual property|WIPO|Trade Secrets|Undated live page; checked2026-12-10|https://www.wipo.int/en/web/trade-secrets|Secrecy commercial value and reasonable protection steps matter; independent development remains possible|Protect authored know-how without claiming monopoly over prompts|General international guidance; no patent or ownership opinion on BaseLattice assets
Tax planning|UAE Federal Tax Authority|Registration for VAT|Undated live page; checked2026-12-10|https://tax.gov.ae/en/taxes/vat/vat.topics/registration.for.vat.aspx|Mandatory taxable supply/import threshold AED375000 with prior12-month and next30-day tests; foreign rules differ|Forecasts exclude VAT; monitor actual obligations|Not corporate tax advice or proof of founder entity/tax position
Outcome evaluation|HM Treasury|Magenta Book Annex A analytical methods|Live edition checked2026-12-10|https://www.gov.uk/government/publications/the-magenta-book/magenta-book-annex-a-analytical-methods-for-use-within-an-evaluation-html|Contribution analysis supports reasoned causal contribution rather than definitive proof|Six-month evaluation and alternative explanations|Public-policy evaluation guidance; specific small-business protocol proposed by analyst
Retention interpretation|SaaS Capital|2025 B2B SaaS Retention Benchmarks|2025-09 report path|https://www.saas-capital.com/wp-content/uploads/2025/09/RB32WS1-2025-B2B-SaaS-Retention-Benchmarks.pdf|Retention depends on ACV and cohort; low-price products need comparable benchmarks|Avoid treating model churn as established performance|Private B2B SaaS survey; not a forecast or applicable benchmark for ten BaseLattice clients
Product baseline|BaseLattice repository|README and founder product-owner decisions|Local snapshot reviewed2026-12-10|../../../README.md|Existing invitation onboarding Pilot and cost controls; product-owner focus on payment scope contract-cost cases|Recommendations reuse existing product direction|Local files and earlier decisions; not production deployment proof; no customer evidence or actual bills supplied
Public site|BaseLattice|Public homepage retrieval attempt|Checked2026-12-10|https://baselattice.com/|Research browser could not retrieve homepage|No live-site capability claim used|Retrieval failure is not evidence the website is down
'''

def main():
    fields=SCHEMAS['18_research_sources'].split(',')
    records=[]; seen=set()
    def add(values):
        url=values[4]
        if url not in seen:
            records.append(dict(zip(fields,values)));seen.add(url)
    for line in EXTRA.strip().splitlines():add(line.split('|'))
    files=[
        ('01_expert_commercial_reviews','Sources','Expert_Name_Or_Role','Perspective'),
        ('08_strategic_partnerships','Source','Organisation','Required_Maturity'),
        ('09_investor_target_list','Source_URL','Investor_Or_Fund','Investment_Thesis'),
        ('10_acquisition_landscape','Source_URL','Company','Relevant_Acquisition_History'),
        ('11_competitor_analysis','Source','Competitor','Pricing')]
    for filename,sourcecol,namecol,factcol in files:
        rows=list(csv.DictReader((ROOT/(filename+'.csv')).open(encoding='utf-8-sig')))
        for row in rows:
            for url in re.findall(r'https?://[^\s;]+',row[sourcecol]):
                url=url.rstrip('.,)')
                name=row[namecol]
                topic='Public business principle' if filename.startswith('01') else filename[3:].replace('_',' ')
                fact=row[factcol]
                if filename.startswith('08'):
                    fact='Public organisation/programme route reviewed. Eligibility caveats and proposed maturity are separately recorded in CSV08; no partner interest established.'
                if 'odoo.com' in url:
                    fact='Official page not retrievable in this review; no verified current product terms partnership eligibility or acquisitions inferred.'
                if filename.startswith('10') and 'http' not in fact:
                    fact='Historical transaction evidence cited in row: '+fact
                if filename.startswith('11'):
                    fact='Pricing observation, not efficacy evidence: '+fact
                title=name+' — '+('public principle reference' if filename.startswith('01') else 'official background / route' if 'techradar' not in url and 'capterra' not in url else 'independent product/pricing review')
                limit='Checked2026-12-10. Live/undated unless historical date stated in Key_Finding. Official provider facts are self-reported; analytical fit concerns and recommendations are simulated hypotheses, not organisation interest. Source may support only part of a multi-source row.'
                if 'techradar' in url or 'capterra' in url:
                    limit='Checked2026-12-10. Secondary review/directory; potential affiliate or selection bias. Product-specific observations not proof of BaseLattice superiority. Current official billing takes precedence.'
                if filename.startswith('01'):
                    limit='Checked2026-12-10. Documented general principle only; no quotation endorsement private opinion or actual participation. All BaseLattice applications are analyst simulations.'
                if 'developer.xero.com' in url:
                    limit+=' JavaScript-only page: route verified; eligibility content not accessible.'
                add([topic,urlparse(url).netloc,title,'Undated/live or historical reference; checked2026-12-10',url,fact,'Background for '+name+'; inspect cited row for analytical limitations',limit])
    with (ROOT/'18_research_sources.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fieldnames=fields);w.writeheader();w.writerows(records)
    print(f'{len(records)} unique source records')
if __name__=='__main__':main()
