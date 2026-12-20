# robot bitch — website

A static website for the digital literary magazine **robot bitch**, hosted free on
GitHub Pages at your own domain. Editors and admins log in at `/admin/` to update
issues, banner slides, the mission text and staff bios. No coding needed after setup.

**How it works:** everything lives in one GitHub repository. Whenever anything changes
on the `main` branch (you pushing code, or an editor saving in the content manager),
GitHub automatically republishes the site, usually within a minute or two.
DecapBridge handles editor logins, so editors don't need GitHub accounts.

```
public/                 ← everything in here is the live website
  index.html            the site
  app.js                loads the content, runs the slideshows and Issues page
  404.html              "page not found"
  favicon.svg, og.png   browser-tab icon and link-preview image
  content/site.json     banner slides, mission, staff   (editors change this)
  content/issues.json   issues                          (editors change this)
  uploads/              images and PDFs editors upload
  admin/index.html      the content manager (Decap CMS)
  admin/config.yml      what editors can change, and login settings
.github/workflows/pages.yml   publishes public/ to GitHub Pages on every change
package.json            local preview tools (optional)
README.md               this file (not served on the website)
```

---

## One-time setup (about 30 minutes, plus waiting for DNS)

You need: a GitHub account (free), a DecapBridge account (free), and your domain.

### 1. Put the files on GitHub
1. Create a new **public** repository named `robot-bitch`. (Free GitHub accounts can only
   publish Pages from public repositories. That's fine here: everything in it is public
   on the website anyway, and no passwords are stored in it.)
2. Push the contents of this folder to the `main` branch, or upload them on github.com
   (**Add file → Upload files**). Make sure `public/` and `.github/` come through. Some
   computers hide folders starting with a dot; pushing with git avoids that.

### 2. Turn on GitHub Pages
1. In the repository, go to **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Go to the **Actions** tab. Run **Publish site** (or push any change); when it finishes,
   the site is live at `https://YOUR-GITHUB-NAME.github.io/robot-bitch/`. Everything works at that
   address, so you can run the site there as long as you like. Step 3 is optional until
   you're ready to use your own domain.

### 3. Connect your domain (optional, whenever you're ready)
1. In **Settings → Pages → Custom domain**, enter your domain (e.g. `robotbitch.com`) and save.
   Do this before changing DNS.
2. At the registrar where you bought the domain, open its DNS settings and add:

   | Type  | Name / Host | Value                       |
   |-------|-------------|-----------------------------|
   | A     | @           | 185.199.108.153             |
   | A     | @           | 185.199.109.153             |
   | A     | @           | 185.199.110.153             |
   | A     | @           | 185.199.111.153             |
   | CNAME | www         | YOUR-GITHUB-NAME.github.io  |

   Delete any "parking page" or forwarding records the registrar added by default for `@` or `www`.
3. Wait for DNS to update (minutes to a few hours). Then, back in **Settings → Pages**, tick
   **Enforce HTTPS**. It can take up to a day for that option to become available.

### 4. Set up editor logins with DecapBridge
1. Sign up at **decapbridge.com** and add a new site.
2. Connect it to the `robot-bitch` GitHub repository (follow DecapBridge's steps; it may ask
   you to create a GitHub access token for that repository).
3. Enter your site's address (your domain, or the github.io address for now) as the site URL.
4. DecapBridge shows a `backend:` block for `config.yml`. Copy it.

### 5. Finish the settings
1. Edit `public/admin/config.yml`: replace the whole `backend:` block at the top with
   the one from DecapBridge, and set `site_url` and `display_url` to your domain.
2. Edit `public/index.html`: change `content="/og.png"` (the `og:image` line) to the full
   address, e.g. `https://robotbitch.com/og.png`, so link previews show the image.
3. Commit and push. The site republishes automatically.

### 6. Invite editors
In DecapBridge, invite each editor by email. They set a password (or use Google/Microsoft)
and log in at **yoursite.com/admin/**, or with the **Editor login** button in the footer.

---

## For editors: everyday tasks

Log in at **yoursite.com/admin/**.

- **Add a new issue:** Issues → All issues → **Add Issue**. Fill in the title, number and
  release date. Upload the PDF, or paste a link to it in **Issue PDF (link)** if it's stored
  elsewhere. Add a cover image if you have one. Click **Publish**.
  The issue with the latest release date becomes the current issue; older ones move to the archive.
- **Change the banner:** Homepage → Banner, mission and staff → Banner slideshow.
  Add, remove or drag slides to reorder. Wide images (about 1600×700) look best.
- **Edit the mission:** same page, Mission. Leave a blank line between paragraphs.
- **Add or edit staff:** same page, Who we are. Drag to reorder.

Changes appear on the live site a minute or two after you publish.

---

## For developers

- **Deploying code changes:** push to `main`. The **Publish site** workflow republishes
  `public/`. Editors' saves are commits to `main` too, so pull before you push.
- **Local preview** (needs Node.js):
  ```
  npm install
  npm run dev
  ```
  Site at **http://localhost:3000**, content manager at **http://localhost:3000/admin/**.
  Locally the editor saves straight to the files on your computer (no login).

---

## Things to know

- **Size limit.** A published GitHub Pages site can be at most 1 GB, and GitHub rejects single
  files over 100 MB. Compress PDFs (export at screen quality; aim for under 10–20 MB).
  At ~10 MB per issue that's roughly 90 issues. When you get close, move older PDFs to other
  storage (e.g. DigitalOcean Spaces) and paste their links into **Issue PDF (link)**.
- **Bandwidth.** GitHub Pages has a soft limit of 100 GB of traffic per month, which is
  thousands of PDF reads. You're very unlikely to hit it.
- **No selling on Pages.** GitHub Pages isn't for running a store. Reading the magazine
  free is fine; if you later sell print copies or merch, use a shop service and link to it.
- **Placeholder content.** The slide captions, mission, staff names and bios are sample text.
  Replace them through the editor.
