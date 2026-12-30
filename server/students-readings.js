/* STUDENTS module: reading documents for signed-in students (the portal's Reading page).
   Each reading is trusted HTML written by the BaseLattice team, drawn inside the portal's article
   style. The list (no body) goes out with /api/student/me; the body comes from
   GET /api/student/readings/:id, for signed-in students only. To add a reading, add an entry here.
   tracks: the areas a reading is written for. Students in other areas see it too, marked optional.
   course: true marks a reading of a free course (TRACKS[track].course): only that course's learners see it.
   Every figure in the Paid marketing readings is a training example from the course videos
   (../baselattice-videos/video-05), never a real shop's results. */

const AI_VIDEO_CASE_STUDY = `
<p class="lead">One small brand made three AI-generated Instagram Reels in one night with a paid video API, and learned that it costs about USD 5–20 per finished Reel. This reading uses that real project as a case study.</p>

<p><b>The case study.</b> BaseLattice's first mascot was a fluffy beige plush bunny called Rodo. The team used BytePlus Seedance 2.5, a text-to-video AI model, to make short videos of Rodo for Instagram and YouTube. It then stopped using the service because of cost.</p>

<p><b>What you will learn:</b></p>
<ul>
  <li>What an AI video API is, and the parts of a typical AI platform console</li>
  <li>How a video request works, step by step</li>
  <li>How tokens turn into money, with real numbers</li>
  <li>A production method that keeps a character looking the same in every shot</li>
  <li>What the first second of a Reel does to the skip rate</li>
  <li>How to control cost, keys, copyright and brand risk</li>
  <li>A brief to design your own AI video tool</li>
</ul>
<p class="note">Prices and features are as seen in December 2026. Check the provider's current pages before you rely on them.</p>

<h2 id="platform">1. AI video APIs and the platform behind them</h2>
<p>An AI video API is a web service that turns a text description, and optionally reference pictures, into a video clip. Your program sends a request and the provider's servers do the heavy computing. You pay per use.</p>
<p>The case study used <b>BytePlus ModelArk</b>, an AI model platform, and its video model <b>Seedance 2.5</b>. Other providers offer similar models; the ideas carry over.</p>
<p><b>What the model can do (December 2026):</b></p>
<ul>
  <li>Text to video, guided by reference images</li>
  <li>Clips of 4–30 seconds</li>
  <li>Aspect ratios such as 9:16 (Reels, Shorts) and 16:9 (YouTube)</li>
  <li>480p drafts and 1080p finals</li>
  <li>Generated sound: effects, music and dialogue</li>
</ul>
<p><b>Console modules.</b> A platform console is the website where you manage the service. ModelArk's menu is typical:</p>
<table class="tbl">
  <thead><tr><th>Module</th><th>What it is for</th><th>Why a marketer cares</th></tr></thead>
  <tbody>
    <tr><td>Model catalog</td><td>Lists the models and their prices</td><td>Choose the model that fits budget and quality</td></tr>
    <tr><td>Playground</td><td>Try a model in the browser, no code</td><td>Test ideas before paying for automation</td></tr>
    <tr><td>Model activation</td><td>Switch a model on for your account</td><td>Nothing works until the model is activated</td></tr>
    <tr><td>API keys</td><td>Create, disable and delete secret keys</td><td>The key is what lets software spend your money</td></tr>
    <tr><td>Usage</td><td>Token use per model and day</td><td>See what each video really cost</td></tr>
    <tr><td>Billing</td><td>Bills, payment methods, budgets</td><td>Where charges land; remove the card here</td></tr>
    <tr><td>Documentation</td><td>Parameters, limits, examples</td><td>The rules every request must follow</td></tr>
  </tbody>
</table>

<h2 id="request">2. How a video request works</h2>
<p>Video generation takes minutes, so the API works as a job queue: you submit a task, check on it, then download the result.</p>
<ol>
  <li><b>Create the task.</b> Send a request with your secret key, the model name, the prompt, the reference images and the settings. The reply is a task ID.</li>
  <li><b>Check the status.</b> Ask about the task every 20 seconds or so. It moves from queued to running to succeeded (or failed).</li>
  <li><b>Download the video.</b> A finished task returns a video link that expires after 24 hours, so download it straight away.</li>
</ol>
<p>An individual account can run 3 tasks at the same time; extra tasks wait in a queue.</p>
<table class="tbl">
  <thead><tr><th>Setting</th><th>Example</th><th>What it does</th></tr></thead>
  <tbody>
    <tr><td>model</td><td class="mono">dreamina-seedance-2-5-260628</td><td>Which AI model runs the job</td></tr>
    <tr><td>text</td><td>the prompt</td><td>Describes the scene, action, camera and sound</td></tr>
    <tr><td>image</td><td>Rodo photos</td><td>Reference images the model must stay true to</td></tr>
    <tr><td>ratio</td><td>9:16 or 16:9</td><td>Vertical for Reels, wide for YouTube</td></tr>
    <tr><td>duration</td><td>4–30</td><td>Length in seconds; the biggest cost driver</td></tr>
    <tr><td>resolution</td><td>480p or 1080p</td><td>Picture quality; 1080p costs about 5 times more</td></tr>
    <tr><td>draft</td><td>true</td><td>Makes a cheap 480p preview</td></tr>
    <tr><td>generate_audio</td><td>true</td><td>Adds sound to the clip</td></tr>
  </tbody>
</table>
<p><b>Draft first, final second.</b> A draft is a cheap 480p preview. When it is approved, a final request points at the draft and asks for 1080p. The final keeps the same motion and framing, so what you approved is what you get.</p>
<p><b>Sound in the prompt.</b> Seedance reads sound cues by bracket type: (music), &lt;sound effect&gt; and {dialogue}.</p>

<h2 id="cost">3. Tokens and cost</h2>
<p>One night of experiments used about 5 million tokens, roughly USD 23–58. Cost grows with seconds of video and with resolution.</p>
<p><b>What a token is.</b> The unit the provider counts work in. For video, the number of tokens depends on how many seconds you generate and at what resolution. The price is set per 1,000 tokens.</p>
<p class="formula">cost (USD) = tokens ÷ 1,000 × price per 1,000 tokens</p>
<p>The listed Seedance 2.5 price was USD 0.0047–0.0117 per 1,000 tokens, depending on the tier, so costs below are given as a range.</p>
<table class="tbl">
  <thead><tr><th>Quality</th><th>Tokens per second</th><th>USD per second</th><th>USD for a 16 s Reel</th></tr></thead>
  <tbody>
    <tr><td>480p draft</td><td class="mono">about 9,700</td><td class="mono">0.05–0.11</td><td class="mono">0.73–1.82</td></tr>
    <tr><td>1080p final</td><td class="mono">about 49,000</td><td class="mono">0.23–0.57</td><td class="mono">3.69–9.19</td></tr>
  </tbody>
</table>
<p><b>Worked example.</b> A 4-second 1080p clip used 196,425 tokens: about USD 0.92 at the low price and USD 2.30 at the high one. Four such clips make a 16-second Reel, so USD 3.70–9.20 for the finals alone.</p>
<table class="tbl">
  <thead><tr><th>Video</th><th>Drafts</th><th>Finals</th><th>Tokens</th><th>USD</th></tr></thead>
  <tbody>
    <tr><td>Intro Reel, 18 s</td><td class="mono">9</td><td class="mono">4</td><td class="mono">1,779,994</td><td class="mono">8.40–20.80</td></tr>
    <tr><td>Warehouse Reel, 26 s</td><td class="mono">11</td><td class="mono">6</td><td class="mono">1,750,915</td><td class="mono">8.20–20.50</td></tr>
    <tr><td>Claw machine Reel, 16 s</td><td class="mono">4</td><td class="mono">4</td><td class="mono">941,020</td><td class="mono">4.40–11.00</td></tr>
    <tr><td>Desert film (16:9), not finished</td><td class="mono">5</td><td class="mono">0</td><td class="mono">242,185</td><td class="mono">1.10–2.80</td></tr>
  </tbody>
</table>
<p><b>Where the money really goes.</b></p>
<ul>
  <li><b>Experiments, not finals.</b> The first Reel needed 9 drafts for 4 final clips, because the story changed several times.</li>
  <li><b>Failed ideas still cost.</b> Every draft is billed, including the ones you throw away.</li>
  <li><b>Automatic card billing.</b> The account charged a saved card with no spending cap set by the team.</li>
</ul>
<p>The lesson for a marketing budget: a paid video API suits a few “hero” videos, not daily posting.</p>

<h2 id="workflow">4. Production workflow and prompt rules</h2>
<p>The method that worked: one short clip per story moment, cheap drafts first, then joining the clips on a laptop. Asking for a whole story in one clip failed.</p>
<ol>
  <li><b>Story:</b> write 4–6 moments, each one action (“the claw grabs the toy next to him”).</li>
  <li><b>One clip per moment:</b> 4–5 seconds each.</li>
  <li><b>Drafts:</b> generate every clip at 480p.</li>
  <li><b>Review:</b> pull 4 frames from each draft onto one contact sheet.</li>
  <li><b>Redo:</b> regenerate only the weak clips, at about USD 0.20–0.50 each.</li>
  <li><b>Finals:</b> turn the approved drafts into 1080p.</li>
  <li><b>Edit:</b> join the clips and add the text hook, logo and cover, at no API cost.</li>
  <li><b>Publish:</b> post with a scheduler and add the platform's AI-content label.</li>
</ol>
<p><b>Every prompt has two parts.</b></p>
<ul>
  <li><b>A style block, identical in every clip:</b> the character lock, the setting, the camera and look, and the bans. For example: “Rodo is the fluffy beige plush bunny in @Image1 and @Image2 … his body never blurs, stretches or changes shape” and “No logos, no brand names, no text, no human faces, no music.”</li>
  <li><b>The action, different in each clip:</b> one small, clear action plus its sounds.</li>
</ul>
<table class="tbl">
  <thead><tr><th>What we wrote</th><th>What happened</th><th>Better prompt</th></tr></thead>
  <tbody>
    <tr><td>A 15 s story with 4 moments</td><td>Actions skipped, camera drifted</td><td>One clip per moment</td></tr>
    <tr><td>Rodo jumps and runs fast</td><td>The character blurred</td><td>Small movements only</td></tr>
    <tr><td>Rodo sees the claw</td><td>He just smiled</td><td>Shocked, paws on cheeks, mouth a round “o”, not smiling</td></tr>
    <tr><td>Rodo sneaks away, front view</td><td>Looked flat</td><td>Side view, tiptoe, whole-head turns left and right</td></tr>
    <tr><td>Rodo walks out of the machine</td><td>Turned into a bear for a moment</td><td>Stays upright, both ears always visible</td></tr>
    <tr><td>Car accessories shop</td><td>A real car brand emblem appeared</td><td>All items unbranded, no logos</td></tr>
    <tr><td>Cheerful arcade beep</td><td>Blocked as a copyright risk</td><td>Low mechanical hum</td></tr>
  </tbody>
</table>
<p><b>Music goes on last.</b> Each clip makes its own sound, so music generated in separate clips does not line up across cuts. Generate clips with sound effects only, then add one music track in the edit or in the app.</p>

<h2 id="marketing">5. Marketing lessons</h2>
<p>The first Reel had a 30% skip rate because nothing happened in its first second. The next Reel was built around the first frame.</p>
<p><b>Skip rate</b> is the share of viewers who swipe away in the first moments. A cute but slow opening loses them before the story starts.</p>
<table class="tbl">
  <thead><tr><th></th><th>Intro Reel</th><th>Claw machine Reel</th></tr></thead>
  <tbody>
    <tr><td>First frame</td><td>Rodo arrives slowly from above</td><td>Rodo already shocked, claw dropping</td></tr>
    <tr><td>Text hook</td><td>None</td><td>“He refused to be won” from frame 1 to 3 s</td></tr>
    <tr><td>Length</td><td>18 s</td><td>16 s</td></tr>
    <tr><td>Caption ending</td><td>Statement</td><td>Question: “Would you try to win him?”</td></tr>
  </tbody>
</table>
<ul>
  <li><b>Cover text placement.</b> Keep text off the character's face, and inside the area the profile grid shows when it crops the cover.</li>
  <li><b>One character, many places.</b> A mascot in recognisable local settings (a Dubai warehouse, a mall arcade, the desert) gives a series feel without a logo on screen.</li>
  <li><b>Aspect ratio per platform.</b> 9:16 for Reels and Shorts; 16:9 for a normal YouTube video. Plan it before generating: changing it later means paying again.</li>
  <li><b>AI disclosure.</b> Instagram has an “AI info” label. Some posting tools cannot set it, so turn it on by hand after posting.</li>
  <li><b>Posting tools fail sometimes.</b> Instagram once rejected an upload with a temporary error; a retry seconds later worked. Check that every post actually went live.</li>
</ul>

<h2 id="risks">6. Risks and governance</h2>
<p>The biggest risk was cost without a ceiling: the account billed a card automatically and nothing stopped spending. Every team using a paid AI API needs rules for money, keys, rights and brand safety.</p>
<table class="tbl">
  <thead><tr><th>Risk</th><th>What happened or could happen</th><th>Control</th></tr></thead>
  <tbody>
    <tr><td>Runaway cost</td><td>USD 23–58 in one night of experiments</td><td>Daily and monthly caps; a cost estimate before every run; a cost log per video</td></tr>
    <tr><td>Leaked API key</td><td>Anyone with the key can spend your money</td><td>Keep keys in a secrets file, never in code, chats or screenshots; delete unused keys</td></tr>
    <tr><td>False copyright flag</td><td>Some clips were blocked because the generated sound looked like copyrighted audio</td><td>Reword sound cues and retry; keep music out of generated clips</td></tr>
    <tr><td>Real brands in AI output</td><td>A real car emblem appeared uninvited</td><td>Ban logos and brand names in every prompt; check every frame before posting</td></tr>
    <tr><td>Undisclosed AI content</td><td>Viewers and platforms expect AI labels</td><td>Turn on the platform's AI label for every AI video</td></tr>
    <tr><td>Account clean-up</td><td>A forgotten account keeps a card and live keys</td><td>Delete keys, pay the last bill, remove the card, close the account</td></tr>
  </tbody>
</table>
<p>How the case study ended: the team deleted the API key, removed it from the project's secrets file and began closing the account.</p>

<h2 id="brief">7. Student brief: build us a tool like this</h2>
<p class="callout">Can you build a “Rodo Video Studio” that makes character videos like these at a fraction of the cost? It should turn a one-line idea into a ready-to-post video, with the AI engine as a part that can be swapped.</p>
<p>Training a new video AI model is not part of the brief: it needs very large computing power and data. The value is in the pipeline around the model.</p>
<figure class="diagram">
<svg viewBox="0 0 760 380" role="img" aria-label="Every run passes the budget guard before any engine spends money" font-size="13" font-family="inherit">
  <defs><marker id="rd-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#a3a3a3"/></marker></defs>
  <text x="24" y="32" font-size="15" font-weight="600" fill="#111111">Every run passes the budget guard before any engine spends money</text>
  <g fill="none" stroke="#a3a3a3" stroke-width="1.25">
    <path d="M180 96H202" marker-end="url(#rd-arrow)"/><path d="M358 96H380" marker-end="url(#rd-arrow)"/><path d="M536 96H558" marker-end="url(#rd-arrow)"/>
    <path d="M636 122V172" marker-end="url(#rd-arrow)"/><path d="M100 268V304" marker-end="url(#rd-arrow)"/><path d="M180 304V268" marker-end="url(#rd-arrow)"/>
    <path d="M240 330H272" marker-end="url(#rd-arrow)"/><path d="M488 330H520" marker-end="url(#rd-arrow)"/>
  </g>
  <g fill="none" stroke="#a3a3a3" stroke-width="1.25">
    <rect x="24" y="70" width="156" height="52" rx="8"/><rect x="202" y="70" width="156" height="52" rx="8"/><rect x="380" y="70" width="156" height="52" rx="8"/>
    <rect x="24" y="304" width="216" height="52" rx="8"/><rect x="272" y="304" width="216" height="52" rx="8"/><rect x="520" y="304" width="216" height="52" rx="8"/>
  </g>
  <rect x="24" y="172" width="712" height="96" rx="8" fill="#f5f5f5" stroke="#a3a3a3" stroke-width="1.25"/>
  <g fill="none" stroke="#a3a3a3" stroke-width="1.25"><rect x="40" y="204" width="216" height="48" rx="8" fill="#fff"/><rect x="272" y="204" width="216" height="48" rx="8" fill="#fff"/><rect x="504" y="204" width="216" height="48" rx="8" fill="#fff"/></g>
  <rect x="558" y="70" width="156" height="52" rx="8" fill="#efefef" stroke="#111111" stroke-width="2"/>
  <g text-anchor="middle">
    <text x="102" y="92" font-weight="600" fill="#111111">One-line idea</text><text x="102" y="110" font-size="11.5" fill="#6b6b6b">from the marketer</text>
    <text x="280" y="92" font-weight="600" fill="#111111">Story planner</text><text x="280" y="110" font-size="11.5" fill="#6b6b6b">4–6 moments + hook</text>
    <text x="458" y="92" font-weight="600" fill="#111111">Prompt builder</text><text x="458" y="110" font-size="11.5" fill="#6b6b6b">style block + action</text>
    <text x="636" y="92" font-weight="600" fill="#111111">Budget guard</text><text x="636" y="110" font-size="11.5" fill="#111111">estimate + cap</text>
    <text x="148" y="224" font-weight="600" fill="#111111">Free mode</text><text x="148" y="242" font-size="11.5" fill="#6b6b6b">animate mascot pictures</text>
    <text x="380" y="224" font-weight="600" fill="#111111">Rented GPU</text><text x="380" y="242" font-size="11.5" fill="#6b6b6b">open-weight model, hourly</text>
    <text x="612" y="224" font-weight="600" fill="#111111">Paid API</text><text x="612" y="242" font-size="11.5" fill="#6b6b6b">only behind the guard</text>
    <text x="132" y="326" font-weight="600" fill="#111111">Review page</text><text x="132" y="344" font-size="11.5" fill="#6b6b6b">frames per clip</text>
    <text x="380" y="326" font-weight="600" fill="#111111">Editor</text><text x="380" y="344" font-size="11.5" fill="#6b6b6b">join, hook text, cover, music</text>
    <text x="628" y="326" font-weight="600" fill="#111111">Publisher</text><text x="628" y="344" font-size="11.5" fill="#6b6b6b">caption, title, AI label</text>
    <text x="256" y="320" font-size="11.5" fill="#6b6b6b">ok</text>
  </g>
  <text x="40" y="192" font-weight="600" fill="#111111">Engine switch: one engine per video</text>
  <text x="188" y="290" font-size="11.5" fill="#6b6b6b">redo</text>
</svg>
<figcaption>Proposed architecture. The budget guard sits between planning and generation, so no engine runs until a cost estimate is approved. A rejected clip loops back to the engine; an approved one moves on to editing.</figcaption>
</figure>
<p><b>What the tool must do:</b></p>
<ol>
  <li><b>Story planner:</b> turn a one-line idea into 4–6 moments plus a text hook for the first second.</li>
  <li><b>Prompt builder:</b> combine a fixed character style block with each moment's action.</li>
  <li><b>Budget guard:</b> estimate the cost before every run, ask for approval, enforce daily and monthly caps, and log the cost per video.</li>
  <li><b>Engine switch:</b> choose between at least two of: free mode (animate existing mascot pictures with motion, backgrounds and text), rented GPU mode (an open-weight video model on a GPU rented by the hour) and paid API mode (only behind the budget guard).</li>
  <li><b>Review page:</b> a contact sheet of frames per clip with approve and redo buttons. Nothing reaches the final stage without approval.</li>
  <li><b>Editor:</b> join clips, add the hook text, logo, cover and one music track, in 9:16 and 16:9.</li>
  <li><b>Publisher:</b> export ready-to-post folders with caption, cover and title, plus a reminder to set the AI label.</li>
</ol>
<p><b>Deliverables:</b></p>
<ul>
  <li>A working prototype with a 5-minute demo video</li>
  <li>One 15–20 second Rodo Reel made with the tool</li>
  <li>A cost sheet comparing your engine with the case study's numbers</li>
  <li>A one-page note on risks: cost, keys, copyright, brand safety, AI disclosure</li>
</ul>
<table class="tbl">
  <thead><tr><th>How entries are judged</th><th>Weight</th></tr></thead>
  <tbody>
    <tr><td>Cost per finished 16 s video</td><td class="mono">30%</td></tr>
    <tr><td>Character looks the same in every shot</td><td class="mono">25%</td></tr>
    <tr><td>Strength of the first second (hook)</td><td class="mono">20%</td></tr>
    <tr><td>Ease of use for a non-programmer marketer</td><td class="mono">15%</td></tr>
    <tr><td>Risk controls built in</td><td class="mono">10%</td></tr>
  </tbody>
</table>

<h2 id="glossary">Glossary</h2>
<table class="tbl">
  <thead><tr><th>Term</th><th>Meaning</th></tr></thead>
  <tbody>
    <tr><td>API</td><td>A way for one program to ask another service to do work, over the internet</td></tr>
    <tr><td>API key</td><td>A secret code that identifies your account to the API and lets it bill you</td></tr>
    <tr><td>Aspect ratio</td><td>Width to height of the video: 9:16 vertical, 16:9 widescreen</td></tr>
    <tr><td>Draft</td><td>A cheap low-resolution preview clip used to check an idea</td></tr>
    <tr><td>Final</td><td>The full-quality clip made from an approved draft</td></tr>
    <tr><td>Hook</td><td>What happens in the first second to stop the viewer scrolling</td></tr>
    <tr><td>Open-weight model</td><td>An AI model whose files are published, so you can run it on your own or rented hardware</td></tr>
    <tr><td>Prompt</td><td>The text description that tells the model what to make</td></tr>
    <tr><td>Reference image</td><td>A picture the model uses to keep a character or object looking right</td></tr>
    <tr><td>Resolution</td><td>Picture detail, such as 480p or 1080p</td></tr>
    <tr><td>Skip rate</td><td>The share of viewers who swipe away early</td></tr>
    <tr><td>Task</td><td>One generation job on the provider's servers, tracked by a task ID</td></tr>
    <tr><td>Token</td><td>The unit an AI provider counts work in, and bills by</td></tr>
  </tbody>
</table>
`;

const MODULES_BEGINNERS = `
<p class="lead">In a BaseLattice workspace, almost everything the business keeps lives in <b>modules</b>. BaseLattice makes them for each business, with no code. This guide explains what a module is, how one is made, and how to use it, step by step.</p>

<p><b>What you will learn:</b></p>
<ul>
  <li>What a module, a record and a field are</li>
  <li>How BaseLattice makes modules: after the interview, and later from the chat</li>
  <li>How to add, find, change and share records</li>
  <li>How to change a module, by asking BaseLattice</li>
  <li>What the owner can do and what a teammate can do</li>
  <li>One short exercise for your area</li>
</ul>
<p class="note">As the workspace works in December 2026. Words in quotes are the words you see on the screen.</p>

<h2 id="what">1. What a module is</h2>
<p>Think of a module as a <b>notebook made for one job</b> in the business. A small sweets business might have a Buyers module, an Orders module and a Stock module. A tailoring shop might have Customers, Measurements and Deliveries instead. Every business gets different ones, because BaseLattice makes them from what the owner told it.</p>
<table class="tbl">
  <thead><tr><th>Word</th><th>What it means</th><th>Example (sweets business)</th></tr></thead>
  <tbody>
    <tr><td>Module</td><td>A notebook for one job</td><td>Orders</td></tr>
    <tr><td>Record</td><td>One page in that notebook: one thing the business keeps</td><td>One order from Bake Land</td></tr>
    <tr><td>Field</td><td>One line to fill in on that page</td><td>Buyer, date, items, amount</td></tr>
  </tbody>
</table>
<p>Only <b>Team</b> and <b>Tasks</b> are built into every new workspace. Everything else is a module BaseLattice made.</p>

<h2 id="made">2. How a module is made</h2>
<p><b>At the start.</b> The owner does the onboarding interview with BaseLattice and talks about how the business works. When the interview ends, the workspace is created straight away, and BaseLattice starts making the modules it heard about. You see “Preparing your modules” while it works. There is no form to fill in and nothing to approve.</p>
<p><b>Later, from the chat.</b> When the owner needs to keep something new, they tell BaseLattice in their own words, for example:</p>
<ul>
  <li>“I want to keep my buyers and what each one usually orders.”</li>
  <li>“I need to track which orders are paid.”</li>
</ul>
<p>BaseLattice answers with a suggestion card. The owner taps <b>Add</b>, and the new module is ready in <b>Modules</b> in about a minute.</p>
<p><b>When a module needs the team.</b> Most modules switch on at once. If one needs something the platform does not do yet, it shows “Review needed” and the team checks it first. Some can be tried first in “Test mode”, with sample records that never touch the real ones.</p>

<h2 id="use">3. Using a module, step by step</h2>
<ol>
  <li><b>Open Modules.</b> You see a card for each module BaseLattice made. Use “Find a module” to search.</li>
  <li><b>Open a module.</b> You see its records as a list. Use the search box at the top to find one.</li>
  <li><b>Add a record.</b> Press the “New …” button (for example “New buyer”), fill in the fields and save. Some fields fill themselves: choose a buyer and their details come in; type quantities and the total works itself out. The figures come from the server, so they are the same on the web and on the iPhone.</li>
  <li><b>Open a record.</b> Tap it to see all its fields. Change what you need and save.</li>
  <li><b>Read its story.</b> Under the record is its <b>Story</b>: who added it, what changed, and notes. Write a note with “Add a note or paste a link…”.</li>
  <li><b>Share it.</b> Some records, such as an order or a quote, can be shared as a PDF with “Share”.</li>
  <li><b>Bring in old data.</b> The owner can import a list from Excel or CSV (up to 3 MB) instead of typing it, and undo the import if it went wrong.</li>
</ol>

<h2 id="change">4. Changing a module</h2>
<p>A module is never fixed. On a module's details page, under “Change or add something”, the owner tells BaseLattice what to change and presses “Ask BaseLattice to change it”, for example:</p>
<ul>
  <li>“Add a field for the buyer’s WhatsApp number.”</li>
  <li>“Make the delivery date required.”</li>
</ul>
<p>BaseLattice changes the module, and the records already in it are kept. Small changes go live straight away, and the owner can go back to the previous version. Bigger ones wait for the owner to preview them, and anything new is checked by the team first.</p>

<h2 id="who">5. Owner and teammates</h2>
<p>The owner can invite people from <b>Team</b>. What each one can do:</p>
<table class="tbl">
  <thead><tr><th>Action</th><th>Owner</th><th>Teammate</th></tr></thead>
  <tbody>
    <tr><td>See records in the modules</td><td>Yes</td><td>Yes</td></tr>
    <tr><td>Add and change records</td><td>Yes</td><td>Yes</td></tr>
    <tr><td>Change the status of their own tasks</td><td>Yes</td><td>Yes</td></tr>
    <tr><td>Delete records</td><td>Yes</td><td>No</td></tr>
    <tr><td>Import a file</td><td>Yes</td><td>No</td></tr>
    <tr><td>Chat with BaseLattice, make or change modules</td><td>Yes</td><td>No</td></tr>
  </tbody>
</table>
<p class="note">Testing as a teammate? Open the teammate's invite link in a different browser or a private window. Joining in the owner's own browser signs the owner out.</p>

<h2 id="try">6. Try it in your area</h2>
<p><b>QA.</b> Make a test business with “Get my onboarding link” and do the interview. Then: (1) open Modules and check that each module fits what you told BaseLattice; (2) add, change and search records in one module; (3) ask BaseLattice in the chat for a new module and time how long it takes to appear; (4) ask BaseLattice to add one field; (5) invite a teammate and check the table above is true. Log anything that does not match as a bug, with steps.</p>
<p><b>Content.</b> Pick one module from a test business (ask a QA teammate or the team to show you one). Write a 30-second Reel script that shows a business owner asking BaseLattice for it and using it the next day. Use the real words on the screen.</p>
<p><b>Tech.</b> Watch “Tech lesson 6: Understand how BaseLattice builds a module”. Then explain in your notes, in three sentences, why adding a module needs no code and no deploy: the module is data that one renderer draws.</p>

<h2 id="glossary">Glossary</h2>
<table class="tbl">
  <thead><tr><th>Term</th><th>Meaning</th></tr></thead>
  <tbody>
    <tr><td>Module</td><td>A list BaseLattice makes for one job in the business, such as Buyers or Orders</td></tr>
    <tr><td>Record</td><td>One entry in a module, such as one buyer or one order</td></tr>
    <tr><td>Field</td><td>One piece of information on a record, such as a phone number or a date</td></tr>
    <tr><td>Story</td><td>A record's history: who added it, what changed, and notes</td></tr>
    <tr><td>Import</td><td>Bringing many records in at once from an Excel or CSV file</td></tr>
    <tr><td>Test mode</td><td>Trying a module with sample records that do not touch real ones</td></tr>
    <tr><td>Review needed</td><td>The team checks a module before it switches on</td></tr>
    <tr><td>Teammate</td><td>A person the owner invited from Team; adds and changes records</td></tr>
  </tbody>
</table>
`;

/* Paid marketing course: every term from the 10 videos, with the videos' own worked examples. */
const PM_CHEAT_SHEET = `
<p class="lead">Every term from the 10 course videos on one page: what it means, how to work it out, and the trap to avoid. Keep it open while you work.</p>
<p class="note">Every figure here is a training example, not any real shop’s results. Platforms change their definitions and names: check the platform’s own help pages (listed at the end), and always write down the definition you used.</p>

<h2 id="rules">The 5 rules</h2>
<ol>
  <li><b>Say the dates and the level</b> with every number: which 7 days, and campaign, ad set or ad.</li>
  <li><b>Say the denominator</b> with every rate: per impression, per click, per session or per user.</li>
  <li><b>Keep the same basis</b> every week: with or without discounts, tax, shipping and returns.</li>
  <li><b>Think in contribution</b>, not only revenue. ROAS is not profit.</li>
  <li><b>Prove it with a test.</b> A before-and-after change alone does not prove the cause.</li>
</ol>

<h2 id="p1">1. Impressions, reach and frequency</h2>
<table class="tbl"><thead><tr><th>Term</th><th>What it means</th><th>Work it out · example</th></tr></thead><tbody>
  <tr><td><b>Impression</b></td><td>One time the ad was shown on a screen. One person can make many impressions.</td><td>Counted by the platform.</td></tr>
  <tr><td><b>Reach</b></td><td>How many different people saw the ad at least once.</td><td>Select all the dates together in the report. Never add daily reach.</td></tr>
  <tr><td><b>Average frequency</b></td><td>How many times each person saw the ad, on average.</td><td>Impressions ÷ reach. 20,000 ÷ 10,000 = <b>2</b></td></tr>
  <tr><td><b>Reach from two platforms</b></td><td>Each platform counts only its own users, and the same person may use both.</td><td>Meta 10,000 and Google 8,000: between 10,000 and 18,000 different people. Not 18,000.</td></tr>
  <tr><td><b>Period and level</b></td><td>The dates and the level (campaign, ad set or ad) a number belongs to.</td><td>“Last 7 days, campaign level.”</td></tr>
</tbody></table>

<h2 id="p2">2. Clicks, visits and conversion rates</h2>
<table class="tbl"><thead><tr><th>Term</th><th>What it means</th><th>Work it out · example</th></tr></thead><tbody>
  <tr><td><b>All clicks</b></td><td>Every click on the ad: the link, likes, comments, the profile, “see more”.</td><td>The biggest click number. Not visits.</td></tr>
  <tr><td><b>Link clicks</b></td><td>Clicks on the ad’s link to its destination.</td><td>One person can click more than once.</td></tr>
  <tr><td><b>Outbound clicks</b></td><td>Clicks that take people off the platform, to the website.</td><td>A Meta term.</td></tr>
  <tr><td><b>Unique clickers</b></td><td>How many different people clicked.</td><td>Never more than the clicks.</td></tr>
  <tr><td><b>Landing page view</b></td><td>The website page really loaded after a link click, counted by the site’s tag.</td><td>500 link clicks, 450 landing page views. Check the other 50: page speed, the pixel, redirects. Do not guess one cause.</td></tr>
  <tr><td><b>User</b> · <b>session</b></td><td>A user is one person, as far as the analytics tool can tell (an estimate). A session is one visit; in GA4 it ends after 30 minutes with no activity.</td><td>Noor visits on Monday and comes back on Wednesday to order: users 1, sessions 2.</td></tr>
  <tr><td><b>Conversion rate</b></td><td>The share of a group that bought. Always say the group (the denominator).</td><td>10 purchases: 10 ÷ 500 link clicks = <b>2%</b> (click-based purchase rate) · 10 ÷ 400 sessions = <b>2.5%</b> (session conversion rate)</td></tr>
  <tr><td><b>Percentage point</b> · <b>percent</b></td><td>The plain difference between two rates, or the change relative to where it started.</td><td>2% → 3% = <b>+1 percentage point</b>. (3 − 2) ÷ 2 = <b>+50%</b>. 1,000 sessions: 20 orders → 30 orders.</td></tr>
</tbody></table>

<h2 id="p3">3. AOV and order economics</h2>
<table class="tbl"><thead><tr><th>Term</th><th>What it means</th><th>Work it out · example</th></tr></thead><tbody>
  <tr><td><b>AOV</b>, average order value</td><td>The average revenue of one order, on a stated basis.</td><td>Revenue ÷ orders. 20,000 ÷ 100 = <b>QAR 200</b></td></tr>
  <tr><td><b>Revenue basis</b></td><td>What the revenue includes: discounts, tax, delivery fees, returns, cancellations.</td><td>For example: product revenue, after discounts, without tax and the delivery fee. Keep it the same every week.</td></tr>
  <tr><td><b>Platform AOV</b> · <b>net revenue per order</b></td><td>The ad platform’s AOV is purchase value ÷ purchases, as its pixel reports them. The store’s net revenue per order is after returns and cancellations.</td><td>Same week: Ads Manager AOV QAR 220, store net revenue per order QAR 190. Both are right; the definitions differ.</td></tr>
  <tr><td><b>Basket value</b></td><td>How much one order is worth. Bundles, complementary products and a free-delivery threshold can raise it.</td><td>Check the contribution first.</td></tr>
  <tr><td><b>Variable costs</b></td><td>The costs each order brings: the product, packaging, payment fee, delivery, expected returns.</td><td></td></tr>
  <tr><td><b>Contribution before advertising</b></td><td>What an order leaves after its variable costs, before ad spend.</td><td>Revenue − variable costs. Order: 200 − 130 = <b>QAR 70</b>. Bundle: 240 − 180 = <b>QAR 60</b>. The bigger basket earns less.</td></tr>
</tbody></table>

<h2 id="p4">4. Terms for business discussions</h2>
<p>One training-example week: 400,000 impressions, 4,000 link clicks, spend QAR 8,000, 120 orders.</p>
<p><b>Advertising and conversion</b></p>
<table class="tbl"><thead><tr><th>Term</th><th>What it means</th><th>Work it out · example</th></tr></thead><tbody>
  <tr><td><b>CTR</b>, click-through rate</td><td>The share of impressions that got a click. Say which clicks.</td><td>Clicks ÷ impressions. 4,000 ÷ 400,000 = <b>1%</b></td></tr>
  <tr><td><b>CPC</b>, cost per click</td><td>What one click cost, on average.</td><td>Spend ÷ clicks. 8,000 ÷ 4,000 = <b>QAR 2</b></td></tr>
  <tr><td><b>CPM</b>, cost per mille</td><td>What 1,000 impressions cost. Mille means thousand.</td><td>Spend ÷ impressions × 1,000. 8,000 ÷ 400,000 × 1,000 = <b>QAR 20</b></td></tr>
  <tr><td><b>Add to cart</b></td><td>A product put in the cart: a sign of buying interest.</td><td>600 of the 4,000 link clicks</td></tr>
  <tr><td><b>Checkout abandonment</b></td><td>The share of started checkouts that did not end in an order. If it is high, check the delivery fee, payment options and checkout errors.</td><td>300 checkouts started, 180 left: 180 ÷ 300 = <b>60%</b></td></tr>
  <tr><td><b>Conversion rate</b></td><td>Orders ÷ the group you name.</td><td>120 ÷ 4,000 link clicks = <b>3%</b></td></tr>
  <tr><td><b>CPA</b>, cost per acquisition</td><td>What one action cost. Say which action.</td><td>Spend ÷ actions.</td></tr>
  <tr><td><b>Cost per order</b></td><td>What one order cost in ad spend.</td><td>Spend ÷ orders. 8,000 ÷ 120 = <b>QAR 66.67</b></td></tr>
</tbody></table>
<p><b>Customers</b></p>
<table class="tbl"><thead><tr><th>Term</th><th>What it means</th><th>Work it out · example</th></tr></thead><tbody>
  <tr><td><b>CAC</b>, customer acquisition cost</td><td>What it cost to win one new customer. Cost per order is not CAC: some orders come from returning customers. Some companies add other costs: ask for the company’s definition.</td><td>Of the 120 orders, 80 are new customers. Ad spend only: 8,000 ÷ 80 = <b>QAR 100</b></td></tr>
  <tr><td><b>New</b> · <b>returning customer</b></td><td>A person buying for the first time, or one who bought before.</td><td></td></tr>
  <tr><td><b>Repeat purchase rate</b></td><td>Of the people who bought in a period, the share who bought again.</td><td>1,000 new customers in January, 250 bought again within 90 days: 250 ÷ 1,000 = <b>25%</b></td></tr>
  <tr><td><b>LTV</b>, lifetime value</td><td>What one customer brings over time. Always say the time horizon and the basis: revenue or contribution.</td><td>12-month revenue LTV QAR 300, but contribution LTV QAR 90. With CAC QAR 100, each new customer loses QAR 10 in those 12 months.</td></tr>
</tbody></table>
<p><b>Sales and profit</b> (the same week)</p>
<table class="tbl"><thead><tr><th>Term</th><th>What it means</th><th>Work it out · example</th></tr></thead><tbody>
  <tr><td><b>Gross sales</b></td><td>All items at the price before discounts.</td><td>QAR 30,000</td></tr>
  <tr><td><b>Net sales</b></td><td>What the business really gets: gross sales less discounts, cancellations and returns.</td><td>30,000 − 2,400 − 600 − 600 = <b>QAR 26,400</b></td></tr>
  <tr><td><b>UPT</b>, units per transaction</td><td>How many items one order has, on average.</td><td>300 units ÷ 120 orders = <b>2.5</b></td></tr>
  <tr><td><b>COGS</b>, cost of goods sold</td><td>What the products sold cost the business to buy.</td><td>QAR 15,840</td></tr>
  <tr><td><b>Gross margin</b></td><td>The share of net sales left after COGS.</td><td>(26,400 − 15,840) ÷ 26,400 = <b>40%</b></td></tr>
  <tr><td><b>Contribution before advertising</b></td><td>Net sales less COGS and the other costs of each order (delivery, payment fee, packing).</td><td>26,400 − 15,840 − 1,320 = <b>QAR 9,240</b> (35% of net sales)</td></tr>
  <tr><td><b>Contribution after advertising</b></td><td>Contribution before advertising, less the ad spend. Not final profit: fixed overheads (salaries, rent, software) still come off.</td><td>9,240 − 8,000 = <b>QAR 1,240</b></td></tr>
  <tr><td><b>ROAS</b>, return on ad spend</td><td>Revenue the platform gives the ads credit for, per riyal of ad spend. ROAS is revenue, not profit.</td><td>26,400 ÷ 8,000 = <b>3.3</b></td></tr>
  <tr><td><b>MER</b>, marketing efficiency ratio</td><td>There is no single standard definition: write the company’s. A training definition: total net sales from all channels ÷ total marketing spend.</td><td>60,000 ÷ 12,000 = <b>5</b></td></tr>
  <tr><td><b>Attributed</b> · <b>incremental sales</b></td><td>Attributed: the sales an ad got the credit for. Incremental: the extra sales that would not have happened without the ad.</td><td>Someone searched “Halamama”, clicked the ad and bought: the ad gets the credit, but the sale may not be new. Only a controlled test shows incremental sales.</td></tr>
</tbody></table>
<p><b>Operations</b></p>
<table class="tbl"><thead><tr><th>Term</th><th>What it means</th><th>Work it out · example</th></tr></thead><tbody>
  <tr><td><b>Budget pacing</b></td><td>How fast the budget is being spent, against the plan.</td><td>Monthly budget QAR 30,000. Day 10 of 30: the plan is QAR 10,000, but QAR 14,000 is spent: <b>40% ahead</b>. The budget will run out before the month ends.</td></tr>
  <tr><td><b>Stock cover</b></td><td>How many days the current stock lasts.</td><td>Stock ÷ average daily sales. 60 units ÷ 4 a day = <b>15 days</b></td></tr>
  <tr><td><b>Replenishment</b></td><td>The lead time for new stock to arrive.</td><td>21 days &gt; 15 days of cover: do not push ads for this product.</td></tr>
  <tr><td><b>Fulfilment</b></td><td>The capacity to deliver orders: people, time, delivery and assembly.</td><td>Ask operations before you scale the ads.</td></tr>
</tbody></table>

<h2 id="p5">5. Reduce wasted spend, improve conversion</h2>
<p><b>The 6 steps, in this order:</b> 1 validate the measurement · 2 check the product economics and availability · 3 check traffic relevance · 4 inspect the buying journey · 5 run a controlled test · 6 decide: continue, change, stop or increase.</p>
<table class="tbl"><thead><tr><th>Term</th><th>What it means</th><th>Example</th></tr></thead><tbody>
  <tr><td><b>Search terms report</b></td><td>The searches people really typed before your ad showed (Google Ads).</td><td>“ride on car repair”: 30 clicks, QAR 90, 0 orders.</td></tr>
  <tr><td><b>Negative keywords</b></td><td>Words you tell the platform not to show your ads for.</td><td>repair · free · jobs</td></tr>
  <tr><td><b>Message-to-product alignment</b></td><td>The ad’s promise matches the page it opens.</td><td>30% off in the ad, full price on the page: people leave.</td></tr>
  <tr><td><b>Destination</b></td><td>The page the ad opens. For a product ad, the product’s own page, not the home page.</td><td></td></tr>
  <tr><td><b>Controlled test</b></td><td>One main change for a test group, a control group kept the same, then compare.</td><td>Free-delivery bar: test 45% vs control 38% checkout to purchase.</td></tr>
  <tr><td><b>Test record</b></td><td>Hypothesis, main change, success metric, guardrails (numbers that must not get worse), spending boundary (the most you will spend), owner, review condition.</td><td>Written before the test starts.</td></tr>
  <tr><td><b>Causation</b></td><td>The change really caused the result. Before-and-after alone cannot show it: the season, stock or prices may have changed too.</td><td></td></tr>
</tbody></table>
<p class="callout">Three traps: cheaper clicks are not always better · a higher conversion rate can come with fewer orders · lower spend alone is not the goal: more contribution after advertising is.</p>

<h2 id="p6">6. Frameworks for a toys business</h2>
<table class="tbl"><thead><tr><th>Framework</th><th>What it means</th><th>Example</th></tr></thead><tbody>
  <tr><td><b>STP</b>: segmentation, targeting, positioning</td><td>Split buyers into groups, choose the group to reach first, and say the one benefit that matters to them.</td><td>The adult purchaser, the buying occasion, the budget, the play category, a verified product benefit.</td></tr>
  <tr><td><b>Verified product information</b></td><td>Only what the maker or the product page says, with the manufacturer’s age guidance. Never invent a benefit.</td><td></td></tr>
  <tr><td><b>Product and category prioritization</b></td><td>Contribution, stock, replenishment, delivery and returns, all together.</td><td>Creative kits QAR 15 after ads and 60 days of stock: investigate first. Ride-on: fix the stock first. Discounted toys −QAR 22: pause.</td></tr>
  <tr><td><b>Full-funnel diagnosis</b></td><td>Exposure → clicks → website visits → product views → carts → checkout → purchases. Find the first step that changed.</td><td></td></tr>
  <tr><td><b>Hypothesis, test, review</b></td><td>A clear test record, and a decision rule agreed before the test.</td><td></td></tr>
  <tr><td><b>Basket value and retention</b></td><td>Relevant complements and repeat purchases, while protecting the contribution.</td><td></td></tr>
</tbody></table>

<h2 id="p7">7. Competitors and marketplaces</h2>
<p><b>The 9-point checklist:</b> 1 the exact product, variant and pack · 2 the price and promotion conditions (“up to”, “save”, “T&amp;Cs apply”) · 3 the delivery charge and the total basket cost · 4 stock and delivery promise · 5 returns terms · 6 product information · 7 the mobile shopping experience · 8 the public advertising message · 9 the source and the date you saw it.</p>
<table class="tbl"><thead><tr><th>Term</th><th>What it means</th><th>Example</th></tr></thead><tbody>
  <tr><td><b>Total basket cost</b></td><td>The products plus delivery, for the same basket in both shops.</td><td>Competitor B: 69 + 33 + 20 delivery = QAR 122. Us: 75 + 35, free delivery = QAR 110.</td></tr>
  <tr><td><b>What an ad cannot tell you</b></td><td>A competitor’s spend, conversion rate, ROAS or profit.</td><td></td></tr>
  <tr><td><b>Retailer</b> · <b>marketplace</b></td><td>A retailer buys and sells its own stock. A marketplace lets independent sellers sell. Selling many brands does not make a shop a marketplace.</td><td></td></tr>
  <tr><td><b>GMV</b>, gross merchandise value</td><td>The value of all goods sold through a platform, all sellers together. Not the platform’s revenue.</td><td>QAR 500,000 in a month.</td></tr>
  <tr><td><b>Platform revenue</b></td><td>What the platform keeps: commissions, seller fees, ads.</td><td>QAR 60,000</td></tr>
  <tr><td><b>Take rate</b></td><td>The share of GMV the platform keeps.</td><td>Platform revenue ÷ GMV. 60,000 ÷ 500,000 = <b>12%</b></td></tr>
</tbody></table>

<h2 id="p8">8. The weekly report</h2>
<ol>
  <li>Period, currency and definitions, at the top.</li>
  <li>Results against the previous comparable period and the target.</li>
  <li>Spend, orders, revenue, cost per order, AOV, ROAS, and the click-based purchase rate (orders ÷ ad clicks: 120 ÷ 4,000 = 3%).</li>
  <li>Contribution, with its assumption (for example 35% of product revenue).</li>
  <li>Breakdowns: categories, new and returning customers.</li>
  <li>Operations: stock cover, replenishment, returns.</li>
  <li>Evidence for each explanation, and what is still uncertain.</li>
  <li>The next action, its owner, the spending boundary and the review date.</li>
  <li>The decision you need from management.</li>
</ol>
<p class="callout">The one-minute presentation answers 5 questions: What happened? What does it mean commercially? What remains uncertain? What should we do next? What decision is needed?</p>

<h2 id="p9">9. Discovery with the business</h2>
<table class="tbl"><thead><tr><th>Term</th><th>What it means</th></tr></thead><tbody>
  <tr><td><b>Discovery</b></td><td>Learning what the business needs, and what you have, before you change anything.</td></tr>
  <tr><td><b>Access request</b></td><td>A short message asking for your own login, with only the access you need, read-only first where you can. Never share passwords.</td></tr>
  <tr><td><b>Homework</b></td><td>Read the website, the products and the reports you can already see, before the meeting.</td></tr>
  <tr><td><b>Discovery questions</b></td><td>The goals, the decisions they make, the reports they use, the numbers they trust, and the limits (stock, budget, team).</td></tr>
  <tr><td><b>Reports: needed vs can give</b></td><td>For each report they want: what you can give now, what waits for data or access, and when.</td></tr>
  <tr><td><b>Gap map</b></td><td>Three columns: what the business needs · what I have · what I must learn or set up.</td></tr>
  <tr><td><b>Weak point</b></td><td>Written as: the problem, its commercial impact, the solution, the owner, the helper and the date. Facts, not blame.</td></tr>
  <tr><td><b>Impact and effort</b></td><td>High impact, low effort: quick wins, do first. High impact, high effort: big projects, plan them. Low impact, low effort: small tasks, when there is time. Low impact, high effort: drop, or later.</td></tr>
  <tr><td><b>First 30 days</b> · <b>weekly rhythm</b></td><td>A plan for the first month, then the same short check-in every week.</td></tr>
  <tr><td><b>Follow-up note</b></td><td>After the meeting: what you heard, what you can give now, what waits, the weak points in order, and a clear next step.</td></tr>
</tbody></table>

<h2 id="p10">10. From request to report</h2>
<table class="tbl"><thead><tr><th>Term</th><th>What it means</th></tr></thead><tbody>
  <tr><td><b>The decision behind it</b></td><td>What the business will decide with the report. Ask: “What decision will this help you make?”</td></tr>
  <tr><td><b>Restate</b></td><td>Say the request back in one line: “Just to check I understood: you want …, to decide …. Is that right?”</td></tr>
  <tr><td><b>The 6 questions</b></td><td>What decision will this help you make? · Which period, compared with what? · Which numbers: store orders or the ad platform? · One number, a table or a chart? · When do you need it? Would a first answer help? · Who else will read it?</td></tr>
  <tr><td><b>Request note</b></td><td>Sent the same day, 5 lines: You asked · It will help you decide · Period and numbers (which tool) · Format and deadline · My questions and blockers.</td></tr>
  <tr><td><b>Same day</b> · <b>within 1 working day</b> · <b>on the agreed day</b></td><td>Same day: write back what you understood, and when you will deliver. Within 1 working day: your questions and any blockers. On the agreed day: deliver. Running late? Say so before the deadline, not after.</td></tr>
  <tr><td><b>Blocker</b></td><td>Something that stops the report: data, access or people. Say what is blocked, the impact, what you need, from whom, by when, and what you will give meanwhile.</td></tr>
  <tr><td><b>Read-only access</b></td><td>Your own login with only what a report needs. GA4: the <b>Viewer</b> role (the roles are Administrator, Editor, Marketer, Analyst and Viewer). A store admin such as Shopify: a staff account with permissions such as <b>Reports</b> (Analytics) and <b>View</b> (Orders); exporting orders is a separate <b>Export</b> permission. Never ask for anyone’s password.</td></tr>
  <tr><td><b>Data restrictions</b> (GA4)</td><td><b>No Cost Metrics</b> and <b>No Revenue Metrics</b> hide those numbers: they show as 0. Ask before you report 0 sales.</td></tr>
  <tr><td><b>Export</b> (CSV)</td><td>When access is not possible: a file of the report from someone who has access, or a 15-minute screen-share.</td></tr>
  <tr><td><b>“Ad platform numbers only”</b></td><td>The label on any report you could not check against the store’s orders.</td></tr>
  <tr><td><b>BLUF</b></td><td>Bottom line up front: the answer first, then the numbers, what they show, what they don’t, and the next step.</td></tr>
  <tr><td><b>Request list</b></td><td>Every request in one list: the request, who asked, the date asked, the date you replied and the date you delivered.</td></tr>
  <tr><td><b>Weekly update</b></td><td>On the last working day, 4 lines: done · in progress · blocked · next week.</td></tr>
</tbody></table>
<p class="callout">Sentences to use: “Just to check I understood: you want …, to decide …. Is that right?” · “Do you mean store sales after returns, or the ad platform’s purchase value?” · “I will send my questions today, and the report by Wednesday.” · “I’m blocked on the store export. Could you help me get it by tomorrow?” · “I don’t know yet. I will check and come back to you by Thursday.” · “Here is the answer first. The details are below.”</p>

<h2 id="sources">Where the definitions come from</h2>
<p>Each platform defines its own metrics, and the names change over time. Before you quote a definition at work, check it on the platform’s own help pages:</p>
<ul>
  <li><b>Meta Business Help Center</b> (<span class="mono">facebook.com/business/help</span>): search “reach”, “impressions”, “frequency”, “link clicks”, “outbound clicks”, “landing page views”.</li>
  <li><b>Google Ads Help</b> (<span class="mono">support.google.com/google-ads</span>): search “CTR”, “CPC”, “CPM”, “conversion rate”, “search terms report”, “negative keywords”.</li>
  <li><b>Google Analytics Help</b> (<span class="mono">support.google.com/analytics</span>): search “users”, “sessions”, “key events”, “access and data-restriction management”.</li>
  <li><b>Shopify Help Center</b> (<span class="mono">help.shopify.com</span>): search “store permissions”, “export reports”, “exporting orders”.</li>
</ul>
<p><b>Free courses to go further:</b> Meta Blueprint (<span class="mono">facebook.com/business/learn</span>) and Google Skillshop (<span class="mono">skillshop.withgoogle.com</span>).</p>
<p class="note">The tools above are examples. A business may use other ad platforms and analytics tools; the ideas are the same.</p>
`;

/* Paid marketing course: nine example reports filled in with the videos' training examples. */
const PM_EXAMPLE_REPORTS = `
<p class="lead">Nine reports a performance marketer makes, filled in with the course’s training examples. For each one: what it shows, how a business uses it to decide, and the mistakes to avoid.</p>
<p class="note">Every figure here is a training example from the course videos, not Halamama’s or any real shop’s results. Halamama’s prices and policies are from its public website, seen on 24 December 2026. Competitor B is invented.</p>

<p><b>The reports:</b></p>
<ol>
  <li>The weekly one-page report</li>
  <li>Reach and frequency</li>
  <li>The funnel</li>
  <li>Categories: which one first</li>
  <li>Search terms</li>
  <li>The test record</li>
  <li>The competitor snapshot</li>
  <li>Discovery: reports needed, and the gap map</li>
  <li>The request note, the answer and the request list</li>
</ol>

<h2 id="weekly">1. The weekly one-page report</h2>
<p>The report management reads every week (Part 8). One page, always in the same order, so changes are easy to see.</p>
<p><b>Period:</b> 14–20 Dec 2026, compared with 7–13 Dec 2026. <b>Currency:</b> QAR.<br>
<b>Definitions:</b> attributed orders, credited to the ads by the platform, with the same attribution method both weeks. Revenue is product revenue after discounts, without tax and shipping. Contribution before advertising is 35% of product revenue (an assumption). In this simplified example there are no returns, cancellations or later changes.</p>
<table class="tbl"><thead><tr><th>Metric</th><th>7–13 Dec</th><th>14–20 Dec</th><th>Change</th><th>Target</th></tr></thead><tbody>
  <tr><td>Spend</td><td>QAR 10,000</td><td>QAR 8,000</td><td>−20%</td><td></td></tr>
  <tr><td>Ad clicks</td><td>5,000</td><td>4,000</td><td>−20%</td><td></td></tr>
  <tr><td>Orders</td><td>100</td><td>120</td><td>+20%</td><td>110 ✓</td></tr>
  <tr><td>Revenue</td><td>QAR 20,000</td><td>QAR 26,400</td><td>+32%</td><td></td></tr>
  <tr><td>Click-based purchase rate</td><td>2%</td><td>3%</td><td>+1 percentage point</td><td></td></tr>
  <tr><td>Cost per order</td><td>QAR 100</td><td>QAR 66.67</td><td>−33%</td><td>≤ QAR 80 ✓</td></tr>
  <tr><td>AOV</td><td>QAR 200</td><td>QAR 220</td><td>+10%</td><td></td></tr>
  <tr><td>ROAS</td><td>2.0</td><td>3.3</td><td>+1.3</td><td>≥ 3.0 ✓</td></tr>
  <tr><td>Contribution before advertising</td><td>QAR 7,000</td><td>QAR 9,240</td><td>+32%</td><td></td></tr>
  <tr><td><b>Contribution after advertising</b></td><td><b>−QAR 3,000</b></td><td><b>QAR 1,240</b></td><td>+QAR 4,240</td><td>QAR 1,000 ✓</td></tr>
</tbody></table>
<p class="formula">Contribution after advertising = 26,400 × 35% − 8,000 = 9,240 − 8,000 = QAR 1,240</p>
<p><b>Breakdowns.</b> Categories: creative kits 70 orders, QAR 12,600 · ride-on 20 orders, QAR 7,400 · other 30 orders, QAR 6,400. Customers: 80 orders from new customers, 40 from returning customers.</p>
<p><b>Operations.</b> Ride-on: stock cover 6 days, replenishment 30 days, so hold. Creative kits: 60 days of stock. Returns are final only after 14 days (Halamama’s public refund policy).</p>
<p><b>Evidence.</b> The purchase rate rose with the free-delivery bar A/B test: checkout → purchase 45% in the test group vs 38% in the control. Orders above QAR 100 went from 60% to 72%. Spend fell because 3 irrelevant search terms became negative keywords and the ride-on ads were paused for stock.</p>
<p><b>Uncertainty.</b> Qatar National Day (18 Dec) fell in this week · attributed is not proven extra sales · one week of data only · the 35% contribution is an assumption · returns are not final yet.</p>
<p><b>Next action.</b> Raise the weekly budget by 20%, to a maximum of QAR 9,600, only on creative kits. Ride-on ads stay paused until new stock arrives. Owner: the performance marketer. Review: 4 January 2027. Stop if cost per order goes above QAR 80 or contribution after advertising goes below 0.</p>
<p class="callout"><b>Decision needed:</b> approve +20% for 2 weeks, a maximum of QAR 9,600 per week.</p>
<p><b>How the business uses it.</b> Management reads one page and decides: approve, change or stop. The fixed order lets them compare weeks quickly, and the decision line tells them exactly what you are asking for.</p>
<p><b>Mistakes to avoid.</b> Changing a definition between weeks without saying so · showing ROAS without contribution · writing a cause with no evidence · no owner or review date · no clear decision.</p>
<p class="note">The one-minute version answers 5 questions: What happened? What does it mean commercially? What remains uncertain? What should we do next? What decision is needed?</p>

<h2 id="reach">2. Reach and frequency</h2>
<p>How many different people saw the ads, and how often (Part 1).</p>
<table class="tbl"><thead><tr><th>Platform</th><th>Dates · level</th><th>Reach</th><th>Impressions</th><th>Frequency</th></tr></thead><tbody>
  <tr><td>Meta</td><td>14–20 Dec · campaign</td><td>10,000</td><td>20,000</td><td>2.0</td></tr>
  <tr><td>Google</td><td>14–20 Dec · campaign</td><td>8,000</td><td>16,000</td><td>2.0</td></tr>
  <tr><td><b>Both</b></td><td></td><td><b>between 10,000 and 18,000</b></td><td><b>36,000</b></td><td>not known</td></tr>
</tbody></table>
<p>Impressions can be added across platforms. Reach cannot: the same person may use both, and neither platform can see the other’s users. So the people reached are at least 10,000 and at most 18,000.</p>
<p><b>How the business uses it.</b> To plan an occasion (Eid, a birthday season, back to school): how many gift buyers saw the message, and how often. Week by week, watch frequency next to CTR: when frequency goes up and CTR goes down, the same people are seeing the same ad again and again (creative fatigue, see report 3).</p>
<p><b>Mistakes to avoid.</b> Adding daily reach (select all the dates together instead) · adding reach from two platforms · comparing periods of different lengths.</p>

<h2 id="funnel">3. The funnel</h2>
<p>Every step from seeing the ad to buying, last week next to this week (Part 6). Find the <b>first step that changed</b>, and fix that step.</p>
<table class="tbl"><thead><tr><th>Step</th><th>Measure</th><th>Last week</th><th>This week</th></tr></thead><tbody>
  <tr><td>Exposure</td><td>impressions</td><td>100,000</td><td>100,000</td></tr>
  <tr><td>Exposure</td><td>frequency</td><td>2.0</td><td><b>5.0</b></td></tr>
  <tr><td>Clicks</td><td>CTR (link)</td><td>1.5%</td><td><b>0.8%</b></td></tr>
  <tr><td>Website visits</td><td>landing page views ÷ link clicks</td><td>90%</td><td>89%</td></tr>
  <tr><td>Product views</td><td>product views ÷ visits</td><td>60%</td><td>60%</td></tr>
  <tr><td>Cart</td><td>product view → cart</td><td>15%</td><td>15%</td></tr>
  <tr><td>Checkout</td><td>cart → checkout</td><td>70%</td><td>69%</td></tr>
  <tr><td>Purchases</td><td>checkout → purchase</td><td>45%</td><td>45%</td></tr>
</tbody></table>
<p>The first step that changed is <b>clicks</b>: frequency went from 2 to 5 and CTR fell, while the steps after it stayed almost the same. This is creative fatigue. The fix is a new creative or a wider audience. The product page and the checkout do not need to change.</p>
<p><b>How the business uses it.</b> It stops the team changing everything at once. One weak step gets one owner: the creative team for clicks, the web team for the product page or checkout, operations for stock and delivery.</p>
<p><b>Mistakes to avoid.</b> Judging only the last step (purchases) · rates with no denominator · comparing weeks with different promotions without saying so.</p>

<h2 id="categories">4. Categories: which one first</h2>
<p>Where the next riyal of ad spend should go (Part 6). Cost per order from ads is about QAR 30 in all three.</p>
<table class="tbl"><thead><tr><th></th><th>Creative kits</th><th>Ride-on toy (popular)</th><th>Discounted toys</th></tr></thead><tbody>
  <tr><td>Contribution per order (before ads)</td><td>QAR 45</td><td>QAR 90</td><td>QAR 8</td></tr>
  <tr><td>Contribution after ads</td><td>45 − 30 = <b>QAR 15</b></td><td>90 − 30 = <b>QAR 60</b></td><td>8 − 30 = <b>−QAR 22</b></td></tr>
  <tr><td>Stock cover</td><td>60 days</td><td>6 days</td><td>90 days</td></tr>
  <tr><td>Replenishment</td><td>14 days</td><td>30 days</td><td>21 days</td></tr>
  <tr><td>Delivery</td><td>standard</td><td>assembled and installed</td><td>standard</td></tr>
  <tr><td>Expected returns</td><td>low</td><td>low</td><td>high</td></tr>
  <tr><td><b>Decision</b></td><td><b>Investigate first:</b> a small test</td><td><b>Fix stock first:</b> talk to the stock team</td><td><b>Review the discount</b>, pause the ads</td></tr>
</tbody></table>
<p><b>How the business uses it.</b> To agree with the stock, finance and operations teams where the budget goes, and why. The highest contribution is not always first: the ride-on would sell out in 6 days, and the clicks after that would be wasted.</p>
<p><b>Mistakes to avoid.</b> Choosing by revenue or ROAS alone · forgetting stock cover and replenishment · pushing a category that loses money on every ad order.</p>

<h2 id="search">5. Search terms</h2>
<p>The searches people really typed before the Google ad showed (Part 5).</p>
<table class="tbl"><thead><tr><th>Search term</th><th>Clicks</th><th>Cost</th><th>Orders</th><th>Action</th></tr></thead><tbody>
  <tr><td>ride on car qatar</td><td>40</td><td>QAR 120</td><td>4</td><td>keep</td></tr>
  <tr><td>ride on car repair</td><td>30</td><td>QAR 90</td><td>0</td><td>negative keyword: <b>repair</b></td></tr>
  <tr><td>free toys giveaway</td><td>25</td><td>QAR 75</td><td>0</td><td>negative keyword: <b>free</b></td></tr>
  <tr><td>toy shop jobs doha</td><td>15</td><td>QAR 45</td><td>0</td><td>negative keyword: <b>jobs</b></td></tr>
</tbody></table>
<p class="formula">Wasted: 90 + 75 + 45 = QAR 210 on 70 clicks, 0 orders</p>
<p><b>How the business uses it.</b> A weekly review is a quick win: it stops paying for people who were never going to buy, and the money goes back to the searches that sell.</p>
<p><b>Mistakes to avoid.</b> Blocking a word that real buyers also use (check the other searches with that word first) · judging a search term from 2 or 3 clicks · never looking at the report at all.</p>

<h2 id="test">6. The test record</h2>
<p>Written <b>before</b> a test starts, so everyone agrees what success means (Part 5). It has 7 fields:</p>
<table class="tbl"><tbody>
  <tr><td><b>Hypothesis</b></td><td>Showing the QAR 100 free-delivery bar on product pages will raise the checkout → purchase rate.</td></tr>
  <tr><td><b>Main change</b></td><td>The free-delivery bar only: one change.</td></tr>
  <tr><td><b>Success metric</b></td><td>Checkout → purchase rate</td></tr>
  <tr><td><b>Guardrails</b></td><td>Contribution per order stays at or above QAR 60 · the return rate does not go up</td></tr>
  <tr><td><b>Spending boundary</b></td><td>A maximum of QAR 3,000 ad spend</td></tr>
  <tr><td><b>Owner</b></td><td>The performance marketer</td></tr>
  <tr><td><b>Review condition</b></td><td>After 14 days or 400 checkouts, whichever is later</td></tr>
</tbody></table>
<p><b>Control group.</b> An A/B test: 50% of visitors see the old page and 50% the new one. Only comparing the two groups shows the real effect of the change.</p>
<p><b>The 4 decisions</b>, agreed before the test starts:</p>
<ul>
  <li><b>Continue:</b> the results look good, but there is not enough evidence yet.</li>
  <li><b>Change:</b> the idea is promising, but a guardrail broke. Change the version and test again.</li>
  <li><b>Stop:</b> no improvement, or a loss. Stop, and write down the learning.</li>
  <li><b>Increase allocation:</b> the metric improved, the guardrails are safe and there is enough data. Increase step by step, for example 20% at a time.</li>
</ul>
<p>In report 1, this test is the evidence: checkout → purchase 45% in the test group vs 38% in the control.</p>
<p><b>How the business uses it.</b> Management knows the most the test can cost, what counts as success and when the answer comes. Writing every result in an experiment log, even when a test fails, means the business does not pay to learn the same thing twice.</p>
<p><b>Mistakes to avoid.</b> Changing two things at once · no control group · changing the rule after seeing the result · judging by clicks instead of contribution.</p>

<h2 id="competitor">7. The competitor snapshot</h2>
<p>The same basket, on the same date, in two shops (Part 7).</p>
<table class="tbl"><thead><tr><th>Check</th><th>Halamama · public website, 24 Dec 2026</th><th>Competitor B · invented</th></tr></thead><tbody>
  <tr><td>4M Tea Set Painting Kit</td><td>QAR 75</td><td>QAR 69</td></tr>
  <tr><td>Mini plate painting kit</td><td>QAR 35</td><td>QAR 33</td></tr>
  <tr><td>Delivery charge</td><td>free from QAR 100 → QAR 0</td><td>QAR 20 (free above QAR 150)</td></tr>
  <tr><td><b>Total basket cost</b></td><td><b>QAR 110</b></td><td><b>QAR 122</b></td></tr>
  <tr><td>Stock and delivery promise</td><td>in stock · delivery today</td><td>in stock · 2–3 days</td></tr>
  <tr><td>Returns terms</td><td>14 days · new, unused, with tags and packaging</td><td>7 days · unopened only</td></tr>
  <tr><td>Source and date</td><td>halamama.com, 24 Dec 2026</td><td>invented for this training</td></tr>
</tbody></table>
<p>B’s headline price is lower, but this basket costs less at Halamama. With a different basket the answer can change, so always compare the same basket.</p>
<p><b>How the business uses it.</b> To write ads that lead with a real advantage (free delivery from QAR 100, delivery today) instead of starting a price war. A weekly check with the 9-point checklist takes about an hour.</p>
<p><b>Mistakes to avoid.</b> Comparing headline prices only · leaving out delivery and returns · no source or date · guessing a competitor’s spend, ROAS or profit from its ads.</p>

<h2 id="discovery">8. Discovery: reports needed, and the gap map</h2>
<p>What you make in your first weeks with a business (Part 9). First, the reports the business wants and what you can give:</p>
<table class="tbl"><thead><tr><th>Report the business needs</th><th>Can I give it now?</th><th>What I need</th></tr></thead><tbody>
  <tr><td>Weekly spend, orders, cost per order, ROAS</td><td>yes · the report 1 format</td><td>view access to the ad account · the store’s orders report</td></tr>
  <tr><td>Contribution after advertising</td><td>not yet</td><td>the contribution % from finance</td></tr>
  <tr><td>Which categories to push</td><td>partly</td><td>stock cover and replenishment time from operations</td></tr>
  <tr><td>New vs returning customers</td><td>not yet</td><td>the store’s customer report</td></tr>
  <tr><td>Competitor price check</td><td>yes · the report 7 checklist</td><td>1 hour every week</td></tr>
</tbody></table>
<p>Then the gap map: what the business needs, what I have, and what I must learn or set up.</p>
<table class="tbl"><thead><tr><th>Business needs</th><th>I have</th><th>I must learn or set up</th></tr></thead><tbody>
  <tr><td>Trusted purchase numbers</td><td>ad platform numbers</td><td><b>Set up:</b> a purchase event check, with the web team</td></tr>
  <tr><td>Contribution after advertising</td><td>spend and revenue</td><td><b>Get:</b> the contribution % from finance</td></tr>
  <tr><td>Push the right categories</td><td>orders by category</td><td><b>Get:</b> a weekly stock list from operations</td></tr>
  <tr><td>Clean search spend</td><td>Google Ads view access</td><td><b>Learn:</b> the search terms report</td></tr>
</tbody></table>
<p>A weak point, written as a process problem, not a person:</p>
<table class="tbl"><tbody>
  <tr><td><b>Problem</b></td><td>The platform counts 90 purchases; the store shows 60 orders.</td></tr>
  <tr><td><b>Commercial impact</b></td><td>ROAS looks better than it is, so budget decisions can be wrong.</td></tr>
  <tr><td><b>Solution</b></td><td>Check whether the purchase event is counted twice.</td></tr>
  <tr><td><b>Owner · helper · date</b></td><td>The web developer · the performance marketer · this Thursday</td></tr>
</tbody></table>
<p><b>How the business uses it.</b> The owner sees, in one page, what you can deliver now, what waits and for whom. The weak points go into the shared action tracker in order of impact and effort: quick wins first (the weekly search terms review, pausing ride-on ads with 4 days of stock), then the big projects (fixing purchase tracking, a new vs returning customer report).</p>
<p><b>Mistakes to avoid.</b> Promising reports before you have the data · blaming a person (“your tracking is broken”) instead of showing the facts · a gap with no owner or date. Saying “I don’t know yet” is not a weakness when a plan comes with it.</p>

<h2 id="request">9. The request note, the answer and the request list</h2>
<p>What you send the same day a request comes in (Part 10), before you start the report:</p>
<table class="tbl"><tbody>
  <tr><td><b>You asked</b></td><td>“Send me last week’s sales.”</td></tr>
  <tr><td><b>It will help you decide</b></td><td>next week’s ad budget</td></tr>
  <tr><td><b>Period and numbers (which tool)</b></td><td>net sales and orders, last week against the week before, from the store’s orders report; ad spend from the ad platforms</td></tr>
  <tr><td><b>Format and deadline</b></td><td>one table and a 3-line summary, by 12:00 tomorrow</td></tr>
  <tr><td><b>My questions and blockers</b></td><td>Do you want it by category too? I can’t open the store reports yet: could someone share last week’s export?</td></tr>
</tbody></table>
<p>The report you deliver on the agreed day, with the answer first:</p>
<table class="tbl"><thead><tr><th></th><th>The week before</th><th>Last week</th></tr></thead><tbody>
  <tr><td>Net sales (store)</td><td>QAR 38,400</td><td>QAR 41,500 (+8%)</td></tr>
  <tr><td>Orders (store)</td><td>300</td><td>310</td></tr>
  <tr><td>Ad spend</td><td>QAR 6,600</td><td>QAR 6,200</td></tr>
  <tr><td>Cost per order</td><td>6,600 ÷ 300 = QAR 22</td><td>6,200 ÷ 310 = QAR 20</td></tr>
</tbody></table>
<p class="callout"><b>Answer:</b> keep next week’s ad budget the same: net sales went up and cost per order went down. <b>Shows:</b> more orders for less ad spend. <b>Doesn’t show:</b> profit (that needs the contribution % from finance), and one week is not proof. <b>Next step:</b> keep the budget, and check again next week.</p>
<p>And the request list, which your manager can check without asking:</p>
<table class="tbl"><thead><tr><th>Request</th><th>Asked by</th><th>Asked</th><th>Replied</th><th>Delivered</th></tr></thead><tbody>
  <tr><td>Last week’s sales</td><td>manager</td><td>Sun</td><td>Sun</td><td>Mon</td></tr>
  <tr><td>Ads that are not working</td><td>manager</td><td>Mon</td><td>Mon</td><td>Wed</td></tr>
  <tr><td>How did the toys offer do?</td><td>owner</td><td>Tue</td><td>Tue</td><td>due Thu</td></tr>
</tbody></table>
<p><b>How the business uses it.</b> The manager corrects a misunderstanding the same day, before any work is wasted, and sees where every request stands without asking. After a month, the request list shows how reliable you are.</p>
<p><b>Mistakes to avoid.</b> Starting before you know the decision · mixing store sales and ad platform numbers without saying which · going quiet when you are blocked · saying a deadline is missed only after it has passed.</p>

<h2 id="practise">Practise</h2>
<p>Cover the “How the business uses it” lines. For each report, say which decision it helps the business make, then check your answer.</p>
`;

export const READINGS = [
  {
    id: 'modules-for-beginners',
    title: 'Modules for beginners: how a BaseLattice workspace works',
    short: 'Modules',
    summary: 'What a module, a record and a field are, how BaseLattice makes modules from the interview and the chat, how to add, find, change and share records, who can do what, and one exercise for your area.',
    minutes: 8,
    published: '2026-12-23',
    html: MODULES_BEGINNERS,
  },
  {
    id: 'ai-video-apis-case-study',
    title: 'AI video APIs for digital marketing: a case study',
    short: 'Case study',
    summary: 'How a small brand made three AI Reels with a paid video API: the platform, requests, token costs, prompt rules, the skip-rate lesson, risks, and a brief to build our own tool.',
    minutes: 15,
    published: '2026-12-17',
    tracks: ['content'],
    html: AI_VIDEO_CASE_STUDY,
  },
  {
    id: 'pm-cheat-sheet',
    title: 'Paid marketing cheat sheet: every term from the course',
    short: 'Cheat sheet',
    summary: 'Every term from the 10 videos on one page: what it means and how to work it out, with the course’s training examples, the 5 rules, and where the platforms define their metrics.',
    minutes: 14,
    published: '2026-12-24',
    tracks: ['marketing'],
    course: true,
    html: PM_CHEAT_SHEET,
  },
  {
    id: 'pm-example-reports',
    title: 'Example reports, and how a business uses them',
    short: 'Reports',
    summary: 'Nine reports filled in with the course’s training examples (weekly report, reach, funnel, categories, search terms, test record, competitor snapshot, discovery gap map, request note), how a business uses each one, and the mistakes to avoid.',
    minutes: 12,
    published: '2026-12-24',
    tracks: ['marketing'],
    course: true,
    html: PM_EXAMPLE_REPORTS,
  },
];

/* Whether a student of this area may read it: a course's readings only for that course's learners. */
export const readingFor = (r, track) => !r.course || r.tracks.includes(track);
/* The list sent with /api/student/me: everything except the body. own: written for their area. */
export const readingList = track => READINGS.filter(r => readingFor(r, track)).map(({ html, ...r }) => ({ ...r, own: !r.tracks || r.tracks.includes(track) }));
export const readingById = id => READINGS.find(r => r.id === id) || null;
