import React, { useEffect, useRef } from 'react';

// Leave VITE_GOOGLE_CLIENT_ID unset to disable "Sign in with Google" entirely - this component
// renders nothing at all until it's set, matching the backend's own "leave unset to disable"
// convention for MoMo/Paypack/Brevo (POST /api/auth/google returns 503 either way).
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

declare global {
  interface Window {
    google?: any;
  }
}

// Google Identity Services' own script - shared across however many times this component mounts
// (SignIn and SignUp both use it) so it's only ever fetched/executed once per page load.
let scriptLoadPromise: Promise<void> | null = null;
function loadGoogleScript(): Promise<void> {
  if (!scriptLoadPromise) {
    scriptLoadPromise = new Promise((resolve, reject) => {
      if (window.google?.accounts?.id) return resolve();
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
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
  /** Fires with the signed ID token Google handed back - hand it straight to POST /api/auth/google,
   * never inspect/decode it client-side (the backend is what actually verifies it). */
  onCredential: (credential: string) => void;
}

/** Renders Google's own "Sign in with Google" button (Google Identity Services, the current
 * standard - not the deprecated old Google Sign-In JS library). Works for both a first-time
 * signup and a returning login; the backend decides which one actually happens based on whether
 * this Google account has signed in here before. */
const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({ onCredential }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  // Keeps the rendered button's callback pointed at the latest onCredential without having to
  // re-initialize (and re-render) the whole Google button every time the parent re-renders.
  const onCredentialRef = useRef(onCredential);
  onCredentialRef.current = onCredential;

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    let cancelled = false;

    const render = () => {
      if (cancelled || !containerRef.current || !window.google) return;
      containerRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(containerRef.current, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        width: Math.min(360, containerRef.current.offsetWidth),
        text: 'continue_with',
      });
    };

    loadGoogleScript()
      .then(() => {
        if (cancelled) return;
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: (response: { credential: string }) => onCredentialRef.current(response.credential),
        });
        render();
      })
      .catch(() => {}); // no-op - the button just never appears if Google's script fails to load

    window.addEventListener('resize', render);
    return () => {
      cancelled = true;
      window.removeEventListener('resize', render);
    };
  }, []);

  if (!GOOGLE_CLIENT_ID) return null;
  return <div ref={containerRef} className="w-full flex justify-center" />;
};

export default GoogleSignInButton;
