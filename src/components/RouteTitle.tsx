import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { pageTitle } from '../lib/pageTitle';

/**
 * Keeps the browser tab in step with the page heading, so several open pages
 * are distinguishable in a tab strip. Mounted once in `App` rather than in
 * `Layout`, because the reader view renders outside the layout and still needs
 * a title.
 */
/**
 * The page's heading: its `h1`, or, on pages whose title is an editable field
 * (a manuscript document), the element marked `data-page-title`.
 */
function currentHeading(): string {
  const h1 = document.querySelector('h1')?.textContent?.trim();
  if (h1) return h1;
  const marked = document.querySelector<HTMLElement>('[data-page-title]');
  if (!marked) return '';
  return marked instanceof HTMLInputElement || marked instanceof HTMLTextAreaElement ? marked.value : marked.textContent ?? '';
}

export function RouteTitle() {
  const location = useLocation();
  useEffect(() => {
    const apply = () => {
      const next = pageTitle(currentHeading());
      if (document.title !== next) document.title = next;
    };
    apply();
    // Pages load on demand and headings that depend on loaded records render
    // late, so keep watching for the heading for a few seconds after a route
    // change rather than reading it once.
    const observer = new MutationObserver(apply);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    const stop = window.setTimeout(() => observer.disconnect(), 4000);
    return () => {
      observer.disconnect();
      window.clearTimeout(stop);
    };
  }, [location.pathname, location.search]);
  return null;
}
