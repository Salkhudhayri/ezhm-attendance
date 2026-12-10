/* =====================================================================
 *  نبض المكان (Nabd Al-Makan) — تطبيق ويب تقدّمي PWA (عربي / RTL)
 *  React + Tailwind CSS + Lucide Icons + Supabase
 *
 *  ▸ يعمل فوراً في "وضع التجربة" (Demo Mode) ببيانات محلية في المتصفح.
 *  ▸ ضع SUPABASE_URL و SUPABASE_ANON_KEY بالأسفل ليتصل تلقائياً بقاعدة
 *    البيانات الحقيقية (بعد تشغيل supabase/schema.sql).
 * ===================================================================== */

export const SUPABASE_URL = '';       // مثال: 'https://xxxx.supabase.co'
export const SUPABASE_ANON_KEY = '';  // مفتاح anon public من Project Settings → API

const DEMO_MODE = !SUPABASE_URL || !SUPABASE_ANON_KEY;
const DEMO_ADMIN_PIN = '1234';
// السماح بمحاكاة الموقع (مفيد للتجربة خارج الرياض). اجعله false في الإنتاج.
const ALLOW_LOCATION_SIMULATION = DEMO_MODE;
const DEFAULT_CENTER = { lat: 24.8248, lng: 46.6421 }; // الرياض — حي الياسمين
const ICON = `${import.meta.env.BASE_URL}icon.svg`;

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import {
  AlertTriangle, Ban, BarChart3, BookOpen, Building2, Check, ChevronLeft, CircleHelp, Clock, Coffee, Coins,
  Crosshair, Flag, Footprints, Gift, HandHeart, Handshake, Home, Hourglass, Inbox, KeyRound, LayoutDashboard,
  Loader2, LocateFixed, Lock, LogOut, Map as MapIcon, MapPin, Megaphone, MessageCircle, Pencil, Phone, Plus, Radar,
  RefreshCw, RotateCcw, Send, Settings, ShieldAlert, ShieldCheck, ShoppingBag, Smartphone, Spade, Sparkles, Store,
  ScanLine, Ticket, Trash2, TreePine, CheckCircle2, XCircle, UserCheck, Users, VolumeX, Wrench, X,
} from 'lucide-react';

/* =====================================================================
 *  ثوابت
 * ===================================================================== */
const ACTIVITIES = [
  { key: 'baloot', label: 'لعب بلوت', icon: Spade, color: 'bg-rose-100 text-rose-700' },
  { key: 'walk', label: 'مشي في الممشى', icon: Footprints, color: 'bg-emerald-100 text-emerald-700' },
  { key: 'study', label: 'مذاكرة / عمل في كافيه', icon: BookOpen, color: 'bg-sky-100 text-sky-700' },
  { key: 'coffee', label: 'قهوة سريعة', icon: Coffee, color: 'bg-amber-100 text-amber-800' },
];
const activityOf = (k) => ACTIVITIES.find((a) => a.key === k) || ACTIVITIES[0];

const CATEGORY = {
  cafe: { label: 'كافيه', icon: Coffee, color: '#b45309' },
  mall: { label: 'مول', icon: ShoppingBag, color: '#7c3aed' },
  walkway: { label: 'ممشى', icon: TreePine, color: '#15803d' },
  district: { label: 'حي سكني', icon: Home, color: '#0f5c4d' },
};

const DISTRICT_TABS = [
  { key: 'borrow', label: 'إعارة وتأجير', icon: Wrench, cats: ['إعارة مجانية', 'تأجير يومي'],
    placeholder: 'ما الغرض الذي تريد إعارته أو تأجيره لجيرانك؟', priceLabel: 'السعر (مثال: 15 ريال/اليوم أو مجاناً)' },
  { key: 'help_request', label: 'فزعة وتوصيات', icon: HandHeart, cats: ['فزعة', 'توصية', 'استفسار'],
    placeholder: 'اطلب فزعة أو توصية من أهل الحي…', priceLabel: 'مكافأة رمزية (اختياري)' },
  { key: 'store_offer', label: 'عروض المتاجر', icon: Store, cats: ['بقالة', 'مغسلة', 'صيدلية', 'مطعم', 'أخرى'],
    placeholder: 'اكتب عرض متجرك لأهل الحي…', priceLabel: 'السعر / الخصم' },
];

const REPORT_REASONS = [
  { key: 'abuse', label: 'إساءة لفظية' },
  { key: 'spam', label: 'إعلان مزعج' },
  { key: 'inappropriate', label: 'محتوى غير لائق' },
];

const QUICK_REPLIES = ['الزحمة خفيفة 👌', 'الزحمة متوسطة', 'زحمة شديدة 🚗', 'المنتج متوفر ✅', 'غير متوفر حالياً ❌', 'فيه طاولات فاضية'];

const TERMS = [
  { icon: ShieldAlert, title: 'منع الإساءة اللفظية', body: 'يُمنع السب والشتم والتنمر أو التحقير بأي شكل. الكلمات المسيئة تُرفض تلقائياً وتُسجّل مخالفة.' },
  { icon: Megaphone, title: 'لا إعلانات عشوائية ولا أرقام جوالات', body: 'يُمنع نشر الروابط وأرقام الجوالات والإعلانات في جدار المكان العام حمايةً من الإزعاج والمضايقات.' },
  { icon: Lock, title: 'احترام خصوصية المكان', body: 'لا تصوير ولا ذكر لأشخاص بعينهم، ولا مشاركة لتفاصيل تكشف هوية الحاضرين أو موظفي المكان.' },
  { icon: Handshake, title: 'الجدية في طلبات الحي', body: 'طلبات الفزعة والإعارة أمانة بين الجيران؛ التزم بالمواعيد وأعِد ما تستعيره بحالته.' },
];

/* =====================================================================
 *  أدوات مساعدة
 * ===================================================================== */
const HOUR = 3600e3;
const MIN = 60e3;

function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371000, toR = (d) => (d * Math.PI) / 180;
  const dLat = toR(lat2 - lat1), dLng = toR(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toR(lat1)) * Math.cos(toR(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

const arDigitsToLatin = (s) => s
  .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));

/** مرآة لدالة detect_violation في SQL (تُستخدم في وضع التجربة) */
function detectViolation(content, postType, bannedWords) {
  const text = (content || '').toLowerCase();
  for (const w of bannedWords) {
    const word = (w.word || '').toLowerCase();
    if (word && text.includes(word)) return 'تم رفض النشر: رسالتك تحتوي على كلمات تخالف قوانين المجتمع.';
  }
  if (['cafe_wall', 'live_question', 'live_answer', 'radar'].includes(postType)) {
    if (/(https?:\/\/|www\.|[a-z0-9-]+\.(com|net|org|sa|io|me|ly)(\s|\/|$))/i.test(text))
      return 'يُمنع وضع الروابط أو أرقام الجوالات في جدار المكان العام.';
    const digits = arDigitsToLatin(text).replace(/[\s\-.()+_/]/g, '');
    if (/(05\d{8}|9665\d{8})/.test(digits)) return 'يُمنع وضع الروابط أو أرقام الجوالات في جدار المكان العام.';
  }
  return null;
}

/** تحويل رقم سعودي إلى صيغة 9665XXXXXXXX */
function normalizePhone(input) {
  let d = arDigitsToLatin(input || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('966')) d = d.slice(3);
  if (d.startsWith('0')) d = d.slice(1);
  return /^5\d{8}$/.test(d) ? '966' + d : null;
}

function fmtRemaining(ms, withSeconds = false) {
  if (ms <= 0) return 'انتهى';
  const h = Math.floor(ms / HOUR), m = Math.floor((ms % HOUR) / MIN), s = Math.floor((ms % MIN) / 1000);
  if (withSeconds) return [h, m, s].map((x) => String(x).padStart(2, '0')).join(':');
  if (h >= 24) return `${Math.floor(h / 24)} يوم ${h % 24} س`;
  return h > 0 ? `${h} س ${m} د` : `${m} د`;
}

function timeAgo(iso) {
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < MIN) return 'الآن';
  if (ms < HOUR) return `منذ ${Math.floor(ms / MIN)} د`;
  if (ms < 24 * HOUR) return `منذ ${Math.floor(ms / HOUR)} س`;
  return `منذ ${Math.floor(ms / (24 * HOUR))} يوم`;
}

const fmtDistance = (m) => (m < 1000 ? `${Math.round(m)} م` : `${(m / 1000).toFixed(1)} كم`);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
const isRestricted = (p) => !!p && (p.is_banned || (p.muted_until && new Date(p.muted_until) > new Date()));

function useNow(interval = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), interval); return () => clearInterval(t); }, [interval]);
  return now;
}

/* =====================================================================
 *  الطبقة الخلفية 1: وضع التجربة (localStorage)
 * ===================================================================== */
const LS_KEY = 'nabd_demo_v1';

function demoSeed() {
  const now = Date.now();
  const iso = (offset) => new Date(now + offset).toISOString();
  return {
    session: null,
    users: [
      { id: 'u1', phone: '966500000001', nickname: 'أبو فهد', verified_district: 'حي الياسمين', trust_points: 12, strikes: 0, is_banned: false, is_admin: false, muted_until: null, accepted_terms_at: iso(-30 * 24 * HOUR), created_at: iso(-30 * 24 * HOUR) },
      { id: 'u2', phone: '966500000002', nickname: 'نورة', verified_district: 'حي الياسمين', trust_points: 8, strikes: 0, is_banned: false, is_admin: false, muted_until: null, accepted_terms_at: iso(-20 * 24 * HOUR), created_at: iso(-20 * 24 * HOUR) },
      { id: 'u3', phone: '966500000003', nickname: 'سلمان', verified_district: 'حي الياسمين', trust_points: 6, strikes: 1, is_banned: false, is_admin: false, muted_until: null, accepted_terms_at: iso(-10 * 24 * HOUR), created_at: iso(-10 * 24 * HOUR) },
      { id: 'u4', phone: '966500000004', nickname: 'ريم', verified_district: 'حي النرجس', trust_points: 9, strikes: 0, is_banned: false, is_admin: false, muted_until: null, accepted_terms_at: iso(-5 * 24 * HOUR), created_at: iso(-5 * 24 * HOUR) },
      { id: 'u5', phone: '966500000005', nickname: 'متجر الحي', verified_district: 'حي الياسمين', trust_points: 5, strikes: 0, is_banned: false, is_admin: false, muted_until: null, accepted_terms_at: iso(-60 * 24 * HOUR), created_at: iso(-60 * 24 * HOUR) },
    ],
    places: [
      { id: 'p1', name: 'كافيه نسمة الصباح', category: 'cafe', lat: 24.8248, lng: 46.6421, radius_meters: 50, active_offer: 'خصم 20% على جميع المشروبات الباردة حتى 6 مساءً', is_verified_partner: true, base_presence: 11 },
      { id: 'p2', name: 'مقهى الركن الهادئ', category: 'cafe', lat: 24.8191, lng: 46.6362, radius_meters: 50, active_offer: 'كوب قهوة اليوم مجاناً مع أي حلى', is_verified_partner: true, base_presence: 6, owner_id: 'u5' },
      { id: 'p3', name: 'مول الواحة', category: 'mall', lat: 24.8075, lng: 46.6299, radius_meters: 150, active_offer: 'هدية لأول 50 زائر من بوابة 3', is_verified_partner: false, base_presence: 84 },
      { id: 'p4', name: 'ممشى الحي الأخضر', category: 'walkway', lat: 24.8312, lng: 46.6504, radius_meters: 300, active_offer: null, is_verified_partner: false, base_presence: 23 },
      { id: 'd1', name: 'حي الياسمين', category: 'district', lat: 24.8236, lng: 46.6407, radius_meters: 2500, active_offer: null, is_verified_partner: false },
      { id: 'd2', name: 'حي النرجس', category: 'district', lat: 24.8526, lng: 46.6627, radius_meters: 2500, active_offer: null, is_verified_partner: false },
      { id: 'd3', name: 'حي الملقا', category: 'district', lat: 24.8099, lng: 46.609, radius_meters: 2500, active_offer: null, is_verified_partner: false },
    ],
    posts: [
      { id: 'x1', user_id: 'u2', place_id: 'p1', post_type: 'cafe_wall', content: 'الموسيقى اليوم هادية والجلسة الخارجية رايقة جداً ☕', author_alias: 'زائرة الطاولة 4', reports_count: 0, is_hidden: false, expires_at: iso(20 * HOUR), created_at: iso(-4 * HOUR) },
      { id: 'x2', user_id: 'u1', place_id: 'p1', post_type: 'cafe_wall', content: 'أحد نسي شاحن آيفون عند الكاشير، سلمته للموظف 👍', author_alias: null, reports_count: 0, is_hidden: false, expires_at: iso(23 * HOUR), created_at: iso(-1 * HOUR) },
      { id: 'x3', user_id: 'u3', place_id: 'p1', post_type: 'cafe_wall', content: 'تعالوا جربوا متجري الجديد ترى أسعاري أرخص من الكل!!', author_alias: 'عرض خاص', reports_count: 3, is_hidden: true, expires_at: iso(22 * HOUR), created_at: iso(-2 * HOUR) },
      { id: 'x4', user_id: 'u4', place_id: 'p3', post_type: 'cafe_wall', content: 'المول اليوم هادي، والمواقف عند البوابة 2 فاضية 🚙', author_alias: null, reports_count: 0, is_hidden: false, expires_at: iso(21 * HOUR), created_at: iso(-3 * HOUR) },
      { id: 'b1', user_id: 'u1', post_type: 'borrow', content: 'دريل كهربائي مع طقم رؤوس كامل', district: 'حي الياسمين', category: 'تأجير يومي', price_or_reward: '15 ريال/اليوم', reports_count: 0, is_hidden: false, expires_at: iso(6 * 24 * HOUR), created_at: iso(-24 * HOUR) },
      { id: 'b2', user_id: 'u2', post_type: 'borrow', content: 'كراسي وطاولة رحلات (6 كراسي) للكشتات', district: 'حي الياسمين', category: 'إعارة مجانية', price_or_reward: 'مجاناً', reports_count: 0, is_hidden: false, expires_at: iso(5 * 24 * HOUR), created_at: iso(-3 * HOUR) },
      { id: 'b3', user_id: 'u3', post_type: 'borrow', content: 'سلّم ألمنيوم 3 متر', district: 'حي الياسمين', category: 'إعارة مجانية', price_or_reward: 'مجاناً', reports_count: 0, is_hidden: false, expires_at: iso(4 * 24 * HOUR), created_at: iso(-9 * HOUR) },
      { id: 'h1', user_id: 'u3', post_type: 'help_request', content: 'أحد يعرف سباك ممتاز وأمين في الحي؟ عندي تسريب بسيط بالمطبخ', district: 'حي الياسمين', category: 'توصية', reports_count: 0, is_hidden: false, expires_at: iso(2 * 24 * HOUR), created_at: iso(-2 * HOUR) },
      { id: 'h2', user_id: 'u2', post_type: 'help_request', content: 'فزعة: سيارتي بطاريتها فاضية عند مسجد الحي، أحد عنده كيابل؟', district: 'حي الياسمين', category: 'فزعة', price_or_reward: 'قهوة على حسابي ☕', reports_count: 0, is_hidden: false, expires_at: iso(24 * HOUR), created_at: iso(-20 * MIN) },
      { id: 's1', user_id: 'u5', post_type: 'store_offer', content: 'بقالة الياسمين: توصيل مجاني للطلبات فوق 50 ريال داخل الحي', district: 'حي الياسمين', category: 'بقالة', price_or_reward: 'توصيل مجاني', reports_count: 0, is_hidden: false, expires_at: iso(7 * 24 * HOUR), created_at: iso(-5 * HOUR) },
      { id: 's2', user_id: 'u5', post_type: 'store_offer', content: 'مغسلة النقاء: غسيل وكوي 10 قطع هذا الأسبوع', district: 'حي الياسمين', category: 'مغسلة', price_or_reward: '25 ريال', reports_count: 0, is_hidden: false, expires_at: iso(6 * 24 * HOUR), created_at: iso(-8 * HOUR) },
      { id: 's3', user_id: 'u5', post_type: 'store_offer', content: 'صيدلية الشفاء: فحص سكر وضغط مجاني يوم الخميس', district: 'حي الياسمين', category: 'صيدلية', price_or_reward: 'مجاناً', reports_count: 0, is_hidden: false, expires_at: iso(3 * 24 * HOUR), created_at: iso(-12 * HOUR) },
      { id: 'q1', user_id: 'u4', place_id: 'p3', post_type: 'live_question', content: 'كيف الزحمة في مول الواحة الحين؟ والمواقف متوفرة؟', reports_count: 0, is_hidden: false, expires_at: iso(2 * HOUR), created_at: iso(-15 * MIN) },
      { id: 'q2', user_id: 'u4', place_id: 'p1', post_type: 'live_question', content: 'فيه طاولات فاضية في كافيه نسمة الصباح؟ أبي أذاكر', reports_count: 0, is_hidden: false, expires_at: iso(2 * HOUR), created_at: iso(-5 * MIN) },
      { id: 'q3', user_id: 'u2', place_id: 'p4', post_type: 'live_question', content: 'الممشى فيه إضاءة كافية الحين؟', reports_count: 0, is_hidden: false, expires_at: iso(150 * MIN), created_at: iso(-40 * MIN) },
      { id: 'a1', user_id: 'u1', place_id: 'p4', parent_id: 'q3', post_type: 'live_answer', content: 'نعم الإضاءة ممتازة والممشى زحمته خفيفة', reports_count: 0, is_hidden: false, expires_at: iso(150 * MIN), created_at: iso(-30 * MIN) },
      { id: 'r1', user_id: 'u1', post_type: 'radar', content: 'baloot', lat: 24.826, lng: 46.644, reports_count: 0, is_hidden: false, expires_at: iso(90 * MIN), created_at: iso(-30 * MIN) },
      { id: 'r2', user_id: 'u2', post_type: 'radar', content: 'walk', lat: 24.83, lng: 46.649, reports_count: 0, is_hidden: false, expires_at: iso(100 * MIN), created_at: iso(-20 * MIN) },
      { id: 'r3', user_id: 'u3', post_type: 'radar', content: 'study', lat: 24.82, lng: 46.637, reports_count: 0, is_hidden: false, expires_at: iso(60 * MIN), created_at: iso(-60 * MIN) },
      { id: 'r4', user_id: 'u4', post_type: 'radar', content: 'coffee', lat: 24.8235, lng: 46.6430, reports_count: 0, is_hidden: false, expires_at: iso(45 * MIN), created_at: iso(-75 * MIN) },
      { id: 'r5', user_id: 'u5', post_type: 'radar', content: 'baloot', lat: 24.8215, lng: 46.6455, reports_count: 0, is_hidden: false, expires_at: iso(110 * MIN), created_at: iso(-10 * MIN) },
    ],
    banned_words: [
      { id: 1, word: 'كلمة_ممنوعة' }, { id: 2, word: 'سبام' }, { id: 3, word: 'احتيال' }, { id: 4, word: 'غبي' }, { id: 5, word: 'حقير' },
    ],
    reports: [
      { post_id: 'x3', reporter_id: 'u1', reason: 'spam' }, { post_id: 'x3', reporter_id: 'u2', reason: 'spam' }, { post_id: 'x3', reporter_id: 'u4', reason: 'abuse' },
    ],
    presence: [],
    redemptions: [],
    messages: [],
    invites: [],
  };
}

function createDemoBackend() {
  let db;
  try { db = JSON.parse(localStorage.getItem(LS_KEY)) || demoSeed(); } catch { db = demoSeed(); }
  const save = () => localStorage.setItem(LS_KEY, JSON.stringify(db));
  const me = () => db.users.find((u) => u.id === db.session);
  const userById = (id) => db.users.find((u) => u.id === id);
  const placeById = (id) => db.places.find((p) => p.id === id);
  const live = (p) => !p.is_hidden && new Date(p.expires_at) > new Date();
  const wait = (ms = 150) => new Promise((r) => setTimeout(r, ms));
  const requireMe = () => { const u = me(); if (!u) throw new Error('يجب تسجيل الدخول أولاً.'); return u; };
  const pending = { phone: null, code: null };
  const listeners = new Set();
  const notify = (msg) => listeners.forEach((fn) => fn(msg));

  const applyStrike = (u) => {
    u.strikes += 1;
    if (u.strikes === 2) u.muted_until = new Date(Date.now() + 24 * HOUR).toISOString();
    if (u.strikes >= 3) u.is_banned = true;
  };
  const presentCount = (placeId) => {
    const p = placeById(placeId);
    return (p?.base_presence || 0) + db.presence.filter((x) => x.place_id === placeId && Date.now() - new Date(x.last_seen) < 45 * MIN).length;
  };

  return {
    mode: 'demo',
    onNotify(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    async getSessionProfile() { await wait(50); return me() || null; },
    async refreshProfile() { return me() || null; },

    async sendOtp(phone) {
      await wait(400);
      pending.phone = phone;
      pending.code = String(Math.floor(1000 + Math.random() * 9000));
      return { demoCode: pending.code };
    },
    async verifyOtp(phone, code) {
      await wait(400);
      if (phone !== pending.phone || code !== pending.code) throw new Error('رمز التحقق غير صحيح.');
      let u = db.users.find((x) => x.phone === phone);
      if (!u) {
        u = { id: uid(), phone, nickname: 'جار #' + phone.slice(-4), verified_district: null, trust_points: 5, strikes: 0,
              is_banned: false, is_admin: false, muted_until: null, accepted_terms_at: null, created_at: new Date().toISOString() };
        db.users.push(u);
      }
      db.session = u.id; save();
      return u;
    },
    async signOut() { db.session = null; save(); },
    async resetDemo() { db = demoSeed(); save(); },

    async acceptTerms() { const u = requireMe(); u.accepted_terms_at = new Date().toISOString(); save(); return u; },
    async updateNickname(n) {
      const u = requireMe(); const name = n.trim();
      if (name.length < 2 || name.length > 30) throw new Error('الاسم المستعار يجب أن يكون بين 2 و 30 حرفاً.');
      if (detectViolation(name, 'cafe_wall', db.banned_words)) throw new Error('الاسم المستعار يخالف قوانين المجتمع.');
      u.nickname = name; save(); return u;
    },
    async setDistrict(placeId, lat, lng) {
      const u = requireMe(); const d = placeById(placeId);
      if (!d || d.category !== 'district') throw new Error('الحي غير موجود.');
      const inside = lat != null ? haversine(lat, lng, d.lat, d.lng) <= d.radius_meters : null;
      u.verified_district = d.name; save();
      return { profile: u, gps_verified: inside };
    },

    async listPlaces() { await wait(50); return db.places.map((p) => ({ ...p, present_count: presentCount(p.id) })); },
    async nearbyPlaces(lat, lng, radius = 5000) {
      await wait(80);
      return db.places
        .map((p) => { const d = haversine(lat, lng, p.lat, p.lng); return { ...p, distance_m: d, is_inside: d <= p.radius_meters, present_count: presentCount(p.id) }; })
        .filter((p) => p.distance_m <= Math.max(radius, p.radius_meters))
        .sort((a, b) => a.distance_m - b.distance_m);
    },
    async checkIn(placeId) {
      const u = requireMe();
      const row = db.presence.find((x) => x.user_id === u.id && x.place_id === placeId);
      if (row) row.last_seen = new Date().toISOString(); else db.presence.push({ user_id: u.id, place_id: placeId, last_seen: new Date().toISOString() });
      save(); return presentCount(placeId);
    },

    async createPost(a) {
      await wait(250);
      const u = requireMe();
      if (!u.accepted_terms_at) return { ok: false, code: 'terms', message: 'يجب الموافقة على قوانين المجتمع أولاً.' };
      if (u.is_banned) return { ok: false, code: 'banned', message: 'تم إيقاف حسابك نهائياً لمخالفة شروط الاستخدام.' };
      if (u.muted_until && new Date(u.muted_until) > new Date()) return { ok: false, code: 'muted', message: 'حسابك مقيد مؤقتاً عن النشر بسبب مخالفة سابقة.', muted_until: u.muted_until };
      const content = (a.content || '').trim();
      if (!content || content.length > 500) return { ok: false, code: 'invalid', message: 'النص يجب أن يكون بين 1 و 500 حرف.' };

      const v = detectViolation(content, a.post_type, db.banned_words)
        || detectViolation(a.price_or_reward || '', a.post_type, db.banned_words)
        || detectViolation(a.alias || '', 'cafe_wall', db.banned_words);
      if (v) { applyStrike(u); save(); return { ok: false, code: 'violation', message: v, strikes: u.strikes, muted_until: u.muted_until, is_banned: u.is_banned }; }

      const post = { id: uid(), user_id: u.id, place_id: a.place_id || null, parent_id: a.parent_id || null, post_type: a.post_type, content,
        price_or_reward: a.price_or_reward?.trim() || null, category: a.category || null, author_alias: a.alias?.trim() || null, district: null,
        lat: a.lat ?? null, lng: a.lng ?? null, reports_count: 0, is_hidden: false, expires_at: null, created_at: new Date().toISOString() };
      let delta = 0;
      switch (a.post_type) {
        case 'cafe_wall': {
          const pl = placeById(a.place_id);
          if (!pl) return { ok: false, code: 'invalid', message: 'المكان غير موجود.' };
          if (a.lat == null || haversine(a.lat, a.lng, pl.lat, pl.lng) > pl.radius_meters + 25) return { ok: false, code: 'location', message: 'يجب أن تكون داخل نطاق المكان للنشر في جداره.' };
          post.expires_at = new Date(Date.now() + 24 * HOUR).toISOString(); break;
        }
        case 'borrow': case 'help_request': case 'store_offer':
          if (!u.verified_district) return { ok: false, code: 'district', message: 'حدّد حيّك أولاً للمشاركة في مجلس الحي.' };
          post.district = u.verified_district;
          post.expires_at = new Date(Date.now() + (a.post_type === 'help_request' ? 3 : 7) * 24 * HOUR).toISOString(); break;
        case 'live_question':
          if (u.trust_points < 1) return { ok: false, code: 'points', message: 'رصيد نقاط الثقة لا يكفي. أجب على أسئلة الآخرين لكسب النقاط.' };
          if (!placeById(a.place_id)) return { ok: false, code: 'invalid', message: 'اختر المكان الذي تسأل عنه.' };
          delta = -1; post.expires_at = new Date(Date.now() + 3 * HOUR).toISOString(); break;
        case 'live_answer': {
          const q = db.posts.find((p) => p.id === a.parent_id && p.post_type === 'live_question' && live(p));
          if (!q) return { ok: false, code: 'invalid', message: 'السؤال غير متاح.' };
          if (q.user_id === u.id) return { ok: false, code: 'invalid', message: 'لا يمكنك الإجابة على سؤالك.' };
          const here = db.presence.some((x) => x.user_id === u.id && x.place_id === q.place_id && Date.now() - new Date(x.last_seen) < 45 * MIN);
          if (!here) return { ok: false, code: 'location', message: 'يمكنك الإجابة فقط على أسئلة المكان المتواجد فيه حالياً.' };
          if (db.posts.some((p) => p.parent_id === q.id && p.user_id === u.id)) return { ok: false, code: 'invalid', message: 'أجبت على هذا السؤال مسبقاً.' };
          post.place_id = q.place_id; post.expires_at = q.expires_at; delta = 2; break;
        }
        case 'radar':
          if (!ACTIVITIES.some((x) => x.key === content)) return { ok: false, code: 'invalid', message: 'نشاط غير معروف.' };
          if (a.lat == null) return { ok: false, code: 'location', message: 'الرادار يحتاج موقعك الحالي.' };
          db.posts.forEach((p) => { if (p.user_id === u.id && p.post_type === 'radar' && live(p)) p.expires_at = new Date().toISOString(); });
          post.expires_at = new Date(Date.now() + 2 * HOUR).toISOString();
          // محاكاة: جار قريب يرسل لك دعوة بعد قليل
          setTimeout(() => {
            const other = db.posts.find((p) => p.post_type === 'radar' && p.content === content && p.user_id !== u.id && live(p));
            if (!other || db.session !== u.id) return;
            db.invites.push({ id: uid(), from_user: other.user_id, to_user: u.id, activity: content, place_text: 'كافيه نسمة الصباح', status: 'pending', created_at: new Date().toISOString() });
            save(); notify(`وصلتك دعوة لقاء من ${userById(other.user_id)?.nickname} 👋`);
          }, 6000);
          break;
        default: return { ok: false, code: 'invalid', message: 'نوع منشور غير معروف.' };
      }
      db.posts.push(post);
      if (delta) u.trust_points += delta;
      save();
      return { ok: true, post, trust_points: u.trust_points };
    },

    async getFeed(type, { placeId, district } = {}) {
      await wait(80);
      const u = me();
      return db.posts
        .filter((p) => p.post_type === type && live(p) && (!placeId || p.place_id === placeId) && (!district || p.district === district))
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        .map((p) => {
          const author = userById(p.user_id);
          return {
            ...p,
            user_id: p.post_type === 'cafe_wall' && p.user_id !== u?.id ? null : p.user_id,
            author_name: p.post_type === 'cafe_wall' ? (p.author_alias || 'زائر في المكان') : author?.nickname,
            place_name: placeById(p.place_id)?.name,
            is_mine: p.user_id === u?.id,
            reported_by_me: db.reports.some((r) => r.post_id === p.id && r.reporter_id === u?.id),
            answers: p.post_type === 'live_question'
              ? db.posts.filter((a) => a.parent_id === p.id && !a.is_hidden).sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
                  .map((a) => ({ id: a.id, content: a.content, author_name: userById(a.user_id)?.nickname, is_mine: a.user_id === u?.id, created_at: a.created_at }))
              : null,
          };
        });
    },

    async reportPost(postId, reason) {
      const u = requireMe(); const p = db.posts.find((x) => x.id === postId);
      if (!p) throw new Error('المنشور غير موجود.');
      if (p.user_id === u.id) throw new Error('لا يمكنك الإبلاغ عن منشورك.');
      if (!db.reports.some((r) => r.post_id === postId && r.reporter_id === u.id)) {
        db.reports.push({ post_id: postId, reporter_id: u.id, reason });
        p.reports_count += 1;
        if (p.reports_count >= 3) p.is_hidden = true;
      }
      save(); return { reports_count: p.reports_count, is_hidden: p.is_hidden };
    },

    async redeemOffer(placeId) {
      const u = requireMe(); const p = placeById(placeId);
      if (!p?.active_offer) throw new Error('لا يوجد عرض فعّال لهذا المكان.');
      let r = db.redemptions.find((x) => x.user_id === u.id && x.place_id === placeId && x.offer === p.active_offer && Date.now() - new Date(x.created_at) < 24 * HOUR);
      if (!r) {
        r = { id: uid(), user_id: u.id, place_id: placeId, offer: p.active_offer, code: 'NBD-' + Math.random().toString(16).slice(2, 8).toUpperCase(), used_at: null, created_at: new Date().toISOString() };
        db.redemptions.push(r); save();
      }
      return { code: r.code, offer: r.offer, created_at: r.created_at, used_at: r.used_at || null };
    },

    async myRadar() {
      const u = requireMe();
      return db.posts.find((p) => p.user_id === u.id && p.post_type === 'radar' && live(p)) || null;
    },
    async stopRadar() {
      const u = requireMe();
      db.posts = db.posts.filter((p) => !(p.user_id === u.id && p.post_type === 'radar')); save();
    },
    async radarNearby(lat, lng, activity) {
      await wait(100); const u = requireMe();
      return db.posts
        .filter((p) => p.post_type === 'radar' && p.content === activity && live(p) && p.user_id !== u.id && !userById(p.user_id)?.is_banned)
        .map((p) => ({ user_id: p.user_id, nickname: userById(p.user_id)?.nickname, activity: p.content,
          distance_m: Math.ceil(haversine(lat, lng, p.lat, p.lng) / 100) * 100, expires_at: p.expires_at }))
        .filter((x) => x.distance_m <= 2000)
        .sort((a, b) => a.distance_m - b.distance_m);
    },
    async sendInvite(toUser, activity, placeText) {
      await wait(200); const u = requireMe();
      if (isRestricted(u)) throw new Error('حسابك مقيد حالياً.');
      const v = detectViolation(placeText, 'cafe_wall', db.banned_words);
      if (v) { applyStrike(u); save(); return { ok: false, message: v, strikes: u.strikes }; }
      const inv = { id: uid(), from_user: u.id, to_user: toUser, activity, place_text: placeText, status: 'pending', created_at: new Date().toISOString() };
      db.invites.push(inv); save();
      setTimeout(() => { inv.status = 'accepted'; save(); notify(`${userById(toUser)?.nickname} قبل دعوتك للقاء في ${placeText} ✅`); }, 3500);
      return { ok: true };
    },
    async myInvites() {
      const u = requireMe();
      return db.invites.filter((i) => i.to_user === u.id && Date.now() - new Date(i.created_at) < 24 * HOUR)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        .map((i) => ({ ...i, from_nickname: userById(i.from_user)?.nickname }));
    },
    async respondInvite(id, accept) {
      const inv = db.invites.find((i) => i.id === id); if (inv) { inv.status = accept ? 'accepted' : 'declined'; save(); }
    },

    async sendMessage(postId, content, receiver) {
      await wait(150); const u = requireMe();
      if (isRestricted(u)) throw new Error('حسابك مقيد حالياً.');
      const p = db.posts.find((x) => x.id === postId); if (!p) throw new Error('المنشور غير موجود.');
      const to = p.user_id === u.id ? receiver : p.user_id;
      if (!to) throw new Error('حدّد المستلم.');
      const v = detectViolation(content, 'borrow', db.banned_words);
      if (v) { applyStrike(u); save(); return { ok: false, message: v, strikes: u.strikes }; }
      db.messages.push({ id: uid(), post_id: postId, sender_id: u.id, receiver_id: to, content, created_at: new Date().toISOString() });
      save();
      // محاكاة رد صاحب الغرض
      if (p.user_id !== u.id && db.messages.filter((m) => m.post_id === postId && m.sender_id === to).length === 0) {
        setTimeout(() => {
          db.messages.push({ id: uid(), post_id: postId, sender_id: to, receiver_id: u.id, content: 'أهلاً جاري 🌷 متوفر، متى يناسبك الاستلام؟', created_at: new Date().toISOString() });
          save(); notify('وصلك رد جديد في نافذة التواصل');
        }, 2500);
      }
      return { ok: true };
    },
    async getMessages(postId) {
      const u = requireMe();
      return db.messages.filter((m) => m.post_id === postId && (m.sender_id === u.id || m.receiver_id === u.id))
        .map((m) => ({ ...m, is_mine: m.sender_id === u.id, sender_nickname: userById(m.sender_id)?.nickname }));
    },

    // ---- الأدمن ----
    async adminCheck(pin) { return pin === DEMO_ADMIN_PIN; },
    async bannedWords() { return [...db.banned_words]; },
    async addBannedWord(w) {
      const word = w.trim(); if (!word) return;
      if (db.banned_words.some((x) => x.word === word)) throw new Error('الكلمة موجودة مسبقاً.');
      db.banned_words.push({ id: Math.max(0, ...db.banned_words.map((x) => x.id)) + 1, word }); save();
    },
    async removeBannedWord(id) { db.banned_words = db.banned_words.filter((x) => x.id !== id); save(); },
    async adminStats() {
      return {
        verified_users: db.users.filter((u) => u.accepted_terms_at).length,
        district_users: db.users.filter((u) => u.verified_district).length,
        active_posts: db.posts.filter((p) => p.post_type === 'cafe_wall' && live(p)).length,
        pending_reports: db.posts.filter((p) => p.is_hidden || p.reports_count > 0).length,
        banned_users: db.users.filter((u) => u.is_banned).length,
        muted_users: db.users.filter((u) => u.muted_until && new Date(u.muted_until) > new Date()).length,
      };
    },
    async adminReviewQueue() {
      return db.posts.filter((p) => p.is_hidden || p.reports_count > 0)
        .sort((a, b) => (b.is_hidden - a.is_hidden) || (b.reports_count - a.reports_count))
        .map((p) => { const u = userById(p.user_id); return {
          post_id: p.id, post_type: p.post_type, content: p.content, place_name: placeById(p.place_id)?.name, reports_count: p.reports_count,
          is_hidden: p.is_hidden, created_at: p.created_at, reasons: db.reports.filter((r) => r.post_id === p.id).map((r) => r.reason),
          author_id: u?.id, author_nickname: u?.nickname, author_phone: u?.phone, author_strikes: u?.strikes, author_banned: u?.is_banned }; });
    },
    async adminModerate(postId, action) {
      const p = db.posts.find((x) => x.id === postId); if (!p) throw new Error('المنشور غير موجود.');
      const u = userById(p.user_id);
      if (action === 'restore') { p.is_hidden = false; p.reports_count = 0; db.reports = db.reports.filter((r) => r.post_id !== postId); }
      else {
        db.posts = db.posts.filter((x) => x.id !== postId && x.parent_id !== postId);
        db.reports = db.reports.filter((r) => r.post_id !== postId);
        if (action === 'delete_strike') applyStrike(u);
        if (action === 'delete_ban') { u.is_banned = true; u.strikes = Math.max(u.strikes, 3); }
      }
      save(); return { ok: true, author: u };
    },
    async addPlace(pl) {
      const p = { id: uid(), is_verified_partner: false, base_presence: 0, owner_id: null, ...pl }; db.places.push(p); save(); return p;
    },
    async adminPlaces() {
      return db.places.map((p) => { const o = userById(p.owner_id); return { ...p, owner_nickname: o?.nickname || null, owner_phone: o?.phone || null }; });
    },
    async adminSetPlaceOwner(placeId, phoneInput) {
      const p = placeById(placeId);
      if (!phoneInput?.trim()) { p.owner_id = null; save(); return { ok: true, owner: null }; }
      const phone = normalizePhone(phoneInput);
      const u = phone && db.users.find((x) => x.phone === phone);
      if (!u) throw new Error('لا يوجد مستخدم مسجّل بهذا الرقم. اطلب من صاحب المكان التسجيل في التطبيق أولاً.');
      p.owner_id = u.id; p.is_verified_partner = true; save();
      return { ok: true, owner: { nickname: u.nickname, phone: u.phone } };
    },

    // ---- صاحب المكان ----
    async myPlaces() {
      const u = me(); if (!u) return [];
      const within = (r, ms) => Date.now() - new Date(r.created_at) < ms;
      return db.places.filter((p) => p.owner_id === u.id).map((p) => {
        const reds = db.redemptions.filter((r) => r.place_id === p.id);
        return { ...p, present_count: presentCount(p.id), codes_today: reds.filter((r) => within(r, 24 * HOUR)).length,
          codes_week: reds.filter((r) => within(r, 7 * 24 * HOUR)).length,
          used_week: reds.filter((r) => r.used_at && Date.now() - new Date(r.used_at) < 7 * 24 * HOUR).length };
      });
    },
    async ownerUpdateOffer(placeId, offer) {
      await wait(200); const u = requireMe(); const p = placeById(placeId);
      if (!p || p.owner_id !== u.id) throw new Error('لا تملك صلاحية إدارة هذا المكان.');
      const text = (offer || '').trim() || null;
      if (text) {
        if (text.length > 140) throw new Error('نص العرض يجب ألا يتجاوز 140 حرفاً.');
        const v = detectViolation(text, 'cafe_wall', db.banned_words);
        if (v) throw new Error('نص العرض مرفوض: ' + v);
      }
      p.active_offer = text; save(); return { ok: true, active_offer: text };
    },
    async ownerVerifyCode(placeId, input) {
      await wait(200); const u = requireMe(); const p = placeById(placeId);
      if (!p || p.owner_id !== u.id) throw new Error('لا تملك صلاحية إدارة هذا المكان.');
      let code = arDigitsToLatin(input || '').replace(/\s/g, '').toUpperCase();
      if (!code.startsWith('NBD-')) code = 'NBD-' + code;
      const r = db.redemptions.filter((x) => x.place_id === placeId && x.code === code).sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
      if (!r) return { status: 'invalid', code };
      if (r.used_at) return { status: 'used', code, offer: r.offer, used_at: r.used_at };
      if (Date.now() - new Date(r.created_at) > 24 * HOUR) return { status: 'expired', code, offer: r.offer };
      r.used_at = new Date().toISOString(); save();
      return { status: 'valid', code, offer: r.offer };
    },
    async updatePlace(id, patch) { const p = placeById(id); Object.assign(p, patch); save(); return p; },
  };
}

/* =====================================================================
 *  الطبقة الخلفية 2: Supabase (الإنتاج)
 * ===================================================================== */
function createSupabaseBackend() {
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  const unwrap = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const rpc = async (fn, args) => unwrap(await sb.rpc(fn, args));
  const profileOrNull = (p) => (p && p.id ? p : null);
  let myId = null;

  return {
    mode: 'supabase',
    onNotify() { return () => {}; },

    async getSessionProfile() {
      const { data } = await sb.auth.getSession();
      if (!data.session) return null;
      myId = data.session.user.id;
      return profileOrNull(await rpc('my_profile'));
    },
    async refreshProfile() { return profileOrNull(await rpc('my_profile')); },
    async sendOtp(phone) { unwrap(await sb.auth.signInWithOtp({ phone: '+' + phone })); return {}; },
    async verifyOtp(phone, code) {
      const data = unwrap(await sb.auth.verifyOtp({ phone: '+' + phone, token: code, type: 'sms' }));
      myId = data.user.id;
      return profileOrNull(await rpc('my_profile'));
    },
    async signOut() { await sb.auth.signOut(); myId = null; },
    async resetDemo() {},

    acceptTerms: () => rpc('accept_terms'),
    updateNickname: (n) => rpc('update_nickname', { p_nickname: n }),
    setDistrict: (placeId, lat, lng) => rpc('set_district', { p_place_id: placeId, p_lat: lat ?? null, p_lng: lng ?? null }),

    async listPlaces() { return unwrap(await sb.from('places').select('*').order('created_at')); },
    nearbyPlaces: (lat, lng, radius = 5000) => rpc('nearby_places', { p_lat: lat, p_lng: lng, p_radius: radius }),
    checkIn: (placeId) => rpc('check_in', { p_place_id: placeId }),

    createPost: (a) => rpc('create_post', {
      p_post_type: a.post_type, p_content: a.content, p_place_id: a.place_id ?? null, p_price_or_reward: a.price_or_reward ?? null,
      p_lat: a.lat ?? null, p_lng: a.lng ?? null, p_parent_id: a.parent_id ?? null, p_category: a.category ?? null, p_alias: a.alias ?? null,
    }),
    getFeed: (type, { placeId, district } = {}) => rpc('get_feed', { p_post_type: type, p_place_id: placeId ?? null, p_district: district ?? null }),
    reportPost: (postId, reason) => rpc('report_post', { p_post_id: postId, p_reason: reason }),
    redeemOffer: (placeId) => rpc('redeem_offer', { p_place_id: placeId }),

    async myRadar() {
      const rows = unwrap(await sb.from('posts').select('*').eq('user_id', myId).eq('post_type', 'radar')
        .gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1));
      return rows[0] || null;
    },
    async stopRadar() { unwrap(await sb.from('posts').delete().eq('user_id', myId).eq('post_type', 'radar')); },
    radarNearby: (lat, lng, activity) => rpc('radar_nearby', { p_lat: lat, p_lng: lng, p_activity: activity }),
    sendInvite: (to, activity, placeText) => rpc('send_invite', { p_to_user: to, p_activity: activity, p_place_text: placeText }),
    myInvites: () => rpc('my_invites'),
    respondInvite: (id, accept) => rpc('respond_invite', { p_invite_id: id, p_accept: accept }),
    sendMessage: (postId, content, receiver) => rpc('send_message', { p_post_id: postId, p_content: content, p_receiver: receiver ?? null }),
    getMessages: (postId) => rpc('get_messages', { p_post_id: postId }),

    async adminCheck() { return !!(await rpc('is_admin')); },
    async bannedWords() { return unwrap(await sb.from('banned_words').select('*').order('id')); },
    async addBannedWord(w) { unwrap(await sb.from('banned_words').insert({ word: w.trim() })); },
    async removeBannedWord(id) { unwrap(await sb.from('banned_words').delete().eq('id', id)); },
    adminStats: () => rpc('admin_stats'),
    adminReviewQueue: () => rpc('admin_review_queue'),
    adminModerate: (postId, action) => rpc('admin_moderate_post', { p_post_id: postId, p_action: action }),
    async addPlace(pl) { return unwrap(await sb.from('places').insert(pl).select().single()); },
    async updatePlace(id, patch) { return unwrap(await sb.from('places').update(patch).eq('id', id).select().single()); },
    adminPlaces: () => rpc('admin_places'),
    adminSetPlaceOwner: (placeId, phone) => rpc('admin_set_place_owner', { p_place_id: placeId, p_phone: phone || null }),
    myPlaces: () => rpc('my_places'),
    ownerUpdateOffer: (placeId, offer) => rpc('owner_update_offer', { p_place_id: placeId, p_offer: offer }),
    ownerVerifyCode: (placeId, code) => rpc('owner_verify_code', { p_place_id: placeId, p_code: code }),
  };
}

/* =====================================================================
 *  سياق التطبيق
 * ===================================================================== */
const AppCtx = createContext(null);
const useApp = () => useContext(AppCtx);

/* =====================================================================
 *  مكونات واجهة عامة
 * ===================================================================== */
function Sheet({ open, onClose, title, children, wide }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div className="absolute inset-0 bg-black/40 anim-fadein" onClick={onClose} />
      <div className={`relative w-full ${wide ? 'max-w-[520px]' : 'max-w-[480px]'} bg-white rounded-t-3xl shadow-2xl max-h-[88dvh] flex flex-col anim-slideup`}>
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-stone-100">
          <h3 className="font-bold text-stone-800 text-lg">{title}</h3>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-stone-100 text-stone-500" aria-label="إغلاق"><X size={20} /></button>
        </div>
        <div className="overflow-y-auto px-5 py-4 pb-8">{children}</div>
      </div>
    </div>
  );
}

function Btn({ children, variant = 'primary', className = '', loading, ...rest }) {
  const v = {
    primary: 'bg-emerald-800 text-white hover:bg-emerald-900 disabled:bg-stone-300',
    amber: 'bg-amber-400 text-stone-900 hover:bg-amber-500 disabled:bg-stone-300',
    ghost: 'bg-stone-100 text-stone-700 hover:bg-stone-200 disabled:opacity-50',
    danger: 'bg-rose-600 text-white hover:bg-rose-700 disabled:bg-stone-300',
    outline: 'border border-stone-300 text-stone-700 hover:bg-stone-50 disabled:opacity-50',
  }[variant];
  return (
    <button {...rest} disabled={rest.disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3 font-semibold text-sm transition active:scale-[.98] disabled:cursor-not-allowed ${v} ${className}`}>
      {loading && <Loader2 size={16} className="animate-spin" />}{children}
    </button>
  );
}

const inputCls = 'w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-[15px] outline-none focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-600/15 transition';

function Empty({ icon: Icon = Inbox, title, hint }) {
  return (
    <div className="text-center py-10 px-6 text-stone-500">
      <div className="mx-auto w-14 h-14 rounded-2xl bg-stone-100 grid place-items-center mb-3"><Icon size={26} className="text-stone-400" /></div>
      <p className="font-semibold text-stone-600">{title}</p>
      {hint && <p className="text-sm mt-1">{hint}</p>}
    </div>
  );
}

function Spinner() {
  return <div className="py-10 grid place-items-center text-emerald-700"><Loader2 className="animate-spin" /></div>;
}

function Countdown({ to, prefix = 'يُحذف بعد', className = '' }) {
  const now = useNow(30000);
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] ${className}`}>
      <Hourglass size={12} />{prefix} {fmtRemaining(new Date(to).getTime() - now)}
    </span>
  );
}

function Avatar({ name, className = '' }) {
  const colors = ['bg-emerald-100 text-emerald-800', 'bg-amber-100 text-amber-800', 'bg-sky-100 text-sky-800', 'bg-rose-100 text-rose-800', 'bg-violet-100 text-violet-800'];
  const n = (name || '؟').trim();
  const c = colors[[...n].reduce((s, ch) => s + ch.charCodeAt(0), 0) % colors.length];
  return <div className={`w-10 h-10 rounded-full grid place-items-center font-bold shrink-0 ${c} ${className}`}>{[...n][0]}</div>;
}

/* =====================================================================
 *  الشاشات: الدخول والقوانين
 * ===================================================================== */
function AuthScreen({ onSignedIn }) {
  const { api, toast } = useApp();
  const [step, setStep] = useState('phone');
  const [phoneInput, setPhoneInput] = useState('');
  const [phone, setPhone] = useState(null);
  const [code, setCode] = useState('');
  const [demoCode, setDemoCode] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const codeLen = DEMO_MODE ? 4 : 6;

  const send = async (e) => {
    e?.preventDefault(); setErr('');
    const p = normalizePhone(phoneInput);
    if (!p) return setErr('أدخل رقم جوال سعودي صحيح يبدأ بـ 05');
    setLoading(true);
    try { const r = await api.sendOtp(p); setPhone(p); setDemoCode(r.demoCode || null); setStep('code'); setCode(''); }
    catch (ex) { setErr(ex.message); } finally { setLoading(false); }
  };
  const verify = async (e) => {
    e?.preventDefault(); setErr('');
    if (code.length < codeLen) return setErr(`أدخل الرمز المكوّن من ${codeLen} أرقام`);
    setLoading(true);
    try { const prof = await api.verifyOtp(phone, code); onSignedIn(prof); toast('تم التحقق بنجاح ✅'); }
    catch (ex) { setErr(ex.message); } finally { setLoading(false); }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-gradient-to-b from-emerald-900 via-emerald-800 to-teal-700 text-white">
      {demoCode && step === 'code' && (
        <div className="fixed top-3 inset-x-3 max-w-[460px] mx-auto z-50 bg-white text-stone-800 rounded-2xl shadow-xl p-3 flex items-center gap-3 anim-fadein">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 grid place-items-center"><Smartphone size={20} /></div>
          <div className="text-sm"><div className="font-bold">رسالة نصية (وضع التجربة)</div>رمز التحقق الخاص بك في نبض المكان: <b className="tracking-widest text-emerald-800">{demoCode}</b></div>
        </div>
      )}
      <div className="flex-1 flex flex-col items-center justify-center px-8 pt-16">
        <div className="w-24 h-24 rounded-[28px] bg-white/10 backdrop-blur grid place-items-center mb-5 ring-1 ring-white/20">
          <img src={ICON} alt="" className="w-16 h-16" />
        </div>
        <h1 className="text-3xl font-bold">نبض المكان</h1>
        <p className="text-emerald-100 mt-2 text-center leading-7">اعرف وش يصير حولك الآن… في الكافيه، في الحي، وفي المدينة.</p>
      </div>
      <div className="bg-white text-stone-800 rounded-t-[32px] px-6 pt-7 pb-10">
        {step === 'phone' ? (
          <form onSubmit={send} className="space-y-4">
            <div>
              <h2 className="text-xl font-bold">تسجيل الدخول</h2>
              <p className="text-sm text-stone-500 mt-1">سنرسل لك رمز تحقق برسالة نصية.</p>
            </div>
            <label className="block">
              <span className="text-sm font-medium text-stone-600">رقم الجوال</span>
              <div className="mt-1.5 flex items-center gap-2 rounded-2xl border border-stone-200 bg-stone-50 px-4 focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-600/15">
                <Phone size={18} className="text-stone-400" />
                <input dir="ltr" inputMode="tel" autoFocus value={phoneInput} onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="05XXXXXXXX" className="flex-1 bg-transparent py-3.5 outline-none text-left tracking-wider text-lg" />
              </div>
            </label>
            {err && <p className="text-sm text-rose-600">{err}</p>}
            <Btn type="submit" loading={loading} className="w-full py-3.5 text-base">إرسال رمز التحقق</Btn>
            {DEMO_MODE && <p className="text-xs text-center text-stone-400">وضع التجربة: أي رقم سعودي يعمل، والرمز يظهر كإشعار بالأعلى.</p>}
          </form>
        ) : (
          <form onSubmit={verify} className="space-y-4">
            <div>
              <h2 className="text-xl font-bold">أدخل رمز التحقق</h2>
              <p className="text-sm text-stone-500 mt-1">أرسلنا الرمز إلى <span dir="ltr" className="font-semibold">+{phone}</span></p>
            </div>
            <input dir="ltr" inputMode="numeric" autoFocus maxLength={codeLen} value={code}
              onChange={(e) => setCode(arDigitsToLatin(e.target.value).replace(/\D/g, '').slice(0, codeLen))}
              placeholder={'•'.repeat(codeLen)} className={`${inputCls} text-center text-3xl tracking-[.6em] font-bold py-4`} />
            {err && <p className="text-sm text-rose-600">{err}</p>}
            <Btn type="submit" loading={loading} className="w-full py-3.5 text-base">تحقق ودخول</Btn>
            <div className="flex justify-between text-sm">
              <button type="button" className="text-stone-500" onClick={() => { setStep('phone'); setErr(''); }}>تغيير الرقم</button>
              <button type="button" className="text-emerald-700 font-semibold" onClick={send}>إعادة الإرسال</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function TermsScreen({ onAccepted }) {
  const { api, toast } = useApp();
  const [checked, setChecked] = useState(false);
  const [loading, setLoading] = useState(false);
  const accept = async () => {
    setLoading(true);
    try { onAccepted(await api.acceptTerms()); toast('أهلاً بك في مجتمع نبض المكان 🌿'); }
    catch (e) { toast(e.message, 'error'); } finally { setLoading(false); }
  };
  return (
    <div className="min-h-dvh bg-[#f7f5f0] flex flex-col">
      <div className="bg-emerald-900 text-white px-6 pt-12 pb-8 rounded-b-[32px]">
        <ShieldCheck size={36} className="text-amber-300 mb-3" />
        <h1 className="text-2xl font-bold">قوانين المجتمع</h1>
        <p className="text-emerald-100 mt-2 text-sm leading-6">قبل البدء، نبض المكان مساحة مشتركة بين الجيران وزوار الأماكن. الالتزام بهذه القوانين إلزامي، والمخالفات تُرصد تلقائياً.</p>
      </div>
      <div className="flex-1 px-5 py-6 space-y-3">
        {TERMS.map((t, i) => (
          <div key={i} className="bg-white rounded-2xl p-4 flex gap-3 shadow-sm ring-1 ring-stone-100">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-800 grid place-items-center shrink-0"><t.icon size={20} /></div>
            <div>
              <h3 className="font-bold text-stone-800">{i + 1}. {t.title}</h3>
              <p className="text-sm text-stone-600 mt-1 leading-6">{t.body}</p>
            </div>
          </div>
        ))}
        <div className="bg-amber-50 ring-1 ring-amber-200 rounded-2xl p-4 text-sm text-amber-900 leading-6">
          <b>نظام المخالفات:</b> المخالفة الأولى تحذير رسمي، الثانية كتم عن النشر 24 ساعة، والثالثة إيقاف نهائي للحساب.
        </div>
        <label className="flex items-center gap-3 p-2 cursor-pointer select-none">
          <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="w-5 h-5 accent-emerald-700" />
          <span className="text-sm text-stone-700">قرأت القوانين وفهمت نظام المخالفات.</span>
        </label>
      </div>
      <div className="sticky bottom-0 p-5 bg-gradient-to-t from-[#f7f5f0] via-[#f7f5f0]">
        <Btn onClick={accept} disabled={!checked} loading={loading} className="w-full py-4 text-base"><Check size={18} />أوافق وأتعهد بالالتزام</Btn>
      </div>
    </div>
  );
}

/* =====================================================================
 *  أوراق مشتركة: الإبلاغ، التحذيرات، الموقع
 * ===================================================================== */
function ReportSheet({ post, onClose }) {
  const { api, toast, bump } = useApp();
  const [loading, setLoading] = useState(null);
  const send = async (reason) => {
    setLoading(reason);
    try {
      const r = await api.reportPost(post.id, reason);
      toast(r.is_hidden ? 'تم إخفاء المنشور تلقائياً بعد وصوله 3 بلاغات، وأُحيل للمراجعة.' : 'شكراً، تم استلام بلاغك وسيُراجع.');
      bump(); onClose();
    } catch (e) { toast(e.message, 'error'); } finally { setLoading(null); }
  };
  return (
    <Sheet open={!!post} onClose={onClose} title="الإبلاغ عن منشور">
      <p className="text-sm text-stone-500 mb-3 line-clamp-2">«{post?.content}»</p>
      <div className="space-y-2">
        {REPORT_REASONS.map((r) => (
          <button key={r.key} onClick={() => send(r.key)} disabled={!!loading}
            className="w-full flex items-center justify-between rounded-2xl border border-stone-200 px-4 py-3.5 hover:bg-rose-50 hover:border-rose-200 transition">
            <span className="flex items-center gap-2 font-medium"><Flag size={16} className="text-rose-500" />{r.label}</span>
            {loading === r.key ? <Loader2 size={16} className="animate-spin" /> : <ChevronLeft size={16} className="text-stone-400" />}
          </button>
        ))}
      </div>
      <p className="text-xs text-stone-400 mt-4">إذا وصل المنشور إلى 3 بلاغات يختفي تلقائياً حتى تراجعه الإدارة.</p>
    </Sheet>
  );
}

function StrikeModal({ info, onClose }) {
  const now = useNow(1000);
  if (!info) return null;
  const level = info.is_banned ? 3 : info.strikes >= 2 ? 2 : 1;
  const conf = {
    1: { icon: AlertTriangle, color: 'bg-amber-100 text-amber-700', title: 'تحذير رسمي', body: 'تم تسجيل مخالفة أولى على حسابك. تكرار المخالفة سيؤدي إلى كتم حسابك عن النشر لمدة 24 ساعة.' },
    2: { icon: VolumeX, color: 'bg-orange-100 text-orange-700', title: 'تم كتم حسابك 24 ساعة', body: 'هذه المخالفة الثانية. لا يمكنك النشر حتى انتهاء مدة الكتم. المخالفة القادمة تعني الإيقاف النهائي.' },
    3: { icon: Ban, color: 'bg-rose-100 text-rose-700', title: 'تم إيقاف حسابك نهائياً', body: 'وصلت إلى 3 مخالفات لقوانين المجتمع، وتم إيقاف حسابك عن النشر بشكل نهائي.' },
  }[level];
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center p-6">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative bg-white rounded-3xl p-6 max-w-sm w-full text-center anim-fadein">
        <div className={`mx-auto w-16 h-16 rounded-2xl grid place-items-center ${conf.color}`}><conf.icon size={30} /></div>
        <h3 className="text-xl font-bold mt-4">{conf.title}</h3>
        <p className="text-sm text-rose-700 bg-rose-50 rounded-xl p-2.5 mt-3">{info.message}</p>
        <p className="text-sm text-stone-600 mt-3 leading-6">{conf.body}</p>
        {level === 2 && info.muted_until && (
          <div className="mt-3 font-mono text-2xl font-bold text-orange-700" dir="ltr">{fmtRemaining(new Date(info.muted_until) - now, true)}</div>
        )}
        <div className="flex justify-center gap-1.5 mt-4">
          {[1, 2, 3].map((i) => <span key={i} className={`w-8 h-2 rounded-full ${i <= Math.min(info.strikes || level, 3) ? 'bg-rose-500' : 'bg-stone-200'}`} />)}
        </div>
        <Btn onClick={onClose} className="w-full mt-5">فهمت</Btn>
      </div>
    </div>
  );
}

function RestrictionBanner() {
  const { profile } = useApp();
  const now = useNow(1000);
  if (!profile) return null;
  if (profile.is_banned) return (
    <div className="mx-4 mt-3 rounded-2xl bg-rose-600 text-white p-3 flex items-center gap-3">
      <Ban size={22} /><div className="text-sm"><b>حسابك موقوف نهائياً</b><div className="opacity-90">لا يمكنك النشر أو التفاعل لمخالفة قوانين المجتمع.</div></div>
    </div>
  );
  const left = profile.muted_until ? new Date(profile.muted_until) - now : 0;
  if (left > 0) return (
    <div className="mx-4 mt-3 rounded-2xl bg-orange-500 text-white p-3 flex items-center gap-3">
      <VolumeX size={22} />
      <div className="text-sm flex-1"><b>حسابك مكتوم عن النشر</b><div className="opacity-90">بسبب مخالفة ثانية لقوانين المجتمع.</div></div>
      <div className="font-mono font-bold text-lg" dir="ltr">{fmtRemaining(left, true)}</div>
    </div>
  );
  return null;
}

function LocationSheet({ open, onClose }) {
  const { location, setLocation, places, toast } = useApp();
  const [loading, setLoading] = useState(false);
  const useGps = () => {
    if (!navigator.geolocation) return toast('المتصفح لا يدعم تحديد الموقع', 'error');
    setLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude, source: 'gps' }); setLoading(false); toast('تم تحديث موقعك 📍'); onClose(); },
      () => { setLoading(false); toast('تعذر الحصول على الموقع. تأكد من منح الإذن.', 'error'); },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };
  return (
    <Sheet open={open} onClose={onClose} title="موقعي الحالي">
      <div className="rounded-2xl bg-stone-50 p-3 text-sm text-stone-600 flex items-center gap-2 mb-3">
        <MapPin size={16} className="text-emerald-700" />
        <span dir="ltr">{location.lat.toFixed(5)}, {location.lng.toFixed(5)}</span>
        <span className="ms-auto text-xs bg-white rounded-full px-2 py-0.5 ring-1 ring-stone-200">{location.source === 'gps' ? 'GPS' : location.source === 'sim' ? 'محاكاة' : 'افتراضي'}</span>
      </div>
      <Btn onClick={useGps} loading={loading} className="w-full"><LocateFixed size={18} />تحديد موقعي عبر GPS</Btn>
      {ALLOW_LOCATION_SIMULATION && (
        <>
          <h4 className="font-bold text-stone-700 mt-5 mb-2 flex items-center gap-2"><Sparkles size={16} className="text-amber-500" />محاكاة التواجد (وضع التجربة)</h4>
          <div className="space-y-2">
            {places.filter((p) => p.category !== 'district').map((p) => {
              const C = CATEGORY[p.category];
              return (
                <button key={p.id} onClick={() => { setLocation({ lat: p.lat, lng: p.lng, source: 'sim' }); toast(`أنت الآن في ${p.name}`); onClose(); }}
                  className="w-full flex items-center gap-3 rounded-2xl border border-stone-200 p-3 hover:bg-emerald-50 text-start">
                  <span className="w-9 h-9 rounded-xl grid place-items-center text-white" style={{ background: C.color }}><C.icon size={18} /></span>
                  <span className="flex-1"><b className="block text-sm">{p.name}</b><span className="text-xs text-stone-500">{C.label}</span></span>
                  <ChevronLeft size={16} className="text-stone-400" />
                </button>
              );
            })}
            <button onClick={() => { setLocation({ lat: 24.8290, lng: 46.6330, source: 'sim' }); toast('أنت الآن في الحي (خارج الأماكن)'); onClose(); }}
              className="w-full flex items-center gap-3 rounded-2xl border border-dashed border-stone-300 p-3 hover:bg-stone-50 text-start text-sm text-stone-600">
              <Home size={18} />في البيت داخل حي الياسمين (خارج أي مكان)
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}

/* =====================================================================
 *  بطاقة منشور
 * ===================================================================== */
function PostCard({ post, children, showCountdown = true, anonymous }) {
  const { profile } = useApp();
  const [reporting, setReporting] = useState(false);
  const restricted = isRestricted(profile);
  return (
    <article className="bg-white rounded-2xl p-4 shadow-sm ring-1 ring-stone-100 anim-fadein">
      <header className="flex items-center gap-3">
        {anonymous ? (
          <div className="w-10 h-10 rounded-full bg-stone-100 text-stone-500 grid place-items-center shrink-0"><Users size={18} /></div>
        ) : <Avatar name={post.author_name} />}
        <div className="flex-1 min-w-0">
          <div className="font-semibold text-stone-800 text-sm flex items-center gap-1.5">
            {post.author_name}{post.is_mine && <span className="text-[10px] bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded-full">أنت</span>}
          </div>
          <div className="text-[11px] text-stone-400">{timeAgo(post.created_at)}{post.category ? ` · ${post.category}` : ''}</div>
        </div>
        {showCountdown && <Countdown to={post.expires_at} className="text-stone-500 bg-stone-50 rounded-full px-2 py-1" />}
      </header>
      <p className="mt-3 text-[15px] leading-7 text-stone-800 whitespace-pre-wrap break-words">{post.content}</p>
      {post.price_or_reward && (
        <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold bg-amber-50 text-amber-800 rounded-full px-2.5 py-1"><Coins size={13} />{post.price_or_reward}</div>
      )}
      {children}
      {!post.is_mine && (
        <div className="mt-3 pt-2 border-t border-stone-100 flex justify-end">
          {post.reported_by_me ? (
            <span className="text-xs text-stone-400 flex items-center gap-1"><Check size={13} />تم الإبلاغ</span>
          ) : (
            <button disabled={restricted} onClick={() => setReporting(true)} className="text-xs text-stone-400 hover:text-rose-600 flex items-center gap-1 disabled:opacity-40">
              <Flag size={13} />إبلاغ
            </button>
          )}
        </div>
      )}
      {reporting && <ReportSheet post={post} onClose={() => setReporting(false)} />}
    </article>
  );
}

/* =====================================================================
 *  التبويب 1: جدار المكان الحي
 * ===================================================================== */
function WallTab() {
  const { api, currentPlace, presentCount, nearby, version, bump, toast, location, profile, handlePostResult, openLocation } = useApp();
  const [posts, setPosts] = useState(null);
  const [content, setContent] = useState('');
  const [alias, setAlias] = useState('');
  const [sending, setSending] = useState(false);
  const [coupon, setCoupon] = useState(null);
  const [redeeming, setRedeeming] = useState(false);
  const restricted = isRestricted(profile);

  useEffect(() => {
    if (!currentPlace) { setPosts([]); return; }
    let alive = true;
    api.getFeed('cafe_wall', { placeId: currentPlace.id }).then((r) => alive && setPosts(r)).catch((e) => toast(e.message, 'error'));
    return () => { alive = false; };
  }, [currentPlace?.id, version]);
  useEffect(() => { setCoupon(null); }, [currentPlace?.id, currentPlace?.active_offer]);

  const submit = async (e) => {
    e.preventDefault(); if (!content.trim()) return;
    setSending(true);
    try {
      const r = await api.createPost({ post_type: 'cafe_wall', content, alias, place_id: currentPlace.id, lat: location.lat, lng: location.lng });
      if (await handlePostResult(r)) { setContent(''); toast('تم نشر بصمتك، وستختفي بعد 24 ساعة ✨'); bump(); }
    } catch (ex) { toast(ex.message, 'error'); } finally { setSending(false); }
  };
  const redeem = async () => {
    setRedeeming(true);
    try { setCoupon(await api.redeemOffer(currentPlace.id)); } catch (e) { toast(e.message, 'error'); } finally { setRedeeming(false); }
  };

  if (!nearby) return <Spinner />;
  if (!currentPlace) {
    const close = nearby.filter((p) => p.category !== 'district').slice(0, 5);
    return (
      <div className="p-4 space-y-4">
        <div className="bg-white rounded-3xl p-6 text-center ring-1 ring-stone-100">
          <div className="mx-auto w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-700 grid place-items-center"><Crosshair size={30} /></div>
          <h2 className="font-bold text-lg mt-3">لست داخل نطاق أي مكان حالياً</h2>
          <p className="text-sm text-stone-500 mt-1 leading-6">جدار المكان يفتح تلقائياً عندما تكون ضمن 50 متراً من كافيه أو داخل مول أو ممشى مسجّل.</p>
          <Btn variant="outline" className="mt-4" onClick={openLocation}><LocateFixed size={16} />تحديث موقعي</Btn>
        </div>
        {close.length > 0 && (
          <div>
            <h3 className="font-bold text-stone-700 mb-2 px-1">أماكن قريبة منك</h3>
            <div className="space-y-2">
              {close.map((p) => { const C = CATEGORY[p.category]; return (
                <div key={p.id} className="bg-white rounded-2xl p-3 flex items-center gap-3 ring-1 ring-stone-100">
                  <span className="w-10 h-10 rounded-xl grid place-items-center text-white" style={{ background: C.color }}><C.icon size={18} /></span>
                  <div className="flex-1"><b className="text-sm">{p.name}</b><div className="text-xs text-stone-500">{C.label} · {fmtDistance(p.distance_m)} · {p.present_count} متواجد</div></div>
                  {p.active_offer && <Gift size={18} className="text-amber-500" />}
                </div>
              ); })}
            </div>
          </div>
        )}
      </div>
    );
  }

  const C = CATEGORY[currentPlace.category];
  return (
    <div className="p-4 space-y-4">
      {/* بطاقة المكان */}
      <div className="rounded-3xl p-5 text-white relative overflow-hidden" style={{ background: `linear-gradient(135deg, ${C.color}, #0f3d35)` }}>
        <div className="absolute -left-8 -top-8 w-40 h-40 rounded-full bg-white/10" />
        <div className="relative flex items-start gap-3">
          <div className="w-12 h-12 rounded-2xl bg-white/15 grid place-items-center"><C.icon size={24} /></div>
          <div className="flex-1">
            <div className="text-xs opacity-80 flex items-center gap-1">{C.label} · نطاق {currentPlace.radius_meters} م {currentPlace.is_verified_partner && <><span>·</span><ShieldCheck size={12} />شريك موثّق</>}</div>
            <h2 className="text-xl font-bold mt-0.5">{currentPlace.name}</h2>
          </div>
        </div>
        <div className="relative mt-4 flex items-center gap-2 text-sm">
          <span className="relative flex w-2.5 h-2.5"><span className="absolute inset-0 rounded-full bg-lime-300 animate-ping" /><span className="relative rounded-full w-2.5 h-2.5 bg-lime-300" /></span>
          <b>{presentCount ?? currentPlace.present_count}</b> متواجدين الآن في المكان
        </div>
      </div>

      {/* العرض اللحظي */}
      {currentPlace.active_offer && (
        <div className="rounded-3xl bg-amber-50 ring-1 ring-amber-200 p-4">
          <div className="flex items-center gap-2 text-amber-800 text-xs font-bold"><Gift size={16} />العرض اللحظي للمكان</div>
          <p className="font-bold text-stone-800 mt-1.5 leading-7">{currentPlace.active_offer}</p>
          {coupon ? (
            <div className="mt-3 rounded-2xl border-2 border-dashed border-amber-400 bg-white p-4 text-center">
              <div className="text-xs text-stone-500">كود الخصم الخاص بك — اعرضه على الكاشير</div>
              <div className={`text-3xl font-bold tracking-widest mt-1 ${coupon.used_at ? 'text-stone-400 line-through' : 'text-amber-700'}`} dir="ltr">{coupon.code}</div>
              {coupon.used_at ? <div className="text-xs font-semibold text-emerald-700 mt-1">تم استخدام الكود عند الكاشير ✅</div> : <Countdown to={new Date(new Date(coupon.created_at).getTime() + 24 * HOUR).toISOString()} prefix="صالح لمدة" className="text-stone-500 mt-1" />}
            </div>
          ) : (
            <Btn variant="amber" onClick={redeem} loading={redeeming} className="w-full mt-3"><Ticket size={18} />فعّل العرض واحصل على الكود</Btn>
          )}
        </div>
      )}

      {/* نموذج البصمة */}
      <form onSubmit={submit} className="bg-white rounded-3xl p-4 ring-1 ring-stone-100 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-stone-700"><Pencil size={16} className="text-emerald-700" />اترك بصمتك في المكان</div>
        <textarea value={content} onChange={(e) => setContent(e.target.value)} maxLength={500} rows={3} disabled={restricted}
          placeholder={restricted ? 'النشر غير متاح لحسابك حالياً' : 'شاركهم ملاحظة، توصية، أو انطباع… تختفي بعد 24 ساعة'} className={`${inputCls} resize-none`} />
        <div className="flex gap-2">
          <input value={alias} onChange={(e) => setAlias(e.target.value)} maxLength={30} disabled={restricted}
            placeholder="اسم مستعار (اختياري) — افتراضياً: زائر في المكان" className={`${inputCls} text-sm py-2.5`} />
          <Btn type="submit" loading={sending} disabled={restricted || !content.trim()} className="shrink-0 px-5"><Send size={16} />نشر</Btn>
        </div>
        <p className="text-[11px] text-stone-400 flex items-center gap-1"><ShieldAlert size={12} />يُمنع وضع الروابط وأرقام الجوالات في الجدار العام. المخالفات تُرصد تلقائياً.</p>
      </form>

      {/* البصمات */}
      <div className="flex items-center justify-between px-1">
        <h3 className="font-bold text-stone-700">بصمات الزوار ({posts?.length ?? 0})</h3>
        <button onClick={bump} className="text-stone-400 hover:text-emerald-700"><RefreshCw size={16} /></button>
      </div>
      {!posts ? <Spinner /> : posts.length === 0 ? <Empty title="لا توجد بصمات بعد" hint="كن أول من يترك بصمة في هذا المكان!" /> : (
        <div className="space-y-3">{posts.map((p) => <PostCard key={p.id} post={p} anonymous />)}</div>
      )}
    </div>
  );
}

/* =====================================================================
 *  التبويب 2: مجلس وسوق الحي
 * ===================================================================== */
function DistrictGate() {
  const { api, places, location, setProfile, toast } = useApp();
  const [loading, setLoading] = useState(null);
  const districts = places.filter((p) => p.category === 'district');
  const choose = async (d, lat, lng) => {
    setLoading(d.id);
    try {
      const r = await api.setDistrict(d.id, lat, lng);
      setProfile(r.profile);
      toast(r.gps_verified ? `تم توثيقك كأحد سكان ${d.name} عبر GPS ✅` : `تم اعتمادك في ${d.name}`);
    } catch (e) { toast(e.message, 'error'); } finally { setLoading(null); }
  };
  const viaGps = () => {
    const detect = (lat, lng) => {
      const inside = districts.map((d) => ({ d, dist: haversine(lat, lng, d.lat, d.lng) })).filter((x) => x.dist <= x.d.radius_meters).sort((a, b) => a.dist - b.dist)[0];
      if (inside) choose(inside.d, lat, lng); else { setLoading(null); toast('موقعك خارج الأحياء المسجلة، اختر حيّك من القائمة.', 'error'); }
    };
    setLoading('gps');
    if (location.source !== 'default' && ALLOW_LOCATION_SIMULATION) return detect(location.lat, location.lng);
    if (!navigator.geolocation) return detect(location.lat, location.lng);
    navigator.geolocation.getCurrentPosition((p) => detect(p.coords.latitude, p.coords.longitude),
      () => { setLoading(null); toast('تعذر تحديد الموقع، اختر حيّك يدوياً.', 'error'); }, { timeout: 10000 });
  };
  return (
    <div className="p-4 space-y-4">
      <div className="bg-white rounded-3xl p-6 text-center ring-1 ring-stone-100">
        <div className="mx-auto w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-700 grid place-items-center"><Home size={30} /></div>
        <h2 className="font-bold text-lg mt-3">ادخل مجلس الحي</h2>
        <p className="text-sm text-stone-500 mt-1 leading-6">لحماية المجلس، نعتمد كل مستخدم كأحد سكان حيّه. حدّد موقعك أو اختر حيّك.</p>
        <Btn onClick={viaGps} loading={loading === 'gps'} className="w-full mt-4"><LocateFixed size={18} />توثيق عبر الموقع الجغرافي (GPS)</Btn>
      </div>
      <h3 className="font-bold text-stone-700 px-1">أو اختر حيّك</h3>
      <div className="grid grid-cols-1 gap-2">
        {districts.map((d) => (
          <button key={d.id} onClick={() => choose(d)} disabled={!!loading}
            className="bg-white rounded-2xl p-4 flex items-center gap-3 ring-1 ring-stone-100 hover:ring-emerald-300 text-start">
            <span className="w-10 h-10 rounded-xl bg-emerald-800 text-white grid place-items-center"><Building2 size={18} /></span>
            <span className="flex-1 font-semibold">{d.name}</span>
            {loading === d.id ? <Loader2 size={16} className="animate-spin" /> : <ChevronLeft size={16} className="text-stone-400" />}
          </button>
        ))}
      </div>
    </div>
  );
}

function ChatSheet({ post, onClose }) {
  const { api, toast, handlePostResult, profile, version } = useApp();
  const [msgs, setMsgs] = useState(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef(null);
  const load = useCallback(() => post && api.getMessages(post.id).then(setMsgs).catch(() => setMsgs([])), [post?.id]);
  useEffect(() => { load(); if (!post) return; const t = setInterval(load, 3000); return () => clearInterval(t); }, [load, version]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs?.length]);
  const lastOther = msgs?.slice().reverse().find((m) => !m.is_mine);
  const send = async (e) => {
    e.preventDefault(); if (!text.trim()) return;
    setSending(true);
    try {
      const r = await api.sendMessage(post.id, text.trim(), post.is_mine ? lastOther?.sender_id : null);
      if (r.ok === false) await handlePostResult({ ...r, code: 'violation' }); else { setText(''); load(); }
    } catch (ex) { toast(ex.message, 'error'); } finally { setSending(false); }
  };
  return (
    <Sheet open={!!post} onClose={onClose} title={post?.is_mine ? 'طلبات الاستعارة الواردة' : 'طلب استعارة'}>
      <div className="rounded-2xl bg-stone-50 p-3 mb-3">
        <div className="text-sm font-bold">{post?.content}</div>
        <div className="text-xs text-stone-500 mt-1">{post?.author_name} · {post?.price_or_reward}</div>
      </div>
      <div className="flex items-center gap-2 text-[11px] text-emerald-800 bg-emerald-50 rounded-xl p-2 mb-3">
        <ShieldCheck size={14} />نافذة تواصل آمنة: لا تظهر أرقام الجوالات، والرسائل تخضع لقوانين المجتمع. يُفضّل التسليم في مكان عام.
      </div>
      <div className="space-y-2 min-h-[120px] max-h-[40dvh] overflow-y-auto">
        {!msgs ? <Spinner /> : msgs.length === 0 ? <p className="text-center text-sm text-stone-400 py-6">{post?.is_mine ? 'لا توجد طلبات بعد.' : 'ابدأ المحادثة بطلب لطيف 🌷'}</p> :
          msgs.map((m) => (
            <div key={m.id} className={`flex ${m.is_mine ? 'justify-start' : 'justify-end'}`}>
              <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${m.is_mine ? 'bg-emerald-700 text-white rounded-br-md' : 'bg-stone-100 text-stone-800 rounded-bl-md'}`}>
                {!m.is_mine && <div className="text-[10px] font-bold opacity-70">{m.sender_nickname}</div>}{m.content}
              </div>
            </div>
          ))}
        <div ref={endRef} />
      </div>
      {(!post?.is_mine || lastOther) && (
        <form onSubmit={send} className="flex gap-2 mt-3">
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} disabled={isRestricted(profile)}
            placeholder={post?.is_mine ? 'ردّ على جارك…' : 'مثال: أحتاجه يوم الخميس، يناسبك؟'} className={inputCls} />
          <Btn type="submit" loading={sending} disabled={!text.trim() || isRestricted(profile)} className="px-4"><Send size={16} /></Btn>
        </form>
      )}
      {!post?.is_mine && msgs?.length === 0 && (
        <div className="flex flex-wrap gap-2 mt-2">
          {['السلام عليكم، ممكن أستعيره؟', 'متى يناسبك الاستلام؟', 'أحتاجه ليوم واحد فقط'].map((q) => (
            <button key={q} onClick={() => setText(q)} className="text-xs bg-stone-100 rounded-full px-3 py-1.5 hover:bg-emerald-50">{q}</button>
          ))}
        </div>
      )}
    </Sheet>
  );
}

function DistrictComposer({ open, onClose, sub }) {
  const { api, toast, bump, handlePostResult } = useApp();
  const conf = DISTRICT_TABS.find((t) => t.key === sub);
  const [category, setCategory] = useState(conf.cats[0]);
  const [content, setContent] = useState('');
  const [price, setPrice] = useState('');
  const [loading, setLoading] = useState(false);
  useEffect(() => { setCategory(conf.cats[0]); }, [sub]);
  const submit = async (e) => {
    e.preventDefault(); setLoading(true);
    try {
      const r = await api.createPost({ post_type: sub, content, category, price_or_reward: price });
      if (await handlePostResult(r)) { toast('تم النشر في مجلس الحي ✅'); setContent(''); setPrice(''); bump(); onClose(); }
    } catch (ex) { toast(ex.message, 'error'); } finally { setLoading(false); }
  };
  return (
    <Sheet open={open} onClose={onClose} title={`إضافة — ${conf.label}`}>
      <form onSubmit={submit} className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {conf.cats.map((c) => (
            <button type="button" key={c} onClick={() => setCategory(c)}
              className={`px-3 py-1.5 rounded-full text-sm ${category === c ? 'bg-emerald-800 text-white' : 'bg-stone-100 text-stone-600'}`}>{c}</button>
          ))}
        </div>
        <textarea value={content} onChange={(e) => setContent(e.target.value)} rows={4} maxLength={500} placeholder={conf.placeholder} className={`${inputCls} resize-none`} />
        <input value={price} onChange={(e) => setPrice(e.target.value)} maxLength={60} placeholder={conf.priceLabel} className={inputCls} />
        <Btn type="submit" loading={loading} disabled={!content.trim()} className="w-full">نشر لأهل الحي</Btn>
      </form>
    </Sheet>
  );
}

function DistrictTab() {
  const { api, profile, version, toast } = useApp();
  const [sub, setSub] = useState('borrow');
  const [posts, setPosts] = useState(null);
  const [composer, setComposer] = useState(false);
  const [chat, setChat] = useState(null);
  const restricted = isRestricted(profile);

  useEffect(() => {
    if (!profile?.verified_district) return;
    let alive = true; setPosts(null);
    api.getFeed(sub, { district: profile.verified_district }).then((r) => alive && setPosts(r)).catch((e) => toast(e.message, 'error'));
    return () => { alive = false; };
  }, [sub, version, profile?.verified_district]);

  if (!profile?.verified_district) return <DistrictGate />;
  return (
    <div className="p-4 space-y-4">
      <div className="rounded-3xl bg-emerald-900 text-white p-5 relative overflow-hidden">
        <div className="absolute -left-6 -bottom-10 w-36 h-36 rounded-full bg-white/10" />
        <div className="text-xs text-emerald-200 flex items-center gap-1"><UserCheck size={14} />ساكن موثّق</div>
        <h2 className="text-xl font-bold mt-1">مجلس وسوق {profile.verified_district}</h2>
        <p className="text-sm text-emerald-100 mt-1">تعاون، استعِر، واكتشف عروض متاجر حيّك.</p>
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
        {DISTRICT_TABS.map((t) => (
          <button key={t.key} onClick={() => setSub(t.key)}
            className={`shrink-0 flex items-center gap-1.5 px-4 py-2.5 rounded-full text-sm font-semibold transition ${sub === t.key ? 'bg-emerald-800 text-white shadow' : 'bg-white text-stone-600 ring-1 ring-stone-200'}`}>
            <t.icon size={16} />{t.label}
          </button>
        ))}
      </div>

      {!posts ? <Spinner /> : posts.length === 0 ? <Empty title="لا توجد منشورات بعد" hint="ابدأ أنت وشارك أهل حيّك." /> : (
        <div className="space-y-3">
          {posts.map((p) => (
            <PostCard key={p.id} post={p}>
              {sub === 'borrow' && (
                <Btn variant={p.is_mine ? 'ghost' : 'primary'} onClick={() => setChat(p)} disabled={restricted && !p.is_mine} className="w-full mt-3 py-2.5">
                  <MessageCircle size={16} />{p.is_mine ? 'عرض طلبات الاستعارة' : 'طلب استعارة'}
                </Btn>
              )}
              {sub === 'help_request' && !p.is_mine && (
                <Btn variant="ghost" onClick={() => setChat(p)} disabled={restricted} className="w-full mt-3 py-2.5"><HandHeart size={16} />أبشر، أقدر أساعد</Btn>
              )}
              {sub === 'help_request' && p.is_mine && (
                <Btn variant="ghost" onClick={() => setChat(p)} className="w-full mt-3 py-2.5"><MessageCircle size={16} />الردود على طلبك</Btn>
              )}
            </PostCard>
          ))}
        </div>
      )}

      <button onClick={() => setComposer(true)} disabled={restricted}
        className="fixed bottom-24 left-[max(1rem,calc(50%-224px))] z-30 w-14 h-14 rounded-full bg-amber-400 text-stone-900 shadow-lg grid place-items-center hover:bg-amber-500 disabled:bg-stone-300"
        aria-label="إضافة منشور"><Plus size={26} /></button>
      <DistrictComposer open={composer} onClose={() => setComposer(false)} sub={sub} />
      {chat && <ChatSheet post={chat} onClose={() => setChat(null)} />}
    </div>
  );
}

/* =====================================================================
 *  التبويب 3: الخريطة الحية
 * ===================================================================== */
function LiveMap({ places, me, selected, onSelect }) {
  const pts = [...places.map((p) => [p.lat, p.lng]), [me.lat, me.lng]];
  const lats = pts.map((p) => p[0]), lngs = pts.map((p) => p[1]);
  const pad = 0.004;
  const minLat = Math.min(...lats) - pad, maxLat = Math.max(...lats) + pad, minLng = Math.min(...lngs) - pad, maxLng = Math.max(...lngs) + pad;
  const W = 400, H = 300;
  // RTL لا يؤثر على SVG: الشرق يمين
  const proj = (lat, lng) => [((lng - minLng) / (maxLng - minLng)) * W, H - ((lat - minLat) / (maxLat - minLat)) * H];
  const mPerPx = (haversine(minLat, minLng, minLat, maxLng) || 1) / W;
  const [mx, my] = proj(me.lat, me.lng);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto rounded-3xl bg-[#eef1e6] ring-1 ring-stone-200" dir="ltr">
      <defs>
        <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#dfe3d4" strokeWidth="1" /></pattern>
      </defs>
      <rect width={W} height={H} fill="url(#grid)" />
      <path d="M-10 210 C 90 180, 160 240, 260 190 S 380 120, 420 140" stroke="#fff" strokeWidth="14" fill="none" />
      <path d="M120 -10 C 140 80, 110 160, 150 310" stroke="#fff" strokeWidth="10" fill="none" />
      <path d="M-10 70 L 420 95" stroke="#fff" strokeWidth="8" fill="none" />
      <path d="M300 -10 L 280 310" stroke="#fff" strokeWidth="6" fill="none" />
      <ellipse cx="330" cy="45" rx="45" ry="22" fill="#cfe5c0" />
      <ellipse cx="60" cy="260" rx="38" ry="18" fill="#cfe5c0" />
      {places.filter((p) => p.category === 'district').map((p) => {
        const [x, y] = proj(p.lat, p.lng); const r = Math.min(p.radius_meters / mPerPx, 160);
        return <g key={p.id}><circle cx={x} cy={y} r={r} fill="#0f5c4d" opacity=".06" stroke="#0f5c4d" strokeOpacity=".25" strokeDasharray="4 4" />
          <text x={x} y={y - r + 14} textAnchor="middle" fontSize="11" fill="#0f5c4d" opacity=".7" fontWeight="700">{p.name}</text></g>;
      })}
      {places.filter((p) => p.category !== 'district').map((p) => {
        const [x, y] = proj(p.lat, p.lng); const C = CATEGORY[p.category]; const sel = selected?.id === p.id;
        return (
          <g key={p.id} transform={`translate(${x},${y})`} onClick={() => onSelect(p)} className="cursor-pointer">
            {p.present_count > 0 && <circle r="10" fill={C.color} className="anim-ping-soft" />}
            <path d="M0 0 C -12 -14, -12 -30, 0 -30 C 12 -30, 12 -14, 0 0 Z" fill={C.color} stroke="#fff" strokeWidth={sel ? 3 : 2} transform={sel ? 'scale(1.25)' : ''} />
            <circle cy="-19" r="5" fill="#fff" transform={sel ? 'scale(1.25)' : ''} />
            <g transform="translate(0,-44)">
              <rect x="-14" y="-9" width="28" height="16" rx="8" fill="#1c1917" opacity=".85" />
              <text textAnchor="middle" y="3" fontSize="10" fill="#fff" fontWeight="700">{p.present_count}</text>
            </g>
          </g>
        );
      })}
      <g transform={`translate(${mx},${my})`}>
        <circle r="16" fill="#2563eb" opacity=".15" />
        <circle r="7" fill="#2563eb" stroke="#fff" strokeWidth="3" />
      </g>
    </svg>
  );
}

function QuestionCard({ q, canAnswer }) {
  const { api, toast, bump, handlePostResult, setProfile, profile } = useApp();
  const [custom, setCustom] = useState('');
  const [sending, setSending] = useState(null);
  const answered = q.answers?.some((a) => a.is_mine);
  const answer = async (text) => {
    setSending(text);
    try {
      const r = await api.createPost({ post_type: 'live_answer', content: text, parent_id: q.id });
      if (await handlePostResult(r)) {
        setProfile((p) => ({ ...p, trust_points: r.trust_points }));
        toast('شكراً لمساعدتك! +2 نقاط ثقة 🎉'); setCustom(''); bump();
      }
    } catch (e) { toast(e.message, 'error'); } finally { setSending(null); }
  };
  return (
    <PostCard post={q} showCountdown>
      <div className="mt-2 text-xs text-stone-500 flex items-center gap-1"><MapPin size={12} />عن: <b className="text-stone-700">{q.place_name}</b></div>
      {q.answers?.length > 0 && (
        <div className="mt-3 space-y-2">
          {q.answers.map((a) => (
            <div key={a.id} className="bg-emerald-50 rounded-xl p-2.5 text-sm">
              <span className="font-bold text-emerald-900 text-xs">{a.author_name}{a.is_mine ? ' (أنت)' : ''}: </span>{a.content}
            </div>
          ))}
        </div>
      )}
      {canAnswer && !q.is_mine && !answered && (
        <div className="mt-3 space-y-2">
          <div className="text-xs font-bold text-amber-700 flex items-center gap-1"><Sparkles size={13} />أنت هنا الآن! أجب واكسب +2 نقاط</div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_REPLIES.map((r) => (
              <button key={r} disabled={!!sending || isRestricted(profile)} onClick={() => answer(r)}
                className="text-xs bg-white ring-1 ring-emerald-200 text-emerald-800 rounded-full px-3 py-1.5 hover:bg-emerald-50 disabled:opacity-50">
                {sending === r ? <Loader2 size={12} className="animate-spin inline" /> : r}
              </button>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); custom.trim() && answer(custom.trim()); }} className="flex gap-2">
            <input value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={300} placeholder="ردّ مخصص…" className={`${inputCls} py-2 text-sm`} disabled={isRestricted(profile)} />
            <Btn type="submit" disabled={!custom.trim() || isRestricted(profile)} className="py-2 px-3"><Send size={14} /></Btn>
          </form>
        </div>
      )}
    </PostCard>
  );
}

function MapTab() {
  const { api, places, location, profile, setProfile, currentPlace, version, bump, toast, handlePostResult } = useApp();
  const [mapPlaces, setMapPlaces] = useState(null);
  const [selected, setSelected] = useState(null);
  const [questions, setQuestions] = useState(null);
  const [asking, setAsking] = useState(false);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.nearbyPlaces(location.lat, location.lng, 30000).then(setMapPlaces).catch(() => setMapPlaces(places));
    api.getFeed('live_question').then(setQuestions).catch((e) => toast(e.message, 'error'));
  }, [version, location]);

  const ask = async (e) => {
    e.preventDefault(); setLoading(true);
    try {
      const r = await api.createPost({ post_type: 'live_question', content: question, place_id: selected.id });
      if (await handlePostResult(r)) {
        setProfile((p) => ({ ...p, trust_points: r.trust_points }));
        toast('تم إرسال سؤالك للموجودين هناك (−1 نقطة)'); setQuestion(''); setAsking(false); bump();
      }
    } catch (ex) { toast(ex.message, 'error'); } finally { setLoading(false); }
  };

  const here = questions?.filter((q) => currentPlace && q.place_id === currentPlace.id && !q.is_mine) || [];
  const others = questions?.filter((q) => !here.includes(q)) || [];

  return (
    <div className="p-4 space-y-4">
      <div className="rounded-3xl bg-gradient-to-l from-amber-400 to-amber-300 p-4 flex items-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-white/60 grid place-items-center"><Coins size={28} className="text-amber-700" /></div>
        <div className="flex-1">
          <div className="text-xs font-bold text-amber-900/70">رصيد نقاط الثقة</div>
          <div className="text-3xl font-bold text-stone-900">{profile.trust_points}</div>
        </div>
        <div className="text-[11px] text-amber-950 leading-5 text-start">
          <div>❓ سؤال عن مكان بعيد: <b>−1</b></div>
          <div>💬 إجابة من مكانك: <b>+2</b></div>
        </div>
      </div>

      {!mapPlaces ? <Spinner /> : (
        <div className="relative">
          <LiveMap places={mapPlaces} me={location} selected={selected} onSelect={setSelected} />
          <div className="absolute top-3 right-3 bg-white/90 backdrop-blur rounded-full px-3 py-1 text-[11px] font-semibold text-stone-600 flex items-center gap-1"><Radar size={12} className="text-emerald-700" />اضغط على أي نقطة</div>
        </div>
      )}

      {selected && (
        <div className="bg-white rounded-3xl p-4 ring-1 ring-stone-100 anim-fadein">
          <div className="flex items-center gap-3">
            {(() => { const C = CATEGORY[selected.category]; return <span className="w-11 h-11 rounded-2xl grid place-items-center text-white" style={{ background: C.color }}><C.icon size={20} /></span>; })()}
            <div className="flex-1">
              <b>{selected.name}</b>
              <div className="text-xs text-stone-500">{CATEGORY[selected.category].label} · {fmtDistance(selected.distance_m ?? haversine(location.lat, location.lng, selected.lat, selected.lng))} · {selected.present_count} متواجد الآن</div>
            </div>
            <button onClick={() => setSelected(null)} className="text-stone-400"><X size={18} /></button>
          </div>
          {currentPlace?.id === selected.id ? (
            <p className="mt-3 text-sm bg-emerald-50 text-emerald-800 rounded-xl p-2.5">أنت متواجد هنا الآن — أجب على أسئلة الآخرين بالأسفل واكسب النقاط.</p>
          ) : (
            <Btn onClick={() => setAsking(true)} disabled={isRestricted(profile) || profile.trust_points < 1} className="w-full mt-3">
              <CircleHelp size={18} />اسأل الموجودين هناك الآن (−1 نقطة)
            </Btn>
          )}
          {profile.trust_points < 1 && currentPlace?.id !== selected.id && <p className="text-xs text-rose-600 mt-2">رصيدك لا يكفي — أجب على أسئلة مكانك الحالي لكسب النقاط.</p>}
        </div>
      )}

      {currentPlace && (
        <section>
          <h3 className="font-bold text-stone-700 mb-2 px-1 flex items-center gap-2"><Inbox size={18} className="text-amber-600" />أسئلة واردة عن مكانك ({currentPlace.name})</h3>
          {!questions ? <Spinner /> : here.length === 0 ? <Empty title="لا أسئلة عن مكانك الآن" /> : (
            <div className="space-y-3">{here.map((q) => <QuestionCard key={q.id} q={q} canAnswer />)}</div>
          )}
        </section>
      )}

      <section>
        <h3 className="font-bold text-stone-700 mb-2 px-1">الأسئلة الحية في المدينة</h3>
        {!questions ? <Spinner /> : others.length === 0 ? <Empty title="لا توجد أسئلة حالياً" /> : (
          <div className="space-y-3">{others.map((q) => <QuestionCard key={q.id} q={q} canAnswer={currentPlace?.id === q.place_id} />)}</div>
        )}
      </section>

      <Sheet open={asking} onClose={() => setAsking(false)} title={`اسأل الموجودين في ${selected?.name || ''}`}>
        <form onSubmit={ask} className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {['كيف الزحمة الحين؟', 'فيه طاولات فاضية؟', 'المواقف متوفرة؟', 'المنتج متوفر؟'].map((s) => (
              <button type="button" key={s} onClick={() => setQuestion(s)} className="text-xs bg-stone-100 rounded-full px-3 py-1.5 hover:bg-emerald-50">{s}</button>
            ))}
          </div>
          <textarea value={question} onChange={(e) => setQuestion(e.target.value)} rows={3} maxLength={300} placeholder="اكتب سؤالك…" className={`${inputCls} resize-none`} />
          <p className="text-xs text-stone-500">سيُخصم 1 من نقاط الثقة. السؤال يبقى 3 ساعات.</p>
          <Btn type="submit" loading={loading} disabled={!question.trim()} className="w-full"><Send size={16} />إرسال السؤال</Btn>
        </form>
      </Sheet>
    </div>
  );
}

/* =====================================================================
 *  التبويب 4: رادار الرفقة اللحظية
 * ===================================================================== */
function RadarTab() {
  const { api, location, profile, nearby, version, bump, toast, handlePostResult } = useApp();
  const [mine, setMine] = useState(undefined);
  const [choice, setChoice] = useState('coffee');
  const [people, setPeople] = useState(null);
  const [invites, setInvites] = useState([]);
  const [loading, setLoading] = useState(false);
  const [inviteTo, setInviteTo] = useState(null);
  const [placeText, setPlaceText] = useState('');
  const [sentTo, setSentTo] = useState({});
  const restricted = isRestricted(profile);

  useEffect(() => {
    api.myRadar().then(setMine).catch(() => setMine(null));
    api.myInvites().then(setInvites).catch(() => {});
  }, [version]);
  useEffect(() => {
    if (!mine) { setPeople(null); return; }
    api.radarNearby(location.lat, location.lng, mine.content).then(setPeople).catch((e) => toast(e.message, 'error'));
  }, [mine?.id, location, version]);

  const activate = async () => {
    setLoading(true);
    try {
      const r = await api.createPost({ post_type: 'radar', content: choice, lat: location.lat, lng: location.lng });
      if (await handlePostResult(r)) { toast('الرادار فعّال لمدة ساعتين 📡'); bump(); }
    } catch (e) { toast(e.message, 'error'); } finally { setLoading(false); }
  };
  const stop = async () => { await api.stopRadar(); setMine(null); toast('تم إيقاف الرادار'); };
  const sendInvite = async (e) => {
    e.preventDefault();
    try {
      const r = await api.sendInvite(inviteTo.user_id, mine.content, placeText.trim());
      if (r.ok === false) { await handlePostResult({ ...r, code: 'violation' }); return; }
      setSentTo((s) => ({ ...s, [inviteTo.user_id]: true }));
      toast(`تم إرسال الدعوة إلى ${inviteTo.nickname} ✉️`); setInviteTo(null); setPlaceText('');
    } catch (ex) { toast(ex.message, 'error'); }
  };
  const respond = async (id, accept) => { await api.respondInvite(id, accept); toast(accept ? 'تم قبول الدعوة، استمتع بوقتك 🌿' : 'تم الاعتذار عن الدعوة'); bump(); };

  const publicPlaces = (nearby || []).filter((p) => p.category !== 'district' && p.distance_m <= 3000);
  const pending = invites.filter((i) => i.status === 'pending');

  if (mine === undefined) return <Spinner />;
  return (
    <div className="p-4 space-y-4">
      {pending.length > 0 && (
        <section className="space-y-2">
          {pending.map((i) => { const A = activityOf(i.activity); return (
            <div key={i.id} className="rounded-2xl bg-sky-50 ring-1 ring-sky-200 p-4 anim-fadein">
              <div className="flex items-center gap-2 text-sm"><Avatar name={i.from_nickname} className="w-9 h-9" />
                <div className="flex-1"><b>{i.from_nickname}</b> يدعوك لـ <b>{A.label}</b><div className="text-xs text-stone-500">في: {i.place_text} · {timeAgo(i.created_at)}</div></div>
              </div>
              <div className="flex gap-2 mt-3">
                <Btn onClick={() => respond(i.id, true)} className="flex-1 py-2"><Check size={16} />قبول</Btn>
                <Btn variant="ghost" onClick={() => respond(i.id, false)} className="flex-1 py-2">اعتذار</Btn>
              </div>
            </div>
          ); })}
        </section>
      )}

      {!mine ? (
        <>
          <div className="rounded-3xl bg-gradient-to-br from-sky-900 to-emerald-900 text-white p-5 relative overflow-hidden">
            <svg className="absolute -left-10 -top-10 w-48 h-48 opacity-20" viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="none" stroke="#fff" /><circle cx="50" cy="50" r="30" fill="none" stroke="#fff" /><circle cx="50" cy="50" r="15" fill="none" stroke="#fff" /></svg>
            <Radar size={28} className="text-amber-300" />
            <h2 className="text-xl font-bold mt-2">رادار الرفقة اللحظية</h2>
            <p className="text-sm text-sky-100 mt-1 leading-6">اختر نيتك الآن، وشوف مين قريب منك (ضمن 2 كم) ويبي نفس الشيء. النية تنتهي تلقائياً بعد ساعتين.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {ACTIVITIES.map((a) => (
              <button key={a.key} onClick={() => setChoice(a.key)}
                className={`rounded-3xl p-4 text-start ring-2 transition ${choice === a.key ? 'ring-emerald-600 bg-white shadow-md' : 'ring-transparent bg-white/70'}`}>
                <span className={`w-11 h-11 rounded-2xl grid place-items-center ${a.color}`}><a.icon size={22} /></span>
                <div className="font-bold text-sm mt-3">{a.label}</div>
                <div className="text-[11px] text-stone-500 mt-0.5">لمدة ساعتين</div>
              </button>
            ))}
          </div>
          <Btn onClick={activate} loading={loading} disabled={restricted} className="w-full py-4 text-base"><Radar size={18} />فعّل الرادار الآن</Btn>
          <p className="text-[11px] text-center text-stone-400">لا نعرض موقعك الدقيق؛ المسافة تقريبية لأقرب 100 متر، واللقاءات في أماكن عامة فقط.</p>
        </>
      ) : (
        <>
          {(() => { const A = activityOf(mine.content); return (
            <div className="rounded-3xl bg-white ring-1 ring-stone-100 p-5">
              <div className="flex items-center gap-3">
                <div className="relative w-14 h-14 grid place-items-center">
                  <span className="absolute inset-0 rounded-full bg-emerald-400/30 animate-ping" />
                  <span className={`relative w-14 h-14 rounded-full grid place-items-center ${A.color}`}><A.icon size={26} /></span>
                </div>
                <div className="flex-1">
                  <div className="text-xs text-emerald-700 font-bold">الرادار فعّال</div>
                  <div className="font-bold text-lg">{A.label}</div>
                  <Countdown to={mine.expires_at} prefix="ينتهي بعد" className="text-stone-500" />
                </div>
                <Btn variant="ghost" onClick={stop} className="py-2 px-3 text-xs">إيقاف</Btn>
              </div>
            </div>
          ); })()}
          <div className="flex items-center justify-between px-1">
            <h3 className="font-bold text-stone-700">قريبون منك بنفس النية</h3>
            <button onClick={bump} className="text-stone-400 hover:text-emerald-700"><RefreshCw size={16} /></button>
          </div>
          {!people ? <Spinner /> : people.length === 0 ? <Empty icon={Radar} title="لا أحد حالياً ضمن 2 كم" hint="ابقَ على الرادار، سنعرض من يفعّل نفس النية." /> : (
            <div className="space-y-2">
              {people.map((p) => (
                <div key={p.user_id} className="bg-white rounded-2xl p-3.5 ring-1 ring-stone-100 anim-fadein">
                  <div className="flex items-center gap-3">
                    <Avatar name={p.nickname} />
                    <div className="flex-1"><b className="text-sm">{p.nickname}</b>
                      <div className="text-xs text-stone-500">على بعد ~{fmtDistance(p.distance_m)} · <Countdown to={p.expires_at} prefix="متاح" /></div>
                    </div>
                  </div>
                  <Btn variant={sentTo[p.user_id] ? 'ghost' : 'primary'} disabled={sentTo[p.user_id] || restricted} onClick={() => { setInviteTo(p); setPlaceText(publicPlaces[0]?.name || ''); }} className="w-full mt-3 py-2.5">
                    {sentTo[p.user_id] ? <><Check size={16} />تم إرسال الدعوة</> : <><Send size={16} />إرسال دعوة لقاء في مكان عام</>}
                  </Btn>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <Sheet open={!!inviteTo} onClose={() => setInviteTo(null)} title={`دعوة ${inviteTo?.nickname || ''}`}>
        <form onSubmit={sendInvite} className="space-y-3">
          <div className="text-xs text-emerald-800 bg-emerald-50 rounded-xl p-2.5 flex items-center gap-2"><ShieldCheck size={14} />لسلامتك: اللقاءات في الأماكن العامة فقط.</div>
          <div className="text-sm font-bold text-stone-700">اختر مكاناً عاماً قريباً</div>
          <div className="flex flex-wrap gap-2">
            {publicPlaces.map((p) => (
              <button type="button" key={p.id} onClick={() => setPlaceText(p.name)}
                className={`text-xs rounded-full px-3 py-1.5 ${placeText === p.name ? 'bg-emerald-800 text-white' : 'bg-stone-100'}`}>{p.name}</button>
            ))}
          </div>
          <input value={placeText} onChange={(e) => setPlaceText(e.target.value)} maxLength={80} placeholder="أو اكتب اسم مكان عام" className={inputCls} />
          <Btn type="submit" disabled={!placeText.trim()} className="w-full"><Send size={16} />إرسال الدعوة</Btn>
        </form>
      </Sheet>
    </div>
  );
}

/* =====================================================================
 *  لوحة تحكم الإدارة
 * ===================================================================== */
function AdminPanel({ onClose }) {
  const { api, toast, location, bump, refreshPlaces } = useApp();
  const [authed, setAuthed] = useState(false);
  const [pin, setPin] = useState('');
  const [checking, setChecking] = useState(!DEMO_MODE);
  const [section, setSection] = useState('stats');

  useEffect(() => {
    if (DEMO_MODE) return;
    api.adminCheck().then((ok) => { setAuthed(ok); setChecking(false); }).catch(() => setChecking(false));
  }, []);

  const tryPin = async (e) => {
    e.preventDefault();
    if (await api.adminCheck(pin)) setAuthed(true); else { toast('رمز PIN غير صحيح', 'error'); setPin(''); }
  };

  const SECTIONS = [
    { key: 'stats', label: 'الإحصائيات', icon: BarChart3 },
    { key: 'words', label: 'الكلمات المحظورة', icon: Ban },
    { key: 'reports', label: 'البلاغات', icon: Flag },
    { key: 'places', label: 'الأماكن والعروض', icon: Building2 },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-stone-100 overflow-y-auto">
      <div className="max-w-[520px] mx-auto min-h-dvh flex flex-col">
        <header className="sticky top-0 z-10 bg-stone-900 text-white px-4 py-4 flex items-center gap-3">
          <LayoutDashboard size={22} className="text-amber-300" />
          <h1 className="font-bold text-lg flex-1">لوحة تحكم الإدارة</h1>
          <button onClick={() => { bump(); onClose(); }} className="p-1.5 rounded-full hover:bg-white/10" aria-label="إغلاق"><X size={20} /></button>
        </header>
        {checking ? <Spinner /> : !authed ? (
          DEMO_MODE ? (
            <form onSubmit={tryPin} className="m-6 bg-white rounded-3xl p-6 text-center space-y-4">
              <div className="mx-auto w-16 h-16 rounded-2xl bg-stone-900 text-amber-300 grid place-items-center"><KeyRound size={28} /></div>
              <h2 className="font-bold text-lg">أدخل رمز الإدارة</h2>
              <input dir="ltr" inputMode="numeric" type="password" autoFocus maxLength={8} value={pin} onChange={(e) => setPin(e.target.value)}
                className={`${inputCls} text-center text-2xl tracking-[.5em]`} placeholder="••••" />
              <Btn type="submit" className="w-full">دخول</Btn>
              <p className="text-xs text-stone-400">وضع التجربة: الرمز المبدئي 1234</p>
            </form>
          ) : (
            <div className="m-6 bg-white rounded-3xl p-6 text-center">
              <Lock size={32} className="mx-auto text-rose-500" />
              <h2 className="font-bold text-lg mt-3">لا تملك صلاحية الإدارة</h2>
              <p className="text-sm text-stone-500 mt-1">يجب تفعيل is_admin لحسابك في قاعدة البيانات.</p>
            </div>
          )
        ) : (
          <>
            <nav className="flex gap-2 overflow-x-auto no-scrollbar p-3 bg-white border-b border-stone-200 sticky top-[60px] z-10">
              {SECTIONS.map((s) => (
                <button key={s.key} onClick={() => setSection(s.key)}
                  className={`shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-semibold ${section === s.key ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600'}`}>
                  <s.icon size={15} />{s.label}
                </button>
              ))}
            </nav>
            <div className="p-4 flex-1">
              {section === 'stats' && <AdminStats />}
              {section === 'words' && <AdminWords />}
              {section === 'reports' && <AdminReports />}
              {section === 'places' && <AdminPlaces location={location} onChanged={refreshPlaces} />}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function AdminStats() {
  const { api, toast } = useApp();
  const [s, setS] = useState(null);
  useEffect(() => { api.adminStats().then(setS).catch((e) => toast(e.message, 'error')); }, []);
  if (!s) return <Spinner />;
  const tiles = [
    { label: 'مستخدمون موثقون', value: s.verified_users, icon: UserCheck, c: 'text-emerald-700 bg-emerald-50' },
    { label: 'بصمات نشطة', value: s.active_posts, icon: Sparkles, c: 'text-amber-700 bg-amber-50' },
    { label: 'بلاغات معلقة', value: s.pending_reports, icon: Flag, c: 'text-orange-700 bg-orange-50' },
    { label: 'حسابات محظورة', value: s.banned_users, icon: Ban, c: 'text-rose-700 bg-rose-50' },
    { label: 'سكان أحياء موثقون', value: s.district_users, icon: Home, c: 'text-sky-700 bg-sky-50' },
    { label: 'حسابات مكتومة', value: s.muted_users, icon: VolumeX, c: 'text-violet-700 bg-violet-50' },
  ];
  return (
    <div className="grid grid-cols-2 gap-3">
      {tiles.map((t) => (
        <div key={t.label} className="bg-white rounded-2xl p-4 ring-1 ring-stone-200">
          <span className={`w-10 h-10 rounded-xl grid place-items-center ${t.c}`}><t.icon size={20} /></span>
          <div className="text-3xl font-bold mt-3 text-stone-900">{t.value}</div>
          <div className="text-xs text-stone-500 mt-0.5">{t.label}</div>
        </div>
      ))}
    </div>
  );
}

function AdminWords() {
  const { api, toast } = useApp();
  const [words, setWords] = useState(null);
  const [w, setW] = useState('');
  const load = () => api.bannedWords().then(setWords).catch((e) => toast(e.message, 'error'));
  useEffect(() => { load(); }, []);
  const add = async (e) => {
    e.preventDefault(); if (!w.trim()) return;
    try { await api.addBannedWord(w); setW(''); load(); toast('تمت إضافة الكلمة'); } catch (ex) { toast(ex.message, 'error'); }
  };
  const remove = async (id) => { try { await api.removeBannedWord(id); load(); } catch (ex) { toast(ex.message, 'error'); } };
  return (
    <div className="space-y-4">
      <form onSubmit={add} className="flex gap-2">
        <input value={w} onChange={(e) => setW(e.target.value)} placeholder="أضف كلمة محظورة…" className={inputCls} />
        <Btn type="submit" className="shrink-0"><Plus size={16} />إضافة</Btn>
      </form>
      <p className="text-xs text-stone-500">أي منشور يحتوي على إحدى هذه الكلمات يُرفض فوراً وتُسجل مخالفة على صاحبه.</p>
      {!words ? <Spinner /> : (
        <div className="flex flex-wrap gap-2">
          {words.map((x) => (
            <span key={x.id} className="inline-flex items-center gap-1.5 bg-white ring-1 ring-stone-200 rounded-full ps-3 pe-1 py-1 text-sm">
              {x.word}
              <button onClick={() => remove(x.id)} className="w-6 h-6 rounded-full grid place-items-center text-rose-500 hover:bg-rose-50" aria-label="حذف"><Trash2 size={13} /></button>
            </span>
          ))}
          {words.length === 0 && <Empty title="لا توجد كلمات محظورة" />}
        </div>
      )}
    </div>
  );
}

function AdminReports() {
  const { api, toast } = useApp();
  const [items, setItems] = useState(null);
  const [busy, setBusy] = useState(null);
  const load = () => api.adminReviewQueue().then(setItems).catch((e) => toast(e.message, 'error'));
  useEffect(() => { load(); }, []);
  const act = async (id, action) => {
    setBusy(id + action);
    try {
      await api.adminModerate(id, action);
      toast({ restore: 'تمت التبرئة وإعادة النشر', delete_strike: 'تم الحذف وتسجيل مخالفة', delete_ban: 'تم الحذف وحظر الحساب' }[action]);
      load();
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(null); }
  };
  const reasonLabel = (r) => REPORT_REASONS.find((x) => x.key === r)?.label || r;
  if (!items) return <Spinner />;
  if (items.length === 0) return <Empty icon={ShieldCheck} title="لا توجد بلاغات معلقة" hint="المجتمع بخير 🌿" />;
  return (
    <div className="space-y-3">
      {items.map((p) => {
        const counts = (p.reasons || []).reduce((m, r) => ({ ...m, [r]: (m[r] || 0) + 1 }), {});
        return (
          <div key={p.post_id} className="bg-white rounded-2xl p-4 ring-1 ring-stone-200">
            <div className="flex items-center gap-2 flex-wrap text-xs">
              {p.is_hidden ? <span className="bg-rose-100 text-rose-700 rounded-full px-2 py-0.5 font-bold">مخفي تلقائياً</span> : <span className="bg-amber-100 text-amber-800 rounded-full px-2 py-0.5 font-bold">قيد المتابعة</span>}
              <span className="text-stone-500">{p.reports_count} بلاغات</span>
              {p.place_name && <span className="text-stone-500">· {p.place_name}</span>}
              <span className="text-stone-400 ms-auto">{timeAgo(p.created_at)}</span>
            </div>
            <p className="mt-2 text-[15px] leading-7 bg-stone-50 rounded-xl p-3">{p.content}</p>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {Object.entries(counts).map(([r, n]) => <span key={r} className="text-[11px] bg-stone-100 rounded-full px-2 py-0.5">{reasonLabel(r)} × {n}</span>)}
            </div>
            <div className="mt-3 rounded-xl ring-1 ring-stone-200 p-3 text-sm grid grid-cols-2 gap-y-1">
              <span className="text-stone-500">صاحب المنشور</span><b>{p.author_nickname}</b>
              <span className="text-stone-500">رقم الجوال</span><b dir="ltr" className="text-end">+{p.author_phone}</b>
              <span className="text-stone-500">عدد المخالفات</span>
              <b className={p.author_strikes >= 2 ? 'text-rose-600' : ''}>{p.author_strikes} / 3 {p.author_banned && '(محظور)'}</b>
            </div>
            <div className="grid grid-cols-1 gap-2 mt-3">
              <Btn variant="outline" loading={busy === p.post_id + 'restore'} onClick={() => act(p.post_id, 'restore')} className="py-2.5"><RotateCcw size={16} />تبرئة وإعادة نشر</Btn>
              <div className="grid grid-cols-2 gap-2">
                <Btn variant="amber" loading={busy === p.post_id + 'delete_strike'} onClick={() => act(p.post_id, 'delete_strike')} className="py-2.5"><Trash2 size={16} />حذف + مخالفة</Btn>
                <Btn variant="danger" loading={busy === p.post_id + 'delete_ban'} onClick={() => act(p.post_id, 'delete_ban')} className="py-2.5"><Ban size={16} />حذف + حظر</Btn>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AdminPlaces({ location, onChanged }) {
  const { api, toast } = useApp();
  const [list, setList] = useState(null);
  const [form, setForm] = useState({ name: '', category: 'cafe', lat: '', lng: '', radius_meters: 50, active_offer: '' });
  const [offers, setOffers] = useState({});
  const [owners, setOwners] = useState({});
  const load = () => api.adminPlaces().then((r) => { setList(r); setOffers(Object.fromEntries(r.map((p) => [p.id, p.active_offer || '']))); })
    .catch((e) => toast(e.message, 'error'));
  const assignOwner = async (p, phone) => {
    try {
      const r = await api.adminSetPlaceOwner(p.id, phone);
      toast(r.owner ? `تم ربط ${p.name} بحساب ${r.owner.nickname}` : 'تم فك ربط صاحب المكان');
      setOwners((o) => ({ ...o, [p.id]: '' })); load(); onChanged();
    } catch (ex) { toast(ex.message, 'error'); }
  };
  useEffect(() => { load(); }, []);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const add = async (e) => {
    e.preventDefault();
    const lat = parseFloat(form.lat), lng = parseFloat(form.lng), r = parseInt(form.radius_meters, 10);
    if (!form.name.trim() || isNaN(lat) || isNaN(lng) || !(r > 0)) return toast('أكمل الاسم والإحداثيات والنطاق', 'error');
    try {
      await api.addPlace({ name: form.name.trim(), category: form.category, lat, lng, radius_meters: r, active_offer: form.active_offer.trim() || null });
      toast('تمت إضافة المكان'); setForm({ name: '', category: 'cafe', lat: '', lng: '', radius_meters: 50, active_offer: '' }); load(); onChanged();
    } catch (ex) { toast(ex.message, 'error'); }
  };
  const saveOffer = async (p) => {
    try { await api.updatePlace(p.id, { active_offer: offers[p.id].trim() || null }); toast('تم تحديث العرض اللحظي'); load(); onChanged(); }
    catch (ex) { toast(ex.message, 'error'); }
  };
  const togglePartner = async (p) => { try { await api.updatePlace(p.id, { is_verified_partner: !p.is_verified_partner }); load(); onChanged(); } catch (ex) { toast(ex.message, 'error'); } };

  return (
    <div className="space-y-5">
      <form onSubmit={add} className="bg-white rounded-2xl p-4 ring-1 ring-stone-200 space-y-3">
        <h3 className="font-bold flex items-center gap-2"><Plus size={18} />إضافة مكان أو حي</h3>
        <input value={form.name} onChange={set('name')} placeholder="الاسم (مثال: كافيه الندى)" className={inputCls} />
        <div className="grid grid-cols-2 gap-2">
          <select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value, radius_meters: e.target.value === 'district' ? 2500 : e.target.value === 'cafe' ? 50 : 200 }))} className={inputCls}>
            {Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <input type="number" value={form.radius_meters} onChange={set('radius_meters')} placeholder="النطاق (م)" className={inputCls} />
          <input dir="ltr" value={form.lat} onChange={set('lat')} placeholder="Lat 24.82" className={inputCls} />
          <input dir="ltr" value={form.lng} onChange={set('lng')} placeholder="Lng 46.64" className={inputCls} />
        </div>
        <button type="button" onClick={() => setForm((f) => ({ ...f, lat: location.lat.toFixed(6), lng: location.lng.toFixed(6) }))} className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
          <LocateFixed size={13} />استخدم موقعي الحالي
        </button>
        {form.category !== 'district' && <input value={form.active_offer} onChange={set('active_offer')} placeholder="العرض اللحظي (اختياري)" className={inputCls} />}
        <Btn type="submit" className="w-full">حفظ المكان</Btn>
      </form>

      <div className="space-y-3">
        {!list ? <Spinner /> : list.map((p) => { const C = CATEGORY[p.category]; return (
          <div key={p.id} className="bg-white rounded-2xl p-4 ring-1 ring-stone-200">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl grid place-items-center text-white" style={{ background: C.color }}><C.icon size={18} /></span>
              <div className="flex-1"><b className="text-sm">{p.name}</b>
                <div className="text-[11px] text-stone-500" dir="ltr" style={{ textAlign: 'right' }}>{C.label} · {p.radius_meters}m · {Number(p.lat).toFixed(4)}, {Number(p.lng).toFixed(4)}</div>
              </div>
              {p.category !== 'district' && (
                <button onClick={() => togglePartner(p)} className={`text-[11px] rounded-full px-2 py-1 font-semibold ${p.is_verified_partner ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-100 text-stone-500'}`}>
                  {p.is_verified_partner ? 'شريك موثّق' : 'غير شريك'}
                </button>
              )}
            </div>
            {p.category !== 'district' && (
              <div className="flex gap-2 mt-3">
                <input value={offers[p.id] ?? ''} onChange={(e) => setOffers((o) => ({ ...o, [p.id]: e.target.value }))} placeholder="نص العرض اللحظي (اتركه فارغاً لإيقافه)" className={`${inputCls} py-2 text-sm`} />
                <Btn variant="amber" onClick={() => saveOffer(p)} disabled={(offers[p.id] ?? '') === (p.active_offer || '')} className="py-2 px-3 shrink-0 text-xs">حفظ</Btn>
              </div>
            )}
            {p.category !== 'district' && (
              <div className="mt-3 pt-3 border-t border-stone-100">
                <div className="text-xs font-bold text-stone-600 flex items-center gap-1 mb-2"><UserCheck size={13} />حساب صاحب المكان</div>
                {p.owner_id ? (
                  <div className="flex items-center gap-2 text-sm bg-emerald-50 rounded-xl p-2.5">
                    <span className="flex-1"><b>{p.owner_nickname}</b> <span dir="ltr" className="text-stone-500 text-xs">+{p.owner_phone}</span></span>
                    <button onClick={() => assignOwner(p, '')} className="text-xs text-rose-600 font-semibold">فك الربط</button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input dir="ltr" inputMode="tel" value={owners[p.id] ?? ''} onChange={(e) => setOwners((o) => ({ ...o, [p.id]: e.target.value }))}
                      placeholder="05XXXXXXXX" className={`${inputCls} py-2 text-sm text-left`} />
                    <Btn variant="ghost" onClick={() => assignOwner(p, owners[p.id])} disabled={!(owners[p.id] || '').trim()} className="py-2 px-3 shrink-0 text-xs">ربط</Btn>
                  </div>
                )}
                {!p.owner_id && <p className="text-[11px] text-stone-400 mt-1.5">يسجّل صاحب المكان في التطبيق أولاً، ثم أدخل رقمه هنا ليظهر له زر «إدارة مكاني» في الإعدادات.{DEMO_MODE ? ' للتجربة: أدخل رقمك أنت.' : ''}</p>}
              </div>
            )}
          </div>
        ); })}
      </div>
    </div>
  );
}

/* =====================================================================
 *  لوحة صاحب المكان: العرض اللحظي + التحقق من الأكواد + الإحصائيات
 * ===================================================================== */
const OFFER_TEMPLATES = ['خصم 20% على جميع المشروبات حتى 6 مساءً', 'المشروب الثاني مجاناً لمدة ساعة', 'حلى مجاني مع أي قهوة مختصة', 'خصم 15% للطلاب بعد العصر'];
const VERIFY_STATUS = {
  valid: { icon: CheckCircle2, cls: 'bg-emerald-50 ring-emerald-300 text-emerald-800', title: 'كود صالح ✅', hint: 'تم تسجيل استخدامه الآن. طبّق العرض للعميل.' },
  used: { icon: XCircle, cls: 'bg-orange-50 ring-orange-300 text-orange-800', title: 'الكود مستخدم مسبقاً', hint: 'لا تطبّق العرض مرة ثانية.' },
  expired: { icon: Clock, cls: 'bg-stone-100 ring-stone-300 text-stone-700', title: 'الكود منتهي', hint: 'صلاحية الكود 24 ساعة من وقت التفعيل.' },
  invalid: { icon: XCircle, cls: 'bg-rose-50 ring-rose-300 text-rose-700', title: 'كود غير صحيح', hint: 'تأكد من الكود، أو أنه صادر لمكانك.' },
};

function OwnerPanel({ onClose }) {
  const { api, toast, bump, refreshPlaces } = useApp();
  const [places, setPlaces] = useState(null);
  const [sel, setSel] = useState(null);
  const [offer, setOffer] = useState('');
  const [saving, setSaving] = useState(false);
  const [code, setCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);
  const load = () => api.myPlaces().then((r) => { setPlaces(r); setSel((cur) => cur || r[0]?.id || null); }).catch((e) => toast(e.message, 'error'));
  useEffect(() => { load(); }, []);
  const place = places?.find((p) => p.id === sel);
  useEffect(() => { setOffer(place?.active_offer || ''); setResult(null); setCode(''); }, [sel, places == null]);

  const save = async (text) => {
    setSaving(true);
    try {
      const r = await api.ownerUpdateOffer(place.id, text);
      toast(r.active_offer ? 'تم نشر العرض اللحظي، ويظهر الآن للموجودين في مكانك 🎉' : 'تم إيقاف العرض');
      setOffer(r.active_offer || ''); load(); refreshPlaces(); bump();
    } catch (e) { toast(e.message, 'error'); } finally { setSaving(false); }
  };
  const verify = async (e) => {
    e.preventDefault(); if (!code.trim()) return;
    setChecking(true);
    try { setResult(await api.ownerVerifyCode(place.id, code)); setCode(''); load(); }
    catch (ex) { toast(ex.message, 'error'); } finally { setChecking(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#f7f5f0] overflow-y-auto">
      <div className="max-w-[520px] mx-auto min-h-dvh flex flex-col">
        <header className="sticky top-0 z-10 bg-amber-400 text-stone-900 px-4 py-4 flex items-center gap-3">
          <Store size={22} />
          <h1 className="font-bold text-lg flex-1">إدارة مكاني</h1>
          <button onClick={() => { bump(); onClose(); }} className="p-1.5 rounded-full hover:bg-black/10" aria-label="إغلاق"><X size={20} /></button>
        </header>
        {!places ? <Spinner /> : places.length === 0 ? (
          <Empty icon={Store} title="لا يوجد مكان مرتبط بحسابك" hint="تواصل مع إدارة نبض المكان لربط مكانك برقم جوالك." />
        ) : (
          <div className="p-4 space-y-4">
            {places.length > 1 && (
              <div className="flex gap-2 overflow-x-auto no-scrollbar">
                {places.map((p) => (
                  <button key={p.id} onClick={() => setSel(p.id)} className={`shrink-0 px-4 py-2 rounded-full text-sm font-semibold ${sel === p.id ? 'bg-stone-900 text-white' : 'bg-white ring-1 ring-stone-200'}`}>{p.name}</button>
                ))}
              </div>
            )}
            {place && (
              <>
                <div className="bg-white rounded-3xl p-4 ring-1 ring-stone-100">
                  <div className="flex items-center gap-3">
                    {(() => { const C = CATEGORY[place.category]; return <span className="w-11 h-11 rounded-2xl grid place-items-center text-white" style={{ background: C.color }}><C.icon size={20} /></span>; })()}
                    <div className="flex-1"><b>{place.name}</b><div className="text-xs text-stone-500 flex items-center gap-1">{place.is_verified_partner && <><ShieldCheck size={12} className="text-emerald-700" />شريك موثّق ·</>} {CATEGORY[place.category].label}</div></div>
                  </div>
                  <div className="grid grid-cols-4 gap-2 mt-4 text-center">
                    {[['متواجد الآن', place.present_count], ['أكواد اليوم', place.codes_today], ['أكواد الأسبوع', place.codes_week], ['استُخدمت', place.used_week]].map(([l, v]) => (
                      <div key={l} className="bg-stone-50 rounded-2xl py-2.5"><div className="text-xl font-bold">{v}</div><div className="text-[10px] text-stone-500">{l}</div></div>
                    ))}
                  </div>
                </div>

                <section className="bg-white rounded-3xl p-4 ring-1 ring-stone-100 space-y-3">
                  <div className="flex items-center gap-2 font-bold"><Gift size={18} className="text-amber-600" />العرض اللحظي</div>
                  <div className={`text-xs rounded-xl p-2.5 ${place.active_offer ? 'bg-emerald-50 text-emerald-800' : 'bg-stone-100 text-stone-500'}`}>
                    {place.active_offer ? <>يظهر الآن للزوار: <b>{place.active_offer}</b></> : 'لا يوجد عرض فعّال حالياً.'}
                  </div>
                  <textarea value={offer} onChange={(e) => setOffer(e.target.value)} maxLength={140} rows={2} placeholder="اكتب عرضك، مثال: خصم 20% على المشروبات الباردة حتى 6 مساءً" className={`${inputCls} resize-none`} />
                  <div className="flex flex-wrap gap-1.5">
                    {OFFER_TEMPLATES.map((t) => <button key={t} onClick={() => setOffer(t)} className="text-[11px] bg-stone-100 rounded-full px-2.5 py-1 hover:bg-amber-50">{t}</button>)}
                  </div>
                  <div className="flex gap-2">
                    <Btn variant="amber" onClick={() => save(offer)} loading={saving} disabled={!offer.trim() || offer.trim() === (place.active_offer || '')} className="flex-1">نشر العرض</Btn>
                    {place.active_offer && <Btn variant="outline" onClick={() => save('')} disabled={saving}>إيقاف العرض</Btn>}
                  </div>
                  <p className="text-[11px] text-stone-400">العرض يخضع لقوانين المجتمع: بدون روابط أو أرقام جوالات. كل زائر يحصل على كود واحد في اليوم.</p>
                </section>

                <section className="bg-white rounded-3xl p-4 ring-1 ring-stone-100 space-y-3">
                  <div className="flex items-center gap-2 font-bold"><ScanLine size={18} className="text-emerald-700" />التحقق من كود العميل</div>
                  <form onSubmit={verify} className="flex gap-2">
                    <input dir="ltr" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="NBD-XXXXXX" className={`${inputCls} text-center tracking-widest font-bold`} />
                    <Btn type="submit" loading={checking} disabled={!code.trim()} className="shrink-0">تحقق</Btn>
                  </form>
                  {result && (() => { const st = VERIFY_STATUS[result.status]; return (
                    <div className={`rounded-2xl ring-2 p-4 anim-fadein ${st.cls}`}>
                      <div className="flex items-center gap-2 font-bold text-lg"><st.icon size={22} />{st.title}</div>
                      <div className="text-sm mt-1" dir="ltr" style={{ textAlign: 'right' }}>{result.code}</div>
                      {result.offer && <div className="text-sm mt-1">العرض: <b>{result.offer}</b></div>}
                      {result.used_at && <div className="text-xs mt-1">استُخدم {timeAgo(result.used_at)}</div>}
                      <div className="text-xs mt-2 opacity-80">{st.hint}</div>
                    </div>
                  ); })()}
                  <p className="text-[11px] text-stone-400">الكود يُقبل مرة واحدة فقط خلال 24 ساعة من تفعيله.</p>
                </section>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* =====================================================================
 *  الإعدادات
 * ===================================================================== */
function SettingsSheet({ open, onClose, onAdmin, onOwner, onSignOut }) {
  const { api, profile, setProfile, toast } = useApp();
  const [nick, setNick] = useState(profile?.nickname || '');
  const [ownedCount, setOwnedCount] = useState(0);
  useEffect(() => { if (open) api.myPlaces().then((r) => setOwnedCount(r.length)).catch(() => setOwnedCount(0)); }, [open]);
  useEffect(() => { setNick(profile?.nickname || ''); }, [profile?.nickname, open]);
  const saveNick = async () => { try { setProfile(await api.updateNickname(nick)); toast('تم تحديث الاسم'); } catch (e) { toast(e.message, 'error'); } };
  const resetDistrict = async () => { setProfile({ ...profile, verified_district: null }); onClose(); toast('اختر حيّك من تبويب مجلس الحي'); };
  return (
    <Sheet open={open} onClose={onClose} title="حسابي والإعدادات">
      <div className="flex items-center gap-3">
        <Avatar name={profile?.nickname} className="w-14 h-14 text-xl" />
        <div className="flex-1">
          <b>{profile?.nickname}</b>
          <div className="text-xs text-stone-500" dir="ltr" style={{ textAlign: 'right' }}>+{profile?.phone}</div>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 mt-4 text-center">
        <div className="bg-amber-50 rounded-2xl p-3"><div className="text-xl font-bold">{profile?.trust_points}</div><div className="text-[11px] text-stone-500">نقاط الثقة</div></div>
        <div className="bg-rose-50 rounded-2xl p-3"><div className="text-xl font-bold">{profile?.strikes}/3</div><div className="text-[11px] text-stone-500">المخالفات</div></div>
        <div className="bg-emerald-50 rounded-2xl p-3"><div className="text-sm font-bold truncate pt-1">{profile?.verified_district || '—'}</div><div className="text-[11px] text-stone-500">الحي</div></div>
      </div>
      <label className="block mt-5 text-sm font-semibold text-stone-600">الاسم المستعار</label>
      <div className="flex gap-2 mt-1.5">
        <input value={nick} onChange={(e) => setNick(e.target.value)} maxLength={30} className={inputCls} />
        <Btn variant="ghost" onClick={saveNick} disabled={nick.trim() === profile?.nickname}>حفظ</Btn>
      </div>
      <div className="mt-5 space-y-2">
        {profile?.verified_district && (
          <button onClick={resetDistrict} className="w-full flex items-center gap-3 rounded-2xl ring-1 ring-stone-200 p-3.5 hover:bg-stone-50 text-start text-sm font-semibold">
            <Home size={18} className="text-emerald-700" /><span className="flex-1">تغيير الحي</span><ChevronLeft size={16} className="text-stone-400" />
          </button>
        )}
        {ownedCount > 0 && (
          <button onClick={onOwner} className="w-full flex items-center gap-3 rounded-2xl bg-amber-400 text-stone-900 p-3.5 text-start text-sm font-semibold">
            <Store size={18} /><span className="flex-1">إدارة مكاني ({ownedCount})</span><ChevronLeft size={16} />
          </button>
        )}
        <button onClick={onAdmin} className="w-full flex items-center gap-3 rounded-2xl bg-stone-900 text-white p-3.5 text-start text-sm font-semibold">
          <LayoutDashboard size={18} className="text-amber-300" /><span className="flex-1">لوحة تحكم الإدارة</span><Lock size={14} className="opacity-60" />
        </button>
        {DEMO_MODE && (
          <button onClick={async () => { await api.resetDemo(); window.location.reload(); }} className="w-full flex items-center gap-3 rounded-2xl ring-1 ring-stone-200 p-3.5 hover:bg-stone-50 text-start text-sm font-semibold">
            <RotateCcw size={18} className="text-amber-600" /><span className="flex-1">إعادة ضبط بيانات التجربة</span>
          </button>
        )}
        <button onClick={onSignOut} className="w-full flex items-center gap-3 rounded-2xl ring-1 ring-rose-200 text-rose-600 p-3.5 hover:bg-rose-50 text-start text-sm font-semibold">
          <LogOut size={18} /><span className="flex-1">تسجيل الخروج</span>
        </button>
      </div>
      <p className="text-center text-[11px] text-stone-400 mt-5">نبض المكان · {DEMO_MODE ? 'وضع التجربة (بيانات محلية)' : 'متصل بـ Supabase'}</p>
    </Sheet>
  );
}

/* =====================================================================
 *  التطبيق الرئيسي
 * ===================================================================== */
const TABS = [
  { key: 'wall', label: 'جدار المكان', icon: Coffee },
  { key: 'district', label: 'مجلس الحي', icon: Home },
  { key: 'map', label: 'الخريطة الحية', icon: MapIcon },
  { key: 'radar', label: 'رادار الرفقة', icon: Radar },
];

export default function App() {
  const api = useMemo(() => (DEMO_MODE ? createDemoBackend() : createSupabaseBackend()), []);
  const [booting, setBooting] = useState(true);
  const [profile, setProfile] = useState(null);
  const [tab, setTab] = useState('wall');
  const [version, setVersion] = useState(0);
  const [toasts, setToasts] = useState([]);
  const [strike, setStrike] = useState(null);
  const [places, setPlaces] = useState([]);
  const [nearby, setNearby] = useState(null);
  const [presentCount, setPresentCount] = useState(null);
  const [location, setLocation] = useState(() => {
    try { const s = JSON.parse(localStorage.getItem('nabd_location')); if (s) return s; } catch { /* ignore */ }
    return { ...DEFAULT_CENTER, source: DEMO_MODE ? 'sim' : 'default' };
  });
  const [locOpen, setLocOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [ownerOpen, setOwnerOpen] = useState(false);

  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const toast = useCallback((msg, type = 'ok') => {
    const id = uid(); setToasts((t) => [...t.slice(-1), { id, msg, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  }, []);
  const refreshPlaces = useCallback(() => api.listPlaces().then(setPlaces).catch(() => {}), [api]);

  // الإقلاع: جلسة + أماكن + GPS (في وضع الإنتاج)
  useEffect(() => {
    api.getSessionProfile().then(setProfile).catch(() => {}).finally(() => setBooting(false));
    refreshPlaces();
    if (!DEMO_MODE && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition((p) => setLocation({ lat: p.coords.latitude, lng: p.coords.longitude, source: 'gps' }), () => {}, { timeout: 10000 });
    }
    return api.onNotify((m) => { toast(m); setVersion((v) => v + 1); });
  }, []);
  useEffect(() => { localStorage.setItem('nabd_location', JSON.stringify(location)); }, [location]);

  // الأماكن القريبة والمكان الحالي (أصغر مكان يحتويك، عدا الأحياء)
  useEffect(() => {
    if (!profile?.accepted_terms_at) return;
    api.nearbyPlaces(location.lat, location.lng, 5000).then(setNearby).catch(() => setNearby([]));
  }, [location, version, profile?.accepted_terms_at]);
  const currentPlace = useMemo(
    () => nearby?.filter((p) => p.is_inside && p.category !== 'district').sort((a, b) => a.radius_meters - b.radius_meters || a.distance_m - b.distance_m)[0] || null,
    [nearby],
  );
  useEffect(() => {
    setPresentCount(null);
    if (currentPlace && !isRestricted(profile)) api.checkIn(currentPlace.id).then(setPresentCount).catch(() => {});
  }, [currentPlace?.id]);

  // تحديث دوري في وضع الإنتاج
  useEffect(() => {
    if (DEMO_MODE || !profile) return;
    const t = setInterval(bump, 45000); return () => clearInterval(t);
  }, [profile?.id]);

  /** معالجة نتيجة النشر الموحّدة: تحذير / كتم / حظر */
  const handlePostResult = useCallback(async (r) => {
    if (r?.ok) return true;
    if (r?.code === 'violation') {
      const fresh = await api.refreshProfile().catch(() => null);
      if (fresh) setProfile(fresh);
      setStrike({ message: r.message, strikes: r.strikes ?? fresh?.strikes, muted_until: r.muted_until ?? fresh?.muted_until, is_banned: r.is_banned ?? fresh?.is_banned });
      return false;
    }
    if (r?.code === 'muted' || r?.code === 'banned') { const fresh = await api.refreshProfile().catch(() => null); if (fresh) setProfile(fresh); }
    toast(r?.message || 'تعذر النشر', 'error');
    return false;
  }, [api, toast]);

  const ctx = {
    api, profile, setProfile, toast, bump, version, places, refreshPlaces, nearby, currentPlace, presentCount,
    location, setLocation, handlePostResult, openLocation: () => setLocOpen(true),
  };

  const signOut = async () => { await api.signOut(); setProfile(null); setSettingsOpen(false); setTab('wall'); };

  let body;
  if (booting) body = <div className="min-h-dvh grid place-items-center bg-emerald-900"><Loader2 className="animate-spin text-white" size={32} /></div>;
  else if (!profile) body = <AuthScreen onSignedIn={setProfile} />;
  else if (!profile.accepted_terms_at) body = <TermsScreen onAccepted={setProfile} />;
  else body = (
    <div className="min-h-dvh flex flex-col bg-[#f7f5f0]">
      <header className="sticky top-0 z-40 bg-emerald-900 text-white px-4 pt-[max(env(safe-area-inset-top),12px)] pb-3 shadow-md">
        <div className="flex items-center gap-3">
          <img src={ICON} alt="" className="w-9 h-9 rounded-xl" />
          <div className="flex-1 min-w-0">
            <h1 className="font-bold leading-tight">نبض المكان</h1>
            <button onClick={() => setLocOpen(true)} className="text-[11px] text-emerald-200 flex items-center gap-1 max-w-full">
              <MapPin size={11} className="shrink-0" />
              <span className="truncate">{tab === 'district' ? (profile.verified_district || 'لم تحدد حيّك') : (currentPlace ? currentPlace.name : 'خارج نطاق الأماكن')}</span>
              <span className="opacity-70 shrink-0">· تغيير</span>
            </button>
          </div>
          <div className="flex items-center gap-1 bg-white/10 rounded-full px-2.5 py-1 text-sm font-bold"><Coins size={14} className="text-amber-300" />{profile.trust_points}</div>
          <button onClick={() => setSettingsOpen(true)} className="p-2 rounded-full hover:bg-white/10" aria-label="الإعدادات"><Settings size={20} /></button>
        </div>
        {/* تبديل النطاق الجغرافي */}
        <div className="mt-3 grid grid-cols-2 bg-white/10 rounded-full p-1 text-xs font-semibold">
          <button onClick={() => setTab('wall')} className={`rounded-full py-1.5 flex items-center justify-center gap-1 ${tab !== 'district' ? 'bg-white text-emerald-900' : 'text-emerald-100'}`}><Crosshair size={13} />نطاق المكان (50 م)</button>
          <button onClick={() => setTab('district')} className={`rounded-full py-1.5 flex items-center justify-center gap-1 ${tab === 'district' ? 'bg-white text-emerald-900' : 'text-emerald-100'}`}><Home size={13} />نطاق الحي</button>
        </div>
      </header>
      {DEMO_MODE && (
        <div className="text-center text-[11px] bg-amber-100 text-amber-900 py-1">وضع التجربة — البيانات محفوظة محلياً في متصفحك</div>
      )}
      <RestrictionBanner />
      <main className="flex-1 pb-28">
        {tab === 'wall' && <WallTab />}
        {tab === 'district' && <DistrictTab />}
        {tab === 'map' && <MapTab />}
        {tab === 'radar' && <RadarTab />}
      </main>
      <nav className="fixed bottom-0 inset-x-0 z-40 max-w-[480px] mx-auto bg-white/95 backdrop-blur border-t border-stone-200 pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-4">
          {TABS.map((t) => (
            <button key={t.key} onClick={() => setTab(t.key)} className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold transition ${tab === t.key ? 'text-emerald-800' : 'text-stone-400'}`}>
              <span className={`w-12 h-7 rounded-full grid place-items-center transition ${tab === t.key ? 'bg-emerald-100' : ''}`}><t.icon size={20} /></span>
              {t.label}
            </button>
          ))}
        </div>
      </nav>
      <LocationSheet open={locOpen} onClose={() => setLocOpen(false)} />
      <SettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} onAdmin={() => { setSettingsOpen(false); setAdminOpen(true); }} onOwner={() => { setSettingsOpen(false); setOwnerOpen(true); }} onSignOut={signOut} />
      {ownerOpen && <OwnerPanel onClose={() => setOwnerOpen(false)} />}
      {adminOpen && <AdminPanel onClose={() => setAdminOpen(false)} />}
      <StrikeModal info={strike} onClose={() => setStrike(null)} />
    </div>
  );

  return (
    <AppCtx.Provider value={ctx}>
      <div dir="rtl" className="max-w-[480px] mx-auto min-h-dvh shadow-xl relative font-sans text-stone-800">
        {body}
        <div className="fixed bottom-24 inset-x-0 z-[70] flex flex-col items-center gap-2 pointer-events-none px-4">
          {toasts.map((t) => (
            <div key={t.id} className={`anim-fadein max-w-[440px] rounded-2xl px-4 py-2.5 text-sm font-semibold shadow-lg ${t.type === 'error' ? 'bg-rose-600 text-white' : 'bg-stone-900 text-white'}`}>{t.msg}</div>
          ))}
        </div>
      </div>
    </AppCtx.Provider>
  );
}
