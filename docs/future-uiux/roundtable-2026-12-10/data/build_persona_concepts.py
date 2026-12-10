from pathlib import Path
import csv,json,hashlib
P=Path(__file__).resolve().parent.parent
personas=json.loads((P/'data/personas.json').read_text())['personas']
concepts=json.loads((P/'data/design_concepts.json').read_text())['concepts']
assert len(personas)==len(concepts)==10
# Each cell is a distinct reasoned fit hypothesis: score, value, likely friction, condition/adaptation.
fit={
'P01':[
[8,'One payment or variation decision suits short gaps on site','A hidden second project risk could matter more than the ranked card','Show full attention queue and affected-project count beside the first decision'],
[7,'A rough voice/text account can connect extra work, cost and approval','Several long threads are hard to revisit between site visits','Summarise each thread into one dated scope/approval outcome and support voice correction'],
[8,'A pre-site brief could combine today’s supplier and client commitments','Stale receivables can look like a current cash position','Use chosen pre-site timing and distinguish recorded promises from confirmed cash'],
[7,'One accountable Rodo can carry context across a long project','Character or role changes may imply separate experts really reviewed the job','Keep compact optional identity and a factual list of actual work'],
[7,'A temporary variation comparison can connect margin and timing','A changing layout makes quick site updates harder to learn','Keep capture fixed and open a pinned variation template only when requested'],
[9,'Capture-before-review fits a spoken extra-work update during site rounds','Unreviewed notes could accumulate while owner keeps working','Give a visible saved receipt and batch only the few changes affecting active commitments'],
[6,'Approved supplier emails could reduce retyping shipment changes','Informal site agreements are absent from email and matching may be wrong','Limit source to one supplier inbox; show missing site coverage and keep manual voice capture'],
[8,'Site photo or quotation can anchor requested variation evidence','A photo rarely proves customer approval of price','Keep quote, request and written approval as separate evidence states'],
[7,'A shared variation decision could coordinate manager, owner and subcontractor','Real identity/permissions work and partner uptake may delay value','Start solo decision record; later restrict site manager to project facts without finance'],
[7,'A bounded margin scenario can compare accepting or deferring extra work','Estimated labour and unapproved variation revenue can create false certainty','Use explicit cost ranges, approval condition and a simple linear comparison']
],
'P02':[
[6,'One next decision may help a founder overwhelmed by tactical work','A single card conceals portfolio tradeoffs across runway, churn and fundraising','Expose complete queue and a fast route to inspect competing priorities'],
[8,'One multi-intent message can connect funding delay and customer churn','Chat alone is slower than comparing numeric assumptions','Provide outcome ledger, keyboard search and an optional deterministic scenario view'],
[7,'Dated change summary can reduce checking several systems','Generic digests duplicate existing metrics review','Allow a narrow watch such as enterprise concentration and identify sources not connected'],
[6,'Continuity across fundraising work is useful','A companion desk may look like another general AI chat','Demonstrate durable source-linked business facts and quiet abstract mode'],
[8,'Intent-generated comparison suits runway and concentration questions','Unvalidated widgets can conceal computation or access assumptions','Use inspectable formula templates, stable controls and pinned preferred view'],
[7,'Quick notes can capture investor updates without opening a planning module','A reconciliation inbox can duplicate Slack and existing issue intake','Allow small batches and link rather than replicate external tasks'],
[8,'Scoped events can keep subscription and funding evidence fresher','Startup has many sources; setup and correction may exceed saved effort','Trial one read-only source with budget, revocation, failure indicators and total-effort diary'],
[7,'Contracts and investor emails can ground assertions','Artifact-first entry is excessive for simple numerical updates','Offer direct text and keyboard entry equally; show exact extraction sources'],
[8,'A decision record can align cofounder assumptions and approvals','A new room risks becoming another collaboration destination','Deep-link one decision into existing workflow; retain private fundraising notes'],
[9,'Versioned what-if branches directly support funding delay and hiring choices','A persuasive forecast could be mistaken for causal prediction','Restrict to explicit cash assumptions and deterministic sensitivity; show no bank-runway claim without bank inputs']
],
'P03':[
[7,'A single ad-spend or supplier decision can focus a busy retailer','Ranking may ignore returns lag or seasonal stock constraints','Show included costs, missing return data and access to other pending decisions'],
[7,'Plain conversation can describe returns, stock and advertising together','Transcribing figures duplicates commerce admin work','Accept screenshot/sheet and turn the message into editable extracted totals'],
[8,'A finite trading brief can link cost changes to one decision','A margin summary with old ad or return data can mislead','Display source dates separately and suspend advice when material inputs are absent'],
[6,'A consistent assistant can retain product-cycle context','Character identity offers little advantage over existing commerce tools','Keep identity subtle and lead with verifiable changed inputs'],
[8,'A temporary unit-economics view can compare ad-spend alternatives','Generated layouts may obscure what is included in margin','Pin a fixed contribution template with visible returns, fulfilment and ad inputs'],
[8,'Quick screenshots and notes fit warehouse visits','Import review could create more work than the commerce report','Review only decision-relevant totals and deduplicate already imported orders'],
[8,'A permissioned commerce source reduces repeated entry','Order feeds do not prove bank settlements or complete costs','Read-only trial, clear coverage and separate order/payment/cash states'],
[9,'Source-linked screenshot and sheet review fits current working habits','Customer addresses may be uploaded unnecessarily and OCR may misread totals','Provide crop/redaction, exact source reference and field-level correction'],
[6,'A scoped supplier/fulfilment decision can clarify ownership','External partner adoption and customer privacy add friction','Owner-only decision first; later share minimum logistics context'],
[8,'Bounded what-if comparison can test return rates against ad budget','Speculative conversion rates may look more certain than actual costs','Separate observed cost from assumed rate; show sensitivity and no predicted sales certainty']
],
'P04':[
[9,'One renewal or missed-class next step fits a gap between sessions','A poorly ranked item could hide rent pressure','Show all urgent items with a simple Why this first link'],
[6,'Talking is familiar and can capture a quick coaching update','An open chat may demand long explanations and scrolling','Offer quick replies and a short saved outcome before another question'],
[7,'A brief before the first class can surface renewals','Daily check-ins during coaching become intrusive','Let owner choose weekdays/time, snooze easily and opt for weekly use'],
[5,'Recognisable continuity may make asking for help easier','Cartoon activity may reduce professional confidence for an AI sceptic','Abstract quiet mode; real completed/waiting state labels; no emotional language'],
[5,'A focused renewal comparison can occasionally help','Changing controls require relearning during rushed use','Use a fixed membership decision template and stable quick actions'],
[9,'Thumb-reachable short capture suits class turnover','Deferred review could pile up at the end of an exhausting day','Limit review to material ambiguity and keep simple updates one-preview approvals'],
[4,'Booking events might reduce repeat updates','Integration setup and member-data concern outweigh early value','Prove manual capture value first; later read only minimal booking totals with explicit consent'],
[6,'A receipt photo can help occasional repair or equipment updates','Artifact-first approach is unnecessary for most class events','Keep text/voice primary for this owner and photos optional'],
[5,'A named responsibility record can clarify a coach follow-up','New team accounts are a burden for part-time coaches','Retain owner-managed responsibilities honestly; introduce scoped acknowledgement only if tested useful'],
[4,'A simple rent-versus-renewal scenario may support a rare decision','Branch terminology and assumptions feel like financial administration','Use one plain two-option comparison with rough figures and no simulation field']
],
'P05':[
[6,'One installation decision can cut daily noise','A single card can conceal several hardware dependencies','Expose linked affected jobs and an expandable dependency list'],
[7,'Mixed installation/support stories can be captured naturally','Serial numbers and device references are awkward in prose','Attach redacted documents and extract only relevant non-secret identifiers'],
[7,'A supplier and install-commitment brief can reduce checks','Public vendor news may not apply to the owner’s shipment','Separate market signals, actual order evidence and technician updates'],
[6,'A continuing assistant can remember installation constraints','Multiple character roles may imply specialists checked safety or security','One named AI identity with explicit capability and source boundaries'],
[9,'Temporary dependency and alternative-supplier views suit technical planning','Arbitrary generated dependencies may look technically validated','Use typed dependencies with source references and owner-confirmed links'],
[8,'Photo/text capture fits surveys and commissioning visits','Sensitive home details may remain in local drafts','Redaction, explicit retention and no credentials in capture; visible review receipt'],
[8,'Permissioned supplier messages could surface lead-time changes early','Source access can inadvertently expose customer networks or credentials','One narrow supplier source, secret exclusion, revocation and coverage display'],
[9,'Documents and equipment photos ground hardware dependency claims','OCR of serials and model names can confuse similar devices','Show source crop and allow exact string correction; do not infer compatibility'],
[8,'A scoped decision can coordinate installer and procurement roles','Weak permissions could expose customers’ homes and private costs','Server-enforced job scope before team launch; exclude access secrets entirely'],
[8,'Explicit branches can compare substitute hardware and timing','Technical compatibility and causal failure risks are not established by language models','Use verified constraints and deterministic timing/cost scenarios; no autonomous compatibility decision']
],
'P06':[
[7,'A single client-scope decision can cut through scattered agency updates','One card may hide conflicts across several simultaneous retainers','Provide full queue grouped by client and a visible audience boundary'],
[9,'A long client story can become distinct approved scope and commitments','Outcomes may still disappear in overlapping threads','One named client/task boundary plus durable outcome ledger and strong search'],
[7,'A digest can recover missed commitments before meetings','A broad morning brief may duplicate Slack notifications','Summarise only new consequential changes and allow per-client scope'],
[7,'Continuity and an active-goal ledger fit ongoing client campaigns','Warm companion tone may blur drafts with real delegated work','Show true task receipts and a single professional identity'],
[8,'Intent views can compare workload, scope and payment exposure','Frequent generated layouts add cognitive switching across clients','Pin repeatable campaign/scope view; preserve consistent approval controls'],
[8,'Quick post-call notes are better than separate project/task forms','Review queue could duplicate existing project management intake','Link to existing task and show duplicate suggestions before creating records'],
[8,'Meeting and messaging events can reduce manual commitment capture','Cross-client messages and ambiguous promises increase matching risk','Client-scoped sources, private boundaries, deduplication and review before assignment'],
[7,'Annotated brief or call recap can ground scope changes','Artifact collection may overcapture confidential client material','Minimum-context excerpts and source permissions; direct text remains available'],
[8,'Shared decisions can make client scope and freelancer responsibility explicit','Another team room competes with existing collaboration tools','Use a concise decision document linked from current channels, no compulsory new task system'],
[6,'A bounded staffing or retainer scenario can guide occasional choices','Routine agency updates do not justify branch management','Use only for a named strategic decision with cost assumptions and owner-chosen review date']
],
'P07':[
[9,'One practical repair or supplier next step suits service pressure','A single ranked item could hide the next critical bill','Show next commitments and missing facts without forcing a full dashboard'],
[5,'Arabic voice can express an operational story naturally','Long turn-taking and English financial language interrupt service','Short bilingual replies, transcript correction and no repeated interview'],
[6,'An off-service briefing could surface supplier commitments','Daily briefing risks becoming another duty during meal preparation','User chooses quiet window and frequency; show freshness and no guilt for silence'],
[5,'A stable name may lower intimidation for an AI newcomer','A character can feel childish or suggest human attention that is absent','Optional small character, plain professional wording and actual state text'],
[4,'A repair-cost choice may benefit from a clear comparison','Adaptive canvases and navigation labels add learning burden','One fixed cost/commitment card in Arabic with large labelled actions'],
[9,'Receipt and short voice capture match existing phone habits','Deferred review may never happen after late service','Save original safely; one essential amount/status question; small review batch at chosen time'],
[4,'Supplier events could eventually reduce phone re-entry','Email integrations miss messaging/paper purchases and require setup','Do not lead with connectors; test manual capture first and identify unsupported sources'],
[9,'Photographing an emergency repair receipt is a familiar action','Poor light or VAT confusion can change the recorded total','Source crop, total/tax distinction and manual unknown/payment correction'],
[4,'An accountable manager decision could help handoffs','New accounts, permissions and approval ceremony slow a tiny restaurant','Keep owner-managed action record initially; add narrowly scoped manager access only after validation'],
[3,'A plain repair-versus-delay comparison may occasionally help','Branching scenarios look like extra financial work during service','Use a linear two-option decision and explicit unknowns; never predictive food-safety advice']
],
'P08':[
[7,'A single current disruption gives a dispatcher immediate focus','Several delayed routes may be urgent at once','Show affected-route count and all time-critical exceptions; no hidden ranking'],
[5,'Short voice updates can describe a breakdown hands-free when safely stopped','Long threads and weak coverage interrupt capture','Offline draft, concise status and task-specific summary; no driving interaction assumption'],
[7,'A pre-dispatch brief can summarise known route commitments','Late-arriving reports can make a morning summary inaccurate','Display event and received time; recheck material changes after connectivity returns'],
[5,'A continuous work ledger can make outstanding follow-ups visible','Companion features do not solve network and dispatch constraints','Prioritise true job state, unsynced markers and quiet operational tone'],
[5,'An incident-specific view can show affected deliveries','Generated layouts are risky for repeated time-sensitive actions','Fixed incident template with stable controls and low-data fallback'],
[9,'Durable quick capture directly solves interrupted dispatch updates','Retry duplication and local sensitive notes need reliable lifecycle','Idempotent server receipts, queued state, retained draft and explicit conflict resolution'],
[7,'Permissioned vehicle/dispatch events could reduce manual checks','Tracking creates worker privacy and integration reliability concerns','Explicit scope, no passive tracking assumption, revocation and manual incident fallback'],
[7,'A photo or delivery document can ground an incident','Large media uploads fail on weak coverage','Compress only with consent, show upload state, allow text-first detail and later attachment'],
[7,'Scoped dispatcher decisions can clarify assignment and acknowledgement','A proposed task is not an instruction received by a driver','Separate proposed/assigned/acknowledged and test actual identities before team launch'],
[5,'A bounded replacement-van decision can compare costs and lateness','Dynamic route optimization would imply capabilities beyond this concept evidence','Limit to explicit cost/timing comparison; no autonomous routing or dispatch claim']
],
'P09':[
[6,'One next decision may help prioritise a consulting engagement','Single-card focus omits evidence nuance and strategic alternatives','Easy evidence drawer and complete decision list; no forced minimalism'],
[8,'Long written context and named threads suit reflective work','Summaries can erase contractual qualifiers or private partner views','Keep source-linked outcomes, verbatim evidence access and explicit private scope'],
[7,'A quiet chosen-time brief can support return after deep work','Push interruptions and simplified risk wording can break concentration','Weekly or on-demand mode and source dates beside each consequential claim'],
[5,'Continuity across strategy work is valuable','Personality may reduce professional credibility or imply confidante status','Abstract identity, silent default, inspectable memory and no emotional dependence'],
[8,'Temporary evidence/option views suit strategic comparisons','Generated components may hide assumptions or inaccessible reading order','Constrained semantic templates, keyboard order and stable pinned layouts'],
[7,'Short notes can preserve decisions between client calls','Casual capture on shared devices may leak confidential detail','Explicit business/private scope, redaction and manageable review queue'],
[4,'A narrowly permissioned document source may reduce repeat explanation','Broad background reading conflicts with client confidentiality','Start manual source selection; any connector must be explicitly scoped, audited and revocable'],
[9,'Source-first comparison matches document-led advisory work','Uploaded contracts can include unrelated confidential identities','Redaction, minimum excerpts, preserved source version and accessible field verification'],
[8,'A scoped advisor decision record supports rigorous review','Private notes and client finance cannot inherit broad team access','Server-enforced private/shared scopes and time-bounded reviewer access before launch'],
[9,'Versioned assumptions and reversible alternatives match strategic consulting','Polished counterfactual visuals may overstate causal evidence','Require deterministic bounded models, alternatives table and clear assumptions; causal twins remain speculative']
],
'P10':[
[9,'One plain next step lowers the need to learn business software','Hidden controls can be hard to discover without technical confidence','Visible Tell Rodo, See what is saved and Show all labels in preferred language'],
[6,'Familiar informal voice/text can replace unfamiliar forms','Open prompt and long replies require knowing what to ask','Offer concrete examples, short choice questions and audible/text recap'],
[5,'A short chosen-time question can recover a missed update','Daily briefing language may feel like a demand to maintain records','Weekly or no proactive mode; no-guilt return and familiar language'],
[6,'A recognisable name may help continuity across family use','A companion can be mistaken for a person or create dependency','Explicit AI identity, no loyalty language and a shared-device privacy mode'],
[3,'A temporary view could simplify a rare decision if well constrained','New layouts and terms undermine learning','Stable linear templates; avoid asking owner to manage canvases or pins'],
[8,'Short voice capture fits a shop-counter update','Unreviewed ambiguous names can leave important promises unresolved','One simple Ali/date question; separate saved note from confirmed business fact'],
[2,'Automatic source capture could theoretically reduce administration','Setup, permissions and family-device access exceed this owner’s current tolerance','Defer until a useful manual habit exists; assisted setup plus clear pause and access review'],
[6,'Photographing a paper note is familiar','Handwriting and similar names can be misread; technical extraction preview is confusing','Large source crop, short bilingual confirmation and spoken amount/name read-back'],
[4,'Family responsibility can be recorded in plain language','Real accounts and permission concepts may overwhelm shared-device habits','Simple named access only after comprehension tests; sign-out and private-finance protection first'],
[2,'A plain compare-two-options question may help an important purchase','Branches and assumptions feel like unfamiliar analysis work','Keep one familiar choice and explain uncertainty aloud; no field or simulation metaphor']
]
}
headers=['Persona_ID','Business_Type','Concept_ID','Concept_Name','Fit_Score_1_to_10','Fit_Rationale','Likely_Friction','Required_Adaptation_Or_Condition','Real_Customer_Validation_Probe','Evidence_Type']
out=[]
for person in personas:
 cells=fit[person['id']];assert len(cells)==10
 for c,cell in zip(concepts,cells):
  score,value,friction,condition=cell
  out.append(dict(zip(headers,[person['id'],person['business_type'],c['Concept_ID'],c['name'],score,value,friction,condition,'Counterbalance this concept against a plain capture/decision baseline while attempting: '+person['daily_scenario']+'. Measure correct key fields, completion, total effort including correction, comprehension and audience awareness.','SIMULATED ROUND 6 FIT HYPOTHESIS — no real participant, task outcome, vote or measured preference'])))
with (P/'21_persona_concept_evaluation.csv').open('w',encoding='utf-8',newline='') as f:
 w=csv.DictWriter(f,fieldnames=headers);w.writeheader();w.writerows(out)
result={'round':6,'prerequisites':'Round1 persona/team first impressions locked; Round4 full concepts and Round5 15 simulated conflicts read before this evaluation.','method':'100 explicit persona-by-concept hypotheses, not customer votes, independent samples or empirical scores. Higher 1–10 means stronger likely fit for that persona’s specified workflow, subject to stated conditions. No arithmetic winner or preference majority used.','evaluations':out,'synthesis_exceptions':[
{'point':'No single home composition fits every owner','evidence':'P02/P05/P09 require access to dependencies, alternatives and evidence; P04/P07/P10 prefer one plain next step','adaptation':'Now starts concise but always exposes full attention list, missing coverage and optional evidence/compare view; allow pinned view without changing core navigation'},
{'point':'Fast capture does not mean silent inference','evidence':'P01 scope approval, P03 refund costs, P07 receipt total, P10 Ali/date ambiguity','adaptation':'Rodo saves a note receipt, distinguishes pending interpretation and asks only consequential clarification before verified record change'},
{'point':'A daily briefing is not a universal habit','evidence':'P04 teaches during two peaks, P07 has service windows, P09 protects deep work, P10 resists daily record upkeep','adaptation':'Now can be on-demand, weekly or timed by owner; no guilt after silence; Memory shows last confirmed facts'},
{'point':'Voice and photos are complementary optional paths','evidence':'P01 uses noisy site voice, P03 screenshots, P07 receipt photos, P09 quiet written evidence, P10 familiar-language voice','adaptation':'Fixed labelled capture actions, denied-permission fallback and editable text; do not force voice-first or artifact-first for every task'},
{'point':'Connectors need segment-specific proof of saved total effort','evidence':'P02/P03/P05/P06 may benefit; P07/P10 setup and privacy costs are high; P09 has confidentiality constraints','adaptation':'Manual loop stands alone. Later trial one scoped read-only source with revocation, source coverage and setup/correction effort included'},
{'point':'Team coordination requires identities and enforceable access','evidence':'P01 manager financial boundaries, P05 home-security detail, P06 client separation, P09 private advisor notes, P10 shared device','adaptation':'Solo decision ledger first; no invitations/private-shared promises until server retrieval and write scopes are tested'},
{'point':'Strategic comparisons should be earned by the decision','evidence':'P02/P09 may benefit from bounded scenarios; P07/P10 likely struggle with branch metaphors','adaptation':'Rodo offers a plain two-option comparison when useful, preserves deterministic assumptions and provides a linear alternative; no causal twin claim'}
],'strongest_crossindustry_test_candidates':['C01 One Decision with complete-queue/evidence fallback','C06 Pocket Relay with small review batches and authoritative receipts','C02 Business Conversation as optional natural input with durable outcomes rather than transcript-only home'],'selective_candidates':['C08 Evidence Lens for document/photo-heavy tasks','C05 Intent Canvas for bounded comparisons with fixed navigation','C03 Morning Dispatch only at owner-selected cadence'],'do_not_generalise':['C07 Permissioned Autopilot adoption across technical ability and confidentiality needs','C09 team collaboration before identity/permission groundwork','C10 branch-first interaction or causal prediction for all owners']}
(P/'data/persona_concept_evaluation.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
print('Round6:',len(out),'unique pairs; no aggregate winner')
