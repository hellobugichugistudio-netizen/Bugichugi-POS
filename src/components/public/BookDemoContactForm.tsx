import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../services/api';

interface BookDemoContactFormProps {
  defaultTopic?: string;
  heading?: string;
  subheading?: string;
}

export function BookDemoContactForm({
  defaultTopic = 'Book a Product Walkthrough',
  heading = 'Book a Guided Walkthrough or Contact Sales',
  subheading = 'Share your business city, outlet count, and operational needs. Submissions are saved directly for Bugichugi Digital onboarding support.',
}: BookDemoContactFormProps) {
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    company: '',
    topic: defaultTopic,
    message: '',
  });
  const [status, setStatus] = useState<{ type: 'idle' | 'submitting' | 'success' | 'error'; text: string }>({
    type: 'idle',
    text: '',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim() || !form.message.trim()) {
      setStatus({ type: 'error', text: 'Please enter your name, email address, and message.' });
      return;
    }

    setStatus({ type: 'submitting', text: '' });
    try {
      const res = await apiRequest<{ message: string }>('/public/contact', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setStatus({ type: 'success', text: res.message });
      setForm({
        name: '',
        email: '',
        phone: '',
        company: '',
        topic: defaultTopic,
        message: '',
      });
    } catch (err) {
      setStatus({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to send your request right now. Please try emailing support directly.',
      });
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="p-6 sm:p-8 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111113] space-y-5"
    >
      <div>
        <h3 className="font-display font-bold text-xl text-neutral-950 dark:text-white">{heading}</h3>
        <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 mt-1.5 leading-relaxed">{subheading}</p>
      </div>

      <div className="grid sm:grid-cols-2 gap-3.5">
        <div>
          <label htmlFor="contact-name" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
            Full Name *
          </label>
          <input
            id="contact-name"
            type="text"
            required
            placeholder="Your Name"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            className="w-full px-3.5 py-2.5 rounded-md border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm focus:outline-none focus:border-neutral-950 dark:focus:border-white"
          />
        </div>
        <div>
          <label htmlFor="contact-email" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
            Work Email *
          </label>
          <input
            id="contact-email"
            type="email"
            required
            placeholder="owner@business.com"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            className="w-full px-3.5 py-2.5 rounded-md border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm focus:outline-none focus:border-neutral-950 dark:focus:border-white"
          />
        </div>
      </div>

      <div className="grid sm:grid-cols-3 gap-3.5">
        <div>
          <label htmlFor="contact-phone" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
            Phone
          </label>
          <input
            id="contact-phone"
            type="tel"
            placeholder="+880..."
            value={form.phone}
            onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
            className="w-full px-3.5 py-2.5 rounded-md border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm focus:outline-none focus:border-neutral-950 dark:focus:border-white"
          />
        </div>
        <div>
          <label htmlFor="contact-company" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
            Business Name
          </label>
          <input
            id="contact-company"
            type="text"
            placeholder="Outlet / Group"
            value={form.company}
            onChange={(e) => setForm((f) => ({ ...f, company: e.target.value }))}
            className="w-full px-3.5 py-2.5 rounded-md border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm focus:outline-none focus:border-neutral-950 dark:focus:border-white"
          />
        </div>
        <div>
          <label htmlFor="contact-topic" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
            Topic
          </label>
          <select
            id="contact-topic"
            value={form.topic}
            onChange={(e) => setForm((f) => ({ ...f, topic: e.target.value }))}
            className="w-full px-3.5 py-2.5 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm focus:outline-none focus:border-neutral-950 dark:focus:border-white"
          >
            <option value="Book a Product Walkthrough">Book a Guided Walkthrough</option>
            <option value="Sales & Onboarding">Sales &amp; Onboarding</option>
            <option value="Multi-Branch Rollout">Multi-Branch Rollout</option>
            <option value="Enterprise Custom Pricing">Enterprise Custom Plan</option>
            <option value="Technical Support">Technical Support</option>
          </select>
        </div>
      </div>

      <div>
        <label htmlFor="contact-message" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
          Details *
        </label>
        <textarea
          id="contact-message"
          required
          rows={3}
          placeholder="Tell us your business category, city, branch count, and preferred callback window..."
          value={form.message}
          onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
          className="w-full px-3.5 py-2.5 rounded-md border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm focus:outline-none focus:border-neutral-950 dark:focus:border-white"
        />
      </div>

      {status.type !== 'idle' && status.text && (
        <div
          role={status.type === 'error' ? 'alert' : 'status'}
          className={`text-xs p-3 rounded-md border ${
            status.type === 'success'
              ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
              : 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300'
          }`}
        >
          {status.text}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={status.type === 'submitting'}
          className="px-5 py-2.5 rounded-md bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-sm font-semibold hover:bg-[#A78BFA] hover:text-neutral-950 dark:hover:bg-[#A78BFA] dark:hover:text-neutral-950 transition-colors disabled:opacity-50"
        >
          {status.type === 'submitting' ? 'Submitting Request...' : 'Submit Inquiry'}
        </button>
        <Link
          to="/walkthrough"
          className="text-xs font-semibold text-[#6D28D9] dark:text-[#A78BFA] hover:underline"
        >
          Or explore the Interactive Sample Preview →
        </Link>
      </div>
    </form>
  );
}
