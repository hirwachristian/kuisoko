import { useEffect } from 'react';

interface DocumentMetaOptions {
  title: string;
  description?: string;
  image?: string;
}

// Keeps the browser tab title in sync with whichever page is actually on screen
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
