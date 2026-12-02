import React, { useState } from 'react';
import type { Language } from '../types';
import { tr } from '../i18n';
import {
  MCART_SUPPORT,
  PolicyGuideContent,
  type PolicySectionId,
} from './PolicyGuideContent';
import { Shield, RotateCcw, IndianRupee, AlertTriangle, Info, X, HelpCircle } from 'lucide-react';

interface AppFooterProps {
  language: Language;
  hasMobileBottomNav?: boolean;
}

export const AppFooter: React.FC<AppFooterProps> = ({ language, hasMobileBottomNav = false }) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [activePolicy, setActivePolicy] = useState<PolicySectionId>('return');

  const openPolicy = (section: PolicySectionId) => {
    setActivePolicy(section);
    setModalOpen(true);
  };

  const footerLinks: Array<{ id: PolicySectionId; label: string; icon: React.ComponentType<any> }> = [
    {
      id: 'return',
      label: tr(language, 'রিটার্ন পলিসি', 'Return Policy', 'रिटर्न पॉलिसी'),
      icon: RotateCcw,
    },
    {
      id: 'refund',
      label: tr(language, 'রিফান্ড পলিসি (৩ দিন)', 'Refund Policy', 'रिफंड पॉलिसी'),
      icon: IndianRupee,
    },
    {
      id: 'privacy',
      label: tr(language, 'প্রাইভেসি পলিসি', 'Privacy Policy', 'प्राइवेसी पॉलिसी'),
      icon: Shield,
    },
    {
      id: 'disclaimer',
      label: tr(language, 'ডিসক্লেইমার', 'Disclaimer', 'डिस्क्लेमर'),
      icon: AlertTriangle,
    },
    {
      id: 'about',
      label: tr(language, 'আমাদের সম্পর্কে ও যোগাযোগ', 'About Us & Contact', 'हमारे बारे में'),
      icon: Info,
    },
    {
      id: 'issue',
      label: tr(language, 'অভিযোগ নীতি', 'Issue Policy', 'शिकायत नीति'),
      icon: HelpCircle,
    },
  ];

  return (
    <>
      <footer
        className={`bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 mt-auto py-5 ${
          hasMobileBottomNav ? 'pb-20 md:pb-5' : ''
        } px-4 sm:px-6 text-xs text-slate-600 dark:text-slate-400 w-full`}
      >
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row items-center justify-between gap-4 text-center lg:text-left">
          <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center lg:justify-start gap-2.5 sm:gap-3 w-full lg:w-auto min-w-0">
            <span className="text-slate-600 dark:text-slate-400 font-medium">
              © {new Date().getFullYear()} Mycarts.{' '}
              {tr(language, 'সর্বস্বত্ব সংরক্ষিত।', 'All rights reserved.', 'सर्वाधिकार सुरक्षित।')}
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-slate-300 dark:text-slate-700 select-none">
              |
            </span>
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-3.5 gap-y-2 w-full sm:w-auto">
              {footerLinks.map((link) => {
                const Icon = link.icon;
                return (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => openPolicy(link.id)}
                    className="inline-flex items-center gap-1 font-semibold text-teal-700 dark:text-teal-400 hover:text-teal-900 dark:hover:text-teal-300 hover:underline py-0.5 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{link.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col items-center lg:items-end gap-1.5 text-center lg:text-right w-full lg:w-auto min-w-0 pt-2 lg:pt-0 border-t border-slate-100 dark:border-slate-800 lg:border-t-0">
            <p className="font-semibold text-slate-700 dark:text-slate-300 leading-snug">
              {tr(language, 'অ্যাপ হেডকোয়ার্টার:', 'App Headquarter:', 'ऐप मुख्यालय:')}{' '}
              <span className="font-mono text-teal-700 dark:text-teal-400 font-bold">721641</span>,{' '}
              {tr(language, 'পশ্চিমবঙ্গ', 'West Bengal', 'पश्चिम बंगाल')}
            </p>
            <div className="flex flex-wrap items-center justify-center lg:justify-end gap-x-2 gap-y-1 text-[11px] font-medium text-slate-600 dark:text-slate-400">
              <a
                href={`tel:+91${MCART_SUPPORT.phone}`}
                className="hover:underline whitespace-nowrap"
              >
                {tr(language, 'যোগাযোগ নম্বর:', 'Contact No:', 'संपर्क नंबर:')}{' '}
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{MCART_SUPPORT.phone}</span>
              </a>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700 select-none">
                ·
              </span>
              <a
                href={`mailto:${MCART_SUPPORT.email}`}
                className="font-mono hover:underline text-slate-700 dark:text-slate-300 break-all sm:break-normal"
              >
                {MCART_SUPPORT.email}
              </a>
              <span aria-hidden="true" className="hidden sm:inline text-slate-300 dark:text-slate-700 select-none">
                ·
              </span>
              <span className="w-full sm:w-auto">
                {tr(language, 'পরিচালনায়', 'Powered by', 'द्वारा संचालित')}{' '}
                <a
                  href={MCART_SUPPORT.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-teal-700 dark:text-teal-400 hover:underline"
                >
                  {MCART_SUPPORT.poweredBy}
                </a>
              </span>
            </div>
          </div>
        </div>
      </footer>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-black/70 flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-3xl w-full p-5 sm:p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2 min-w-0">
                <Shield className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" />
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                  {tr(
                    language,
                    'Mycarts — নীতিমালা ও যোগাযোগ (Policies & About Us)',
                    'Mycarts — Policies & Contact Us',
                    'Mycarts — नीतियां और संपर्क (Policies & About Us)'
                  )}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label={tr(language, 'বন্ধ করুন', 'Close', 'बंद करें')}
                className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="max-h-[68vh] overflow-y-auto pr-1">
              <PolicyGuideContent
                lang={language}
                activeSection={activePolicy}
                onSelectSection={setActivePolicy}
                audience="both"
                hideHqFooter={true}
              />
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="text-center sm:text-left leading-relaxed">
                © {new Date().getFullYear()} Mycarts ·{' '}
                {tr(language, 'অ্যাপ হেডকোয়ার্টার:', 'App Headquarter:', 'ऐप मुख्यालय:')}{' '}
                721641, {tr(language, 'পশ্চিমবঙ্গ', 'West Bengal', 'पश्चिम बंगाल')} · {tr(language, 'পরিচালনায়', 'Powered by', 'द्वारा संचालित')}{' '}
                <a
                  href={MCART_SUPPORT.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-teal-700 dark:text-teal-400 hover:underline"
                >
                  {MCART_SUPPORT.poweredBy}
                </a>
              </span>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-full sm:w-auto px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-lg shrink-0"
              >
                {tr(language, 'বন্ধ করুন', 'Close', 'बंद करें')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
