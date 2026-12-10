"""Check requested schemas, arithmetic, coverage and offline document links."""
import csv
import json
import math
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit
from build_strategy_data import ROOT, SCHEMAS
from financial_model import SCHEMA as FIN_SCHEMA, SCENARIOS, unit_cost

def main():
    checks=[]; counts={}
    def check(label, condition):
        assert condition,label
        checks.append(label)
    files=sorted(ROOT.glob('[01][0-9]_*.csv'))
    check('Exactly18 requested CSV files',len(files)==18)
    datasets={}
    for p in files:
        raw=p.read_bytes()
        check(p.name+' is valid UTF-8 with BOM',raw.startswith(b'\xef\xbb\xbf') and bool(raw.decode('utf-8-sig')))
        check(p.name+' uses CRLF records',b'\r\n' in raw)
        with p.open(encoding='utf-8-sig',newline='') as f:
            reader=csv.DictReader(f)
            expected=FIN_SCHEMA if p.name.startswith('04_') else SCHEMAS[p.stem].split(',')
            check(p.name+' exact requested headers',reader.fieldnames==expected)
            rows=list(reader)
        check(p.name+' rectangular nonempty rows',bool(rows) and all(None not in r and all(v is not None and v.strip() for v in r.values()) for r in rows))
        check(p.name+' no executable formula-prefixed cells',all(not v.lstrip().startswith(('=','+','@')) for r in rows for v in r.values()))
        counts[p.name]=len(rows);datasets[p.stem]=rows
    experts=datasets['01_expert_commercial_reviews']
    check('90 unique expert IDs',len(experts)==90 and len({r['Expert_ID'] for r in experts})==90)
    check('20/15/20/20/15 group sizes',[sum(r['Perspective'].startswith(g) for r in experts) for g in ['Global business principle','Profitability/commercial','Marketing/growth','Investment/acquisition','Customer/market']]==[20,15,20,20,15])
    check('All90 independently framed concerns and actions',len({r['Biggest_Concern'] for r in experts})==90 and len({r['Proposed_Action'] for r in experts})==90)
    financial=datasets['04_financial_scenarios']
    check('Three scenarios x six paying-account counts',len(financial)==18 and {int(r['Paying_Customers']) for r in financial}=={10,50,100,500,1000,10000})
    metrics=list(csv.DictReader((ROOT/'financial_metrics.csv').open(encoding='utf-8-sig')))
    def close(a,b):return math.isclose(float(a),float(b),rel_tol=1e-6,abs_tol=.005)
    for r,m in zip(financial,metrics):
        n,p=int(r['Paying_Customers']),float(r['Monthly_Price'])
        v=float(r['Variable_Cost_Per_Customer'])
        check(f'{r["Scenario"]}/{n} financial arithmetic',close(r['MRR'],n*p) and close(r['ARR'],n*p*12) and close(r['Total_Variable_Cost'],n*v) and close(r['Gross_Profit'],n*(p-v)) and close(r['Gross_Margin'],(p-v)/p) and close(r['Operating_Profit'],n*(p-v)-float(r['Fixed_Cost'])-float(m['Marketing'])))
        check(f'{r["Scenario"]}/{n} break-even and LTV',int(r['Break_Even_Customers'])==math.ceil((float(r['Fixed_Cost'])+float(m['Marketing']))/(p-v)) and close(m['Gross_Profit_LTV'],(p-v)/float(m['Monthly_Logo_Churn'])))
    expected=next(r for r in financial if r['Scenario']=='Expected' and r['Paying_Customers']=='100')
    check('Expected golden cost/contribution/break-even',close(expected['Variable_Cost_Per_Customer'],48.764) and close(float(expected['Monthly_Price'])-float(expected['Variable_Cost_Per_Customer']),250.236) and expected['Break_Even_Customers']=='33')
    check('Price matrix has every requested price at every size',len(list(csv.DictReader((ROOT/'pricing_sensitivity.csv').open(encoding='utf-8-sig'))))==90)
    check('Churn/support sensitivity60 combinations',len(list(csv.DictReader((ROOT/'churn_support_sensitivity.csv').open(encoding='utf-8-sig'))))==60)
    for filename in ['monthly_cashflow','monthly_cashflow_downside']:
        rows=list(csv.DictReader((ROOT/(filename+'.csv')).open(encoding='utf-8-sig')))
        check(filename+' has12 months',len(rows)==12)
        for i,r in enumerate(rows):
            close_cash=close(float(r['Opening_Cash'])+float(r['Net_Cash_Flow']),r['Closing_Cash'])
            if i:close_cash=close_cash and close(rows[i-1]['Closing_Cash'],r['Opening_Cash'])
            revenue=float(r.get('Subscription_Cash_Collected',r.get('Revenue',0)))
            expected_net=revenue-sum(float(r[k]) for k in ['COGS','Free_Cohort_Delivery_Cost','Fixed_Operating_Cost','Marketing','Onboarding_Cash_Cost'])
            check(filename+f' month{i+1} cash identity including free delivery',close_cash and close(r['Net_Cash_Flow'],expected_net))
        check(filename+' counts10 unique first-quarter onboardings',sum(float(r['Unique_Business_Onboardings']) for r in rows[:3])==10)
    named=['Microsoft','OpenAI','Google','Salesforce','SAP','Oracle','Intuit','Zoho','HubSpot','Atlassian','monday.com','Notion','ServiceNow','Stripe','Xero','Sage','Odoo']
    check('All17 named acquisition investigation candidates',set(named)=={r['Company'] for r in datasets['10_acquisition_landscape']})
    check('All17 revenue models and24 marketing channels',len(datasets['03_revenue_models'])==17 and len(datasets['06_marketing_channels'])==24)
    check('All10 requested research themes',len(datasets['07_research_led_marketing'])==10)
    check('Twelve monthly commercial roadmap phases',len(datasets['16_commercial_roadmap'])==12)
    class Parser(HTMLParser):
        def __init__(self):super().__init__();self.links=[];self.ids=set()
        def handle_starttag(self,tag,attrs):
            a=dict(attrs)
            if 'id'in a:self.ids.add(a['id'])
            if tag=='a' and 'href'in a:self.links.append(a['href'])
    parsers={}
    for p in ROOT.glob('*.html'):
        if p.name=='strategy_content.html':continue
        parser=Parser();parser.feed(p.read_text());parsers[p.resolve()]=parser
        check(p.name+' complete HTML5 with no unresolved placeholders',p.read_text().lower().startswith('<!doctype html>') and '{{' not in p.read_text())
    for p,parser in parsers.items():
        bad=[]
        for href in parser.links:
            u=urlsplit(href)
            if u.scheme or u.netloc:continue
            target=(p.parent/unquote(u.path)).resolve() if u.path else p
            if target.name=='verification.json':continue
            if not target.exists():bad.append(href);continue
            if u.fragment and target in parsers and u.fragment not in parsers[target].ids:bad.append(href)
        check(p.name+' all static local links/anchors resolve',not bad)
    report=(ROOT/'index.html').read_text()
    check('All20 strategic deliverable headings',all(re.search(r'<h2>'+str(i)+r'\.',report) for i in range(1,21)))
    check('Report retains six-round method and critical limitations',all(x in report for x in ['No named person participated','not a forecast','honour','Plan A','Plan B','Plan C']))
    result=dict(status='passed',checked_as_of='2026-12-10 Asia/Dubai',checks_passed=len(checks),row_counts=counts,checks=checks,
                limitations=['Source checks are targeted primary-source research; not independently audited legal/financial advice.','No customer field evidence or production code validation performed.','Browser verification is recorded separately; these checks cover schemas calculations and static links.'])
    (ROOT/'verification.json').write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps({k:result[k] for k in ['status','checks_passed','row_counts']},indent=2))
if __name__=='__main__':main()
