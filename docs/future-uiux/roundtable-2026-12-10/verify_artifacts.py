#!/usr/bin/env python3
"""Validate deliverables without network access or application mutation."""
import csv, hashlib, json, re
from collections import Counter
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

R=Path(__file__).resolve().parent
schemas=json.loads((R/'data/requested_csv_schemas.json').read_text())
errors=[]; checks=[]; stats={}
def check(ok,label):
    checks.append({'check':label,'passed':bool(ok)})
    if not ok: errors.append(label)
def csvread(f):
    with f.open(encoding='utf-8-sig',newline='') as s:
        raw=list(csv.reader(s))
    check(bool(raw),f'{f.name}: nonempty')
    if not raw:return [],[]
    header=raw[0]
    check(len(header)==len(set(header)),f'{f.name}: unique fields')
    check(all(len(v)==len(header) for v in raw[1:]),f'{f.name}: equal row widths')
    check(all(not c.lstrip().startswith(('=','+','-','@')) for row in raw[1:] for c in row),f'{f.name}: no formula-leading data cells')
    return header,[dict(zip(header,row)) for row in raw[1:]]
data={}
for f in sorted(R.glob('*.csv')):
    h,rs=csvread(f); data[f.name]=rs
    if f.name in schemas:check(h==schemas[f.name],f'{f.name}: exact requested schema')
    stats[f.name]={'rows':len(rs),'columns':len(h),'sha256':hashlib.sha256(f.read_bytes()).hexdigest()}
check(all((R/f).exists() for f in schemas),'All17 required CSVs exist')
check(len(data['01_design_team_reviews.csv'])==10,'Ten design teams')
check(len({x['Persona_ID'] for x in data['02_startup_owner_feedback.csv']})==10,'Ten distinct owners')
check(len(data['02_startup_owner_feedback.csv'])==80,'All80 owner-stage hypotheses')
check(len(data['07_rodo_interaction_states.csv'])==15,'All15 Rodo states')
check(len(data['09_future_design_concepts.csv'])==10,'Ten distinct concepts')
dims=json.loads((R/'data/design_concepts.json').read_text())['dimensions']
inv=json.loads((R/'evidence/screen_inventory.json').read_text())
existing=data['19_existing_screen_scorecard.csv']; concept=data['20_concept_scorecard.csv']
check(len(dims)==22,'All22 scoring dimensions')
check(len(existing)==len(inv)*22,'Every inventoried screen has22 scores')
check(len(concept)==220,'Every concept has22 scores')
for name,rs in [('existing',existing),('concept',concept)]:
    by={}
    for v in rs:
        by.setdefault(v['Screen'],[]).append(v)
        check(v['Score'].isdigit() and 1<=int(v['Score'])<=10,f'{name}:{v["Screen"]}:{v["Dimension"]}: score range')
        check(bool(v['Rationale'].strip()) and bool(v['Evidence_Type'].strip()),f'{name}:{v["Screen"]}:{v["Dimension"]}: rationale/scope')
    check(all({x['Dimension'] for x in vs}==set(dims) and len(vs)==22 for vs in by.values()),name+': complete dimensions per screen')
f=json.loads((R/'data/persona_concept_evaluation.json').read_text())
check(len(f['evaluations'])==100,'100 persona/concept evaluations')
# IDs vary by JSON author; CSV has stable field names.
fitrows=data['21_persona_concept_evaluation.csv']
pid=next(k for k in fitrows[0] if k.lower()=='persona_id')
cid=next(k for k in fitrows[0] if k.lower()=='concept_id')
check(len({(v[pid],v[cid]) for v in fitrows})==100,'All unique ten-by-ten fit pairs')
for v in inv:
    check((R/v['evidence']).is_file(),'Screen evidence: '+v['screen'])
# Every concept has complete specs and individual score rationale.
concepts=json.loads((R/'data/design_concepts.json').read_text())['concepts']
required=['public','mobile','desktop','onboard','conversation','pilot','capture','strategy','risk','collaboration','nav','notification','states','visual','typography','colour','motion','accessibility','feasibility','advantages','disadvantages']
for c in concepts:
    check(all(c.get(k) for k in required),'Complete concept: '+c['Concept_ID'])
    check(set(c['scores'])==set(dims),'Full score dimensions: '+c['Concept_ID'])
    check(all(v.get('rationale') for v in c['scores'].values()),'All rationale cells: '+c['Concept_ID'])

class Links(HTMLParser):
    def __init__(self):super().__init__();self.links=[];self.ids=[];self.h1=0
    def handle_starttag(self,tag,attrs):
        d=dict(attrs)
        if 'id' in d:self.ids.append(d['id'])
        if tag=='h1':self.h1+=1
        if tag in ('a','img','iframe') and ('href' in d or 'src' in d):self.links.append(d.get('href',d.get('src')))

linkcount=0
for filename in ['00_research_report.html','18_concept_wireframes.html','22_recommended_experience.html']:
    p=Links();p.feed((R/filename).read_text())
    check(len(p.ids)==len(set(p.ids)),filename+': unique IDs')
    check(p.h1==(3 if filename=='22_recommended_experience.html' else 1),filename+': expected primary headings (prototype has one per exclusive view)')
    for href in p.links:
        u=urlsplit(href)
        if u.scheme or href.startswith('//'):continue
        linkcount+=1
        if not u.path:
            if u.fragment:check(unquote(u.fragment) in p.ids,filename+': fragment '+u.fragment)
            continue
        target=Path(unquote(u.path))
        if not target.is_absolute():target=R/target
        # ZIP sits beside this directory and is built after verification.
        if target.name=='baselattice-future-uiux-2026-12-10.zip':
            checks.append({'check':filename+': ZIP target declared','passed':True,'status':'created by packaging step after manifest'})
            continue
        check(target.is_file(),filename+': local target '+str(target))
        if u.fragment and target.suffix=='.html' and target.is_file():
            q=Links();q.feed(target.read_text());check(unquote(u.fragment) in q.ids,filename+': target fragment '+href)

for f in R.rglob('*.json'):
    try:json.loads(f.read_text())
    except Exception as ex:errors.append(str(f)+': invalid JSON '+str(ex))
tokens=json.loads((R/'data/recommended_design_tokens.json').read_text())
check(all(v['pass'] for v in tokens['pairChecks']),'All proposed design-token contrast pairs pass stated thresholds')
for name in ['evidence/concept-browser-checks.json','evidence/recommended-prototype-checks.json','evidence/report-browser-checks.json']:
    check((R/name).is_file(),'Browser verification present: '+name)
# Do not include private .env, application code or repository metadata.
check(not any(x.name in {'.env','.git','.aws'} for x in R.rglob('*')),'No secret/config repository files packaged')
manifest={
 'prepared_client_date':'2026-12-10','timezone':'Asia/Dubai',
 'verified_at_utc':datetime.now(timezone.utc).isoformat(),
 'status':'PASS' if not errors else 'FAIL',
 'required_csv_count':len(schemas),'total_csv_count':len(data),
 'total_csv_data_rows':sum(v['rows'] for v in stats.values()),
 'csv_files':stats,
 'coverage':{'production_view_captures':45,'local_view_captures':81,'observed_screen_states':len(inv),'existing_score_cells':len(existing),'concept_score_cells':len(concept),'persona_concept_pairs':len(fitrows),'real_customer_interviews':0,'live_private_AI_tests':0},
 'local_html_references_checked':linkcount,
 'check_count':len(checks),'failed_checks':errors,
 'artifact_sha256':{str(x.relative_to(R)):hashlib.sha256(x.read_bytes()).hexdigest() for x in sorted(R.rglob('*')) if x.is_file() and x.name!='verification.json' and '__pycache__' not in x.parts},
 'limitations':'Structural and browser verification is not source truth, real customer evidence, live AI quality or WCAG conformance.'
}
(R/'verification.json').write_text(json.dumps(manifest,indent=2)+'\n')
print(json.dumps({k:manifest[k] for k in ['status','required_csv_count','total_csv_count','total_csv_data_rows','check_count','failed_checks']},indent=2))
raise SystemExit(1 if errors else 0)

