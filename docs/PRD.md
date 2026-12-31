# MyStillTrue — Product Requirements Document

**Version 1.2 · Draft amendment to approved v1.1 · Update and delete saved responses**

**Confirmed decision** — Keep all versions until the response is deleted. Display only the latest two and require a model name for every version.

## 1. Product vision and problem statement

### Vision

A **saved response** includes the original question, the AI’s answer and any available details about its source.

I am building MyStillTrue as a personal library of saved AI responses. I want to find a question and its current answer, check what still holds true and follow developments on topics I care about.

### Problem

A useful answer can be buried in a long conversation, and I may not remember which chatbot I used. Even after I find it, I have two separate questions. **Can I still rely on this answer?** And **what’s new on this topic?**

Suppose I save a Q&A about how to implement a Model Context Protocol (MCP) server. If a later specification changes a requirement the answer describes, I need to know which step to revisit. If MCP adds an optional capability, I may want to use it even if every step I saved still works.

### Three product capabilities

- **Saving Responses** — I can save a specific question and answer from a supported chatbot or import them manually, then organize, search, update or delete my responses. MyStillTrue preserves the exact wording of each retained answer and the required model name and available source details without needing my full chat history.
- **Answer Validation** — I can monitor individual factual claims against authoritative public sources. Each check shows dated evidence and marks the claim as supported, outdated, contradicted or unverified. An outdated claim requires evidence that it once held true and later changed.
- **Topic Tracking** — I can choose what to follow about a saved subject. MyStillTrue surfaces meaningful developments within that scope, such as a new feature, implementation, release or project milestone. Each update links to its source and explains how it relates to my response.

For each response, I can **save only, monitor validity, track the topic or enable both**. I can search and check status in the standalone web app or through a supported chatbot. Validation results and topic updates appear separately from the current answer. Alerts are limited to meaningful, verified changes within the scope I choose.

### MVP focus

I want to save responses on any subject. I’ll start by testing validation and tracking against public software documentation and release notes. The first test is whether MyStillTrue can distinguish a change that affects a saved response from a new capability worth following. The first release includes both Answer Validation and Topic Tracking, each optional per response.

## 2. Users and use cases

### Who I’m building for

I’m building MyStillTrue for anyone who regularly uses AI chatbots. I want to be able to find a useful answer again without remembering which chatbot I asked, check whether it still applies and follow the topic if I choose.

For the MVP, I’m starting with AI engineers and software developers. I can test the product in my own work by checking implementation guidance against official documentation and following changes in release notes.

### How I’d use MyStillTrue

- **Save only** — If a chatbot helps me put together a checklist for moving house, I want to save that exchange and find it later by searching for “moving checklist.” I don’t need alerts.
- **Monitor validity** — If I save an answer about which Python versions a deployment platform supports, I want to know when support for my version changes. I can then check the official notice and plan an upgrade.
- **Track the topic** — If I save an overview of a proposed standard, I may only want to know when the final version is published. The original overview can remain accurate as a record of the proposal.
- **Enable both** — If I build an MCP server from a saved guide, I want to know when a revised requirement affects my implementation and when a new optional capability becomes available. I can then separate work I need to do from improvements I might choose to make.
- **Update or delete** — If I get a better response to the same question, I can replace the answer without creating another response. If I no longer need the exchange, I can delete it.

## 3. MVP scope and features

### What I want to prove

I’m building MyStillTrue as a standalone web app. I can save, organize and search my responses, manage monitoring and review updates in the browser, even without a connected chatbot.

The first release includes Saving Responses, Answer Validation and Topic Tracking. I can save responses on any subject. I’ll start automated checks with a small set of official software documentation and release notes.

### What I’ll build first

- **Saving Responses** — Save a question and its original answer in a personal web library, along with the date and the required model name and any available chatbot and source details. I can add tags, search the text and filter by tag. Saving alone starts no monitoring.
- **Answer Validation** — When I enable validation, MyStillTrue identifies factual claims about feature availability and version compatibility. It checks them against official documentation and shows each claim’s status, last check date and supporting or conflicting evidence. If the evidence is insufficient, the claim stays unverified.
- **Topic Tracking** — I can follow a specific feature or project linked to a response. MyStillTrue checks its official release notes for relevant developments and explains why each update matters, with a dated source link. A new capability can appear here while every saved claim remains supported.

### Managing saved responses

I can preview a replacement before saving it. The question, response link, tags, monitoring schedule and selected topics stay the same. Only I can replace the answer. A verification result never rewrites it.

**Answer history.** The first save creates one version. Each changed answer adds a version. If I save A, replace it with B and then replace B with C, I see C by default and can compare it with B. A stays in storage. Every version has a date, a required model name and any available source details.

I can delete a response after confirming the question and the removal of all its saved versions. Cancelling leaves everything intact. Deleting removes the exchange from my library and stops its checks and pending alerts. It leaves the original conversation in the chatbot untouched.

### What changed in a saved response

For each claim marked **Outdated** or **Contradicted**, I can see a one- or two-sentence summary beside the original claim and follow a direct link to the relevant section of the official documentation or release notes. The check leaves the saved response intact.

- **Outdated** — The summary explains what changed and what applies now, including the effective date or version when available.
- **Contradicted** — The summary explains how the evidence conflicts with the saved claim and what the source says instead, without assuming the claim was ever correct.

### Monitoring and notifications

I can turn validation and topic tracking on or off independently for each response. Scheduled checks notify me only about meaningful, verified changes. Each notification identifies whether a saved claim has changed or a new development is available and links back to the response and its evidence.

The first release supports all three notification channels.

- **In-app** — I can review updates in the web app alongside the current saved response.
- **Email** — I can opt in to one daily digest at 8:00 AM in my local time zone combining verified changes across my responses. If there are no new updates, I receive no email.
- **Web push** — I can enable push notifications on supported browsers after granting permission.

I can enable email and web push independently. If I leave either off, I can still see every update in the app.

### First chatbot integration

I’ll test Claude first through a shared MCP server. The test is whether I can explicitly save a selected Q&A without changing its wording, find it again and check its status from the chat. I can also paste a Q&A directly into the web app if a chatbot lacks any of these capabilities.

### What can wait

I’ll defer additional chatbot integrations, monitoring across the open web and shared libraries. The first release only needs to monitor sources I can check reliably.

## 4. Functional and non-functional requirements

### 4.1 Functional requirements

- **Save and retrieve** — I can paste a Q&A into the web app or explicitly save a selected exchange through a connected chatbot. Each retained version preserves its text and code blocks. I can search by question or answer, filter by tag and check the same response’s status from either interface.
- **Update an answer** — Only the current version appears in search and active validation. A replacement starts as “Not checked yet.” If validation is enabled, queue a fresh check. Keep the existing topic selections and tracking progress.
- **Delete a saved exchange** — Only the owner can confirm deletion. Remove private findings and pending notifications with the response. An older check or retry cannot recreate it. Previously delivered email and push messages cannot be recalled.
- **Control monitoring** — Answer Validation and Topic Tracking are off by default. I can switch them on or off independently for each response. I choose a daily, weekly or monthly schedule for that response and can change it at any time. The schedule applies to whichever checks I enable. Turning a check off stops its future runs and alerts while preserving earlier findings.
- **Validate claims** — Each claim is checked in the context of the product and version it describes. I can see the status, check date and available evidence. If equally relevant official sources disagree, the claim stays **Unverified** and I can inspect both sources.
- **Explain corrections** — Each **Outdated** or **Contradicted** claim includes a one- or two-sentence explanation and a direct link to the relevant evidence. A newer release alone does not invalidate guidance for an older version.
- **Track developments** — Tracking starts from the latest available release notes when I enable it. Only subsequent developments relevant to my selected topic appear as updates. Each includes a date, a source link and a short explanation of why it matters.
- **Notify once per change** — Each verified change appears immediately in the app and through enabled web push. If I opt in to email, the change appears once in the next daily digest. Each item links to its response and evidence.

### 4.2 Non-functional requirements

- **Privacy** — Only I and the integrations I authorize can access my library. Saving one exchange never imports the rest of the conversation.
- **Reliability** — If a source is unavailable, I can see that the check failed and when it last succeeded. MyStillTrue keeps the previous result, retries later and sends no change alert based on the failure.
- **Responsiveness** — I can save and search on desktop and mobile browsers while checks run in the background.
- **Cost control** — MyStillTrue reuses source checks across responses and avoids repeating AI analysis when the claim and its evidence are unchanged.

## 5. Measurable success criteria

I’ll judge the first release by how much time I save and whether I can trust the alerts. I’ll record actual results after testing.

| What I’ll measure | Target for Release 1 |
| --- | --- |
| Finding a response | Open the correct Q&A within 30 seconds in at least 9 of 10 searches. |
| Time saved | Reduce the median time to find an answer and verify it by at least 50% compared with searching chat history and checking documentation manually. |
| Answer Validation | At least 90% of correction alerts identify the right claim and status (precision). Catch at least 80% of all claims that need correction (recall). |
| Evidence quality | Every Outdated or Contradicted finding includes a one- or two-sentence summary supported by the linked source. |
| Topic Tracking | At least 85% of updates are relevant to the selected topic. Detect at least 80% of the relevant developments in the test set. |
| Notifications | In controlled tests, each verified change appears once in-app and on enabled web push within 5 minutes of detection. Each eligible item appears once in the daily email, within 5 minutes of the scheduled 8:00 AM local time. Disabled channels, empty digests and unchanged checks produce no alerts. |
| Monitoring cost | Average at most US$1 in variable costs per 100 scheduled response checks. Report fixed hosting costs separately. |

### How I’ll test

I’ll use 10 paired retrieval and verification tasks, alternating which method I try first. I’ll count failed lookups separately so a quick failure never counts as time saved.

Before testing, I’ll manually label 100 software claims across all four statuses using dated official sources. I’ll also label 40 release-note entries for relevance to selected topics. I’ll include cases where a new feature leaves an existing answer valid. I’ll report correct, false and missed alerts separately for validation and tracking.

For cost, I’ll count one scheduled run for one response as one check, even when both monitors are enabled. I’ll include AI usage, source retrieval and notification costs, and record how many checks found changes.

## 6. Roadmap

I’m planning for six weeks at 1–2 hours a day. I’ll aim for a working web app by the end of Week 5 and reserve Week 6 for evaluation and fixes. I’ll revisit the estimate after the first week.

| Week | Milestone | How I’ll know it works |
| --- | --- | --- |
| 1 | Test feasibility and define the design | I’ll test saving an exact Q&A, searching and checking status through Claude and MCP. I’ll also test a sample claim and a new development against official sources, and try email and web push delivery. I’ll use the results to write the software requirements and technical design before implementation. |
| 2 | Build the personal library | I can save, tag, retrieve, update and delete my own responses in the web app. I’ll connect the MCP actions that passed testing and verify that manual import works independently. |
| 3 | Validate answers | I can inspect all four claim statuses, dated evidence and linked corrections. I’ll check that a failed source leaves the last successful result intact. |
| 4 | Track topics and schedule checks | I can follow a project and see new developments separately from corrections. I’ll simulate daily, weekly and monthly schedules to test both monitors independently and together. |
| 5 | Connect notifications and test the whole workflow | I’ll replay a correction and a new feature announcement. I’ll verify two immediate updates in the app and on enabled web push, then one daily email containing both items and their evidence links. |
| 6 | Evaluate Release 1 | I’ll compare results against Section 5, fix the highest-impact failures and rerun affected tests. I’ll document any remaining gaps before deciding whether to release. |

I’ll prepare the labelled examples during Weeks 2–4 and keep them separate from the examples I use to refine the product. If the chatbot integration or notification delivery needs more work, I’ll revise the timeline and keep the approved capabilities in scope.
