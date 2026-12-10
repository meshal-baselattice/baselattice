BASELATTICE COMMERCIAL STRATEGY ROUNDTABLE
As of 10 December 2026 (Asia/Dubai)

START HERE
Open index.html in a browser. It is an offline report, not a deployed website.
The report contains all twenty requested strategic conclusions, the six-round
moderator synthesis, tables, sources and separate downloadable CSV links.
expert_roundtable.html organises all ninety simulated lenses into six rounds.
data_browser.html embeds all eighteen required datasets with local search.
financial_model.html is an editable, local-only illustrative calculator.

The named individuals did not participate. Public principles inform analytical
lenses, never quotations, endorsements or private opinions. The ninety separately
framed analyses are simulations, not independently observed market evidence.

DELIVERABLES
01 through 18 use the exact requested filenames and headers. CSV04 contains
three scenarios x six paying-account counts = eighteen snapshots. The separate
financial_metrics.csv preserves the required CSV04 schema while supplying ARPC,
marketing, CAC, sales-labour allocation, LTV, churn, contribution, payback, support
capacity and snapshot runway. pricing_sensitivity.csv contains all five requested
prices across three workloads and six sizes (ninety combinations).
churn_support_sensitivity.csv contains sixty price/churn/support combinations.
monthly_cashflow.csv and monthly_cashflow_downside.csv model timing, free cohort
delivery, unique onboarding costs, founder compensation and cash separately.

CSV FORMAT
UTF-8 with BOM (still UTF-8; convenient for Excel), RFC4180-compatible quoting,
CRLF records. Open using a CSV-aware spreadsheet importer. Money is AED unless a
field explicitly says USD or another original currency. Gross_Margin in CSV04 is
a decimal fraction, not a percentage string. Financial calculations retain more
precision than report displays. No numerical price, workload, funnel, growth,
churn, budget, success threshold or model cash balance is a validated forecast.

REPRODUCE (Python 3 standard library; no dependency install)
Run from this directory in order:
  python3 financial_model.py
  python3 build_strategy_data.py
  python3 build_expert_reviews.py
  python3 build_landscape.py
  python3 build_sources.py
  python3 build_report.py
  python3 verify_pack.py

Browser checks and screenshots are in browser-verification.json and evidence/.
They cover offline Chrome at 320, 390 and 1440px, panel/data filtering, financial
edge cases and edited CSV export. They do not validate the application itself.

The HTML report prose lives in strategy_content.html. The CSV content is authored
in the three build-data scripts; the HTML views are generated from those files.
Financial formulas and inputs are in financial_model.py and the generated
financial_assumptions.json. Edit model inputs in the Python source to regenerate
the whole pack; editing the JSON alone does not change generated numbers.
The browser calculator exports its edited inputs/results separately and does not
silently overwrite the scenario CSVs.

MODEL INTERPRETATION
Expected price AED299; variable delivery AED48.764; unit contribution AED250.236.
Expected fixed AED7500 includes AED6000 non-delivery founder compensation.
At AED750 marketing, local break-even is thirty-three active payers. Delivery
support is variable (0.3h at AED50/account/month). Sales labour is allocated from
fixed compensation/payroll for loaded CAC, not deducted twice. At larger sizes,
assumed fixed payroll rises and support hours are explicitly calculated.
Shared platform minimum is opex in this management model. Moving AED400 into
COGS changes reported GM, not operating profit. This is not an audited accounting
classification. The report shows the effect. Fixed-cost allocations, payroll and
vendor quotes require actual validation. Setup fees/services never enter MRR.

The monthly expected path assumes ten unique learning onboardings in months1-3,
early separately agreed paid conversion where promises allow, and no duplicate
setup cost on conversion. Actual ninety-day free promises must be honoured.
If they delay conversion, reforecast cash; do not use the illustrative paid-start
schedule as authority to change an agreement. Free-user delivery is not zero.

Snapshot runway holds current customers constant; monthly cashflow changes them.
The illustrative AED60000 opening cash is not the founder's known cash balance.
One-time setup AED6000 is a planning reserve, not a licence/legal/security quote.
Entity formation, visas, insurance, major remediation and tax may add costs.
No credits, external financing, enterprise contract or acquisition proceeds are
assumed. A positive monthly cash flow does not recover cumulative investment.

RESEARCH LIMITATIONS
The source records include official pages, dated historical material, selected
secondary reviews, local product evidence and explicit retrieval gaps. Source
facts and programme routes are checked at the stated date; fund interest,
partnership interest, strategic gaps, acquirer intent and future availability
are not established. Some prices rendered dynamic or locale-specific states;
those ambiguities are retained. Some programme eligibility details could
not be verified and are marked as such rather than invented. Do not interpret a
ranked shortlist as all entries being fully eligible or currently open.

No actual customer interviews, bills, revenue, cash balance, contracts or legal
entity details were supplied. No comparative hands-on competitor test was run.
The initial segment follows the local founder product-owner direction and is
still a market hypothesis. Source-backed problem prevalence is not evidence of
BaseLattice demand or efficacy. Ten self-selected customers cannot establish
population benchmarks or reliable causal loss prevention.

The public homepage was not retrievable through the research tool; no outage
conclusion is made. Official Odoo pages were not retrievable and Xero developer
eligibility text was JavaScript-only. Programme conflicts and expired deadlines
are explicitly recorded. Confirm current terms before applying or contracting.

WORKSPACE SCOPE
Research documentation only. No application code, pricing configuration, customer
terms, deployment, commit, external messages, applications or public publication.
Existing unrelated working-tree changes are preserved.
