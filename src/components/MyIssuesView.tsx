import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  HelpCircle,
  MessageSquare,
  Plus,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import type { Language, UserProfile, AppIssueTicket, Shop } from '../types';
import { tr } from '../i18n';
import { fetchAppIssues } from '../services/firestoreDb';
import { IssueReportModal } from './IssueReportModal';
import { IssuePolicyCard } from './IssuePolicyCard';

interface MyIssuesViewProps {
  currentUser: UserProfile;
  language: Language;
  shops?: Shop[];
}

export const MyIssuesView: React.FC<MyIssuesViewProps> = ({ currentUser, language, shops = [] }) => {
  const [issues, setIssues] = useState<AppIssueTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [showReportModal, setShowReportModal] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState<AppIssueTicket | null>(null);

  const loadIssues = async () => {
    setLoading(true);
    try {
      const list = await fetchAppIssues({
        email: currentUser.email,
        userId: currentUser.id,
      });
      setIssues(list);
    } catch (e) {
      console.warn('Failed to load issues:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadIssues();
  }, [currentUser.email, currentUser.id]);

  const getStatusBadge = (status: AppIssueTicket['status']) => {
    switch (status) {
      case 'resolved':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {tr(language, 'সমাধান হয়েছে (Resolved)', 'Resolved', 'समाधान हो गया')}
          </span>
        );
      case 'in_review':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
            <Clock className="w-3.5 h-3.5" />
            {tr(language, 'তদন্ত চলছে (In Review)', 'Under Review', 'जांच जारी')}
          </span>
        );
      case 'rejected':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300">
            <XCircle className="w-3.5 h-3.5" />
            {tr(language, 'বাতিল / বন্ধ (Rejected)', 'Rejected / Closed', 'रद्द / बंद')}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            <Clock className="w-3.5 h-3.5" />
            {tr(language, 'অপেক্ষমান (Pending)', 'Pending Review', 'प्रतीक्षारत')}
          </span>
        );
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Header Card */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-slate-800/80 dark:to-slate-800/40 border border-blue-200/80 dark:border-slate-700 rounded-2xl">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-600 text-white rounded-xl shadow-md">
            <HelpCircle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {tr(language, 'আমার সমস্যা ও অভিযোগ ট্র্যাকার', 'My Support Tickets & Issues', 'मेरी समस्याएं व शिकायत ट्रैकर')}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {tr(
                language,
                'অ্যাপ ওনার ও দোকানদারের কাছে পাঠানো অভিযোগ ও সমাধানের অবস্থা',
                'Track issues sent to the App Owner and Shop Owners',
                'ऐप ओनर व दुकानदार को भेजी गई शिकायतों की स्थिति'
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadIssues}
            disabled={loading}
            className="p-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer text-xs"
            title={tr(language, 'রিফ্রেশ করুন', 'Refresh', 'रीफ़्रेश करें')}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setShowReportModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-md cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{tr(language, 'নতুন অভিযোগ পাঠান', 'Report an Issue', 'नई शिकायत दर्ज करें')}</span>
          </button>
        </div>
      </div>

      {/* Issue & Verification Policy Card */}
      <IssuePolicyCard
        language={language}
        viewerRole={
          currentUser.role === 'app_owner'
            ? 'app_owner'
            : currentUser.role === 'shop_owner'
            ? 'shop_owner'
            : 'customer'
        }
        defaultOpen={true}
      />

      {/* Ticket List */}
      {loading ? (
        <div className="py-12 text-center text-slate-400">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-600" />
          <p className="text-xs">{tr(language, 'লোড হচ্ছে...', 'Loading tickets...', 'लोड हो रहा है...')}</p>
        </div>
      ) : issues.length === 0 ? (
        <div className="py-12 text-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-6 bg-slate-50/50 dark:bg-slate-900/40">
          <MessageSquare className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <h4 className="text-sm font-bold text-slate-700 dark:text-slate-300">
            {tr(language, 'কোনো অভিযোগ বা সমস্যা নেই', 'No Issues Reported Yet', 'कोई शिकायत दर्ज नहीं है')}
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
            {tr(
              language,
              'পেমেন্ট, কিউআর কোড, স্ট্রিম পাস বা দোকান সংক্রান্ত যেকোনো সমস্যা সরাসরি অ্যাপ ওনার বা দোকানদারকে জানান।',
              'If you face any payment, QR, stream pass, or shop order issue, report it below.',
              'पेमेंट, QR, स्ट्रीम पास या दुकान से जुड़ी किसी भी समस्या की शिकायत नीचे करें।'
            )}
          </p>
          <button
            type="button"
            onClick={() => setShowReportModal(true)}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{tr(language, 'অভিযোগ জানান', 'Submit a Ticket', 'शिकायत दर्ज करें')}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {issues.map((ticket) => {
            const ticketUtr = ticket.extractedUtr || ticket.utr;
            return (
              <div
                key={ticket.id}
                className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition-all space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                      #{ticket.id.slice(0, 8)}
                    </span>
                    <span className="text-xs font-semibold px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded">
                      {ticket.category === 'payment'
                        ? tr(language, '💳 পেমেন্ট সংক্রান্ত', '💳 Payment', '💳 पेमेंट')
                        : ticket.category === 'streaming'
                        ? tr(language, '🎬 স্ট্রিম পাস', '🎬 Stream Pass', '🎬 स्ट्रीम')
                        : ticket.category === 'shop_order'
                        ? tr(language, '🛍️ অর্ডার ও দোকান', '🛍️ Order', '🛍️ आर्डर')
                        : ticket.category}
                    </span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 rounded">
                      {ticket.targetRole === 'shop_owner'
                        ? `🏪 ${ticket.shopName || 'Shop Owner'}`
                        : '🛡️ App Owner'}
                    </span>
                  </div>
                  {getStatusBadge(ticket.status)}
                </div>

                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">{ticket.subject}</h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 whitespace-pre-wrap">
                    {ticket.description}
                  </p>
                </div>

                {(ticketUtr ||
                  ticket.paymentAmount ||
                  ticket.paymentProofUrl ||
                  ticket.orderId ||
                  ticket.paymentDate ||
                  ticket.paymentTime ||
                  ticket.paymentApp ||
                  ticket.payerName ||
                  ticket.payeeName ||
                  ticket.receiptStatus) && (
                  <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="space-y-0.5">
                      {ticketUtr && (
                        <p className="text-slate-700 dark:text-slate-300">
                          <strong>Transaction ID / UTR:</strong>{' '}
                          <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                            {ticketUtr}
                          </span>
                        </p>
                      )}
                      {(ticket.paymentAmount || ticket.paymentApp) ? (
                        <p className="text-slate-700 dark:text-slate-300">
                          {ticket.paymentAmount ? (
                            <>
                              <strong>{tr(language, 'টাকা:', 'Amount:', 'राशि:')}</strong> ₹{ticket.paymentAmount}
                            </>
                          ) : null}
                          {ticket.paymentApp ? `${ticket.paymentAmount ? ' • ' : ''}${ticket.paymentApp}` : ''}
                        </p>
                      ) : null}
                      {(ticket.paymentDate || ticket.paymentTime) && (
                        <p className="text-slate-600 dark:text-slate-400 text-[11px]">
                          <strong>{tr(language, 'তারিখ ও সময়:', 'Date & Time:', 'तिथि व समय:')}</strong>{' '}
                          {[ticket.paymentDate, ticket.paymentTime].filter(Boolean).join(' • ')}
                        </p>
                      )}
                      {ticket.payerName && (
                        <p className="text-slate-700 dark:text-slate-300">
                          <strong>{tr(language, 'প্রেরক:', 'Paid By:', 'भुगतानकर्ता:')}</strong> {ticket.payerName}
                        </p>
                      )}
                      {ticket.payeeName && (
                        <p className="text-slate-700 dark:text-slate-300">
                          <strong>{tr(language, 'প্রাপক:', 'Payee:', 'प्राप्तकर्ता:')}</strong> {ticket.payeeName}
                        </p>
                      )}
                      {ticket.receiptStatus && (
                        <p className="text-slate-700 dark:text-slate-300">
                          <strong>{tr(language, 'রসিদ স্ট্যাটাস:', 'Receipt Status:', 'रसीद स्थिति:')}</strong>{' '}
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">{ticket.receiptStatus}</span>
                        </p>
                      )}
                      {ticket.orderId && (
                        <p className="text-slate-600 dark:text-slate-400 text-[11px] font-mono">
                          Order ID: {ticket.orderId}
                        </p>
                      )}
                    </div>

                    {ticket.paymentProofUrl && (
                      <button
                        type="button"
                        onClick={() => setSelectedTicket(ticket)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold cursor-pointer hover:bg-slate-50"
                      >
                        <CreditCard className="w-3.5 h-3.5 text-blue-600" />
                        <span>{tr(language, 'রসিদ দেখুন', 'View Proof', 'रसीद देखें')}</span>
                      </button>
                    )}
                  </div>
                )}

                {ticket.resolutionNote && (
                  <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-xl space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>
                        {ticket.targetRole === 'shop_owner'
                          ? tr(language, 'দোকানদার / ওনারের সমাধান বার্তা:', 'Resolution Message:', 'समाधान संदेश:')
                          : tr(language, 'অ্যাপ ওনারের বার্তা ও সমাধান:', 'Message from App Owner:', 'ऐप ओनर का समाधान संदेश:')}
                      </span>
                    </div>
                    <p className="text-xs text-emerald-900 dark:text-emerald-200 whitespace-pre-wrap pl-5">
                      {ticket.resolutionNote}
                    </p>
                    {ticket.resolvedAt && (
                      <p className="text-[10px] text-emerald-700/80 dark:text-emerald-400 pl-5">
                        {new Date(ticket.resolvedAt).toLocaleString()}
                      </p>
                    )}
                  </div>
                )}

                <div className="text-[10px] text-slate-400 flex items-center justify-between pt-1">
                  <span>{new Date(ticket.createdAt).toLocaleString()}</span>
                  {ticket.userEmail && <span>Gmail: {ticket.userEmail}</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Proof Preview Modal */}
      {selectedTicket?.paymentProofUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="relative max-w-lg w-full bg-white dark:bg-slate-900 rounded-2xl p-4 overflow-hidden border border-slate-700">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-700">
              <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                {tr(language, 'পেমেন্ট স্ক্রিনশট / রসিদ', 'Payment Proof Screenshot', 'पेमेंट स्क्रीनशॉट')}
              </h4>
              <button
                type="button"
                onClick={() => setSelectedTicket(null)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="py-3 flex justify-center">
              <img
                src={selectedTicket.paymentProofUrl}
                alt="Payment proof"
                className="max-h-[65vh] w-auto rounded-lg object-contain"
              />
            </div>
            {(selectedTicket.extractedUtr || selectedTicket.utr) && (
              <p className="text-center text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
                Transaction ID / UTR: {selectedTicket.extractedUtr || selectedTicket.utr}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Issue Report Modal */}
      <IssueReportModal
        isOpen={showReportModal}
        onClose={() => setShowReportModal(false)}
        currentUser={currentUser}
        language={language}
        shops={shops}
        onSubmitted={() => {
          loadIssues();
        }}
      />
    </div>
  );
};
