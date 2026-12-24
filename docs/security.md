# Security and privacy

- Records stay on the computer that runs the app. It has no telemetry and makes no internet connection of its own. Windows setup may download Node.js.
- Without HTTPS it answers only on its own computer. It refuses to listen on a public address.
- It never writes to the shared site folder and never opens another app's database.

## Who can see what

| | Safety lead | Member | Read only |
| --- | :---: | :---: | :---: |
| Injury and illness details | ✓ | Only reports they sent | |
| The review, OSHA reports and the injury log | ✓ | | |
| That an injury happened, with its kind, date and area | ✓ | ✓ | ✓ |
| Near misses, damage and spills | ✓ | ✓ | ✓ |
| Actions, inspections, training, chemicals and deadlines | ✓ | ✓ | ✓ |
| Report events, walk inspections, suggest actions | ✓ | ✓ | |
| Finish an action | ✓ | Their own | |
| Everything else | ✓ | | |

The server applies these limits, not the page. Everyone can read the title of an action, so keep names and medical details out of it.

## Records

Every change is kept with the person, the time and the full record as it was saved. The database refuses to change or delete that history. Mistakes are voided with a reason. Someone who can open the database file with other tools can get around this, so protect the folder.

The database and its backups are not encrypted. Use an encrypted disk and a computer account that only safety leads can use.

## Signing in

Passwords have at least 12 characters and are stored only as a salted scrypt hash. After 8 wrong tries a name waits a minute. A session lasts 8 hours at most, and a restart signs everyone out. There is no two-step sign-in and no way to reset a forgotten password, so keep two safety lead accounts.
