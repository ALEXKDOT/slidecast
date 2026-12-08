# Slidecast

A single presentation room for sharing a PowerPoint or PDF live. [Audience room](https://alexkdot.github.io/slidecast/) · [Presenter desk](https://alexkdot.github.io/slidecast/?presenter=1)

1. Open the presenter desk and choose one PDF or PPTX. Use the arrows to check the slides.
2. Sign in with the authorized Google account and select **Start presenting**.
3. Copy the audience link. Anyone with the link can follow without an account, explore independently, and rejoin the current slide. On the presenter desk, use **L** for the laser or the arrow keys to advance.
4. Select **Stop presenting** before replacing a deck or signing out. The last shared deck stays available until the next broadcast replaces it. A newly chosen file remains a private local preview until you start.

The audience room opens directly to the shared deck. While following, viewers see a slide counter, **Explore locally**, and **Enter fullscreen**. Browsing independently reveals the slide arrows. File selection and replacement are available only on the presenter desk. Fullscreen fits the slide to the display with a slim control bar. Browsers that restrict native fullscreen use the available browser viewport.

The browser renders slides to static images. Only the rendered images and deck filename are shared. Speaker notes, slide animations, video, transitions and editable source files are excluded. For precise PowerPoint typography or complex diagrams, export a PDF. The importer accepts up to 120 pages, 40 MiB per source and 12 MiB of encoded slide images. Each viewer fetches individual pages. Public viewers can retain anything previously shared.

## Firebase setup

Use a dedicated Firebase project for this room. It uses Google Authentication and Realtime Database. The app does not require Cloud Storage, a service account, or a server.

1. In [Firebase Console](https://console.firebase.google.com/), create a project and register a **Web** app. Enable **Authentication → Sign-in method → Google** and add `alexkdot.github.io` under **Authentication → Settings → Authorized domains**.
2. Create a **Realtime Database** in locked mode. In its **Rules** tab publish [database.rules.json](firebase/database.rules.json). In **Data** add the string `config/presenterEmail` with the exact verified Google email of the presenter. Only a project administrator can read or edit that setting through the console. Use a dedicated database because publishing the rules replaces the database's current rules.
3. In GitHub **Settings → Secrets and variables → Actions → Variables**, set `FIREBASE_WEB_CONFIG` to the Web app's public JSON configuration, including `apiKey`, `authDomain`, `projectId`, `databaseURL` and `appId`. The database URL comes from the Realtime Database dashboard. The browser configuration contains public application identifiers.
4. Set **Settings → Pages → Source** to **GitHub Actions**. After changing the variable, run **Actions → Test and publish Slidecast → Run workflow**. Source changes on main are deployed automatically. With no Firebase configuration the site supports local previews.

## Development and verification

Use Node.js 24. Run `npm ci`, `npm run vendor`, then `npm run dev`. The renderer download script uses the pinned Mozilla PDF.js release and pinned MIT-licensed PPTX renderer commit. Their license files ship with the site. React, Lucide and esbuild are pinned in the lockfile. Firebase modules load on demand from Google's versioned SDK CDN.

- `npm test` checks the live protocol, coalescing, ownership and reconnect handling.
- `npm run build`, `npx playwright install chromium`, then `npm run test:browser` exercise genuine PDF and PPTX files and the room UI.
- `npx firebase-tools@14.25.0 emulators:exec --only database,auth --project demo-slidecast 'npm run test:rules'` tests the actual deployed rules locally. Java 21 is required.
- For a live acceptance check, open the presenter desk in one browser profile and the audience link in another. Start a sample deck, advance and zoom, test the laser, explore locally, rejoin, then close the presenter tab. The audience regains control on disconnect or after approximately 18 seconds without a heartbeat.

Session metadata, snapshots and pointer events use separate Realtime Database subscriptions. Slide position, zoom and scroll ratios are synchronized. Laser coordinates are relative to the slide so a mark points to the same content on different screens. A tab claims an exclusive lease, registers disconnect handlers and publishes a complete view before activating a broadcast. A new deck replaces the previous deck atomically.
