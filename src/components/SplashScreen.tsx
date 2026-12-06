import { useEffect, useState } from 'react';
import splashIllustration from '../assets/splash-illustration.jpg';

interface SplashScreenProps {
  ready: boolean;
  onDismiss: () => void;
}

export function SplashScreen({ ready, onDismiss }: SplashScreenProps) {
  const [exiting, setExiting] = useState(false);

  const handleEnter = () => {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(onDismiss, 260);
  };

  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => {
      handleEnter();
    }, 2000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  return (
    <div
      className={`st-splash ${exiting ? 'is-exiting' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Aither welcome splash screen"
    >
      <div className="st-splash-inner">
        {/* Brand Header */}
        <header className="st-splash-header">
          <div className="st-splash-icon">
            <img src="/favicon.png" alt="Aither app logo" />
          </div>
          <h1 className="st-splash-title">Aither</h1>
          <p className="st-splash-tagline">Files flow freely</p>
        </header>

        {/* Hero Illustration */}
        <main className="st-splash-hero">
          <div className="st-splash-illustration-wrap">
            <img
              src={splashIllustration}
              alt="Minimalist line-art illustration of two people exchanging a file folder across devices"
              className="st-splash-illustration"
            />
          </div>
        </main>

        {/* Action Footer */}
        <footer className="st-splash-footer">
          <button type="button" className="st-splash-cta" onClick={handleEnter}>
            Get Started
          </button>
          <div className="st-splash-progress-track" aria-hidden="true">
            <div className={`st-splash-progress-fill ${ready ? 'is-ready' : ''}`} />
          </div>
          <p className="st-splash-note">Local Wi-Fi · Zero Cloud</p>
          <p className="st-splash-note" style={{ marginTop: 4, opacity: 0.85 }}>
            Crafted by Sabarivasan
          </p>
        </footer>
      </div>
    </div>
  );
}
