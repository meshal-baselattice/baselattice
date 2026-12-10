#!/usr/bin/env python3
"""Validate the static research pack; makes no network or application requests."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit,unquote
from datetime import datetime,timezone
import csv,hashlib,io,json,zipfile
D=Path(__file__).resolve().parent
schemas={
'01_expert_independent_reviews.csv':'Expert_ID,Expert_Name_Or_Role,Perspective,First_Impression,Biggest_Concern,Strongest_Existing_Element,Recommended_Changes,Content_To_Remove,Content_To_Add,Hero_Recommendation,CTA_Recommendation,Rationale,Evidence_Level,Source',
'02_customer_first_impressions.csv':'Persona,Perceived_Product,Perceived_Target_Audience,Emotional_Reaction,Understood_Value,Confusing_Elements,Trust_Factors,Reasons_To_Leave,Expected_CTA_Outcome,Recommended_Improvement',
'03_website_content_audit.csv':'Section,Current_Content,Intended_Purpose,Actual_Perceived_Message,Clarity_Score,Emotional_Impact,Relevance,Recommended_Action,Replacement_Content,Recommended_Position,Priority,Rationale',
'04_hero_component_evaluation.csv':'Concept,Description,Clarity_Score,Emotional_Impact_Score,Credibility_Score,Differentiation_Score,Conversion_Potential_Score,Visual_Complexity,Mobile_Suitability,Advantages,Disadvantages,Recommendation',
'05_expert_disagreements.csv':'Topic,Perspective_A,Position_A,Perspective_B,Position_B,Tradeoff,Supporting_Evidence,Recommended_Decision,Validation_Method',
'06_homepage_concept_comparison.csv':'Concept,Headline,Supporting_Copy,Primary_CTA,Secondary_CTA,Hero_Visual,Emotional_Positioning,Clarity_Score,Simplicity_Score,Trust_Score,Differentiation_Score,Overall_Assessment',
'07_final_content_decisions.csv':'Element,Current_State,Final_Decision,Recommended_Content,Desktop_Position,Mobile_Position,Rationale,Priority,Validation_Required',
'08_final_website_copy.csv':'Page,Section_Order,Section_Name,Headline,Supporting_Copy,CTA_Text,Visual_Direction,Purpose',
'09_customer_validation_plan.csv':'Hypothesis,Test_Method,Target_Audience,Sample_Size_Assumption,Success_Metric,Success_Threshold,Failure_Threshold,Decision_After_Test',
'10_research_references.csv':'Research_Topic,Author,Source_Title,URL,Principle,Relevance,Limitations'
}
counts={};loaded={};formula=[]
for name in list(schemas)+['12_concept_scorecard.csv']:
 raw=(D/name).read_bytes();assert raw.startswith(b'\xef\xbb\xbf'),name+' missing UTF-8 BOM'
 txt=raw.decode('utf-8-sig');assert '\r\n' in txt and '\n' not in txt.replace('\r\n',''),name+' non-CRLF endings'
 rows=list(csv.reader(io.StringIO(txt,newline='')));assert rows and all(len(r)==len(rows[0]) for r in rows),name+' inconsistent width'
 if name in schemas:assert rows[0]==schemas[name].split(','),name+' header mismatch'
 loaded[name]=list(csv.DictReader(io.StringIO(txt,newline='')));counts[name]=len(rows)-1
 out=io.StringIO(newline='');w=csv.writer(out,quoting=csv.QUOTE_ALL,lineterminator='\r\n');w.writerows(rows);assert out.getvalue()==txt,name+' quote/escape round-trip mismatch'
 for rownum,row in enumerate(rows[1:],2):
  for col,v in enumerate(row,1):
   if v.lstrip().startswith(('=','+','-','@')):formula.append([name,rownum,col])
assert not formula,formula
assert counts['01_expert_independent_reviews.csv']==65
experts=loaded['01_expert_independent_reviews.csv'];assert [r['Expert_ID'] for r in experts]==[f'E{x:02}' for x in range(1,66)]
assert len({r['Expert_Name_Or_Role'] for r in experts})==65
assert counts['02_customer_first_impressions.csv']==15
assert counts['06_homepage_concept_comparison.csv']==5
assert counts['04_hero_component_evaluation.csv']==11
assert counts['12_concept_scorecard.csv']==65
assert set(r['Recommended_Action'] for r in loaded['03_website_content_audit.csv'])=={'Keep','Rewrite','Remove','Relocate','Merge','Defer','Test'}
for r in loaded['12_concept_scorecard.csv']:assert 1<=int(r['Score'])<=10 and r['Rationale']
for filename in ['03_website_content_audit.csv','04_hero_component_evaluation.csv','06_homepage_concept_comparison.csv']:
 for r in loaded[filename]:
  for key,value in r.items():
   if key.endswith('_Score'):assert 1<=int(value)<=10,(filename,key,value)
frozen=json.loads((D/'evidence/customer-informed-review-notes.json').read_text())['frozen_artifact_sha256']
for path,digest in frozen.items():
 local=D/'evidence'/Path(path).name if '/evidence/' in path else D/Path(path).name
 assert hashlib.sha256(local.read_bytes()).hexdigest()==digest,'Frozen artifact changed: '+str(local)
# Required local links and anchors in documents, excluding frozen external-page HTML snapshots.
class Links(HTMLParser):
 def __init__(self):super().__init__();self.links=[];self.ids=set();self.h1=0
 def handle_starttag(self,tag,attrs):
  a=dict(attrs)
  if a.get('id'):self.ids.add(a['id'])
  if tag=='h1':self.h1+=1
  if tag=='a' and a.get('href'):self.links.append(a['href'])
  if tag=='img':assert 'alt' in a,'Missing image alt'
missing=[];checked=0
for name in ['11_consolidated_recommendation.html','13_implementation_brief.html','14_final_website_copy.html','15_first_viewport_prototype.html']:
 current=D/name;p=Links();p.feed(current.read_text());assert p.h1==1,(name,p.h1)
 for href in p.links:
  u=urlsplit(href)
  if u.scheme or u.netloc:continue
  target=(current.parent/unquote(u.path)).resolve() if u.path else current
  if target.suffix=='.zip' or target.name=='verification.json':continue # Generated after the checks; archive tested below.
  checked+=1
  if not target.exists():missing.append([name,href,'missing file']);continue
  if u.fragment and target.suffix=='.html':
   tp=Links();tp.feed(target.read_text())
   if unquote(u.fragment) not in tp.ids:missing.append([name,href,'missing anchor'])
assert not missing,missing
browser=json.loads((D/'evidence/document-browser-checks.json').read_text())
for r in browser:
 assert r['scrollWidth']==r['viewport']['width'] and not r['pageErrors'] and r['h1s']==1 and not r['missingAlt'],r
 if r['primary']:
  for c in r['primary']+r['qualifier']:assert c['bounds']['bottom']<=r['viewport']['height'],r
files={str(f.relative_to(D)):{'bytes':f.stat().st_size,'sha256':hashlib.sha256(f.read_bytes()).hexdigest()} for f in sorted(D.rglob('*')) if f.is_file() and f.name!='verification.json'}
result={'prepared_date':'2026-12-10','client_timezone':'Asia/Dubai','verified_at_utc':datetime.now(timezone.utc).isoformat(),'status':'passed','required_csv_count':10,'required_csv_rows':sum(counts[x] for x in schemas),'supplementary_score_rows':65,'csv_rows':counts,'expert_ids':'E01–E65, unique and ordered','all_seven_audit_actions':True,'encoding':'UTF-8 with BOM; all fields quoted; CRLF; round-trip checked','formula_leading_cells':formula,'frozen_blind_files_unchanged':True,'local_document_links_checked':checked,'missing_local_links':missing,'browser_checks':{'documents_and_sizes':len(browser),'no_horizontal_overflow':True,'no_page_errors':True,'prototype_primary_and_full_access_note_fit_tested_normal_viewports':True,'limits':'Normal-size static document rendering only; production consent, enlarged text, keyboard and full accessibility verification remain implementation tasks.'},'files':files}
(D/'verification.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
archive=D.parent/'baselattice-website-roundtable-2026-12-10.zip'
with zipfile.ZipFile(archive,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
 for f in sorted(D.rglob('*')):
  if f.is_file():z.write(f,arcname='baselattice-website-roundtable-2026-12-10/'+str(f.relative_to(D)))
with zipfile.ZipFile(archive) as z:assert z.testzip() is None;archive_count=len(z.namelist())
print(json.dumps({'status':'passed','csv_rows':counts,'required_csv_rows':result['required_csv_rows'],'score_rationale_rows':65,'local_links_checked':checked,'archive_files':archive_count,'archive_bytes':archive.stat().st_size,'archive':str(archive)},indent=2))
