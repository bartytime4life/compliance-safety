# Install, connect and back up

## Windows

1. [Download the ZIP](https://github.com/bartytime4life/compliance-safety/archive/refs/heads/main.zip), unblock it under **Properties** and extract it to a folder you will keep.
2. Double-click **Launch.cmd**. It uses Node.js 24 if the PC has it, and otherwise downloads a private copy from nodejs.org and checks it.
3. Create the first account in the browser. This person is a safety lead.

Keep the window open while people use the app.

## Linux

Install Node.js 24, extract or clone the repository and run `node server.mjs`. Then open <http://127.0.0.1:4380/>.

## Settings

Set these in the environment before you start the app.

| Setting | Meaning | Without it |
| --- | --- | --- |
| `COMPLIANCE_HOME` | Full path of the folder for the records | `.compliance-safety` in your user folder |
| `COMPLIANCE_DATA_ROOT` | The Business Suite's shared site folder. Only `site.json` is read, for the business name and time zone | The app works alone |
| `COMPLIANCE_ZONE` | Time zone when there is no shared site | `America/Chicago` |
| `COMPLIANCE_PORT` | Port | `4380` |
| `COMPLIANCE_ORIGIN` | Exact `https://` address that people open | This computer only |
| `COMPLIANCE_BIND`, `COMPLIANCE_CERT`, `COMPLIANCE_KEY` | Private IPv4 address and certificate files, to serve HTTPS directly | A proxy on the same computer does it |

Set the time zone before the first report. OSHA deadlines are worked out from it.

Once the app has started with a shared site, its records belong to that site. It will not start without that folder, so two sites cannot end up in one log.

## Share it with the team

By default only a browser on the same computer can open the app. To reach it from phones and other computers, first create the safety lead account on that computer. Then either put a private HTTPS proxy in front of it and set `COMPLIANCE_ORIGIN`, or set the origin, address, certificate and key together. Never open it to the internet. Injury records are personal.

## Backups

While it runs, the app saves one copy a day in `backups` inside its records folder, checks it, and keeps the last 14. These copies are on the same disk, so also copy the `backups` folder to another place that only safety leads can open.

**To restore:** stop the app. Move `compliance.sqlite` and any `compliance.sqlite-*` files out of the records folder and keep them. Copy the backup there, name it `compliance.sqlite`, and start again. Practice this once with a separate `COMPLIANCE_HOME` and `COMPLIANCE_PORT`.

## Remove it

Stop the app and delete its program folder. The records folder stays until you delete it. OSHA injury records have to be kept for five years after the year they cover, so export the logs or keep a backup first.
