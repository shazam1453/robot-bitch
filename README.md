# blade walker

The website for **blade walker**, a digital literary magazine, with submissions and an editors' desk.
Everything runs on one DigitalOcean droplet.

| Folder | What it is |
|---|---|
| `public/` | The website, the Submit page and the desk (`public/desk/`) |
| `app/` | The server app (Python) and the Postgres tables |
| `server/` | Droplet setup, web server settings and auto-update |

## Setting it up (about 30 minutes, plus waiting for DNS)

**1. Create the droplet.** In DigitalOcean: Ubuntu **24.04**, Basic, 1 GB of memory, with your SSH key. Turn on daily backups. Note its IP address.

**2. Point the domain at it.** In Squarespace, open the DNS settings for bladewalker.art. Delete the default website records
(four `A` records and the `www` `CNAME`), then add:

| Type | Name | Value |
|---|---|---|
| A | @ | your droplet's IP |
| A | www | your droplet's IP |

**3. Set up email.** Sign up at resend.com, add the domain `bladewalker.art`, and add the DNS records it shows you in Squarespace.
Then create an API key. You can do this later: the site works without it, but no emails go out.

**4. Push this repository to GitHub**, if you haven't. It has to be public for the droplet to read it.

**5. Run the setup.** In Terminal:

```
ssh root@YOUR.DROPLET.IP
curl -fsSLO https://raw.githubusercontent.com/shazam1453/robot-bitch/main/server/setup.sh
bash setup.sh
```

It asks for the domain, the Resend key, an inbox for writers' replies, and your name and email.
At the end it prints a link. Open it to choose your password. The link needs step 2 to be working first,
which can take a few hours. If it expires, run `bw-admin "Your Name" you@example.com` on the droplet for a new one.

**6. Clean up the old setup.** On GitHub, go to Settings → Pages and unpublish the site. Remove the site from DecapBridge and delete
the GitHub token you made for it. In Squarespace, forward robotbitch.art to `https://bladewalker.art`.

## Deploying
Push to `main`. The droplet checks GitHub every minute and updates itself. If a new version won't start, it goes back to the last one that worked.

To see what happened: `journalctl -u bw-update -n 20` on the droplet.

## Running it on your own computer
Start Postgres (open Postgres.app), then:

```
./dev.sh
```

Open http://localhost:8000. The local login is printed in the terminal, along with any emails the site would have sent.
Local text, uploads and submissions are separate from the live site. Press Ctrl+C to stop.

## For editors
Log in at **bladewalker.art/desk**.

- **Submissions:** read, vote, leave notes, accept or decline. You can edit the email before it's sent.
- **Website:** issues, banner, mission, staff and the Submit page, including opening and closing submissions. Changes are live as soon as you click **Publish**.
- **Team** (admins): invite or remove editors.

The website's text and images live on the droplet, not in this repository. `app/seed/` is only the starting text.

## Checking images for AI
Each submitted image is checked for AI labels inside the file (Content Credentials, IPTC labels, leftover generator settings).
Editors see the result next to the image. Nothing is declined automatically.

To also check for the SynthID watermark in images from ChatGPT and other OpenAI tools, create an API key at platform.openai.com, then on the droplet
run `nano /etc/bladewalker.env`, set `OPENAI_API_KEY="your key"` (add the line if it isn't there), and run `systemctl restart bladewalker`.
Submitted images are then sent to OpenAI for that check, without the writer's name.

Google has no open way to check automatically for the SynthID watermark it puts in Gemini images. Editors can check those by hand at synthid.com.
A clean result never proves that a person made the image.

## Running it
| Task | On the droplet |
|---|---|
| Change the email key or reply address | `nano /etc/bladewalker.env`, then `systemctl restart bladewalker` |
| See errors | `journalctl -u bladewalker -n 50` |
| New password link for an admin | `bw-admin "Name" email` |
| Install all updates | `apt update && apt upgrade -y && reboot` (monthly is plenty) |

- **Backups:** DigitalOcean's daily backup covers the whole droplet, including PDFs and manuscripts. A copy of the database is also saved each night
  in `/srv/bladewalker/backups` and kept for 14 days.
- **Limits:** submitted writing up to 10 MB and images up to 20 MB, 5 submissions an hour from one connection. PDFs and images up to 50 MB.
- **Secrets:** they live only in `/etc/bladewalker.env` on the droplet. Never commit them. This repository is public.
- Open files from strangers with care, as with any email attachment.
