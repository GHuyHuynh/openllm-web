# Pages and theme

Besides chat, the app has About and Contact pages, explains wrong URLs, and lets the user pick a light, dark or system theme. On a phone-sized screen the sidebar becomes an overlay.

## Sub-features

- `page-about` and `page-contact` show information pages.
- `page-not-found` explains an unknown URL.
- `page-chat-not-found` explains a malformed chat link.
- `theme-switch` changes the theme and remembers it.
- `mobile-layout` shows the sidebar as an overlay.

## How to get to it (user POV)

- Choose the menu button at the top right of a chat, then `Contact` or `About`.
- Follow `Contact us` in an error reply, choose `Contact Us` on About, or choose `Contact Support` on a not-found page.
- Open `/about` or `/contact` directly.
- Choose the sun or moon button in the header, then `Light`, `Dark` or `System`.

## Driving it with verify.mjs

Preconditions: `$V launch`, on `/`.

- **Menu.** Run `$V ab click 'button:has(svg.lucide-menu)'` and `$V ab find role menuitem click --name About`. Wait with `$V ab wait --fn 'document.title === "About · OpenLLM"'`. The URL is `/about`, the introduction says the model runs directly in your browser, not on a remote server, and the page shows `Contributors`. Run `$V ab back`, then repeat with `Contact`: the title is `Contact · OpenLLM` and the heading is `Contact Us`.
- **Direct links.** Run `$V ab open http://127.0.0.1:5391/about`, then `/contact`. Same result as the menu.
- **About keyboard focus.** In a fresh desktop session, open `/about` directly and wait for the About title. Save proof before pressing Tab. The first Tab focuses `Back to Chat`, the next focuses `Contact Us`, and Shift+Tab returns to `Back to Chat`. Tab and Shift+Tab never focus the closed sidebar's controls. Save proof with focus on `Back to Chat`.
- **About to Contact.** On desktop `/about`, start with focus on `Back to Chat`. Press Tab to focus `Contact Us`, then Tab again to focus `View on GitHub`. Press Shift+Tab to return to `Contact Us` and Enter to open `/contact`. Wait for the `Contact · OpenLLM` title and confirm the `Contact Us` heading. Go back to About and click the `Contact Us` link; confirm the same URL, title, and heading, then verify `Back to Chat` returns to `/`. Save proof with focus on the link before Enter and after reaching Contact by keyboard and by mouse.
- **Service Error to Contact.** From a Service Error reply, run `$V ab find role link click --name 'Contact us'`. Wait for `Contact · OpenLLM` and verify `Back to Chat` returns to `/`.
- **Unknown page.** Open `/nope`. Wait with `$V ab wait --text 'Page Not Found'`. `$V ab find role button click --name "Go Home"` leads to `/`.
- **Malformed chat link.** Open `/chat/not-a-uuid`. Wait with `$V ab wait --text 'Chat Not Found'`. `$V ab find role button click --name "Start New Chat"` leads to `/`.
- **Not-found pages to Contact.** On both `/nope` and `/chat/not-a-uuid`, wait for the page's not-found heading, then choose `Contact Support` (`$V ab find role link click --name 'Contact Support'`). Wait for `Contact · OpenLLM` and confirm the `Contact Us` heading.
- **System theme.** On `/`, run `$V ab set media light`, then `$V ab find role button click --name "Toggle theme"` and `$V ab find role menuitem click --name System`. Send a user message containing a fenced JavaScript block, for example ````$V ab fill '[data-testid=multimodal-input]' $'```js\nconst themeProbe = true;\n```'```` and `$V ab click '[data-testid=send-button]'`. Wait for `Service Error` (expected without WebGPU). Check that the page is light and note the color of `const` in the code block. Run `$V ab set media dark`, then `$V ab set media light`, **without reloading**. At each step, check that both the page and the syntax highlighting switch together. Check the page class with `$V ab eval 'document.documentElement.className'` and the token color with `$V ab eval 'getComputedStyle(document.querySelector("[data-testid=message-user] code .token")).color'`.
- **Explicit themes.** In the same chat, choose `Dark`. Confirm the page and the block use the dark theme even though the emulated preference is light. Switch the preference to dark and back to light; neither the page nor the block should change. Reload with light still emulated and wait for `[data-testid=multimodal-input]`; the page and block stay dark. Run `$V ab wait 'body:not(:has([role=menu]))'`, set the emulated preference to dark, and repeat with explicit `Light` (change the preference to light and back to dark, then reload and wait for the composer). The page and block stay light.
- **Return to System.** With explicit `Light` selected and dark still emulated, choose `System` again. The page and block immediately switch to dark without reloading. Reload and confirm they stay dark, then emulate light again and confirm both switch back without a reload.
- **Mobile.** Run `$V ab set viewport 390 844`, open `/`, then run `$V ab wait '[data-testid=sidebar-toggle-button]'` before `$V ab click '[data-testid=sidebar-toggle-button]'`. Wait for `[role=dialog][data-mobile=true]`: the sidebar overlays the chat. Take the proof, then click or tap the backdrop outside the panel (`$V ab click '[data-slot=sheet-overlay]'`) to dismiss it. Confirm the toggle can reopen it, then dismiss it and restore with `$V ab set viewport 1280 800`.
- **Proof.** Run `$V proof pages-and-theme/about`, `pages-and-theme/dark` and `pages-and-theme/mobile`. Also capture System before and after each live change, the explicit themes before and after reload, and the return to System in `pages-and-theme/`.

## Gotchas

- The page menu button has no accessible name. Use its icon class.
- While a menu closes, the rest of the page is hidden from role lookups. Wait for the menu to go before the next step.
- The title changes just after the URL. Reading it at once returns the previous page's title.
- `/chat/<valid uuid>` with no saved chat opens an empty chat on purpose. Only malformed ids show `Chat Not Found`.
- The theme button is hidden on narrow screens.
