# MyStillTrue — Technical Design Document

**Version 1.2 · Draft amendment to approved v1.0 · Direct Supabase access, ad hoc checks and answer history**

**Confirmed decisions** — React uses Supabase JS and PostgreSQL RPCs directly. The browser calls the worker only for ad hoc checks. Keep all answer versions until deletion, display only the latest two and require a model name for every version.

I’m using [PRD v1.2 draft](PRD.md) as the requirements baseline. I’ll record feasibility test results alongside the design decisions they affect.

## 1. System architecture

### 1.1 Design decision

I’m building MyStillTrue for multiple users from Release 1. Each user signs in to a private library and authorizes their own chatbot connections. Shared libraries remain outside Release 1.

The React app signs in through Supabase Auth and uses `@supabase/supabase-js` for reads and PostgreSQL function calls (RPCs). The Model Context Protocol (MCP) server uses the shared Python library to access the same database. PostgreSQL enforces common ownership, validation and transaction rules for both paths.

The worker runs scheduled checks independently. The browser contacts its HTTP interface only when I explicitly request an immediate check. I can still save and search while the worker is unavailable.

This keeps the six-week build manageable. The main trade-off is that interactive requests and background checks share database capacity. I’ll limit concurrent checks and measure search latency while monitoring runs.

### 1.2 Components and data flow

```mermaid
flowchart TD
    Web["React + TypeScript"] -->|Google sign-in| Auth["Supabase Auth"]
    Web <-->|Supabase JS with user session| Data["Supabase Data API"]
    Chat["Authorized chatbot"] --> MCP["Python MCP server"]
    MCP --> Shared["Shared Python library"]
    Shared <-->|User or worker credentials| Data
    Data <--> DB["PostgreSQL views, RLS and RPCs"]
    Web -->|Ad hoc check only| Trigger["Worker trigger API"]
    Trigger -->|Authenticated invocation| Worker["Private worker"]
    Timer["Cloud Scheduler"] -->|Scheduled invocation| Worker
    Worker <--> Shared

    Worker --> Sources["Official documentation and release notes"]
    Worker --> Model["Language model when needed"]
    Worker --> Delivery["Email and web push"]
```

1. **Save and retrieve.** I can paste a Q&A in the browser or explicitly save one exchange through MCP. Both paths check ownership and store the original text, code blocks and available provenance. I’ll start with PostgreSQL text search and tags. Saving requires no model call.
2. **Start checks.** An explicit “Check now” action requests an ad hoc run. Both monitors start off. For recurring checks, the worker identifies due responses using their daily, weekly or monthly settings. The worker checks which monitors are still enabled before processing.
3. **Evaluate evidence.** Answer Validation compares individual claims with dated evidence for the relevant product and version. Topic Tracking compares new release entries with each topic I select, starting when tracking becomes active for that topic. I’ll reuse unchanged public evidence, compare structured values directly and use a language model for extraction or ambiguous wording when needed.
4. **Record and deliver.** The worker loads the response owner and checks that account’s current preferences and destinations before delivery. One transaction records each verified change, the in-app update and pending deliveries. A unique key per owner, change, channel and destination lets retries skip completed deliveries. If a source fails, the worker preserves the last successful result, records the failed attempt and retries without issuing a change alert.

### 1.3 Target project structure

```text
Codebase/
├── MCP/                  # Chatbot tools, OAuth and MCP transport
├── Frontend/             # React, TypeScript, Vite and Supabase JS
├── Backend/
│   └── api.py            # HTTP entry point for ad hoc worker triggers
├── Worker/
│   ├── worker.py         # Scheduled and ad hoc run orchestration
│   ├── validator.py      # Answer Validation
│   ├── tracker.py        # Topic Tracking
│   └── notifier.py       # In-app updates, email and web push
├── Shared/
│   ├── database.py       # Python Supabase clients and session handling
│   └── library.py        # Python access to shared library operations
└── sql/                  # Schema, migrations, policies, views and RPCs
```

This is the target layout. I propose using `Backend/api.py` for the worker’s trigger handler and separating tracking into `tracker.py`. The existing browser routes in `MCP/mcp_server.py` are legacy routes. React will use Supabase directly for library operations. MCP links should open the React route `/responses/{id}` on the configured web origin.

### 1.4 First design checks

| Question | How I’ll test it |
| --- | --- |
| Can a connected chatbot preserve the original exchange? | Try Claude first. Save a Q&A containing a code block, compare the stored text with the original, then search and check status from chat. Keep manual import available. |
| Can the two monitors distinguish a correction from a new capability? | Replay an optional feature announcement followed by a change to an existing requirement. Check that only the second event changes the affected claim and includes a linked correction. |
| Can delivery recover from a failure? | Repeat a check after one channel fails. Verify that successful channels receive no duplicates and measure delivery against the PRD’s five-minute target. |

### 1.5 Account isolation

- **Identity.** I’ll derive the account from a verified web session or an authorized MCP connection. A user ID supplied in a request cannot select another library. Revoking a chatbot connection ends that connection’s access.
- **Private data.** Every response, claim, finding, schedule and notification belongs to one account. Searches and direct lookups enforce ownership. Only public source content can be reused across accounts.
- **Acceptance test.** I’ll create two test accounts tracking the same public source with different alert settings. Each account must see only its own responses and findings through both interfaces. A direct request for the other account’s response must reveal no private data. A scheduled change and a delivery retry must reach only the destinations each owner enabled.

## 2. Technology choices and deployment

### 2.1 Confirmed deployment

I’ll use Google Cloud Run for compute and Supabase for PostgreSQL and authentication. I’ll develop locally and start the cloud trial when I’m ready to test a deployment. My target is US$0 in fixed infrastructure costs during development. I’ll measure usage against [Cloud Run pricing](https://cloud.google.com/run/pricing) and [Supabase’s free limits](https://supabase.com/pricing). A free Supabase project can pause after a week of inactivity, so I’ll check availability before demos.

### 2.2 Selected stack

| Layer | Choice and rationale |
| --- | --- |
| Web app | React and TypeScript built with [Vite](https://vite.dev/guide/static-deploy). Serve the static build with fallback to the React entry point for response links. Use Supabase JS for authentication, queries and RPCs. |
| Chatbot | Python and FastMCP at `/mcp`, with OAuth for connected clients. |
| Worker trigger | Python, FastAPI and Pydantic for authenticated on-demand requests. |
| Accounts and storage | Start with [Google sign-in through Supabase Auth](https://supabase.com/docs/guides/auth/social-sign-in/auth-google). Use PostgreSQL full-text search and [row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) with the authenticated user’s identity for library access. The worker gets separate, limited permissions. |
| AI and evidence | Use Python for version and value comparisons. Test [Gemini 3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite) for claim extraction and ambiguous text. Validate structured output with Pydantic and check each cited passage against the retrieved source before issuing a correction. |
| Notifications | Store in-app updates in PostgreSQL. Use [Resend](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain) with a verified sender domain for email to other users and [Firebase Cloud Messaging](https://firebase.google.com/docs/cloud-messaging/web/get-started) for web push on supported browsers. |

### 2.3 Deployment and cost checks

I’ll retain two Cloud Run services with [zero minimum instances](https://docs.cloud.google.com/run/docs/configuring/min-instances). The public service serves the Vite build, MCP and OAuth routes, and the worker’s ad hoc trigger endpoint. The trigger handler verifies the user session and access to the response before invoking the private worker with a service identity. Cloud Scheduler invokes the private worker separately. Browser sessions cannot invoke scheduler or delivery operations.

I’ll measure idle invocation costs and test immediate alerts and daily email delivery against the timing targets in Section 6.

I’ll use public or synthetic examples on the free AI tier. Before processing private material, I’ll verify the applicable [data-use terms](https://ai.google.dev/gemini-api/terms) and use a suitable paid service with minimal excerpts. The [Google Cloud trial credit](https://docs.cloud.google.com/free/docs/free-cloud-features) excludes Gemini API charges in AI Studio.

**Cost example.** At the [published standard rates](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite) of US$0.30 per million input tokens and US$2.50 per million output tokens, 100 checks averaging 2,000 input and 200 billable output tokens each would cost **US$0.11 for inference**. I’ll test the PRD’s US$1 target using total variable costs, including compute, retrieval, retries and notifications. The model choice depends on those results and the PRD’s accuracy targets.

### 2.4 AI workflow orchestration

I’ll run LangGraph inside the Python worker on Cloud Run. Python handles MCP requests, ad hoc trigger verification, scheduling, writes for findings and notification delivery. Saving and searching stay independent of the AI workflow.

For each scheduled or ad hoc run, the worker starts only the enabled branches.

- **Answer Validation** — Extract or reuse claims, retrieve dated evidence and compare structured values in Python. Use the model when the meaning is ambiguous. Require a source-backed explanation before marking a claim Outdated or Contradicted. If evidence is insufficient or conflicting, return Unverified.
- **Topic Tracking** — Compare new release entries with each actively tracked topic. Return relevant developments separately, even when every saved claim remains valid.

I’ll use [LangGraph checkpoints in PostgreSQL](https://docs.langchain.com/oss/python/langgraph/persistence) to resume interrupted work. Each run has an owner, response and scheduled time. Retries reuse the same run identifier. A failed source check preserves the last successful result and produces no change alert.

Before recording a finding, the worker rechecks ownership, response existence, the current response version for claim checks and monitoring settings. Only a new verified change creates a pending notification. Delivery runs outside the graph so replaying a step cannot directly resend an alert. I’ll test this by interrupting a run after a finding is saved, then retrying it and checking for duplicate deliveries.

## 3. Database design and access management

I’ll keep the question and settings on the response, the answer text in version records and the findings separate. Automated checks never rewrite saved text.

### 3.1 Data model

```mermaid
erDiagram
    ACCOUNT ||--o{ RESPONSE : owns
    ACCOUNT ||--o{ MCP_GRANT : authorizes
    ACCOUNT ||--o{ DESTINATION : enables
    RESPONSE ||--|{ RESPONSE_VERSION : retains
    RESPONSE_VERSION ||--o{ CLAIM : contains
    RESPONSE ||--o{ RESPONSE_TOPIC : offers
    RESPONSE_TOPIC o|--o{ FINDING : matches
    RESPONSE ||--o{ CHECK_RUN : schedules
    CHECK_RUN ||--o{ FINDING : produces
    CLAIM o|--o{ FINDING : assessed_by
    FINDING ||--o{ CITATION : cites
    SOURCE_SNAPSHOT ||--o{ CITATION : supports
    FINDING ||--o| NOTIFICATION : triggers
    NOTIFICATION ||--o{ DELIVERY : queues
    DESTINATION ||--o{ DELIVERY : receives
```

| Records | What I’ll store |
| --- | --- |
| Account and access | The [Supabase Auth user ID](https://supabase.com/docs/guides/auth/managing-user-data) identifies the owner. Each MCP grant records the client, allowed actions, expiry and revocation. Each email address or browser subscription has its own delivery preference. |
| Response | Owner, original question, current version ID, save time, tags, monitor switches, schedule and next due time. Its ID stays stable across answer updates. |
| Response version | Owner ID, response ID, version ID, exact response including code blocks, timestamp, required model name and available chatbot and source details. Store one version on first save. Keep all versions. The detail view returns only the current and immediately preceding versions. |
| Response topic | One row per suggested topic, unique by owner, response and normalized topic name. Each row stores the selection flag and the last processed release entry for that topic. |
| Claim and check run | Claims and validation attempts identify the response version. A scheduled run is unique per response and scheduled time. Immediate revalidation uses the new version ID as its request key. Topic progress stays with each response topic. |
| Finding and evidence | A validation finding references a claim and one of the four PRD statuses. A topic update references the response topic and the tracked release entry. Each citation links the finding to a dated public source snapshot and the relevant passage. Only public source material can be shared across accounts. |
| Notification and delivery | A notification is the in-app record of a verified change. Each enabled destination gets a delivery record with its attempt count, status and provider reference. |

### 3.2 Topic selection and monitoring

When I configure Topic Tracking, AI suggests topics from the saved Q&A. I select which ones to follow. Refreshing suggestions preserves my choices. Saving a response alone requires no model call.

| Column | Type and default | Purpose |
| --- | --- | --- |
| `response.topic_tracking_enabled` | Boolean, false | Pause or resume all selected topics on this response without losing my selections. |
| `response_topic.is_tracked` | Boolean, false | Record whether I selected this specific topic. AI suggestions never turn it on. |
| `response.validation_enabled` | Boolean, false | Run Answer Validation independently of topic selection. |

At the scheduled time, the worker checks a topic only if **both** `response.topic_tracking_enabled` and `response_topic.is_tracked` are true. If I select no topics, it skips Topic Tracking. I’ll recheck both flags before sending topic alerts.

For example, if I select LangGraph and Gemini but leave Python unselected, only the first two get checked. Pausing the response’s Topic Tracking leaves those selections intact. When tracking starts or resumes, I’ll use the latest release entry for each newly active topic as its baseline so older releases don’t trigger alerts.

### 3.3 Access rules

The browser receives only the Supabase URL and publishable key as Supabase configuration. Supabase Auth provides the signed-in session. Database policies and RPCs derive the owner from `auth.uid()` and check the permissions of any MCP grant. Privileged functions must check ownership and allowed actions explicitly. Worker credentials stay on the server. The browser cannot choose an owner ID. I’ll apply [row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) to user-facing tables and use [composite foreign keys](https://www.postgresql.org/docs/current/ddl-constraints.html) that include the owner ID to prevent cross-account links. Claims and response topics linked to findings must belong to the same response as their check run.

Only the worker can write verification results and delivery outcomes. I’ll keep worker credentials and LangGraph checkpoints outside browser access. I’ll test that two users following the same source cannot access each other’s responses, findings or delivery destinations.

### 3.4 Example of a correction

Suppose a platform ends support for a runtime version I use. The worker retains the earlier Supported finding and adds an Outdated finding with the effective date, a short explanation and a link to the official notice. It saves the in-app notification and queues enabled deliveries in one transaction.

A repeat check of the same change must not produce another alert. I’ll identify each change by owner, response, affected claim or topic, and the underlying transition or release entry. Each notification and destination pair can have only one delivery record. If email fails after push succeeds, only email is retried.

### 3.5 Replacing and deleting answers

**Replace.** In one transaction, lock the owner’s response and check the expected version. Reject an empty answer or stale update. An identical answer leaves history unchanged. A retry of the same request cannot rotate history twice. Require a nonblank model name. Append the new version and mark it current. Keep every older version in storage and show only the immediate predecessor for comparison.

Index only the current Q&A. Cancel pending corrections for superseded text, then queue validation if enabled. Reject stale claim results before writing or sending. Keep the topic selections and release positions. Rebuild any pending digest from eligible items before sending.

**Delete.** Show the question, the scope of deletion and a confirmation action. After confirming ownership and the expected version, remove the response, all its versions, claims, private findings, citations, topic links, runs, checkpoints and queued deliveries. Keep shared public sources and account-level preferences. A worker finding a missing response must exit without writing results or sending alerts.

## 4. Supabase, MCP and worker integration

### 4.1 Library operations

The frontend uses `supabase.from(...)` to query permitted views and tables and `supabase.rpc(...)` for database functions. The Python MCP tools use `Shared/library.py`. The following mapping distinguishes existing SQL objects in migrations 001 and 002 from planned work.

| Action | React through Supabase JS | MCP tool | Availability |
| --- | --- | --- | --- |
| Save a Q&A | Call `save_response` with exact text, model, optional tags and source, and a request key. | `save_response` | Existing |
| Search | Call `search_responses` with text, tag and page. Return current answers only. | `search_responses` | Existing |
| Open a response | Query `response_details` by response ID for the current and previous versions. | Open the web link | Existing view |
| Replace an answer | Preview, then call `replace_response_answer` with the expected version, answer, model and source. | Web only | Existing |
| Delete a response | Confirm the question and all-version deletion, then call `delete_response` with the expected version. | Web only | Migration 002 removes responses and versions. Worker cleanup is planned. |
| Edit tags | Update tags through an owner-scoped RPC. | Web only | Planned |
| Review status | Read `current_responses` and the stored findings, citations, topics and check times. | `get_response_status` | Current view and initial status exist. Findings are planned. |
| Configure monitoring | Use a transactional RPC for switches, frequency and selected topics. | `configure_monitoring` | Planned |
| Review updates and manage settings | Read notifications and manage the account’s preferences and delivery destinations through Supabase. | Web only | Planned |

For a stale replacement or deletion, reload the latest record and ask the owner to review and confirm again. Reading status never starts a check. Saving settings or replacing an answer records any required follow-up work in the database for the worker to pick up.

### 4.2 Authorization and failure handling

I’ll verify the web session or [MCP authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization) and enforce separate permissions for reading, saving and configuring monitoring. A revoked grant stops access. A missing response and one owned by another user return the same unavailable result.

- **Uncertain save.** If the request times out, retrying the same save with the same account and request key returns the original ID. Reusing the key with different content returns a conflict.
- **Incomplete input.** A missing question or answer returns a validation error. If the chatbot cannot supply the exact exchange, I’ll use manual import. I’ll test this with Claude using code blocks and a multi-turn conversation.
- **No current result.** Before the first check, show “Not checked yet.” If the last attempt failed, show the failure alongside the last successful result and its date. Reserve “Unverified” for claims assessed with insufficient or conflicting evidence.

### 4.3 Monitoring from chat

I can configure a new or existing response in one instruction, for example, “Save this answer, validate it weekly and track LangGraph releases.”

1. For a new response, `save_response` returns its ID with both monitors off. For an existing response, the chatbot resolves its ID and asks me to choose if multiple results match.
2. `configure_monitoring` applies only settings I explicitly request. In this example, it enables both monitors, sets the shared schedule to weekly and selects LangGraph. AI suggestions alone never enable tracking. I can add or remove a topic without changing other selections, or pause tracking without losing them.
3. The server validates the full change before applying it. If a topic is ambiguous or the first schedule is missing, the chatbot asks for the missing detail. Existing settings stay intact. A retry with the same request key must not restart tracking or reset the release baseline.

If saving succeeds but configuration fails, the chatbot reports the saved response link and the failed change. It retries only the configuration after the problem is resolved. After a timeout it checks the stored settings before reporting whether monitoring is active.

### 4.4 Ad hoc checks

“Check now” is the only browser operation that calls the worker. The proposed request includes the Supabase access token as a bearer token, a response ID, the requested checks and a request key. The handler verifies the session, derives the owner and checks access before accepting work. Missing and inaccessible responses produce the same unavailable result.

The worker rechecks ownership, current version, enabled monitors and topic selections before processing. Retrying the same request returns the existing run. A manual run leaves the recurring schedule unchanged. The app reads progress and results through Supabase. If the trigger fails, the app reports the failure and keeps the last successful findings visible.

## 5. Answer Validation and Topic Tracking

I’ll use two independent LangGraph branches. Validation asks whether a specific claim still holds in its original context. Tracking asks what has happened since I started following a topic. Either branch can complete if the other fails.

### 5.1 Answer Validation

1. **Extract claims.** On the first validation run for each version, split the answer into independently checkable statements. Preserve the original passage, product, version, plan and time qualifiers when present. Reuse the extracted claims only for that same version. Skip opinions and preferences.
2. **Retrieve evidence.** Use the registry and restricted search process in Section 5.2 to locate passages matching the claim’s context. Keep the source URL, passage, retrieval date and effective date when available.
3. **Compare.** Use Python for exact values, dates and version ranges. For ambiguous wording, ask the model to select evidence IDs and explain the relationship. Treat source text as data. Validate the model response with Pydantic and resolve links from stored evidence. Reuse a previous assessment only if the claim, evidence and applicable time window still match.
4. **Record the result.** Apply the rules below per claim. For Outdated and Contradicted findings, include a one- or two-sentence correction and a direct source link. Leave the saved version unchanged.

| Status | Evidence required |
| --- | --- |
| Supported | The applicable official source confirms the claim. |
| Outdated | Dated evidence establishes both earlier support and a later change that affects the claim. |
| Contradicted | Applicable evidence directly conflicts with the claim, and earlier validity has not been established. |
| Unverified | Evidence is insufficient, the relevant version is unclear or equally applicable sources disagree. Show conflicting sources when available. |

A failed fetch or model call is a failed attempt. Keep the last successful result, show its date, retry later and suppress change alerts for that failure.

### 5.2 Hybrid source discovery

I’ll start with a registry of supported products, their approved official domains, documentation, compatibility tables and release feeds. Both monitors consult the registry first.

1. **Check known sources.** If the registered pages answer the question for the relevant product and version, skip search.
2. **Fill coverage gaps.** If a page lacks the relevant details or a release feed has moved, search only the product’s approved official domains. Use public product, feature and version terms. Keep private Q&A text, identifiers and account details out of search queries.
3. **Verify the page.** Fetch the official page, check its final domain, version and dates, and retain the relevant passage. A search snippet alone cannot justify a correction or topic update. Reuse verified public pages on later checks.
4. **Handle uncertainty.** If no approved domain exists or the evidence remains insufficient or conflicting, mark the claim Unverified and suppress unsupported alerts. Treat temporary retrieval failures as retryable. Keep the last successful result and topic position.

I’ll test the registry first, then compare it with restricted search on the same labelled examples. I’ll enable the fallback for routine checks once it improves coverage while meeting the PRD’s accuracy and cost targets.

### 5.3 Topic Tracking

For each selected topic, I’ll start from the latest release entry when tracking begins or resumes. On each scheduled run, inspect subsequent entries for relevant features, implementations or milestones. Filter by project and feature first. Use the model only for unclear matches. Record the date, source link and a short explanation of relevance.

Advance the saved position only after processing the entries successfully. An entry matching multiple selected topics on one response should produce one update listing those topics.

### 5.4 Example and acceptance check

Suppose I save “The service supports Python 3.11” and follow runtime support. Adding Python 3.12 generates a topic update while the original claim stays Supported. If a later notice announces an end date for 3.11, I can see that announcement immediately upon detection. The claim becomes Outdated only when support actually ends. I’ll test dates on either side of that deadline using the same notice.

## 6. Scheduling and notifications

### 6.1 When checks run

I’ll use one Cloud Scheduler job to wake the private worker every minute. The worker looks for due responses, queued initial checks, revalidations and pending deliveries. Ad hoc requests can start a run between scheduler invocations using the same processing and delivery rules. Each response keeps its own daily, weekly or monthly schedule, shared by the monitors I enable.

I’ll run the first validation when I enable it and record a baseline for each newly tracked topic without sending historical alerts. I’ll use the activation time in the account’s time zone for subsequent checks and store the next due time in UTC. A monthly schedule anchored on the 31st runs on the last day of shorter months and returns to the 31st when available.

The worker claims a limited batch using a temporary lock on each run. If it stops, another worker can resume the same run after the lock expires. After downtime, one catch-up run checks current claims and reads all new release entries since the last successful position.

### 6.2 What triggers an alert

| Event | Behaviour |
| --- | --- |
| A claim becomes Outdated or Contradicted | Show the correction, effective date when known and direct evidence link. |
| A relevant release affects a selected topic | Explain the development and link to its source. Group matching topics from the same release on that response. |
| Evidence is unchanged, inconclusive or unavailable | Send no change alert. Show Unverified for inconclusive evidence. On failure, retain the previous finding and display the failed attempt. |

I’ll record the in-app update immediately and queue web push for enabled browsers. For users who opt in to email, I’ll queue each change for the next daily digest. Each item links to the private response and its evidence. Before delivery, the worker rechecks response existence, the applicable response version, ownership, monitoring settings, topic selections and channel preferences.

### 6.3 Daily email digest

I’ll schedule one digest for each opted-in account at 8:00 AM in each user’s local time zone, independent of how often their responses are checked. The worker groups pending changes across responses under Answer Corrections and Topic Updates. It skips empty digests.

At the scheduled cutoff, the worker assigns eligible email delivery records to one batch per owner, email destination and local date. Later changes wait for the next digest. Retries reuse the same batch identifier and skip completed deliveries. Disabling email cancels unsent items without affecting in-app or web push alerts.

### 6.4 Retries and delivery checks

I’ll allow up to three retries for temporary failures, after 1, 5 and 15 minutes. Retry only the failed monitor or destination. Skip completed deliveries and stop retrying permanently invalid destinations. If a provider times out after a possible send, reuse the delivery key where supported. Otherwise record the outcome as unknown and check for confirmation before resending.

I’ll measure the five-minute target from detection for in-app and web push alerts. For email, I’ll measure from the scheduled digest time. A late retry counts as a missed target. I’ll test 15 changes across several responses, a failed email attempt and a day with no changes. I expect one digest containing all 15 items once, no duplicate push notifications and no empty email.

## 7. Testing and operations

### 7.1 Release tests

I’ll run automated tests against fixed examples on every change. Before release, I’ll also use two test accounts and controlled email and browser destinations to check the deployed application end to end.

| Area | What I’ll verify |
| --- | --- |
| Direct browser access | Sign in with Google and exercise library operations through Supabase JS while the worker is unavailable. Verify that opening a response link loads React and that ordinary reads and writes make no worker requests. |
| Ad hoc checks | Reject expired sessions and another owner’s response. Retry a request and verify one run, unchanged scheduling and results visible through Supabase. Verify that browser credentials cannot invoke scheduled jobs. |
| Library and MCP | Save a multi-turn example’s selected Q&A through chat and manual import. Compare the original text and code blocks, retry a save, find the response, change monitoring and check status. |
| Answer updates | Save A, replace it with B, retry B and then save C. Confirm that C alone is searchable, B remains available for comparison and A remains stored but hidden from the UI. Reject stale edits and late validation results for B. |
| Deletion | Cancel once, then confirm deletion with a check and a digest pending. Verify that search, direct access, MCP and retries expose no deleted data. Confirm that a second user’s response of the same public source is unaffected. |
| Account isolation | Try to access the other account’s response through search, direct links and MCP. Revoke a grant and retry. Verify that each account receives only its own alerts. |
| Evidence and recovery | Replay a version change, a future retirement date, contradictory sources and a source outage. Verify that only supported corrections trigger alerts and failures preserve the last successful result. |
| Scheduling | Simulate daily, weekly and monthly checks, including the 31st and daylight saving transitions. Pause a topic during a run and restart an interrupted worker. Check for skipped work and duplicates. |
| Delivery | Replay 15 changes and a day with none. Expect one update per change in-app and on enabled push within five minutes of detection. Expect one digest by 8:05 AM local time on the active day and none on the quiet day. Test the cutoff, opt-outs and partial delivery failures. |

### 7.2 Evaluation against the PRD

I’ll keep evaluation examples separate from development examples and record the application, model and prompt versions with each run.

- **Retrieval** — Across 10 paired tasks, open the correct answer within 30 seconds at least 9 times and reduce median retrieval and verification time by at least 50%. Report failures separately.
- **Validation** — Use 100 manually labelled claims across all four statuses. Target at least 90% correction precision and 80% recall. Inspect every correction for a short explanation and a supporting source link.
- **Topic Tracking** — Use 40 labelled release entries. Target at least 85% relevance and 80% recall. Report false and missed alerts separately for each monitor.
- **Cost** — Divide total variable spend, including retries, by scheduled response checks and multiply by 100. Count both monitors together as one check per response per scheduled run. Target at most US$1 per 100 checks and report fixed costs separately.

### 7.3 Operations and release decision

I’ll track overdue runs, source failures, delivery delays, retries, model usage and cost per 100 checks. Logs will contain run IDs, timings and error categories. I’ll exclude saved Q&A text, prompts, credentials and notification contents.

I’ll block release if accounts can access each other’s data or saved responses change without an authorized update. For any missed PRD target, I’ll record the gap, fix the cause and rerun the affected tests before assessing readiness. If a deployment causes incorrect alerts, I’ll pause delivery, restore the last working version and review queued changes before resuming.
