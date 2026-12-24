# What the app works out

Each rule is in [`lib/rules.mjs`](../lib/rules.mjs) and has a test. The app does the arithmetic. A person decides what happened, whether it is work-related, and what the outcome was.

## OSHA records

| Rule | What the app does | Source |
| --- | --- | --- |
| What goes on the log | Work-related, a new case, and any outcome beyond first aid | [1904.7](https://www.osha.gov/laws-regs/regulations/standardnumber/1904/1904.7/) |
| When it goes on the log | Asks for the review within 7 calendar days of the report | [1904.29](https://www.ecfr.gov/current/title-29/subtitle-B/chapter-XVII/part-1904/subpart-C/section-1904.29) |
| Days away and restricted | Entered by a person. The log stops at 180 in total, with days away counted first | 1904.7(b)(3) |
| Privacy cases | Shows “Privacy case” in place of the name when a safety lead marks it | 1904.29(b)(6) to (9) |
| Death | Due 8 hours after you learn of it, if it comes within 30 days of the event | [1904.39](https://www.law.cornell.edu/cfr/text/29/1904.39) |
| Hospital admission, amputation, eye loss | Due 24 hours after you learn of it, if it comes within 24 hours of the event | 1904.39 |

If the time of the event is unknown, the app assumes the latest moment of that day. It would rather show a report that is not needed than hide one that is.

A case takes the column of its most serious outcome: G for death, H for days away, I for restriction or transfer, J for the rest. The total case rate is all cases × 200,000 ÷ hours worked. The second rate uses only H and I.

The app does not decide whether your business is exempt from keeping a log or has to send its data online. That depends on size and industry.

## Needs attention

| Late or missing | Coming up |
| --- | --- |
| A report not reviewed after 7 days | A report waiting for review |
| An action, inspection or deadline past its date | The same, due within 7 days, or within the notice set for a deadline |
| Required training missing or expired | Training that ends within 30 days |
| A chemical without a data sheet | An action with no owner, or one waiting to be checked |

Reports, unowned actions and actions to check are listed for safety leads only.

## Company choices

These are not legal limits: 7 days to fix a failed inspection line, 30 days of warning for training, and how often a checklist or course repeats. The suggested deadlines name the rule they come from, and you confirm that each one applies to you.
