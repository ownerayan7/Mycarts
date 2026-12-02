import React, { useState } from 'react';
import {
  RotateCcw,
  IndianRupee,
  ShieldCheck,
  AlertTriangle,
  Info,
  Phone,
  Mail,
  MessageCircle,
  MapPin,
  Store,
  UserCheck,
  HelpCircle,
} from 'lucide-react';
import { tr } from '../i18n';
import type { Language } from '../types';

export type PolicySectionId = 'return' | 'refund' | 'privacy' | 'disclaimer' | 'about' | 'issue';

export const MCART_SUPPORT = {
  phone: '8001507648',
  email: 'ownerayan7@gmail.com',
  hq: '721641, West Bengal',
  poweredBy: 'helloayanmalik',
  instagramUrl: 'https://www.instagram.com/helloayanmalik?avpt=MWxzcmdiMGF0NTYxOQ==',
} as const;

export function formatWhatsAppUrl(rawPhone?: string | null, message?: string): string {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  let normalized = digits;
  if (digits.length === 10) normalized = `91${digits}`;
  else if (digits.length === 11 && digits.startsWith('0')) normalized = `91${digits.slice(1)}`;
  const base = `https://wa.me/${normalized}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

export function formatTelUrl(rawPhone?: string | null): string {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `tel:+91${digits}`;
  return `tel:+${digits}`;
}

export function formatDurationCompact(ms: number, lang: Language = 'bn'): string {
  if (ms <= 0) {
    return tr(lang, 'সময় শেষ', 'Expired', 'समय समाप्त');
  }
  const totalHours = Math.floor(ms / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  const mins = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));
  if (days > 0) {
    return tr(lang, `${days} দিন ${hours} ঘণ্টা বাকি`, `${days}d ${hours}h left`, `${days} दिन ${hours} घंटे बाकी`);
  }
  if (hours > 0) {
    return tr(lang, `${hours} ঘণ্টা ${mins} মিনিট বাকি`, `${hours}h ${mins}m left`, `${hours} घंटे ${mins} मिनट बाकी`);
  }
  const m = Math.max(1, mins);
  return tr(lang, `${m} মিনিট বাকি`, `${m}m left`, `${m} मिनट बाकी`);
}

export function formatWindowLabel(hours: number, lang: Language = 'bn'): string {
  if (!hours || hours <= 0) {
    return tr(lang, 'রিটার্ন প্রযোজ্য নয়', 'Non-Returnable', 'रिटर्न उपलब्ध नहीं');
  }
  if (hours % 24 === 0) {
    const days = hours / 24;
    return tr(lang, `${days} দিনের রিটার্ন`, `${days}d Return`, `${days} दिन रिटर्न`);
  }
  return tr(lang, `${hours} ঘণ্টার রিটার্ন`, `${hours}h Return`, `${hours} घंटे रिटर्न`);
}

interface PolicyPoint {
  title: string;
  body: string;
  roleTag?: 'both' | 'customer' | 'owner' | 'app_owner' | 'all';
}

interface PolicyDefinition {
  id: PolicySectionId;
  number: string;
  label: Record<'bn' | 'en' | 'hi', string>;
  subtitle: Record<'bn' | 'en' | 'hi', string>;
  points: Record<'bn' | 'en' | 'hi', PolicyPoint[]>;
}

export const POLICY_DEFINITIONS: PolicyDefinition[] = [
  {
    id: 'return',
    number: '1',
    label: {
      bn: 'রিটার্ন পলিসি (Return Policy)',
      en: 'Return Policy',
      hi: 'रिटर्न पॉलिसी (Return Policy)',
    },
    subtitle: {
      bn: 'কোন প্রোডাক্টে রিটার্ন ও অর্ডার ক্যানসেল হবে এবং কত সময়ের মধ্যে করা যাবে — কাস্টমার ও দোকানদার উভয়ের জন্য নিয়ম',
      en: 'Clear rules on product return eligibility, time limits, and order cancellation for both Customers and Shop Owners',
      hi: 'ग्राहक और दुकानदार दोनों के लिए प्रोडक्ट रिटर्न, समय सीमा और ऑर्डर कैंसल के स्पष्ट नियम',
    },
    points: {
      bn: [
        {
          title: 'প্রোডাক্ট রিটার্ন সেট করার ক্ষমতা (দোকানদার)',
          roleTag: 'owner',
          body: 'দোকানদার প্রোডাক্ট যোগ বা এডিট করার সময় স্পষ্টভাবে নির্ধারণ করবেন কোন প্রোডাক্টে রিটার্ন পাওয়া যাবে (Return Available) এবং কোনটি Non-Returnable (যেমন দ্রুত নষ্ট হওয়া কাঁচা সবজি, দুধ, খোলা খাবার)। দোকানদার প্রতিটি প্রোডাক্টের জন্য নির্দিষ্ট রিটার্ন সময়সীমা (১২ ঘণ্টা, ২৪ ঘণ্টা, ৪৮ ঘণ্টা, ৩ দিন / ৭২ ঘণ্টা বা ৭ দিন) সেট করতে পারবেন।',
        },
        {
          title: 'কেনার আগেই রিটার্ন তথ্য (কাস্টমার)',
          roleTag: 'customer',
          body: 'প্রোডাক্ট কার্ড ও দোকানের পেজে প্রতিটি পণ্যের রিটার্নযোগ্যতা ও সময়সীমা স্পষ্ট দেখা যাবে। যে পণ্যে "Non-Returnable" লেখা আছে, ডেলিভারির পর সেটি রিটার্ন করা যাবে না।',
        },
        {
          title: 'ডেলিভারির আগে অর্ডার ক্যানসেল (Track Order থেকে)',
          roleTag: 'customer',
          body: 'কাস্টমার অর্ডার ডেলিভারি হওয়ার আগে "Track Order" পেজ থেকেই সরাসরি অর্ডার ক্যানসেল করতে পারবেন (যদি প্রোডাক্টে Cancel অনুমোদিত থাকে)। ক্যানসেল করার সাথে সাথে দোকানদার তার ড্যাশবোর্ডে ক্যানসেলের কারণ ও সময় দেখতে পাবেন।',
        },
        {
          title: 'ডেলিভারির পর Flipkart স্টাইলে সময়-সীমাবদ্ধ রিটার্ন',
          roleTag: 'both',
          body: 'অর্ডার "Delivered" হওয়ার মুহূর্ত থেকে রিটার্ন কাউন্টডাউন শুরু হয়। কাস্টমার শুধুমাত্র নির্ধারিত সময়ের মধ্যে (Return Window থাকা অবস্থায়) "Track Order" থেকে কারণ ও নোট দিয়ে Return Request পাঠাতে পারবেন। সময়সীমা পার হয়ে গেলে রিটার্ন বাটন স্বয়ংক্রিয়ভাবে বন্ধ হয়ে যাবে।',
        },
        {
          title: 'দোকানদারের রিটার্ন যাচাই ও যোগাযোগ',
          roleTag: 'owner',
          body: 'রিটার্ন রিকোয়েস্ট এলে দোকানদার Orders ট্যাব থেকে তা দেখতে পাবেন, প্রয়োজনে কাস্টমারের সাথে কথা বলে প্রোডাক্ট যাচাই করবেন এবং Approve Return / Mark Returned / Reject (সঠিক কারণসহ) আপডেট করবেন।',
        },
      ],
      en: [
        {
          title: 'Per-Product Return & Time Window Control (Shop Owner)',
          roleTag: 'owner',
          body: 'When adding or editing any item, Shop Owners specify whether the item is Returnable or Non-Returnable (such as perishable groceries or opened items), whether pre-delivery cancellation is allowed, and the exact Return Window (e.g. 12h, 24h, 48h, 72h / 3 days, or 7 days).',
        },
        {
          title: 'Transparent Policy Before Checkout (Customer)',
          roleTag: 'customer',
          body: 'Every product displays its return eligibility and window clearly on the storefront and shop page before ordering. Items marked Non-Returnable cannot be returned after delivery.',
        },
        {
          title: 'Pre-Delivery Cancellation from Track Order',
          roleTag: 'customer',
          body: 'Before an order is Delivered, customers can cancel it directly inside Track Order (where cancellation is enabled for the items). The Shop Owner immediately sees the cancellation badge and reason in their dashboard.',
        },
        {
          title: 'Flipkart-Style Return Window Countdown',
          roleTag: 'both',
          body: 'Upon Delivery, the return countdown starts based on the item return window. Customers can submit a Return Request from Track Order only while the timer is active. Once the window expires, returns are automatically locked.',
        },
        {
          title: 'Shop Owner Verification & Status Updates',
          roleTag: 'owner',
          body: 'Shop Owners see incoming Return Requests in their Orders tab, coordinate pickup/inspection via direct Call or WhatsApp, and mark the request as Approved, Returned, or Rejected with a clear note.',
        },
      ],
      hi: [
        {
          title: 'प्रोडक्ट रिटर्न और समय सीमा सेट करना (दुकानदार)',
          roleTag: 'owner',
          body: 'प्रोडक्ट जोड़ते या एडिट करते समय दुकानदार तय करते हैं कि किस सामान पर रिटर्न मिलेगा और कौन-सा Non-Returnable है। साथ ही वे सटीक रिटर्न समय सीमा (जैसे 12 घंटे, 24 घंटे, 48 घंटे, 72 घंटे या 7 दिन) भी सेट करते हैं।',
        },
        {
          title: 'खरीदने से पहले पूरी जानकारी (ग्राहक)',
          roleTag: 'customer',
          body: 'हर प्रोडक्ट पर रिटर्न की पात्रता और समय सीमा साफ दिखाई जाती है। Non-Returnable प्रोडक्ट डिलीवरी के बाद वापस नहीं किए जा सकते।',
        },
        {
          title: 'Track Order से डिलीवरी से पहले कैंसल',
          roleTag: 'customer',
          body: 'डिलीवरी से पहले ग्राहक सीधे Track Order से ऑर्डर कैंसल कर सकते हैं (यदि कैंसल की अनुमति हो)। दुकानदार को तुरंत अपने डैशबोर्ड में कैंसल का कारण दिखता है।',
        },
        {
          title: 'Flipkart स्टाइल रिटर्न टाइमर',
          roleTag: 'both',
          body: 'ऑर्डर Delivered होते ही रिटर्न काउंटडाउन शुरू हो जाता है। समय सीमा के अंदर ही Track Order से Return Request भेजी जा सकती है; समय निकलने के बाद रिटर्न बंद हो जाता है।',
        },
        {
          title: 'दुकानदार द्वारा जांच और अपडेट',
          roleTag: 'owner',
          body: 'दुकानदार Orders टैब में Return Request देखकर ग्राहक से Call या WhatsApp पर बात करके Approve, Returned या Reject अपडेट कर सकते हैं।',
        },
      ],
    },
  },
  {
    id: 'refund',
    number: '2',
    label: {
      bn: 'রিফান্ড পলিসি (Refund Policy)',
      en: 'Refund Policy',
      hi: 'रिफंड पॉलिसी (Refund Policy)',
    },
    subtitle: {
      bn: 'UPI পেমেন্ট করলে ৩ দিনের মধ্যে টাকা ফেরতের গ্যারান্টি ও না পেলে কাস্টমার কেয়ারে অভিযোগের নিয়ম',
      en: 'Guaranteed 3-day UPI refund rule after cancel or return, direct shop contact, and Area Customer Care escalation',
      hi: 'UPI पेमेंट पर 3 दिनों के भीतर रिफंड का नियम और देरी होने पर कस्टमर केयर से संपर्क की प्रक्रिया',
    },
    points: {
      bn: [
        {
          title: 'UPI পেমেন্টে ৩ দিনের (৭২ ঘণ্টা) রিফান্ড নিয়ম',
          roleTag: 'both',
          body: 'কাস্টমার যদি UPI দিয়ে টাকা পেমেন্ট করে থাকেন এবং ডেলিভারির আগে অর্ডার ক্যানসেল করেন অথবা ডেলিভারির পর রিটার্ন করেন, তবে ক্যানসেল বা রিটার্ন করার সময় থেকে সর্বোচ্চ ৩ দিনের (৭২ ঘণ্টার) মধ্যে দোকানদারকে সম্পূর্ণ টাকা ফেরত দিতে হবে।',
        },
        {
          title: 'দোকানদারের সাথে সরাসরি কল ও WhatsApp যোগাযোগ',
          roleTag: 'customer',
          body: 'Track Order পেজেই প্রতিটি অর্ডারের পাশে দোকানদারের সরাসরি Call এবং WhatsApp বাটন দেওয়া আছে। রিফান্ড বা রিটার্ন সংক্রান্ত যেকোনো বিষয়ে কাস্টমার সাথে সাথে দোকানদারকে মেসেজ বা কল করতে পারবেন।',
        },
        {
          title: 'দোকানদারের রিফান্ড ও UTR আপডেট বাধ্যবাধকতা',
          roleTag: 'owner',
          body: 'টাকা ফেরত দেওয়ার পর দোকানদার তার ড্যাশবোর্ডে "Mark Refunded" বাটনে ক্লিক করে রিফান্ড UTR / ট্রানজ্যাকশন নম্বর দেবেন, যাতে কাস্টমার অ্যাপে নিশ্চিত হতে পারেন। ৩ দিন পার হয়ে গেলে সিস্টেম স্বয়ংক্রিয়ভাবে অর্ডারকে Overdue হিসেবে চিহ্নিত করবে।',
        },
        {
          title: '৩ দিন পেরিয়ে গেলে কাস্টমার কেয়ার ও অফিসিয়াল জিমেইলে অভিযোগ',
          roleTag: 'customer',
          body: 'যদি ৩ দিন (৭২ ঘণ্টা) পেরিয়ে যাওয়ার পরেও দোকানদার টাকা ফেরত না দেন বা যোগাযোগ না করেন, তবে কাস্টমার সরাসরি Track Order-এ থাকা নিজের এলাকার Customer Care প্রতিনিধির সাথে যোগাযোগ করবেন, অথবা অফিসিয়াল হেল্পলাইন 8001507648 নম্বরে কল/WhatsApp ও ownerayan7@gmail.com ইমেইলে অর্ডার আইডি ও পেমেন্ট স্ক্রিনশট/UTR পাঠাবেন।',
        },
        {
          title: 'Cash on Delivery (COD) অর্ডার ক্যানসেল',
          roleTag: 'both',
          body: 'COD অর্ডার ডেলিভারির আগে ক্যানসেল হলে কোনো অনলাইন রিফান্ডের প্রয়োজন হয় না। দোকানদার রিটার্ন নেওয়া COD পণ্যের টাকা হাতে হাতে বা UPI-তে ৩ দিনের মধ্যে ফেরত দেবেন।',
        },
      ],
      en: [
        {
          title: 'Mandatory 3-Day (72-Hour) UPI Refund Window',
          roleTag: 'both',
          body: 'If a customer paid via UPI and cancels the order before delivery or submits a valid return after delivery, the Shop Owner must refund the full amount within 3 days (72 hours) from the cancel or return timestamp.',
        },
        {
          title: 'Direct Call & WhatsApp with Shop Owner',
          roleTag: 'customer',
          body: 'Track Order includes one-tap Call and WhatsApp buttons for the Shop Owner so customers can directly share their UPI ID and follow up on refunds without delay.',
        },
        {
          title: 'Shop Owner Refund UTR Tracking',
          roleTag: 'owner',
          body: 'Once the Shop Owner transfers the refund, they must enter the Refund UTR / Reference and click "Mark Refunded" in their Orders panel. Orders unpaid after 72 hours are automatically flagged as Overdue.',
        },
        {
          title: 'Escalation After 3 Days to Area Customer Care & Main Support',
          roleTag: 'customer',
          body: 'If the Shop Owner fails to refund within 3 days, customers should immediately contact their Area Customer Care representative shown inside Track Order, call/WhatsApp Support at 8001507648, or email ownerayan7@gmail.com with the Order ID and UPI UTR.',
        },
        {
          title: 'Cash on Delivery (COD) Cancellations',
          roleTag: 'both',
          body: 'Pre-delivery COD cancellations require no refund. For COD items returned after cash collection, the Shop Owner settles the refund via UPI or cash within 3 days.',
        },
      ],
      hi: [
        {
          title: 'UPI पेमेंट पर 3 दिन (72 घंटे) के भीतर रिफंड',
          roleTag: 'both',
          body: 'यदि ग्राहक ने UPI से भुगतान किया है और ऑर्डर कैंसल या रिटर्न किया है, तो दुकानदार को कैंसल/रिटर्न के समय से 3 दिनों (72 घंटे) के अंदर पूरा पैसा वापस करना अनिवार्य है।',
        },
        {
          title: 'Track Order से दुकानदार को सीधा Call और WhatsApp',
          roleTag: 'customer',
          body: 'Track Order में ही दुकानदार का Call और WhatsApp लिंक मौजूद है, जिससे ग्राहक सीधे बात करके रिफंड की जानकारी ले सकते हैं।',
        },
        {
          title: 'दुकानदार द्वारा Refund UTR अपडेट',
          roleTag: 'owner',
          body: 'पैसा वापस करने के बाद दुकानदार Orders पैनल में Refund UTR दर्ज करके "Mark Refunded" करेंगे। 3 दिन बीतने पर सिस्टम अपने-आप Overdue अलर्ट दिखाएगा।',
        },
        {
          title: '3 दिन के बाद कस्टमर केयर और मुख्य Gmail पर शिकायत',
          roleTag: 'customer',
          body: 'यदि 3 दिन बीत जाने पर भी दुकानदार रिफंड न दे, तो ग्राहक Track Order में दिख रहे इलाके के Customer Care से संपर्क करें, या 8001507648 पर कॉल/WhatsApp और ownerayan7@gmail.com पर ऑर्डर आईडी के साथ ईमेल करें।',
        },
        {
          title: 'Cash on Delivery (COD) नियम',
          roleTag: 'both',
          body: 'डिलीवरी से पहले COD ऑर्डर कैंसल होने पर रिफंड की जरूरत नहीं होती। रिटर्न किए गए COD सामान का पैसा दुकानदार 3 दिनों में वापस करेंगे।',
        },
      ],
    },
  },
  {
    id: 'privacy',
    number: '3',
    label: {
      bn: 'প্রাইভেসি পলিসি (Privacy Policy)',
      en: 'Privacy Policy',
      hi: 'प्राइवेसी पॉलिसी (Privacy Policy)',
    },
    subtitle: {
      bn: 'আপনার ব্যক্তিগত তথ্য, লোকেশন, অর্ডার এবং UPI পেমেন্টের গোপনীয়তা ও সুরক্ষা নীতি',
      en: 'How Mycarts collects, uses, and protects your location, order records, phone number, and UPI references',
      hi: 'Mycarts आपकी लोकेशन, फोन नंबर, ऑर्डर और UPI जानकारी को कैसे सुरक्षित रखता है',
    },
    points: {
      bn: [
        {
          title: 'লোকেশন ও ডেলিভারি তথ্য',
          body: 'কাছাকাছি দোকান ও পণ্য দেখানোর জন্য আপনার এলাকার PIN কোড ও ডেলিভারি ঠিকানা ব্যবহার করা হয়। GPS বা ঠিকানা শুধু অর্ডার ডেলিভারির কাজে ব্যবহৃত হয়।',
        },
        {
          title: 'অ্যাকাউন্ট, ফোন ও WhatsApp তথ্য',
          body: 'কাস্টমারের নাম ও মোবাইল নম্বর শুধুমাত্র অর্ডার আপডেট ও ডেলিভারির জন্য দোকানদারকে দেখানো হয়। দোকানদারের ফোন ও WhatsApp নম্বর কাস্টমারের অর্ডার ও রিফান্ড যোগাযোগের জন্য ব্যবহৃত হয়।',
        },
        {
          title: 'পেমেন্ট ও UPI নিরাপত্তা',
          body: 'Mycarts কখনোই আপনার UPI PIN, ব্যাংক পাসওয়ার্ড বা কার্ড CVV সংগ্রহ বা সংরক্ষণ করে না। পেমেন্ট যাচাইয়ের জন্য শুধুমাত্র আপনার দেওয়া ১২ সংখ্যার UTR / রেফারেন্স সংরক্ষণ করা হয়।',
        },
        {
          title: 'তথ্যের সুরক্ষা ও যোগাযোগ',
          body: 'আপনার অর্ডার ইতিহাস সুরক্ষিত সার্ভারে সংরক্ষিত থাকে এবং তৃতীয় পক্ষের কাছে বিক্রি করা হয় না। ডেটা বা অ্যাকাউন্ট সংক্রান্ত সহায়তার জন্য 8001507648 বা ownerayan7@gmail.com এ যোগাযোগ করুন।',
        },
      ],
      en: [
        {
          title: 'Location & Delivery Coordinates',
          body: 'Your PIN code and delivery address are used strictly to display nearby local shops and deliver orders accurately.',
        },
        {
          title: 'Contact & Shop Communication Data',
          body: 'Customer phone and address details are shared only with the fulfilling shop for delivery and support. Shop Owner phone and WhatsApp numbers are displayed to customers for order and refund assistance.',
        },
        {
          title: 'UPI & Payment Confidentiality',
          body: 'Mycarts never asks for or stores your UPI PIN, bank login, or card credentials. Only transaction UTR references submitted for order verification or refund confirmation are recorded.',
        },
        {
          title: 'Data Retention & Support',
          body: 'Your personal information is never sold to third-party advertisers. For any privacy or account request, contact 8001507648 or ownerayan7@gmail.com.',
        },
      ],
      hi: [
        {
          title: 'लोकेशन और डिलीवरी पता',
          body: 'आपका पिन कोड और पता केवल नजदीकी दुकानें दिखाने और सही पते पर डिलीवरी के लिए उपयोग किया जाता है।',
        },
        {
          title: 'फोन और WhatsApp संपर्क डेटा',
          body: 'ग्राहक का नंबर केवल संबंधित दुकानदार को डिलीवरी व संपर्क के लिए दिखता है, और दुकानदार का नंबर ग्राहकों को ऑर्डर व रिफंड सहायता के लिए दिखता है।',
        },
        {
          title: 'UPI पेमेंट सुरक्षा',
          body: 'Mycarts कभी भी आपका UPI PIN या बैंक पासवर्ड नहीं मांगता। केवल ऑर्डर सत्यापन के लिए UTR नंबर सुरक्षित रखा जाता है।',
        },
        {
          title: 'डेटा सुरक्षा',
          body: 'आपका डेटा तीसरे पक्ष को बेचा नहीं जाता। किसी भी सहायता के लिए 8001507648 या ownerayan7@gmail.com पर संपर्क करें।',
        },
      ],
    },
  },
  {
    id: 'disclaimer',
    number: '4',
    label: {
      bn: 'ডিসক্লেইমার (Disclaimer)',
      en: 'Disclaimer',
      hi: 'डिस्क्लेमर (Disclaimer)',
    },
    subtitle: {
      bn: 'Mycarts প্ল্যাটফর্মের ভূমিকা, দোকানদারের দায়িত্ব এবং লেনদেনের স্বচ্ছ শর্তাবলী',
      en: 'Platform marketplace role, merchant responsibilities, and transaction guidelines',
      hi: 'Mycarts प्लेटफॉर्म की भूमिका, दुकानदार की जिम्मेदारी और लेनदेन के नियम',
    },
    points: {
      bn: [
        {
          title: 'হাইপারলোকাল মার্কেটপ্লেস ভূমিকা',
          body: 'Mycarts হলো একটি স্থানীয় ডিজিটাল মার্কেটপ্লেস যা কাস্টমারদের সাথে তাদের এলাকার নিবন্ধিত দোকানদারদের যুক্ত করে। প্রতিটি পণ্যের মান, ওজন, দাম ও স্টকের সম্পূর্ণ দায়িত্ব সংশ্লিষ্ট দোকানদারের।',
        },
        {
          title: 'দোকানদারের সরাসরি পেমেন্ট ও রিফান্ড দায়িত্ব',
          body: 'অনলাইন UPI পেমেন্ট সরাসরি দোকানদারের স্ক্যানার/UPI আইডিতে যায়। তাই অর্ডার ক্যানসেল বা রিটার্ন হলে ৩ দিনের মধ্যে রিফান্ড দেওয়ার প্রাথমিক দায়িত্ব দোকানদারের।',
        },
        {
          title: 'রিটার্ন সময়সীমা ও শর্তাবলী',
          body: 'প্রতিটি পণ্যের রিটার্ন নীতি ও সময়সীমা দোকানদার নিজে নির্ধারণ করেন। নির্ধারিত সময় পেরিয়ে গেলে বা Non-Returnable পণ্যে সিস্টেম স্বয়ংক্রিয়ভাবে রিটার্ন গ্রহণ করবে না।',
        },
        {
          title: 'বিরোধ নিষ্পত্তি ও অ্যাপের বাইরে লেনদেন',
          body: 'অ্যাপে ট্র্যাক করা অর্ডারে ৩ দিনের মধ্যে রিফান্ড না পেলে Mycarts-এর কাস্টমার কেয়ার (8001507648 / ownerayan7@gmail.com) হস্তক্ষেপ করে সমাধান করবে। অ্যাপের বাইরে ব্যক্তিগত লেনদেনের দায় Mycarts নেবে না।',
        },
      ],
      en: [
        {
          title: 'Hyperlocal Marketplace Intermediary',
          body: 'Mycarts connects local shoppers with independent neighborhood merchants. Product quality, weight, expiry, pricing, and stock accuracy remain the sole responsibility of the respective Shop Owner.',
        },
        {
          title: 'Direct Merchant UPI & 3-Day Refund Duty',
          body: 'UPI payments go directly to the Shop Owner verified scanner/UPI ID. Therefore, issuing timely refunds within 3 days of cancellation or valid return is the primary obligation of the Shop Owner.',
        },
        {
          title: 'Binding Return Windows',
          body: 'Return availability and deadlines are configured per product by the Shop Owner and displayed prior to purchase. Expired or non-returnable items cannot be disputed as standard returns.',
        },
        {
          title: 'Tracked Orders & Dispute Mediation',
          body: 'Mycarts Customer Care (8001507648 / ownerayan7@gmail.com) actively mediates disputes and overdue refunds for orders placed and tracked inside the Mycarts app. Off-platform deals are not covered.',
        },
      ],
      hi: [
        {
          title: 'लोकल मार्केटप्लेस की भूमिका',
          body: 'Mycarts स्थानीय ग्राहकों और नजदीकी दुकानदारों को जोड़ने का प्लेटफॉर्म है। सामान की गुणवत्ता, कीमत और स्टॉक की पूरी जिम्मेदारी संबंधित दुकानदार की होती है।',
        },
        {
          title: 'सीधे UPI भुगतान और 3 दिन रिफंड की जिम्मेदारी',
          body: 'UPI भुगतान सीधे दुकानदार के खाते में जाता है, इसलिए ऑर्डर कैंसल या रिटर्न होने पर 3 दिनों के भीतर रिफंड करने की मुख्य जिम्मेदारी दुकानदार की है।',
        },
        {
          title: 'रिटर्न समय सीमा',
          body: 'हर प्रोडक्ट की रिटर्न समय सीमा दुकानदार द्वारा तय की जाती है। समय निकलने के बाद या Non-Returnable प्रोडक्ट पर रिटर्न मान्य नहीं होगा।',
        },
        {
          title: 'विवाद समाधान',
          body: 'Mycarts ऐप के अंदर ट्रैक किए गए ऑर्डर में 3 दिन में रिफंड न मिलने पर हमारा कस्टमर केयर (8001507648 / ownerayan7@gmail.com) पूरा सहयोग करेगा। ऐप से बाहर किए गए सौदों की जिम्मेदारी Mycarts की नहीं होगी।',
        },
      ],
    },
  },
  {
    id: 'about',
    number: '5',
    label: {
      bn: 'আমাদের সম্পর্কে ও যোগাযোগ (About Us & Contact)',
      en: 'About Us & Contact Us',
      hi: 'हमारे बारे में और संपर्क (About Us & Contact)',
    },
    subtitle: {
      bn: 'Mycarts-এর লক্ষ্য, হেডকোয়ার্টার এবং কাস্টমার কেয়ার ও সাপোর্ট যোগাযোগ নম্বর',
      en: 'Learn about Mycarts hyperlocal commerce and reach our official support team directly',
      hi: 'Mycarts के बारे में जानें और हमारी आधिकारिक कस्टमर केयर टीम से सीधे संपर्क करें',
    },
    points: {
      bn: [
        {
          title: 'Mycarts — আপনার এলাকার বিশ্বস্ত মার্কেটপ্লেস',
          body: 'Mycarts তৈরি করা হয়েছে আপনার পাড়ার বা এলাকার দোকানগুলোকে আধুনিক ডিজিটাল সুবিধার সাথে যুক্ত করতে, যাতে আপনি ঘরে বসে ন্যায্য দামে দ্রুত ডেলিভারি পান এবং দোকানদাররাও সহজে ব্যবসা বাড়াতে পারেন।',
        },
        {
          title: 'কাস্টমার ও দোকানদার উভয়ের জন্য সুরক্ষা',
          body: 'সরাসরি UPI পেমেন্ট, Flipkart-স্টাইল অর্ডার ট্র্যাকিং, স্পষ্ট প্রোডাক্ট রিটার্ন সময়সীমা, ৩ দিনের রিফান্ড গ্যারান্টি এবং স্থানীয় কাস্টমার কেয়ার সাপোর্টের মাধ্যমে Mycarts ক্রেতা ও বিক্রেতার মধ্যে সম্পূর্ণ বিশ্বাস গড়ে তোলে।',
        },
        {
          title: 'সরাসরি যোগাযোগ করুন (Contact Us)',
          body: 'যেকোনো অর্ডার সমস্যা, ৩ দিনের রিফান্ড বিলম্ব, বা দোকান নিবন্ধনের সহায়তার জন্য সরাসরি নিচের অফিসিয়াল নম্বর বা জিমেইলে যোগাযোগ করুন।',
        },
      ],
      en: [
        {
          title: 'Mycarts — Your Hyperlocal Neighborhood Marketplace',
          body: 'Mycarts empowers neighborhood shops and local residents with fast discovery, direct UPI payments, and transparent doorstep delivery.',
        },
        {
          title: 'Built for Both Shoppers & Shop Owners',
          body: 'With Flipkart-style order tracking, clear product-level return windows, 3-day UPI refund accountability, and local area customer care, Mycarts ensures fair, trustworthy commerce for everyone.',
        },
        {
          title: 'Official Contact Us',
          body: 'Need assistance with an order, an overdue 3-day refund, or onboarding your local store? Reach our support desk directly using the Contact details below.',
        },
      ],
      hi: [
        {
          title: 'Mycarts — आपके इलाके का भरोसेमंद लोकल मार्केटप्लेस',
          body: 'Mycarts स्थानीय दुकानों और ग्राहकों को डिजिटल सुविधा से जोड़ता है ताकि आपको सही कीमत और तेज डिलीवरी मिल सके।',
        },
        {
          title: 'ग्राहकों और दुकानदारों दोनों की सुरक्षा',
          body: 'सीधा UPI पेमेंट, Flipkart जैसा ऑर्डर ट्रैकर, स्पष्ट रिटर्न समय सीमा और 3 दिन रिफंड नियम ग्राहक और दुकानदार दोनों का भरोसा मजबूत करते हैं।',
        },
        {
          title: 'हमसे संपर्क करें (Contact Us)',
          body: 'किसी भी ऑर्डर समस्या, 3 दिन के रिफंड में देरी, या दुकान रजिस्ट्रेशन के लिए नीचे दिए गए आधिकारिक नंबर या Gmail पर संपर्क करें।',
        },
      ],
    },
  },
  {
    id: 'issue',
    number: '6',
    label: {
      bn: 'অভিযোগ নীতি (Issue Policy)',
      en: 'Issue Policy',
      hi: 'शिकायत नीति (Issue Policy)',
    },
    subtitle: {
      bn: 'দোকানদার ও অ্যাপ ওনারের কাছে অভিযোগ পাঠানো, পেমেন্ট UTR যাচাই এবং সমাধানের নিয়মাবলী',
      en: 'Rules for reporting issues to Shop Owners or App Owner, UTR proof verification, and resolution',
      hi: 'दुकानदार और ऐप ओनर को शिकायत भेजने, UTR सत्यापन व समाधान के नियम',
    },
    points: {
      bn: [
        {
          title: 'দোকানদারের কাছে শুধুমাত্র পেমেন্ট ও অর্ডার অভিযোগ',
          roleTag: 'both',
          body: 'কাস্টমাররা দোকানদারের কাছে শুধুমাত্র পেমেন্ট সংক্রান্ত ও অর্ডার সংক্রান্ত অভিযোগ পাঠাতে পারবেন। দোকানদার তার নিজস্ব প্যানেল থেকেই রসিদ ও UTR যাচাই করে স্ট্যাটাস আপডেট, Gmail উত্তর এবং সমাধানের পর টিকেট ডিলিট করতে পারবেন।',
        },
        {
          title: 'অ্যাপ ওনারের কাছে সবার সব ধরনের সাপোর্ট',
          roleTag: 'app_owner',
          body: 'কাস্টমার ও দোকানদার উভয়েই স্ট্রিম পাস, দোকান সাবস্ক্রিপশন, পেমেন্ট/UTR, অর্ডার, অ্যাকাউন্ট বা লগইন সমস্যা, অ্যাপের কারিগরি ত্রুটি কিংবা সাধারণ অভিযোগ সরাসরি অ্যাপ ওনারের কাছে পাঠাতে পারবেন।',
        },
        {
          title: 'আসল পেমেন্ট রসিদ ও UTR যাচাই বাধ্যতামূলক',
          roleTag: 'all',
          body: 'পেমেন্ট সংক্রান্ত যেকোনো অভিযোগে Transaction ID / UTR অথবা পেমেন্ট স্ক্রিনশট দেওয়া জরুরি। ব্যাংক/UPI/Razorpay স্টেটমেন্টের সাথে না মিললে কোনো পেমেন্ট অটো-অ্যাপ্রুভ হবে না; ভুল বা ভুয়া UTR সরাসরি Reject করা হবে।',
        },
        {
          title: 'Gmail নোটিফিকেশন ও ৩ দিনের রিফান্ড সুরক্ষা',
          roleTag: 'all',
          body: 'অভিযোগের স্ট্যাটাস পরিবর্তন (Pending → In Review → Resolved/Rejected) ও উত্তর My Issues পাতায় এবং লগইন করা Gmail-এ স্বয়ংক্রিয়ভাবে পৌঁছে যাবে।',
        },
      ],
      en: [
        {
          title: 'Shop Owner Scope: Payment & Order Issues Only',
          roleTag: 'both',
          body: 'Customers can send only Payment Related and Order Related complaints directly to a Shop Owner. Shop Owners verify receipts and UTR inside their shop panel, update status, reply via Gmail, and delete closed tickets.',
        },
        {
          title: 'App Owner Scope: Full Support for Everyone',
          roleTag: 'app_owner',
          body: 'Both Customers and Shop Owners can report Stream Pass, Store Plan billing, payment/order disputes, account/login help, technical bugs, and general queries directly to the App Owner helpdesk.',
        },
        {
          title: 'Mandatory Receipt & Transaction ID / UTR Verification',
          roleTag: 'all',
          body: 'Payment complaints require a valid Transaction ID / UTR or payment screenshot. Neither Shop Owners nor the App Owner auto-approve claims without matching bank/UPI/Razorpay settlement.',
        },
        {
          title: 'Automated Gmail Updates & Resolution Tracking',
          roleTag: 'all',
          body: 'Every status change (Pending, In Review, Resolved, Rejected) and written reply is reflected inside My Issues and emailed automatically to your registered Gmail.',
        },
      ],
      hi: [
        {
          title: 'दुकानदार के लिए केवल पेमेंट और ऑर्डर शिकायतें',
          roleTag: 'both',
          body: 'ग्राहक दुकानदार को केवल पेमेंट और ऑर्डर से जुड़ी शिकायतें ही भेज सकते हैं। दुकानदार अपने पैनल से रसीद व UTR जांचकर उत्तर दे सकते हैं।',
        },
        {
          title: 'ऐप ओनर के लिए सभी प्लेटफॉर्म समस्याएं',
          roleTag: 'app_owner',
          body: 'ग्राहक और दुकानदार दोनों स्ट्रीम पास, अकाउंट/लॉगिन, तकनीकी त्रुटि या अन्य सामान्य शिकायतें सीधे ऐप ओनर को भेज सकते हैं।',
        },
        {
          title: 'असली पेमेंट रसीद व UTR सत्यापन अनिवार्य',
          roleTag: 'all',
          body: 'पेमेंट शिकायत के लिए सही Transaction ID / UTR या रसीद देना आवश्यक है। बैंक/UPI से मिलान हुए बिना कोई पेमेंट स्वीकृत नहीं होगा।',
        },
        {
          title: 'Gmail अलर्ट और ट्रैकिंग',
          roleTag: 'all',
          body: 'हर स्टेटस अपडेट और उत्तर आपके My Issues पेज और Gmail पर अपने आप भेज दिया जाएगा।',
        },
      ],
    },
  },
];

interface PolicyGuideContentProps {
  lang?: Language;
  activeSection?: PolicySectionId;
  onSelectSection?: (section: PolicySectionId) => void;
  audience?: 'customer' | 'shop_owner' | 'both';
  showAllInOne?: boolean;
  hideHqFooter?: boolean;
}

export const PolicyGuideContent: React.FC<PolicyGuideContentProps> = ({
  lang = 'bn',
  activeSection: controlledSection,
  onSelectSection,
  audience = 'both',
  showAllInOne = false,
  hideHqFooter = false,
}) => {
  const safeLang: 'bn' | 'en' | 'hi' = lang === 'bn' ? 'bn' : lang === 'hi' ? 'hi' : 'en';
  const [internalSection, setInternalSection] = useState<PolicySectionId>('return');
  const currentSection = controlledSection ?? internalSection;

  const setSection = (sec: PolicySectionId) => {
    setInternalSection(sec);
    onSelectSection?.(sec);
  };

  const getIcon = (id: PolicySectionId) => {
    switch (id) {
      case 'return':
        return <RotateCcw className="w-4 h-4 shrink-0" />;
      case 'refund':
        return <IndianRupee className="w-4 h-4 shrink-0" />;
      case 'privacy':
        return <ShieldCheck className="w-4 h-4 shrink-0" />;
      case 'disclaimer':
        return <AlertTriangle className="w-4 h-4 shrink-0" />;
      case 'about':
        return <Info className="w-4 h-4 shrink-0" />;
      case 'issue':
        return <HelpCircle className="w-4 h-4 shrink-0" />;
    }
  };

  const roleBadgeLabel = (tag?: 'both' | 'customer' | 'owner' | 'app_owner' | 'all') => {
    if (!tag) return null;
    if (tag === 'owner') {
      return tr(lang, 'দোকানদার', 'Shop Owner', 'दुकानदार');
    }
    if (tag === 'app_owner') {
      return tr(lang, 'অ্যাপ ওনার ও সবার জন্য', 'App Owner & All Users', 'ऐप ओनर व सभी');
    }
    if (tag === 'all') {
      return tr(lang, 'সবার জন্য (কাস্টমার, দোকানদার ও অ্যাপ ওনার)', 'All (Customer, Shop & App Owner)', 'सभी के लिए');
    }
    if (tag === 'customer') {
      return tr(lang, 'কাস্টমার', 'Customer', 'ग्राहक');
    }
    return tr(lang, 'কাস্টমার ও দোকানদার', 'Customer & Shop Owner', 'दोनों के लिए');
  };

  const renderSectionBody = (def: PolicyDefinition) => {
    const points = def.points[safeLang] || def.points.en;
    return (
      <div key={def.id} className="space-y-4">
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4">
          <div className="flex items-center gap-2.5 text-slate-900 dark:text-slate-100">
            <span className="w-7 h-7 rounded-lg bg-teal-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
              {def.number}
            </span>
            <div>
              <h4 className="font-extrabold text-sm sm:text-base">
                {tr(lang, def.label.bn, def.label.en, def.label.hi)}
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                {tr(lang, def.subtitle.bn, def.subtitle.en, def.subtitle.hi)}
              </p>
            </div>
          </div>
          {audience === 'shop_owner' && (def.id === 'return' || def.id === 'refund') && (
            <div className="mt-2.5 inline-flex items-center gap-1.5 text-[11px] font-bold text-teal-800 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 px-2.5 py-1 rounded-lg">
              <Store className="w-3.5 h-3.5" />
              {tr(
                lang,
                'দোকানদার ড্যাশবোর্ড নির্দেশিকা: প্রোডাক্ট ও অর্ডার মেনে চলুন',
                'Shop Owner Guide: Apply in Products & Orders Tabs',
                'दुकानदार डैशबोर्ड गाइड: Products व Orders टैब में लागू करें'
              )}
            </div>
          )}
        </div>

        <ol className="space-y-3">
          {points.map((pt, idx) => (
            <li
              key={idx}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-md bg-slate-900 dark:bg-slate-700 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <h5 className="font-bold text-sm text-slate-900 dark:text-slate-100">{pt.title}</h5>
                </div>
                {pt.roleTag && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">
                    {pt.roleTag === 'owner' ? (
                      <Store className="w-3 h-3 text-teal-700 dark:text-teal-400" />
                    ) : (
                      <UserCheck className="w-3 h-3 text-emerald-700 dark:text-emerald-400" />
                    )}
                    {roleBadgeLabel(pt.roleTag)}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed pl-7">
                {pt.body}
              </p>
            </li>
          ))}
        </ol>

        {(def.id === 'about' || def.id === 'refund') && (
          <div className="rounded-xl border border-teal-200 dark:border-teal-800/70 bg-teal-50/70 dark:bg-teal-950/30 p-4 space-y-3">
            <div className="flex items-center gap-2 text-teal-900 dark:text-teal-200 font-extrabold text-sm">
              <Phone className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              {tr(
                lang,
                'অফিসিয়াল কাস্টমার কেয়ার ও যোগাযোগ (Contact Us)',
                'Official Support & Contact Us',
                'आधिकारिक कस्टमर केयर और संपर्क'
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-lg bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800/70 p-3.5 flex flex-col justify-between gap-2.5 min-w-0">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {tr(lang, 'হেল্পলাইন / ফোন নম্বর', 'Contact No', 'हेल्पलाइन / फ़ोन नंबर')}
                  </p>
                  <p className="text-base font-extrabold font-mono text-slate-900 dark:text-slate-100 tracking-wide mt-0.5 break-all">
                    {MCART_SUPPORT.phone}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={formatTelUrl(MCART_SUPPORT.phone)}
                    className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Phone className="w-3.5 h-3.5 shrink-0" /> {tr(lang, 'কল করুন', 'Call', 'कॉल करें')}
                  </a>
                  <a
                    href={formatWhatsAppUrl(
                      MCART_SUPPORT.phone,
                      'Hello Mycarts Customer Care, I need assistance with my order.'
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" /> WhatsApp
                  </a>
                </div>
              </div>

              <div className="rounded-lg bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800/70 p-3.5 flex flex-col justify-between gap-2.5 min-w-0">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {tr(lang, 'অফিসিয়াল জিমেইল', 'Official Gmail', 'आधिकारिक Gmail')}
                  </p>
                  <p className="text-sm font-extrabold font-mono text-slate-900 dark:text-slate-100 mt-0.5 break-all">
                    {MCART_SUPPORT.email}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`mailto:${MCART_SUPPORT.email}?subject=${encodeURIComponent('Mycarts Order / Refund Support')}`}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Mail className="w-3.5 h-3.5 shrink-0" /> {tr(lang, 'ইমেইল করুন', 'Email', 'ईमेल करें')}
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}

        {def.id === 'about' && !hideHqFooter && (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <MapPin className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              {tr(lang, 'অ্যাপ হেডকোয়ার্টার:', 'App Headquarter:', 'ऐप मुख्यालय:')} {MCART_SUPPORT.hq}
            </span>
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              {tr(lang, 'পরিচালনায়', 'Powered by', 'द्वारा संचालित')}{' '}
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
        )}
      </div>
    );
  };

  if (showAllInOne) {
    return (
      <div className="space-y-8">
        {POLICY_DEFINITIONS.map((def) => renderSectionBody(def))}
      </div>
    );
  }

  const activeDef =
    POLICY_DEFINITIONS.find((d) => d.id === currentSection) || POLICY_DEFINITIONS[0];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5 auto-rows-fr">
        {POLICY_DEFINITIONS.map((def) => {
          const selected = def.id === activeDef.id;
          return (
            <button
              key={def.id}
              type="button"
              onClick={() => setSection(def.id)}
              className={`w-full h-full min-h-[54px] px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-start gap-2 border transition-colors text-left cursor-pointer ${
                selected
                  ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-300 dark:hover:border-teal-600 hover:bg-teal-50/50 dark:hover:bg-teal-950/40'
              }`}
            >
              {getIcon(def.id)}
              <span className="leading-snug break-words">
                {def.number}. {tr(lang, def.label.bn, def.label.en, def.label.hi)}
              </span>
            </button>
          );
        })}
      </div>

      {renderSectionBody(activeDef)}
    </div>
  );
};
