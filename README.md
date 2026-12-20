# Speak Daily

A 15-minute daily speaking quest:
1. Read a short story picked from your interests (tap any word for its meaning).
2. Retell it out loud to an audience: one person, a room, or a real-life situation.
3. The audience reacts and asks a follow-up question, which you answer in about 20 seconds.
4. Get feedback: what worked, what didn't, one thing to fix (with a 15-second redo), up to 2 grammar fixes, and how you spoke.
5. Take one small mission into real life. The app asks how it went the next day.

Everything runs in your browser. There is no server and nothing to install.

---

## Put it online (free, about 10 minutes)

You need a free GitHub account and a free Google account.

### 1. Create the repository
1. Go to https://github.com/new
2. **Repository name:** `speak-daily`
3. Choose **Public**. GitHub Pages is free for public repositories, and your API key is never stored in the files, so this is safe.
4. Click **Create repository**.

### 2. Upload the files
1. On the new repository page, click **uploading an existing file**.
2. Drag in these files: `index.html`, `styles.css`, `app.js` (and this `README.md` if you like).
3. Click **Commit changes**.

### 3. Turn on GitHub Pages
1. In the repository, open **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
3. Set **Branch** to `main` and the folder to `/ (root)`, then click **Save**.
4. Wait a minute or two and refresh. GitHub shows your link, something like
   `https://YOUR-USERNAME.github.io/speak-daily/`

### 4. Open it on your phone
1. Open that link in **Chrome** on your Android phone.
2. Optional: tap the **⋮** menu → **Add to Home screen**, so it opens like an app.
3. The first time you speak, Chrome asks for microphone access. Tap **Allow**.

Use the same link on your laptop in Chrome. Note that progress is stored separately on each device for now.

---

## Get your Gemini API key (free)
1. Go to https://aistudio.google.com/apikey and sign in with your Google account.
2. Click **Create API key** and copy it.
3. Paste it into the app when it asks. It is saved only in that browser.

**Recommended:** limit the key to your site, so it's useless to anyone else even if it leaks. In Google Cloud Console → APIs & Services → Credentials, open the key and, under **Application restrictions → Websites**, add `https://YOUR-USERNAME.github.io/*`.

**Privacy:** on Google's free tier, your requests (stories, your transcripts) may be used to improve Google's products. Avoid saying very private things during practice.

---

## What's in the app
- **Home:** four stories (Story of the day + 3 from your interests), swipe between them. Word of the day with **New word**, **save** (bookmark) and an **Instead of … → say …** line.
- **Reading:** tap any word for its meaning. Select any text to get **Save to notes / Read aloud**. Bookmark the story with the icon at the top.
- **Stories tab:** **For you** (today's stories + extra reading, "Write 3 more stories") and **Saved**.
- **Notebook:** your saved **Words** and **Notes**.

## Settings (gear icon on the home screen)
- **Level:** 1 Everyday → 4 Expert. Starts at 3 (Advanced) and goes up by itself after 7 finished quests. Tap **I already know this** on any word and it's never taught again.
- **Speech language:** English (India) usually understands Indian accents best. Hindi is also available.
- **AI model:** leave it empty and the app picks one automatically (a fast model with low thinking for stories and feedback, and an even lighter one for word lookups and audience reactions). If Google retires a model and the app starts failing, type a current model name here (see https://ai.google.dev/gemini-api/docs/models).
- **Write new stories for today:** use this if today's stories came out wrong.

---

## Known limits of this first version
- **Listening works in Chrome** (Android or computer). Safari and Firefox can't do speech recognition in this app.
- **Filler counts are a minimum.** Browser speech recognition often removes "um" and "uh".
- **Long pauses are estimated** from gaps in what the browser hears, so treat them as rough.
- **Stories are written by AI.** They avoid hard facts on purpose, but can still get details wrong. They're practice material, not news.
- **Free-tier limits:** one quest uses about 4–6 AI requests, well within the free daily limit. If you hit a limit, wait a minute and try again.
- **Talk to partner** and **Describe a photo** are placeholders for the next stage.
- **No sync yet:** progress lives in each browser. Clearing browser data erases it.

## Files
- `index.html`: the page
- `styles.css`: the look
- `app.js`: everything else (screens, storage, Gemini calls, speech recognition)
