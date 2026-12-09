import { useEffect } from 'react';

interface DocumentMetaOptions {
  title: string;
  description?: string;
  image?: string;
}

// Keeps the browser tab title (and, for a real user navigating client-side between pages with no
// full reload, the description/Open Graph/Twitter tags) in sync with whichever page is actually on
// screen. The server already sends the right ones on first load for the pages that matter most
// (see server.js's handling of /product/:id), but React Router's own navigation never touches
// document.title or meta tags itself - without this, every page a user clicks into after the
// first would keep showing whatever title/description that first page happened to load with.
export function useDocumentMeta({ title, description, image }: DocumentMetaOptions) {
  useEffect(() => {
    document.title = title;

    const setContent = (selector: string, value: string) => {
      document.querySelector(selector)?.setAttribute('content', value);
    };

    setContent('meta[property="og:title"]', title);
    setContent('meta[name="twitter:title"]', title);

    if (description) {
      setContent('meta[name="description"]', description);
      setContent('meta[property="og:description"]', description);
      setContent('meta[name="twitter:description"]', description);
    }

    if (image) {
      setContent('meta[property="og:image"]', image);
      setContent('meta[name="twitter:image"]', image);
    }
  }, [title, description, image]);
}
