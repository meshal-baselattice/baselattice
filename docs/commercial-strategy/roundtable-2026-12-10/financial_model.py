"""Reproduce the illustrative AED model. Python 3 standard library only.

Run: python3 financial_model.py
All scenarios are assumptions, not forecasts or actual BaseLattice accounts.
Revenue excludes VAT; operating profit is before tax, financing and depreciation.
"""
import csv
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent
COUNTS = [10, 50, 100, 500, 1000, 10000]
PRICES = [49, 99, 199, 299, 499]
SCENARIOS = {
    'Conservative': dict(price=199, ai=25, research=10, infra=5, notifications=2,
                         integrations=4, support_hours=.8, support_rate=50,
                         churn=.06, net_growth=.01,
                         marketing=[500, 1000, 2000, 10000, 20000, 200000]),
    'Expected': dict(price=299, ai=12, research=4, infra=3, notifications=1,
                     integrations=2, support_hours=.3, support_rate=50,
                     churn=.025, net_growth=.03,
                     marketing=[0, 250, 750, 5000, 10000, 100000]),
    'Optimistic': dict(price=499, ai=8, research=3, infra=2, notifications=1,
                       integrations=1, support_hours=.16, support_rate=50,
                       churn=.01, net_growth=.05,
                       marketing=[0, 250, 500, 3000, 7000, 70000]),
}
SALES_HOURS = [20, 30, 40, 100, 180, 1500]
SALES_RATE = 100
FIXED = [7500, 7500, 7500, 20000, 35000, 250000]
OPENING_CASH = 60000
SETUP_CASH = 6000
PAYMENT_RATE = .029 + .007
PAYMENT_FLAT = 1
SCHEMA = 'Scenario,Paying_Customers,Monthly_Price,MRR,ARR,Variable_Cost_Per_Customer,Total_Variable_Cost,Fixed_Cost,Gross_Profit,Gross_Margin,Operating_Profit,Break_Even_Customers,Assumptions'.split(',')

def write_csv(name, fields, rows):
    with (ROOT / name).open('w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction='raise')
        w.writeheader()
        w.writerows(rows)

def unit_cost(s, price):
    return sum(s[k] for k in ['ai', 'research', 'infra', 'notifications', 'integrations']) + s['support_hours'] * s['support_rate'] + price * PAYMENT_RATE + PAYMENT_FLAT

def calculate(name, n, price=None):
    s = SCENARIOS[name]
    price = s['price'] if price is None else price
    i = COUNTS.index(n)
    v = unit_cost(s, price)
    cm = price - v
    mrr = n * price
    gp = n * cm
    fixed, marketing = FIXED[i], s['marketing'][i]
    op = gp - fixed - marketing
    gross_adds = n * (s['churn'] + s['net_growth'])
    sales_labor = SALES_HOURS[i] * SALES_RATE
    cash_cac = marketing / gross_adds
    loaded_cac = (marketing + sales_labor) / gross_adds
    # Non-delivery founder pay in FIXED includes founder sales labor at small scale.
    # Above that, sales labor must fit within fixed payroll; it is allocated for CAC,
    # never deducted twice from operating profit.
    assert sales_labor <= fixed
    ltv = cm / s['churn']
    return dict(Scenario=name, Paying_Customers=n, Monthly_Price=price,
                MRR=mrr, ARR=mrr*12, Variable_Cost_Per_Customer=round(v, 4),
                Total_Variable_Cost=round(n*v, 4), Fixed_Cost=fixed,
                Gross_Profit=round(gp, 4), Gross_Margin=round(cm/price, 6),
                Operating_Profit=round(op, 4),
                Break_Even_Customers=math.ceil((fixed+marketing)/cm) if cm > 0 else 'Not achievable: negative unit contribution',
                Marketing=marketing, ARPC=price, Payment_And_Billing_Cost=round(price*PAYMENT_RATE+1, 4),
                Monthly_Logo_Churn=s['churn'], Annual_Logo_Retention=(1-s['churn'])**12,
                Assumed_Net_Monthly_Growth=s['net_growth'], Gross_New_Customers_Assumption=gross_adds,
                Cash_CAC=cash_cac, Sales_Labor_Allocation=sales_labor, Fully_Loaded_CAC=loaded_cac,
                Gross_Profit_LTV=ltv, Capped_36M_Gross_Profit_LTV=cm*(1-(1-s['churn'])**36)/s['churn'],
                LTV_To_Loaded_CAC=ltv/loaded_cac if loaded_cac else 'Undefined',
                Loaded_CAC_Payback_Months=loaded_cac/cm if cm > 0 else 'Not achievable',
                Contribution_Per_Customer=cm, Contribution_Margin=cm/price,
                Contribution_After_Marketing=gp-marketing,
                Monthly_Burn=max(0, -op), Starting_Cash_After_Setup=OPENING_CASH-SETUP_CASH,
                Steady_State_Runway_Months=(OPENING_CASH-SETUP_CASH)/(-op) if op < 0 else 'No burn at this snapshot',
                Support_Hours_Per_Month=n*s['support_hours'])

def main():
    rows = []
    metrics = []
    sensitivity = []
    for name, s in SCENARIOS.items():
        for n in COUNTS:
            r = calculate(name, n)
            assumptions = (
                f'Illustrative AED; VAT excluded; price and costs unvalidated; AI {s["ai"]}; '
                f'research {s["research"]}; infra {s["infra"]}; notifications {s["notifications"]}; '
                f'integrations {s["integrations"]}; delivery support {s["support_hours"]}h x AED50; '
                f'payments 3.6% + AED1; fixed includes non-delivery founder/payroll; '
                f'marketing {r["Marketing"]} deducted separately; onboarding excluded from MRR and covered by separate fee/budget; '
                'gross margin decimal; break-even holds this row fixed cost and marketing constant; '
                'runway holds customer count constant and is in financial_metrics.csv; no free credits assumed'
            )
            rows.append({**{k:r[k] for k in SCHEMA if k != 'Assumptions'}, 'Assumptions':assumptions})
            metrics.append(r)
            for price in PRICES:
                sensitivity.append(calculate(name, n, price))
    write_csv('04_financial_scenarios.csv', SCHEMA, rows)
    write_csv('financial_metrics.csv', list(metrics[0]), metrics)
    write_csv('pricing_sensitivity.csv', list(sensitivity[0]), sensitivity)
    # A separate expected 12-month cash path: explicit gross adds and churn.
    # Fractional expected accounts are a model device, never customer promises.
    adds = [0, 2, 3, 5, 3, 3, 6, 7, 8, 10, 12, 15]
    # First ten unique businesses: five, three, then two onboarded. Early paid
    # additions convert from those trial businesses, so setup is not charged twice.
    unique_setups=[5,3,2,0,3,3,6,7,8,10,12,15]
    free_cohort=[5,6,5,0,0,0,0,0,0,0,0,0]
    cash = OPENING_CASH-SETUP_CASH
    n = 0.0
    cashflow = []
    for month, gross in enumerate(adds, 1):
        opening_n = n
        lost = opening_n*.025
        n = opening_n-lost+gross
        avg_n = (opening_n+n)/2
        fixed = 7500
        marketing = 0 if month <= 3 else 500
        rev = avg_n*299
        cogs = avg_n*unit_cost(SCENARIOS['Expected'], 299)
        trial_cogs=free_cohort[month-1]*unit_cost(SCENARIOS['Expected'],299)
        operating = rev-cogs-trial_cogs-fixed-marketing
        # New-account setup delivery: 2h at AED50 + AED12 AI = AED112.
        # Onboarding fee is zero for this conservative cash path (waived).
        onboard = unique_setups[month-1]*112
        closing = cash+operating-onboard
        cashflow.append(dict(Month=month, Opening_Paying_Customers=opening_n,
                             Gross_Additions=gross, Expected_Churned_Customers=lost,
                             Closing_Paying_Customers=n, Average_Billable_Customers=avg_n,
                             MRR_At_Month_End=n*299, Subscription_Cash_Collected=rev,
                             COGS=cogs, Free_Cohort_Customers=free_cohort[month-1],
                             Free_Cohort_Delivery_Cost=trial_cogs,
                             Unique_Business_Onboardings=unique_setups[month-1],
                             Fixed_Operating_Cost=fixed, Marketing=marketing,
                             Onboarding_Cash_Cost=onboard, Onboarding_Revenue=0,
                             Net_Cash_Flow=operating-onboard, Opening_Cash=cash,
                             Closing_Cash=closing, Funding_Assumed=0,
                             Assumptions='Half-month paid revenue; explicit free cohort and unique setup costs; initial10 are5/3/2 unique onboardings; paid additions first4months convert from trial; free trials end only as agreed; no existing90day promise changed; later paid starts require reforecast; same-month collection; paid founder/delivery; no taxes/capex beyond setup; unvalidated additions'))
        cash = closing
    write_csv('monthly_cashflow.csv', list(cashflow[0]), cashflow)
    downside=[]
    downside_cash=OPENING_CASH-SETUP_CASH
    downside_n=0.0
    for month, planned in enumerate(adds, 1):
        opening_n=downside_n
        gross=planned*.5
        lost=opening_n*.06
        downside_n=opening_n-lost+gross
        average=(opening_n+downside_n)/2
        revenue=average*199
        cogs=average*unit_cost(SCENARIOS['Conservative'],199)
        marketing=0 if month<=3 else 500
        unique_new=[5,3,2,0,1.5,1.5,3,3.5,4,5,6,7.5][month-1]
        trial_count=[5,7,8,0,0,0,0,0,0,0,0,0][month-1]
        trial_cost=trial_count*unit_cost(SCENARIOS['Conservative'],199)
        onboarding=unique_new*125
        net=revenue-cogs-trial_cost-7500-marketing-onboarding
        downside.append(dict(Month=month,Opening_Paying_Customers=opening_n,
                             Gross_Additions=gross,Expected_Churned_Customers=lost,
                             Closing_Paying_Customers=downside_n,Revenue=revenue,COGS=cogs,
                             Free_Cohort_Customers=trial_count,Free_Cohort_Delivery_Cost=trial_cost,
                             Unique_Business_Onboardings=unique_new,
                             Fixed_Operating_Cost=7500,Marketing=marketing,
                             Onboarding_Cash_Cost=onboarding,Net_Cash_Flow=net,
                             Opening_Cash=downside_cash,Closing_Cash=downside_cash+net,
                             Assumptions='Downside: half paid gross adds; initial10 unique businesses still onboarded5/3/2; explicit free delivery and no duplicate setup for conversions; AED199; conservative cost;6% churn; paid founder/delivery; no automatic funding or stop; honour actual free promises and reforecast if longer'))
        downside_cash+=net
    write_csv('monthly_cashflow_downside.csv',list(downside[0]),downside)
    churn_sensitivity=[]
    for price in PRICES:
        for churn in [.01,.025,.06]:
            for hours in [.16,.3,.8,1.5]:
                varied={**SCENARIOS['Expected'],'support_hours':hours,'churn':churn}
                v=unit_cost(varied,price)
                cm=price-v
                churn_sensitivity.append(dict(Monthly_Price=price,Monthly_Churn=churn,
                    Support_Hours_Per_Customer=hours,Variable_Cost=v,Gross_Margin=cm/price,
                    Contribution_Per_Customer=cm,Annual_Logo_Retention=(1-churn)**12,
                    Simple_Gross_Profit_LTV=cm/churn,
                    Break_Even_At_Fixed_8250=math.ceil(8250/cm) if cm>0 else 'Not achievable'))
    write_csv('churn_support_sensitivity.csv',list(churn_sensitivity[0]),churn_sensitivity)
    assumptions = dict(currency='AED', checked='2026-12-10', scenarios=SCENARIOS,
                       customer_counts=COUNTS, tested_prices=PRICES, fixed_costs=FIXED,
                       sales_hours=SALES_HOURS, sales_hourly_value=SALES_RATE,
                       payment_rate=PAYMENT_RATE, payment_flat=PAYMENT_FLAT,
                       opening_cash=OPENING_CASH, one_time_setup=SETUP_CASH,
                       usd_to_aed=3.6725,
                       fixed_small_scale=dict(platform_minimum=400, tools=200, admin_accounting=250,
                                              security_legal_reserve=400, contingency=250,
                                              non_delivery_founder_compensation=6000),
                       fixed_capacity_notes='At 500: AED20k; 1k: AED35k; 10k: AED250k including engineering/admin/sales payroll; support remains variable. Vendor quotes and staffing validation required.',
                       lifetime_value_warning='Geometric churn approximation; no expansion or discounting; 36-month version shown. Not reliable with a ten-business cohort.',
                       gross_profit_definition='Revenue less variable paid delivery COGS; fixed platform baseline classified as opex for management modeling, not audited SaaS accounting.',
                       runway_warning='Snapshot runway differs from monthly cashflow; upfront annual subscriptions excluded; negative cash means funding gap, never automatic funding.',
                       cashflow_gross_adds=adds)
    assumptions['cashflow_free_cohort']=free_cohort
    assumptions['cashflow_unique_setups']=unique_setups
    (ROOT/'financial_assumptions.json').write_text(json.dumps(assumptions, indent=2)+'\n', encoding='utf-8')
    print(json.dumps(dict(scenario_rows=len(rows), sensitivity_rows=len(sensitivity),
                          expected_unit=calculate('Expected', 100),
                          minimum_cash=min(r['Closing_Cash'] for r in cashflow),
                          ending_cash=cash, ending_customers=n), indent=2))

if __name__ == '__main__':
    main()
