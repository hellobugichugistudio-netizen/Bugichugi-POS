import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, Sun, Moon } from 'lucide-react';
import { BrandLogo } from '../BrandLogo';

export function PublicFooter() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => document.documentElement.classList.contains('dark') ? 'dark' : 'light');
  const toggleTheme = () => {
    setTheme((current) => {
      const next = current === 'light' ? 'dark' : 'light';
      document.documentElement.classList.toggle('dark', next === 'dark');
      return next;
    });
  };

  return (
    <footer className="border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#09090B]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-neutral-200 dark:border-neutral-800">
          {/* Brand Column */}
          <div className="md:col-span-5 space-y-4">
            <BrandLogo showSubtext compact />
            <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
              Business Never Stops. One Platform. Every Business.
            </p>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed max-w-sm">
              Offline-first all-in-one POS and business management platform developed under BUGICHUGI DIGITAL. Engineered in Bangladesh for operational continuity even when connectivity fails.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <a
                href={"mailto:hello.bugichugistudio@gmail.com"}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:text-[#6D28D9] dark:hover:text-[#A78BFA] transition-colors"
              >
                <Mail className="w-3.5 h-3.5" />
                hello.bugichugistudio@gmail.com
              </a>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle appearance theme"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white border border-neutral-200 dark:border-neutral-800 px-2.5 py-1 rounded-md"
              >
                {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                <span>{theme === 'light' ? 'Dark Mode' : 'Light Mode'}</span>
              </button>
            </div>
          </div>

          {/* Product */}
          <div className="md:col-span-3 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Product
            </div>
            <ul className="space-y-2.5 text-sm text-neutral-700 dark:text-neutral-300">
              <li><Link to="/" className="hover:text-neutral-950 dark:hover:text-white">Home</Link></li>
              <li><Link to="/features" className="hover:text-neutral-950 dark:hover:text-white">Features</Link></li>
              <li><Link to="/solutions" className="hover:text-neutral-950 dark:hover:text-white">Industry Solutions</Link></li>
              <li><Link to="/ai-intelligence" className="hover:text-neutral-950 dark:hover:text-white">AI Intelligence</Link></li>
              <li><Link to="/pricing" className="hover:text-neutral-950 dark:hover:text-white">Pricing</Link></li>
              <li><Link to="/demo" className="hover:text-neutral-950 dark:hover:text-white">Product Demo</Link></li>
            </ul>
          </div>

          {/* Support */}
          <div className="md:col-span-2 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Support
            </div>
            <ul className="space-y-2.5 text-sm text-neutral-700 dark:text-neutral-300">
              <li><Link to="/faq" className="hover:text-neutral-950 dark:hover:text-white">FAQ</Link></li>
              <li><Link to="/support" className="hover:text-neutral-950 dark:hover:text-white">Contact Support</Link></li>
              <li><Link to="/support#help-center" className="hover:text-neutral-950 dark:hover:text-white">Help Center</Link></li>
              <li><Link to="/walkthrough" className="hover:text-neutral-950 dark:hover:text-white">Interactive Preview</Link></li>
              <li><Link to="/auth/login" className="hover:text-neutral-950 dark:hover:text-white">Account Login</Link></li>
            </ul>
          </div>

          {/* Legal */}
          <div className="md:col-span-2 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Legal
            </div>
            <ul className="space-y-2.5 text-sm text-neutral-700 dark:text-neutral-300">
              <li><Link to="/privacy" className="hover:text-neutral-950 dark:hover:text-white">Privacy Policy</Link></li>
              <li><Link to="/terms" className="hover:text-neutral-950 dark:hover:text-white">Terms &amp; Conditions</Link></li>
              <li><Link to="/data-protection" className="hover:text-neutral-950 dark:hover:text-white">Data Protection</Link></li>
            </ul>
          </div>
        </div>

        <div className="pt-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-neutral-500 dark:text-neutral-400">
          <div>© 2026 BUGICHUGI POS. All Rights Reserved.</div>
          <div>
            Powered by <span className="font-semibold text-neutral-800 dark:text-neutral-200">BUGICHUGI DIGITAL</span>. AI-Powered Solutions. Smarter Technology.
          </div>
        </div>
      </div>
    </footer>
  );
}