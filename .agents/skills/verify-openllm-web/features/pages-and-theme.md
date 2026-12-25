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
- Follow `Contact us` in an error reply.
- Open `/about` or `/contact` directly.
- Choose the sun or moon button in the header, then `Light`, `Dark` or `System`.

## Driving it with verify.mjs

Preconditions: `$V launch`, on `/`.

- **Menu.** Run `$V ab click 'button:has(svg.lucide-menu)'` and `$V ab find role menuitem click --name About`. Wait with `$V ab wait --fn 'document.title === "About · OpenLLM"'`. The URL is `/about`, the introduction says the model runs directly in your browser, not on a remote server, and the page shows `Contributors`. Run `$V ab back`, then repeat with `Contact`: the title is `Contact · OpenLLM` and the heading is `Contact Us`.
- **Direct links.** Run `$V ab open http://127.0.0.1:5391/about`, then `/contact`. Same result as the menu.
- **Unknown page.** Open `/nope`. Wait with `$V ab wait --text 'Page Not Found'`. `$V ab find role button click --name "Go Home"` leads to `/`.
- **Malformed chat link.** Open `/chat/not-a-uuid`. Wait with `$V ab wait --text 'Chat Not Found'`. `$V ab find role button click --name "Start New Chat"` leads to `/`.
- **Theme.** On `/`, run `$V ab find role button click --name "Toggle theme"` and `$V ab find role menuitem click --name Dark`. `$V ab eval 'document.documentElement.className'` prints `dark`, and the screenshot is dark. Reload; it stays dark. Run `$V ab wait 'body:not(:has([role=menu]))'`, then repeat with `Light`.
- **System theme.** Choose `System`, run `$V ab set media dark`, and reload. The class is `dark`. Repeat with `light`.
- **Mobile.** Run `$V ab set viewport 390 844`, open `/`, and run `$V ab click '[data-testid=sidebar-toggle-button]'`. The sidebar covers the chat as a dialog. Take the proof, then restore with `$V ab set viewport 1280 800`.
- **Proof.** Run `$V proof pages-and-theme/about`, `pages-and-theme/dark` and `pages-and-theme/mobile`.

## Gotchas

- The page menu button has no accessible name. Use its icon class.
- While a menu closes, the rest of the page is hidden from role lookups. Wait for the menu to go before the next step.
- The title changes just after the URL. Reading it at once returns the previous page's title.
- `/chat/<valid uuid>` with no saved chat opens an empty chat on purpose. Only malformed ids show `Chat Not Found`.
- The theme button is hidden on narrow screens.
- `System` follows a change of system theme only after a reload.
