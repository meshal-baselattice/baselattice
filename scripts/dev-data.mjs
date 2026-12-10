/* Sample data for the local test servers (scripts/dev.mjs). Made-up businesses only. */
export const SAMPLE_PLAN = {
  business_name: 'Sara Bakes', one_line: 'Win cafe customers with 30-day terms without running out of cash.',
  how_it_makes_money: 'Wholesale cakes to cafes.',
  strategy: { name: '30-day terms', what_you_offer: 'Pay in 30 days.', why_it_wins: 'Cafes prefer it.', where_it_can_cost: 'Cash runs low.' },
  stages: [{ name: 'Deliver', what_happens: 'Deliver orders.', value_created: 'Happy cafes.', risk: 'Late payment.' }],
  signals: [{ name: 'Cafe pays late', watch_for: 'An invoice passes 30 days unpaid.', act_when: 'Day 31', why_it_matters: 'Cash.', where_to_see_it: 'Invoices.' },
            { name: 'Flour price jumps', watch_for: 'Supplier raises price over 10%.', act_when: 'Next order', why_it_matters: 'Margin.', where_to_see_it: 'Bills.' }],
  playbooks: [{ signal: 'Cafe pays late', next_move: 'Call the cafe and pause new orders until paid.', owner_role: 'Owner', due: 'Day 31', customer_message: 'Friendly reminder.', approved_by: 'Owner', guardrail: 'No more than 2 unpaid orders.', check_again: 'Weekly', if_it_works: 'Resume.', if_not: 'Ask for cash on delivery.' },
              { signal: 'Flour price jumps', next_move: 'Get two other quotes.', owner_role: 'Head baker', due: 'This week', customer_message: '', approved_by: 'Owner', guardrail: '', check_again: 'Monthly', if_it_works: '', if_not: '' }],
  measures: [{ name: 'Cash in the bank', kind: 'cash', how_to_measure: 'Bank balance every Friday.', starting_point: 'Owner enters.' },
             { name: 'Days to get paid', kind: 'cash', how_to_measure: 'Average days from invoice to payment.', starting_point: 'Owner enters.' }],
  roles: [{ role: 'Owner', responsibilities: 'Approves terms and chases payments.' }, { role: 'Head baker', responsibilities: 'Orders flour and plans production.' }],
  first_workflow: { name: 'Cafe orders on 30-day terms', why_first: 'This is where cash goes missing.', steps: ['Owner agrees the order and terms.', 'Head baker plans the bake.', 'Owner sends the invoice on delivery.', 'Owner checks unpaid invoices every Monday.'] },
  assumptions: ['Cafes pay within 30 days.'],
};

// Nadia Cakes, halfway through the interview.
export const SAMPLE_INTERVIEW = [
  { role: 'assistant', section: 'offer', content: 'Hi Nadia. Think of one recent order you won for Nadia Cakes. Who was the customer, and what made them say yes?' },
  { role: 'user', content: 'A hotel ordered 200 cupcakes for a conference. They chose us because we could deliver the same week.' },
  { role: 'assistant', section: 'money', content: 'Fast delivery won it. How did they pay, and when did the money actually arrive?' },
  { role: 'user', content: 'They paid 50% upfront and the rest 45 days after the event. The second half came late.' },
  { role: 'assistant', section: 'delivery', content: 'What happens between taking an order like that and handing it over?' },
];
