# Security and privacy

> [!IMPORTANT]
> The register has **no sign-in**. Anyone who can use the Windows or Linux account, and any program that runs on the computer, can read and change it. That includes the injury log until you [lock it](#lock-the-injury-log).

| Question | Answer |
| --- | --- |
| Where do records go? | They stay on the computer that runs the app. There are no trackers, ads or cloud accounts |
| Who can reach it? | Only that computer. The app doesn't answer the network |
| Can I see who made a change? | Only for people signed in to a locked injury log. Other entries have the time and the note, but no name |
| Is the database encrypted? | No. Turn on disk encryption |

## Lock the injury log

1. Open **Injury log**, choose **Lock the injury log**, and make a user name and password for yourself.
2. Choose **Who can open this** to add the others, or to remove someone.

| Asks for a sign-in | Stays open to everyone at the computer |
| --- | --- |
| Injury answers on incidents, severe events and OSHA reports | Titles, details and notes of all records, incidents included |
| The yearly log, its CSV and hours worked | The list of employees, training and chemicals |
| Activity entries about injuries | Other activity entries |

Everyone on the list can add and remove others. The app locks again after 15 minutes without use, or when you choose **Sign out**. Others see only that the injury log needs attention, without the reason.

**What the lock doesn't do:** the database and its backups are not encrypted, so someone who can open those files can read them without a password. Run the app under its own Windows account, and [protect the backups](backup.md).

**Forgot the password?** Someone else on the list can remove you and add you again. If nobody can sign in, stop the app, run `node server.mjs --reset-access` in the program folder and choose the people again. The activity log keeps a note of it.

## What leaves the computer

- **A Workflow task**, only when someone confirms it: the record number, due date and urgency. [Details](suite.md).
- **Backups**, if you copy them somewhere else. They hold everything.
- **Drafts**, if you mirror them to Google Drive. Injury answers are never in them.
- **Exports and printed logs**, wherever you put them.

## What the app does

- Refuses requests that come from another address or another website.
- Refuses to save over a change made in another tab.
- Makes exported text safe to open in a spreadsheet, so a note can't run as a formula.
- Keeps injury details out of the activity log.
- Leaves injury details out of what a locked page receives, instead of only hiding them.
- Stores passwords as salted hashes, and slows down guessing.

## What you should do

- Run it on a private computer under its own account, and lock the screen when you leave.
- Don't put a web server or tunnel in front of it. It would open every record to whoever finds it.
- Keep medical details that the log doesn't need out of it.
- Protect backups, exports and printed logs like personnel files.
- Keep `WF_PASSWORD` out of files you share.

## Not a compliance system

It keeps track of follow-up. It doesn't file anything with an agency, judge your case or prove that you comply. Get advice when a case is unclear.
