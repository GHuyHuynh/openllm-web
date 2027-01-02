import { always, eventually, now } from '@antithesishq/bombadil';
import {
  actions,
  extract,
  registerCustomAction,
  weighted,
} from '@antithesishq/bombadil/browser';
import {
  back,
  clicks,
  forward,
  hovers,
  inputs,
  reload,
  scroll,
  viewports,
  waitOnce,
} from '@antithesishq/bombadil/browser/defaults/actions';

export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
} from '@antithesishq/bombadil/browser/defaults/properties';

const SITE = 'OpenLLM';
const COMPOSER = '[data-testid=multimodal-input]';
const STOP_BUTTON = '[data-testid=stop-button]';

const CONSOLE_ERRORS_WITHOUT_WEBGPU = ['ChatSDKError detected:'];

const page = extract(state => ({
  path: state.window.location.pathname,
  title: state.document.title,
  rendered: state.document.querySelector('[data-slot=sidebar-inset]') !== null,
  composer: state.document.querySelector(COMPOSER) !== null,
}));

const unexpectedConsoleErrors = extract(state =>
  state.console
    .filter(entry => entry.level === 'error')
    .map(entry => entry.args.map(arg => String(arg)).join(' '))
    .filter(
      text =>
        !CONSOLE_ERRORS_WITHOUT_WEBGPU.some(prefix => text.startsWith(prefix))
    )
);

const errorBoundaryShown = extract(
  state =>
    state.document.querySelector('h1')?.textContent?.trim() ===
    'Something went wrong'
);

const composer = extract(state => {
  const element = state.document.querySelector<HTMLTextAreaElement>(COMPOSER);
  return {
    focused: element !== null && element === state.document.activeElement,
    hasText: (element?.value.trim() ?? '') !== '',
  };
});

const replyStreaming = extract(
  state => state.document.querySelector(STOP_BUTTON) !== null
);

const counts = extract(state => ({
  user: state.document.querySelectorAll('[data-testid=message-user]').length,
  assistant: state.document.querySelectorAll('[data-testid=message-assistant]')
    .length,
}));

function expectedTitle(path: string, actual: string) {
  if (path === '/about') return actual === `About · ${SITE}`;
  if (path === '/contact') return actual === `Contact · ${SITE}`;
  if (path === '/' || path.startsWith('/chat/')) {
    return (
      actual === SITE ||
      (actual.endsWith(` · ${SITE}`) &&
        actual !== `About · ${SITE}` &&
        actual !== `Contact · ${SITE}`)
    );
  }
  return actual === SITE;
}

const isComposerRoute = (path: string) =>
  path === '/' || /^\/chat\/[0-9a-f-]{36}$/i.test(path);

export const noUnexpectedConsoleErrors = always(
  () => unexpectedConsoleErrors.current.length === 0
);

export const neverShowsErrorBoundary = always(
  () => !errorBoundaryShown.current
);

// React Router changes the URL before it renders the new page, so a state
// can be captured in between. Only waiting while a page is unsettled keeps a
// reload or navigation from hiding a page that never settles.
const SETTLE_SECONDS = 5;

const titleMatches = () =>
  page.current.rendered && expectedTitle(page.current.path, page.current.title);

const composerShownWhereExpected = () =>
  page.current.rendered &&
  (!isComposerRoute(page.current.path) || page.current.composer);

const settles = (settled: () => boolean) =>
  always(
    now(() => page.current.rendered && !settled()).implies(
      eventually(settled).within(SETTLE_SECONDS, 'seconds')
    )
  );

export const tabTitleMatchesPage = settles(titleMatches);

export const chatPagesShowComposer = settles(composerShownWhereExpected);

const pageUnsettled = () =>
  page.current.rendered && !(titleMatches() && composerShownWhereExpected());

export const repliesNeverHang = always(
  now(() => replyStreaming.current).implies(
    eventually(() => !replyStreaming.current).within(60, 'seconds')
  )
);

export const everySentMessageGetsAReply = always(
  now(() => counts.current.user > counts.current.assistant).implies(
    eventually(
      () =>
        counts.current.user <= counts.current.assistant ||
        !isComposerRoute(page.current.path)
    ).within(60, 'seconds')
  )
);

const visit = registerCustomAction(
  'visit',
  async (_document, window, path: string) => {
    window.location.assign(path);
  }
);

const sendDraft = actions(() =>
  composer.current.focused && composer.current.hasText
    ? [{ PressKey: { code: 13 } }]
    : []
);

const typeIntoComposer = actions(() =>
  composer.current.focused
    ? [
        { TypeText: { text: { Text: [1, 40] } } },
        {
          TypeText: {
            text: { Regexp: '(Hello|What is 2\\+2\\?|Write a haiku)' },
          },
        },
      ]
    : []
);

const visitRoutes = actions(() =>
  [
    '/',
    '/about',
    '/contact',
    '/nope',
    '/chat/not-a-uuid',
    '/chat/00000000-0000-4000-8000-000000000000',
  ].map(path => visit(path))
);

const exploration = weighted([
  [40, clicks],
  [15, inputs],
  [15, typeIntoComposer],
  [15, sendDraft],
  [8, hovers],
  [5, scroll],
  [5, visitRoutes],
  [3, back],
  [2, forward],
  [2, reload],
  [2, viewports],
  [2, waitOnce],
]);

const waitForPageToSettle = actions(() =>
  pageUnsettled() ? ['Wait' as const] : []
);

const waitForReply = actions(() =>
  replyStreaming.current ? ['Wait' as const] : []
);

export const openllmActions = weighted([
  [1, waitForPageToSettle],
  [1000, waitForReply.when(() => !pageUnsettled())],
  [10, exploration.when(() => !pageUnsettled())],
]);
