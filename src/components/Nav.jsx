import { Link } from 'react-router-dom';
import './Nav.css';

const Nav = ({ compact = false }) => {
  return (
    <header className={`site-nav${compact ? ' site-nav--compact' : ''}`}>
      <div className="site-nav__inner">
        <Link to="/" className="site-nav__brand">
          <span className="site-nav__mark" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <path
                d="M3.5 20.5H9.17V14.83H3.5V3.5H9.17V9.17H14.83V3.5H20.5V14.83H14.83V20.5H20.5"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.52"
              />
              <circle cx="3.5" cy="20.5" r="1.85" fill="currentColor" opacity="0.95" />
              <circle cx="9.17" cy="20.5" r="1.2" fill="currentColor" opacity="0.52" />
              <circle cx="9.17" cy="14.83" r="1.55" fill="currentColor" opacity="0.82" />
              <circle cx="3.5" cy="14.83" r="1.15" fill="currentColor" opacity="0.46" />
              <circle cx="3.5" cy="3.5" r="1.95" fill="currentColor" opacity="1" />
              <circle cx="9.17" cy="3.5" r="1.3" fill="currentColor" opacity="0.62" />
              <circle cx="9.17" cy="9.17" r="1.65" fill="currentColor" opacity="0.88" />
              <circle cx="14.83" cy="9.17" r="1.2" fill="currentColor" opacity="0.48" />
              <circle cx="14.83" cy="3.5" r="1.45" fill="currentColor" opacity="0.76" />
              <circle cx="20.5" cy="3.5" r="1.75" fill="currentColor" opacity="0.92" />
              <circle cx="20.5" cy="14.83" r="1.3" fill="currentColor" opacity="0.58" />
              <circle cx="14.83" cy="14.83" r="1.7" fill="currentColor" opacity="0.86" />
              <circle cx="14.83" cy="20.5" r="1.15" fill="currentColor" opacity="0.44" />
              <circle cx="20.5" cy="20.5" r="1.9" fill="currentColor" opacity="0.98" />
            </svg>
          </span>
          <span className="site-nav__title">Latent Estate</span>
        </Link>

        <nav className="site-nav__links" aria-label="External links">
          <a
            href="https://github.com/enjalot/latent-scope"
            target="_blank"
            rel="noreferrer"
            className="site-nav__ext"
          >
            GitHub
          </a>
          <a
            href="https://discord.gg/x7NvpnM4pY"
            target="_blank"
            rel="noreferrer"
            className="site-nav__discord"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
            </svg>
            <span>Discord</span>
          </a>
        </nav>
      </div>
    </header>
  );
};

export default Nav;
