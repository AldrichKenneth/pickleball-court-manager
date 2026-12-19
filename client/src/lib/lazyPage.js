// Pages are loaded the first time they are opened instead of all at once, so the login screen and the first page appear
// quickly. If a page's file cannot be fetched, the usual cause is that the app was updated after this tab was opened
// (the old file no longer exists): reload once to pick up the new version. The flag stops a real outage from looping.
import { lazy } from 'react';

const FLAG = 'pb-page-reload';

export function lazyPage(load) {
  return lazy(() =>
    load().then(
      (module) => {
        try {
          sessionStorage.removeItem(FLAG);
        } catch {
          /* storage can be unavailable; nothing to reset */
        }
        return module;
      },
      (error) => {
        try {
          if (!sessionStorage.getItem(FLAG)) {
            sessionStorage.setItem(FLAG, '1');
            window.location.reload();
            return new Promise(() => {}); // the page is reloading; never settle
          }
        } catch {
          /* fall through and show the error */
        }
        throw error;
      },
    ),
  );
}
