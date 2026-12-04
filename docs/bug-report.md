# To-Do Application – Bug Report

Owner: Vaishnavi Subhash Gaikwad (Testing & QA)

Add one row per bug. Link it to the test case that found it (e.g. "Found in TC-06").

| Bug ID | Bug Title | Description | Steps to Reproduce | Expected Result | Actual Result | Severity | Status |
|---|---|---|---|---|---|---|---|
| | | | | | | | |

## Severity Guide

| Severity | Meaning |
|---|---|
| Critical | App crashes, or login does not work at all |
| High | A main feature is broken (add, edit, delete task) |
| Medium | Works, but with wrong behaviour (filter shows wrong tasks) |
| Low | Small issue (spelling, alignment, colour) |

## Bug Status

Open → In Progress → Fixed → Verified (tester re-tests it) → Closed

## Who to report to

| Problem area | Person |
|---|---|
| Screens, buttons, layout | Archit (frontend) / Suwaid (UI/UX) |
| Login, saving, "Request failed" errors, API responses | Adwaith (backend) |
| Wrong or missing data in tables | Shravan (database) |

Tip: press **F12** in Chrome → **Console** tab, and copy any red error into the bug's Actual Result.
| BUG-01 | Completed task is not crossed out in Calendar | Found in TC-71. Completed tasks appear faded but are not displayed with strikethrough in the Calendar. | Sign in as Riya → Open My Tasks → Mark a task as completed → Open Calendar → Find the completed task. | Completed task should appear faded and crossed out in the Calendar. | Task appears faded but is not crossed out in the Calendar. It is crossed out correctly in My Tasks. | medium | Open |