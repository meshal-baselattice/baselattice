/* The capability registry (Pilot 2.0, 13 Dec 2026). What Rodo may build modules from, versioned.
   Only capabilities marked approved may run. Anything Rodo names that is not here is "unsupported" until the
   team adds it: discovering that a provider exists never makes it trusted.
     availability  approved      tested here; runs today
                   setup         a tested provider exists but needs connecting or configuring before use
                   discoverable  a possible provider is known but has not been approved
                   unsupported   needs new engineering, permissions or architecture
     activation    instant       may switch on by itself when every check passes (Level 1)
                   test          isolated preview first; the owner (or the team) approves (Level 2)
                   review        never automatic; the team reviews cost, security and design (Level 3)
     cost          included (part of the platform, bounded by existing limits) · metered (paid per use; needs a
                   verified price and a budget) · unknown (treated as review). Prices are never guessed. */
export const REGISTRY_VERSION = '2026-12-19.1';

const C = (id, name, o) => ({ id, name, provider: 'BaseLattice', inputs: [], outputs: [], sensitivity: 'low', cost: 'included', testing: 'automatic', environments: ['dev', 'test', 'live'], ...o });
export const CAPABILITIES = [
  // Trusted building blocks: schema-driven records, drawn by the tested renderer (made.js).
  C('records', 'Records you can add, edit, search and link', { availability: 'approved', activation: 'instant', description: 'Lists and forms drawn from a checked design; one stable table per workspace.', limits: { records_per_list: 2000 } }),
  C('period', 'Start and end dates with active / ending soon / ended', { availability: 'approved', activation: 'instant', description: 'Status worked out in the page from two dates.' }),
  C('due', 'Due dates that flag overdue items', { availability: 'approved', activation: 'instant', description: 'Status worked out in the page from a date and a done tick or a finishing choice (Paid, Cancelled).' }),
  C('document', 'Printable documents with your logo (save as PDF)', { availability: 'approved', activation: 'instant', description: 'A template filled from a record; the browser saves it as PDF. No server rendering.' }),
  C('counts', 'Simple counts and status tiles', { availability: 'approved', activation: 'instant', description: 'Counts worked out in the page.' }),
  // Exists in the platform, but anything that reaches people or runs on a timer is checked first.
  // The page already shows "ending soon" and "overdue" from the period / due blocks (Level 1). Reminders that
  // reach the owner outside the module page (Rodo's attention list, a notice) are not wired yet: listed honestly.
  C('reminders', 'Reminders outside the module page (attention list, notices)', { availability: 'unsupported', activation: 'test', testing: 'customer', description: 'Not wired yet. In the module page, period and due dates already show ending soon and overdue.' }),
  C('csv_export', 'Download a list as a spreadsheet (CSV)', { availability: 'approved', activation: 'instant', description: 'Made in the browser from records the owner can already see. Nothing leaves the workspace through the server.' }),
  C('tiles', 'Totals and counts at the top of a list', { availability: 'approved', activation: 'instant', description: 'Counts and sums of an amount field, worked out in the page from the module’s own records.' }),
  C('doc_style', 'Document colour and style', { availability: 'approved', activation: 'instant', description: 'A heading colour for printed documents.' }),
  C('email', 'Sending email', { availability: 'setup', activation: 'review', sensitivity: 'medium', testing: 'team', description: 'Email is sent today for sign-in and plan notices only. Sending business email for an owner needs a verified sender and limits.' }),
  // Not available yet. Rodo may propose them; the team decides.
  C('files', 'A photo or a document on a record (image and file fields)', { availability: 'approved', activation: 'instant', sensitivity: 'medium', description: 'One photo (shrunk to about 300 KB) or one document of any kind up to 3 MB per field, kept in the workspace and shown only to its people.' }),
  C('image_edit', 'Editing images (background removal, resizing)', { availability: 'unsupported', activation: 'review', cost: 'unknown', testing: 'team', description: 'Needs file storage and an image service.' }),
  C('ai_generation', 'AI-generated images or video', { availability: 'discoverable', activation: 'review', provider: 'Third party (not approved)', cost: 'unknown', testing: 'team', description: 'Paid per image or second; prices and providers not verified.' }),
  C('ai_recurring', 'AI that runs by itself on a schedule', { availability: 'approved', activation: 'review', cost: 'metered', testing: 'team', description: 'A daily BaseLattice run adds records to one list of a module (for example drafts), with a daily spending limit the owner sets. Paid per run, so the team switches it on per workspace (SPEC 10a).' }),
  C('social_publish', 'Publishing to Instagram, YouTube or other social networks', { availability: 'discoverable', activation: 'review', provider: 'Meta / Google APIs (not approved)', sensitivity: 'medium', cost: 'unknown', testing: 'team', description: 'Needs account connection, provider app review and a timed job.' }),
  C('scheduled_jobs', 'Actions that run at a set time', { availability: 'unsupported', activation: 'review', testing: 'team', description: 'Background jobs per module are not available yet.' }),
  C('payments', 'Taking or sending payments', { availability: 'unsupported', activation: 'review', sensitivity: 'high', cost: 'metered', testing: 'team', description: 'Payment providers, fees and compliance need review.' }),
  C('esign', 'Signing documents online', { availability: 'unsupported', activation: 'review', sensitivity: 'high', testing: 'team', description: 'Needs a signing flow with identity and audit evidence.' }),
  C('external_api', 'Connecting to another system', { availability: 'unsupported', activation: 'review', sensitivity: 'medium', cost: 'unknown', testing: 'team', description: 'Every new connection is reviewed for credentials, data and cost.' }),
  C('account_control', 'Locking or changing accounts automatically', { availability: 'unsupported', activation: 'review', sensitivity: 'high', testing: 'team', description: 'Irreversible actions on accounts need review.' }),
];
export const capability = id => CAPABILITIES.find(c => c.id === id) || null;

/* Advice for capabilities that are not built yet but that owners ask about (16 Dec 2026). Rodo uses it to help the
   owner choose and prepare, instead of only saying "not available": the realistic options, what each needs, and how
   keys and accounts are handled. Prices change often and are never stored or quoted here: Rodo says what the cost
   depends on and where the owner checks the current price. Review this list when a provider changes. */
export const ADVICE = {
  ai_generation: {
    options: [
      'Google Veo (video) and Imagen or Gemini image models, through the Gemini API: a Google account with billing and an API key from Google AI Studio; good fit if the owner already makes clips in Gemini',
      'OpenAI image models (gpt-image), through the OpenAI API: an OpenAI platform account with billing and an API key; strong at images with text and brand layouts',
      'Runway (video), through the Runway API: a Runway account with API credits and an API key',
      'Adobe Firefly (images, video): an Adobe account; trained on licensed content, which matters for commercial use',
    ],
    cost: 'charged per image or per second of video, and it changes often: work out the weekly amount from their plan (for example 5 Reels x 8 seconds = 40 seconds a week) and tell them to check the price on the provider’s pricing page',
  },
  social_publish: {
    options: [
      'Instagram: a Professional (business or creator) account linked to a Facebook Page, and a Meta developer app with the content publishing permission, which needs Meta’s app review',
      'YouTube: a Google Cloud project with the YouTube Data API v3 turned on, and the channel owner signs in with Google to allow uploads; until the app passes Google’s API audit, uploaded videos stay private',
    ],
    cost: 'the platforms do not charge for posting through their APIs; the work is the app review and the build',
  },
  keys: 'Never paste a key, token or password into the chat or a record. When the team builds a connection, accounts connect by signing in on the provider’s own page (so BaseLattice never sees the password), and any API key is typed once into a settings screen, kept encrypted for this workspace only, never shown again, and can be removed at any time.',
};
export const adviceForPrompt = () => [
  ...Object.entries(ADVICE).filter(([, a]) => a.options).map(([id, a]) => `${id}: options: ${a.options.join('; ')}. Cost: ${a.cost}.`),
  `Keys and accounts: ${ADVICE.keys}`,
].join('\n');
/* What Rodo is shown when he designs: ids, names and whether they run today. */
export const registryForPrompt = () => CAPABILITIES.map(c => `${c.id}: ${c.name} (${c.availability === 'approved' ? 'available' : c.availability === 'setup' ? 'needs setup' : 'not available yet'})`).join('; ');
/* Every module uses the record blocks it was built from, whatever Rodo listed. */
export function blocksOf(module) {
  const ids = new Set(['records']);
  for (const e of module.entities || []) { if (e.period) ids.add('period'); if (e.due) ids.add('due'); if (e.document) ids.add('document'); if (e.document?.color) ids.add('doc_style'); if (e.period) ids.add('counts'); if (e.tiles?.length) ids.add('tiles'); }
  ids.add('csv_export');
  return [...ids];
}
