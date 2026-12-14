import React, { useEffect, useRef } from 'react';

// Leave VITE_GOOGLE_CLIENT_ID unset to disable "Sign in with Google" entirely
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

declare global {
  interface Window {
    google?: any;
  }
}

// Google Identity Services' own script
let scriptLoadPromise: Promise<void> | null = null;
function loadGoogleScript(): Promise<void> {
  if (!scriptLoadPromise) {
    scriptLoadPromise = new Promise((resolve, reject) => {
      if (window.google?.accounts?.id) return resolve();
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client?hl=en';
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Could not load Google Sign-In.'));
      document.head.appendChild(script);
    });
  }
  return scriptLoadPromise;
}

interface GoogleSignInButtonProps {
  /** Fires with the signed ID token Google handed back */
  onCredential: (credential: string) => void;
}

/** Renders Google's own "Sign in with Google" button */
const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({ onCredential }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  // Keeps the rendered button's callback pointed at the latest onCredential without having to re-initialize the whole Google button every time the parent re-renders
  const onCredentialRef = useRef(onCredential);
  onCredentialRef.current = onCredential;

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    let cancelled = false;

    loadGoogleScript()
      .then(() => {
        // Rendered exactly once, at whatever width the card has already settled into by the time Google's script finishes loading
        if (cancelled || !containerRef.current || !window.google) return;
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: (response: { credential: string }) => onCredentialRef.current(response.credential),
        });
        window.google.accounts.id.renderButton(containerRef.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          shape: 'pill', // fully rounded ends instead of the default sharp-cornered rectangle
          width: Math.min(360, containerRef.current.offsetWidth),
          text: 'continue_with',
          // The script's own ?hl=en isn't enough on its own
          locale: 'en',
        });
      })
      .catch(() => {}); // no-op - the button just never appears if Google's script fails to load

    return () => {
      cancelled = true;
    };
  }, []);

  if (!GOOGLE_CLIENT_ID) return null;
  return <div ref={containerRef} className="w-full flex justify-center" />;
};

export default GoogleSignInButton;
