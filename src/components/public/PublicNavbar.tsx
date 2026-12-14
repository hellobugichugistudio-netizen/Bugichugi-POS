import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { BrandLogo } from '../BrandLogo';
import { useAuth } from '../../context/AuthContext';

const PRIMARY_NAV_LINKS = [
  { label: 'Features', to: '/features' },
  { label: 'Solutions', to: '/solutions' },
  { label: 'AI Intelligence', to: '/ai-intelligence' },
  { label: 'Pricing', to: '/pricing' },
  { label: 'FAQ', to: '/faq' },
];

export function PublicNavbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { firebaseUser, user, workspaces, isSuperAdmin } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isSignedIn = Boolean(firebaseUser);

  const handleOpenWorkspace = () => {
    setMobileMenuOpen(false);
    if (isSignedIn) {
      if (user?.role === 'SUPER_ADMIN' && !user.tenantId) {
        navigate('/admin');
      } else if (workspaces.length > 1 || (isSuperAdmin && workspaces.length > 0)) {
        navigate('/workspaces');
      } else if (user?.tenantId) {
        navigate('/pos');
      } else {
        navigate('/workspaces');
      }
      return;
    }
    navigate('/auth/register');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-neutral-200 dark:border-neutral-800 bg-white/95 dark:bg-[#09090B]/95 backdrop-blur">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Brand Logo (single clean mark + wordmark) */}
        <Link to="/" className="whitespace-nowrap shrink-0" onClick={() => setMobileMenuOpen(false)}>
          <BrandLogo />
        </Link>

        {/* Zone 2: Concise single-line navigation links */}
        <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-7 text-sm font-medium">
          {PRIMARY_NAV_LINKS.map((item) => {
            const isActive = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                  isActive
                    ? 'text-neutral-950 dark:text-white border-[#A78BFA] font-semibold'
                    : 'text-neutral-600 dark:text-neutral-400 border-transparent hover:text-neutral-950 dark:hover:text-white'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Zone 3: Account action + single prominent CTA */}
        <div className="flex items-center gap-3 shrink-0">
          <Link
            to={isSignedIn ? '/workspaces' : '/auth/login'}
            className="hidden sm:inline-block text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white whitespace-nowrap shrink-0 px-2.5 py-2"
          >
            {isSignedIn ? 'Workspaces' : 'Login'}
          </Link>

          <button
            type="button"
            onClick={handleOpenWorkspace}
            className="px-4 py-2 rounded-md bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-sm font-semibold hover:bg-[#A78BFA] hover:text-neutral-950 dark:hover:bg-[#A78BFA] dark:hover:text-neutral-950 transition-colors whitespace-nowrap shrink-0"
          >
            {isSignedIn ? 'Open Workspace' : 'Start Free'}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="lg:hidden p-2 rounded-md text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#09090B] px-4 py-5 space-y-4">
          <div className="grid grid-cols-1 gap-1 text-sm font-medium">
            {[
              { label: 'Home', to: '/' },
              ...PRIMARY_NAV_LINKS,
              { label: 'Product Demo', to: '/demo' },
              { label: 'Support & Help Center', to: '/support' },
            ].map((item) => {
              const isActive = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`px-3 py-3 rounded-md min-h-[44px] flex items-center justify-between ${
                    isActive
                      ? 'bg-neutral-100 dark:bg-neutral-900 text-neutral-950 dark:text-white font-semibold'
                      : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-900'
                  }`}
                >
                  <span>{item.label}</span>
                  {isActive && <span className="h-1.5 w-1.5 rounded-full bg-[#A78BFA]" aria-hidden="true" />}
                </Link>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-neutral-200 dark:border-neutral-800">
            <Link
              to={isSignedIn ? '/workspaces' : '/auth/login'}
              onClick={() => setMobileMenuOpen(false)}
              className="text-center px-3 py-3 rounded-md border border-neutral-300 dark:border-neutral-700 text-sm font-medium min-h-[44px]"
            >
              {isSignedIn ? 'Workspaces' : 'Login'}
            </Link>
            <button
              type="button"
              onClick={handleOpenWorkspace}
              className="text-center px-3 py-3 rounded-md bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-sm font-semibold min-h-[44px]"
            >
              {isSignedIn ? 'Open Workspace' : 'Start Free'}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
