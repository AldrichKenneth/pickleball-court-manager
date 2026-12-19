// The one shared TanStack Query client. It lives in its own module (not inside main.jsx) so the login code can empty
// its cache when a session ends: nothing one person loaded (customers, money, settings) may still be there when the
// next person logs in on the same browser tab.
import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});
