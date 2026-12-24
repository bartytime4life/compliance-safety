<p align="center"><img src="docs/screens/overview.png" width="100%" alt="The overview for a sample company. A red bar says a hospital admission has to be reported to OSHA by 7:40 PM. Below it are the late items, the days since the last recordable case, the share of training in date and a chart of events by month."></p>

<p align="center">
  <b><a href="#try-it-in-two-minutes">Try the sample</a></b> &nbsp;·&nbsp;
  <b><a href="docs/install.md">Install</a></b> &nbsp;·&nbsp;
  <b><a href="docs/rules.md">What it works out</a></b> &nbsp;·&nbsp;
  <b><a href="docs/security.md">Security and privacy</a></b> &nbsp;·&nbsp;
  <b><a href="docs/development.md">Development</a></b>
</p>

# Compliance & Safety

Somebody gets hurt on a Monday evening. Who has to be told, and by when? Was the guard checked last month? Is the forklift training still good? The answers sit in a binder, a spreadsheet and somebody's memory.

Compliance & Safety keeps them in one place for one site, and starts every day with the list of what is late, due or missing.

It runs on one Windows or Linux computer that you control and opens in a browser. It is made to sit beside [Operations](https://github.com/bartytime4life/Operations), [Workflow](https://github.com/bartytime4life/Workflow) and the other apps of the Business Suite, and works without them.

## What you get

| Part | What it does |
| --- | --- |
| **Incidents** | Anyone on the team reports injuries, near misses, damage and spills. A safety lead reviews them. |
| **A clock for OSHA reports** | A death, hospital admission, amputation or eye loss goes to the top of the page with the time OSHA has to hear about it. |
| **Injury log** | Reviewed cases fill the columns of the OSHA 300 log and the totals for Form 300A, with the usual rates. |
| **Corrective actions** | Every fix has an owner and a date. Someone else checks the work before it closes. |
| **Inspections** | Checklists that repeat. Each “no” becomes an action by itself. |
| **Training** | Who needs which course, who is in date and who is not. |
| **Chemicals** | Every hazardous product, where it is kept and where its safety data sheet is. |
| **Deadlines** | Permits, filings and yearly services, with the proof of the last one. |

<table><tr>
<td width="50%"><img src="docs/screens/incident.png" alt="An injury open beside the overview, with the OSHA deadline, the corrective action and the review form"></td>
<td width="50%"><img src="docs/screens/training.png" alt="A table of people and courses that shows what is in date, ending soon or missing"></td>
</tr></table>

## Try it in two minutes

You need no account, and nothing is saved.

1. [Download the app](https://github.com/bartytime4life/compliance-safety/archive/refs/heads/main.zip).
2. **On Windows,** right-click the ZIP, choose **Properties**, tick **Unblock** and select **OK**. Extract it and double-click **Demo.cmd**. If the PC has no suitable Node.js, this downloads a private copy first.
   **On Linux,** extract it and run `node server.mjs --demo` with Node.js 24 or newer.
3. Open [the sample](http://127.0.0.1:4381/) if it does not open by itself.

Then try these:

- **Beat the clock.** Open the red bar, choose **I told OSHA**, and see it settle.
- **Finish the review.** Answer the questions below it, then find the case in **Injury log**.
- **Find a problem.** In **Inspections**, start the forklift check and answer one line with **No**. The action is waiting under **Actions**.
- **Check what others see.** Change **See it as** to casey. The injury is still there, but its details are not.

## Use it for real

Double-click **Launch.cmd**, or run `node server.mjs`, and open [the app](http://127.0.0.1:4380/) on that computer. The first account is a safety lead. The [install guide](docs/install.md) covers phones on your network, backups and settings.

## Good to know before you choose it

- It helps you keep records. It is not legal advice, and it never contacts OSHA or files anything for you.
- The rules follow the federal standard, 29 CFR 1904. States with their own plan may ask for more.
- It sends no email or text messages. People have to open it.
- It stores where a document is, not the document itself.
- It covers one site. A business with several establishments keeps a separate log for each, so it needs one copy per site.
- It is not in the Business Suite installer yet, so the suite does not install, update or back it up. It makes its own [daily backup](docs/install.md#backups) on the same computer.

Built by [Barta AI Solutions](https://bartaaisolutions.com). Smoky Hill Cycles and everyone in it are made up.
