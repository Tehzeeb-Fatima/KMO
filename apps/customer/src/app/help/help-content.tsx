"use client";

import { cachedSettings } from "@/lib/cached-public";
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { getDefaultDeliveryRateForCity, getPlatformSettings } from "@kmo/shared/api";
import { supabase } from "@/lib/supabase";
import { trackEvent } from "@/lib/meta-pixel";
import { useLanguage } from "@/lib/i18n/language-context";

// Used until an admin sets a number in Settings.
const DEFAULT_NUMBER = "923712104790";
const EMAIL = "contact@karachimartonline.com";

const EN = {
  title: "How can we help?",
  subtitle: "Choose a topic.",
  topics: {
    order: "I want to order",
    track: "Where is my order?",
    delivery: "Delivery charges, time and exchange",
    problem: "Problem with my order",
    business: "Become a vendor or bulk order",
  },
  steps: ["Open a product and choose your colour or size.", "Press Buy Now, or add it to your cart.", "Enter your address and press Place order. You pay cash on delivery."],
  shopNow: "Shop now",
  trackText: "Check your order status with your order number and email.",
  trackButton: "Track my order",
  myOrders: "Your orders",
  karachi: "Karachi",
  other: "Other cities",
  free: "Free",
  freeFrom: (fee: number, min: number) => `Rs. ${fee}, free on orders of Rs. ${min.toLocaleString()} or more`,
  time: "Delivery time: 3–5 working days.",
  exchange: "We exchange items that arrive broken or damaged in delivery. There are no cash refunds. Open Your orders and press Return on the delivered item.",
  policy: "Exchange policy",
  orderNumber: "Order number",
  orderHint: "e.g. KMO-12345",
  orderInvalid: "Enter the order number from your confirmation, e.g. KMO-12345.",
  problemType: "What is the problem?",
  problems: ["Wrong item", "Damaged item", "Late delivery", "Other"],
  details: "Describe the problem",
  name: "Your name",
  phone: "Phone number",
  kind: "I want to",
  kinds: ["Become a vendor", "Place a bulk order"],
  businessDetails: "Tell us about your products or the quantity you need",
  whatsapp: "Send on WhatsApp",
  email: "Send by email",
};

const UR: typeof EN = {
  title: "ہم کیسے مدد کریں؟",
  subtitle: "موضوع منتخب کریں۔",
  topics: {
    order: "آرڈر کرنا ہے",
    track: "میرا آرڈر کہاں ہے؟",
    delivery: "ڈیلیوری چارجز، وقت اور ایکسچینج",
    problem: "آرڈر میں مسئلہ",
    business: "وینڈر بننا ہے یا بلک آرڈر",
  },
  steps: ["پروڈکٹ کھولیں اور رنگ یا سائز منتخب کریں۔", "Buy Now دبائیں یا کارٹ میں ڈالیں۔", "پتہ لکھیں اور Place order دبائیں۔ ادائیگی ڈیلیوری پر کیش۔"],
  shopNow: "خریداری کریں",
  trackText: "آرڈر نمبر اور ای میل سے آرڈر کا اسٹیٹس دیکھیں۔",
  trackButton: "آرڈر ٹریک کریں",
  myOrders: "آپ کے آرڈرز",
  karachi: "کراچی",
  other: "دوسرے شہر",
  free: "مفت",
  freeFrom: (fee, min) => `Rs. ${fee}، Rs. ${min.toLocaleString()} یا زیادہ کے آرڈر پر مفت`,
  time: "ڈیلیوری کا وقت: 3–5 کاروباری دن۔",
  exchange: "ڈیلیوری میں ٹوٹی یا خراب ہوئی چیز بدل دی جاتی ہے۔ نقد رقم واپس نہیں ہوتی۔ آپ کے آرڈرز کھولیں اور ڈیلیور شدہ چیز پر Return دبائیں۔",
  policy: "ایکسچینج پالیسی",
  orderNumber: "آرڈر نمبر",
  orderHint: "مثلاً KMO-12345",
  orderInvalid: "کنفرمیشن والا آرڈر نمبر لکھیں، مثلاً KMO-12345۔",
  problemType: "مسئلہ کیا ہے؟",
  problems: ["غلط چیز", "خراب چیز", "ڈیلیوری میں دیر", "کوئی اور"],
  details: "مسئلہ لکھیں",
  name: "آپ کا نام",
  phone: "فون نمبر",
  kind: "میں چاہتا/چاہتی ہوں",
  kinds: ["وینڈر بننا", "بلک آرڈر دینا"],
  businessDetails: "اپنی پروڈکٹس یا مطلوبہ تعداد بتائیں",
  whatsapp: "واٹس ایپ پر بھیجیں",
  email: "ای میل سے بھیجیں",
};

type Topic = keyof typeof EN.topics;
type Copy = typeof EN;

const FIELD = "w-full rounded-lg border border-border bg-white px-[13px] py-[11px] text-[15.5px] outline-none focus:border-primary-light";
const BUTTON = "inline-block w-fit rounded-[10px] bg-accent px-[22px] py-[12px] text-[15px] font-bold text-white";

export function HelpContent() {
  const { locale } = useLanguage();
  const c = locale === "ur" ? UR : EN;
  const [topic, setTopic] = useState<Topic | null>(null);
  const { data: settings } = useQuery({ queryKey: ["platform-settings"], queryFn: () => cachedSettings() });
  const number = settings?.whatsapp_number?.replace(/[^\d]/g, "") || DEFAULT_NUMBER;

  function openWhatsApp(lines: string[]) {
    trackEvent("Contact");
    window.open(`https://wa.me/${number}?text=${encodeURIComponent(lines.join("\n"))}`, "_blank", "noopener");
  }

  const body: Record<Topic, ReactNode> = {
    order: (
      <>
        <ol className="flex list-decimal flex-col gap-1.5 ps-5">
          {c.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <Link href="/search" className={BUTTON}>
          {c.shopNow}
        </Link>
      </>
    ),
    track: (
      <>
        <p>{c.trackText}</p>
        <div className="flex flex-wrap items-center gap-4">
          <Link href="/track-order" className={BUTTON}>
            {c.trackButton}
          </Link>
          <Link href="/account/orders" className="font-bold text-primary underline">
            {c.myOrders}
          </Link>
        </div>
      </>
    ),
    delivery: <DeliveryAnswer c={c} />,
    problem: <ProblemForm c={c} send={openWhatsApp} />,
    business: <BusinessForm c={c} send={openWhatsApp} />,
  };

  return (
    <main className="mx-auto w-full max-w-[640px] px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-extrabold tracking-[-0.03em] text-ink">{c.title}</h1>
      <p className="mt-2 text-[15.5px] text-muted">{c.subtitle}</p>
      <div className="mt-6 flex flex-col gap-3">
        {(Object.keys(c.topics) as Topic[]).map((key) => (
          <section key={key} className="rounded-xl border border-border bg-surface">
            <button
              type="button"
              aria-expanded={topic === key}
              onClick={() => setTopic(topic === key ? null : key)}
              className="flex w-full items-center justify-between gap-3 p-4 text-start text-[16px] font-bold text-ink-dark"
            >
              {c.topics[key]}
              <span aria-hidden="true" className="text-accent">
                {topic === key ? "−" : "+"}
              </span>
            </button>
            {topic === key ? (
              <div className="flex flex-col gap-4 border-t border-border p-4 text-[15.5px] text-ink-dark">{body[key]}</div>
            ) : null}
          </section>
        ))}
      </div>
    </main>
  );
}

function DeliveryAnswer({ c }: { c: Copy }) {
  // the live rates, so this never disagrees with checkout
  const { data: karachi } = useQuery({ queryKey: ["help-rate", "Karachi"], queryFn: () => getDefaultDeliveryRateForCity(supabase, "Karachi") });
  const { data: other } = useQuery({ queryKey: ["help-rate", "Other"], queryFn: () => getDefaultDeliveryRateForCity(supabase, "Other") });
  const label = (r: typeof karachi) =>
    r === undefined ? "…" : !r || r.fee === 0 ? c.free : r.free_delivery_threshold ? c.freeFrom(Number(r.fee), Number(r.free_delivery_threshold)) : `Rs. ${Number(r.fee)}`;
  return (
    <>
      <div>
        <p>
          <b>{c.karachi}:</b> {label(karachi)}
        </p>
        <p>
          <b>{c.other}:</b> {label(other)}
        </p>
      </div>
      <p>{c.time}</p>
      <p>{c.exchange}</p>
      <Link href="/exchange-policy" className="w-fit font-bold text-primary underline">
        {c.policy}
      </Link>
    </>
  );
}

function ProblemForm({ c, send }: { c: Copy; send: (lines: string[]) => void }) {
  const [order, setOrder] = useState("");
  const [problem, setProblem] = useState("");
  const [details, setDetails] = useState("");
  const [invalid, setInvalid] = useState(false);

  function submit(e: FormEvent) {
    e.preventDefault();
    const match = order.trim().match(/^#?\s*(?:KMO[-\s]?)?([A-Za-z0-9-]{5,20})$/i);
    if (!match || !/\d/.test(match[1])) return setInvalid(true);
    setInvalid(false);
    send(["Assalam o Alaikum, I have a problem with my order.", `Order number: KMO-${match[1].toUpperCase()}`, `Problem: ${problem}`, `Details: ${details.trim()}`]);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <input required aria-label={c.orderNumber} placeholder={`${c.orderNumber} * (${c.orderHint})`} value={order} onChange={(e) => setOrder(e.target.value)} className={FIELD} />
      {invalid ? <p className="text-[14px] text-danger">{c.orderInvalid}</p> : null}
      <select required aria-label={c.problemType} value={problem} onChange={(e) => setProblem(e.target.value)} className={FIELD}>
        <option value="">{c.problemType} *</option>
        {c.problems.map((p, i) => (
          <option key={p} value={EN.problems[i]}>
            {p}
          </option>
        ))}
      </select>
      <textarea required minLength={10} rows={3} placeholder={`${c.details} *`} value={details} onChange={(e) => setDetails(e.target.value)} className={FIELD} />
      <button type="submit" className={BUTTON}>
        {c.whatsapp}
      </button>
    </form>
  );
}

function BusinessForm({ c, send }: { c: Copy; send: (lines: string[]) => void }) {
  const [kind, setKind] = useState(EN.kinds[0]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [details, setDetails] = useState("");
  const lines = () => [`Assalam o Alaikum, I want to: ${kind}`, `Name: ${name.trim()}`, `Phone: ${phone.trim()}`, `Details: ${details.trim()}`];

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const by = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    if (by === "email") window.location.href = `mailto:${EMAIL}?subject=${encodeURIComponent(kind)}&body=${encodeURIComponent(lines().join("\n"))}`;
    else send(lines());
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <select aria-label={c.kind} value={kind} onChange={(e) => setKind(e.target.value)} className={FIELD}>
        {c.kinds.map((k, i) => (
          <option key={k} value={EN.kinds[i]}>
            {k}
          </option>
        ))}
      </select>
      <input required placeholder={`${c.name} *`} value={name} onChange={(e) => setName(e.target.value)} className={FIELD} />
      <input required type="tel" placeholder={`${c.phone} *`} value={phone} onChange={(e) => setPhone(e.target.value)} className={FIELD} />
      <textarea required minLength={10} rows={3} placeholder={`${c.businessDetails} *`} value={details} onChange={(e) => setDetails(e.target.value)} className={FIELD} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" value="whatsapp" className={BUTTON}>
          {c.whatsapp}
        </button>
        <button type="submit" value="email" className="rounded-[10px] border border-border bg-white px-[22px] py-[12px] text-[15px] font-bold text-primary">
          {c.email}
        </button>
      </div>
    </form>
  );
}
