"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  claimGuestAccount,
  createAddress,
  deleteAddress,
  getDefaultDeliveryRateForCity,
  getMyLoyalty,
  getPlatformSettings,
  getVendorDeliveryRatesForCity,
  listActivePromotions,
  listAddresses,
  listCartItems,
  placeOrder,
  pointsForAmount,
  previewCoupon,
  previewGameVoucher,
  isGameCode,
  type GameVoucherPreview,
  toPricingPromotions,
} from "@kmo/shared/api";
import type { PaymentMethod } from "@kmo/shared/types";
import { bestPromotionForVendor, isKarachi, KARACHI_FREE_DELIVERY_MIN, PAKISTAN_CITIES } from "@kmo/shared/lib";
import { Button, ConfirmDialog, SearchableSelect } from "@kmo/shared/ui";
import { useAuth } from "@kmo/shared/auth";
import { RequireAuth } from "@/components/require-auth";
import { supabase } from "@/lib/supabase";
import { friendlyError } from "@/lib/friendly-error";
import { trackEvent } from "@/lib/meta-pixel";
import { useLanguage } from "@/lib/i18n/language-context";
import type { TranslationTree } from "@/lib/i18n/translations";
import { fill } from "@/lib/fill";

const ADDRESS_DRAFT_KEY = "kmo-checkout-address";

function paymentOptions(t: TranslationTree): { value: PaymentMethod; label: string; sub: string }[] {
  return [
    { value: "cod", label: t.checkout.cod, sub: t.checkout.codSub },
  ];
}

export default function CheckoutPage() {
  return (
    <RequireAuth allowedRoles={["customer"]}>
      <CheckoutContent />
    </RequireAuth>
  );
}

function CheckoutContent() {
  const router = useRouter();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  const PAYMENT_OPTIONS = paymentOptions(t);

  const { data: items } = useQuery({ queryKey: ["cart"], queryFn: () => listCartItems(supabase) });
  const { data: addresses } = useQuery({
    queryKey: ["addresses"],
    queryFn: () => listAddresses(supabase),
  });
  const { data: activePromotions } = useQuery({
    queryKey: ["active-promotions-checkout"],
    queryFn: () => listActivePromotions(supabase, 50),
  });
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [addingAddress, setAddingAddress] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cod");
  const [founderPicked, setFounderPicked] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [addressLine, setAddressLine] = useState("");
  const [area, setArea] = useState("");
  const [addressCity, setAddressCity] = useState("");

  const isGuest = !!user?.is_anonymous;
  const [useWallet, setUseWallet] = useState(false);
  const { data: loyalty } = useQuery({
    queryKey: ["my-loyalty"],
    queryFn: () => getMyLoyalty(supabase),
    enabled: !!user && !isGuest,
  });
  const [email, setEmail] = useState(user?.email ?? "");

  // Bring back an address typed as a guest before being sent to sign in.
  useEffect(() => {
    if (isGuest) return;
    try {
      const saved = sessionStorage.getItem(ADDRESS_DRAFT_KEY);
      if (!saved) return;
      sessionStorage.removeItem(ADDRESS_DRAFT_KEY);
      const d = JSON.parse(saved);
      setFullName(d.fullName);
      setPhone(d.phone);
      setAddressLine(d.addressLine);
      setArea(d.area);
      setAddressCity(d.addressCity);
      setAddingAddress(true);
    } catch {
      /* storage unavailable: the customer types it again */
    }
  }, [isGuest]);

  const [couponInput, setCouponInput] = useState("");
  const [appliedCode, setAppliedCode] = useState<string | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);

  const { data: coupon } = useQuery({
    queryKey: ["coupon", appliedCode],
    queryFn: () => previewCoupon(supabase, appliedCode!),
    enabled: !!appliedCode,
  });

  // KMO Bazaar Dash code (GAME-XXXXXX): KMO-funded, separate from vendor coupons.
  const [gameVoucher, setGameVoucher] = useState<GameVoucherPreview | null>(null);

  async function applyCoupon() {
    setCouponError(null);
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    if (isGameCode(code)) {
      if (isGuest && !email.trim()) {
        setCouponError("Enter your email above first (the one you played the game with).");
        return;
      }
      try {
        const v = await previewGameVoucher(supabase, code, isGuest ? email : undefined);
        if (!v) setCouponError("This game code doesn't match your email. Use the email you played the game with.");
        else if (v.status === "used") setCouponError("This game code has already been used.");
        else if (v.status === "expired") setCouponError("This game code has expired.");
        else {
          setGameVoucher(v);
          setCouponInput("");
        }
      } catch {
        setCouponError("Couldn't check the code. Please try again.");
      }
      return;
    }
    setAppliedCode(code);
  }

  useEffect(() => {
    if (appliedCode && coupon === null) {
      setCouponError("That coupon code isn't valid or has expired.");
      setAppliedCode(null);
    }
  }, [appliedCode, coupon]);

  const effectiveAddressId = selectedAddressId ?? addresses?.[0]?.id ?? null;
  // The new-address form is on screen: it is what "Place order" will use.
  const usingNewAddress = addingAddress || addresses?.length === 0;
  const selectedAddress = usingNewAddress ? null : (addresses?.find((a) => a.id === effectiveAddressId) ?? null);
  const vendorIds = Array.from(new Set(items?.map((i) => i.products.vendor_id) ?? []));

  // Its own live read (not the storefront's 5-minute cached settings), so the
  // delivery charges shown here always match what place_order charges.
  const { data: platformSettings } = useQuery({
    queryKey: ["platform-settings-live"],
    queryFn: () => getPlatformSettings(supabase),
  });
  // The city delivery is priced for: the chosen saved address, else the city
  // picked in the new-address form (so the charge shows before saving it).
  const deliveryCity = (usingNewAddress ? addressCity : selectedAddress?.city) || "";
  const { data: vendorDeliveryRates, isFetching: vendorRatesLoading } = useQuery({
    queryKey: ["vendor-delivery-rates-checkout", vendorIds.join(","), deliveryCity],
    queryFn: () => getVendorDeliveryRatesForCity(supabase, vendorIds, deliveryCity),
    enabled: vendorIds.length > 0 && !!deliveryCity,
  });
  const { data: defaultDeliveryRate, isFetching: defaultRateLoading } = useQuery({
    queryKey: ["default-delivery-rate-checkout", deliveryCity],
    queryFn: () => getDefaultDeliveryRateForCity(supabase, deliveryCity),
    enabled: !!deliveryCity,
  });
  const deliveryLoading = vendorRatesLoading || defaultRateLoading;

  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const deleteAddressMutation = useMutation({
    mutationFn: (id: string) => deleteAddress(supabase, id),
    onSuccess: (_, id) => {
      if (selectedAddressId === id) setSelectedAddressId(null);
      queryClient.invalidateQueries({ queryKey: ["addresses"] });
    },
    onError: (err: Error) => setError(friendlyError(err)),
    onSettled: () => setPendingDeleteId(null),
  });

  /** Saves what's typed in the new-address form and selects it, so a retry
   *  after a failed order doesn't save it twice. */
  async function saveNewAddress() {
    const created = await createAddress(supabase, {
      customer_id: user!.id,
      full_name: fullName.trim(),
      phone: phone.trim(),
      address_line: addressLine.trim(),
      area: area.trim(),
      city: addressCity,
    });
    queryClient.setQueryData<(typeof created)[]>(["addresses"], (old) => [created, ...(old ?? [])]);
    setSelectedAddressId(created.id);
    setAddingAddress(false);
    return created.id;
  }

  const placeOrderMutation = useMutation({
    mutationFn: async () => {
      if (usingNewAddress) {
        if (!fullName.trim() || !phone.trim() || !addressLine.trim() || !addressCity)
          throw new Error("Please fill in your name, phone number, street address and city.");
      } else if (!effectiveAddressId) throw new Error("Choose a delivery address.");

      let guestEmail = "";
      if (isGuest) {
        const trimmedEmail = email.trim();
        if (!trimmedEmail) throw new Error("Please enter your email to place the order.");
        if (!/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(trimmedEmail))
          throw new Error("Please check your email address, e.g. name@gmail.com");
        guestEmail = trimmedEmail;
      }

      // Check the game code against the typed email BEFORE the guest becomes an
      // account, so a wrong email doesn't leave a half-made account behind.
      if (guestEmail && gameVoucher && subtotal >= gameVoucher.min_order) {
        const v = await previewGameVoucher(supabase, gameVoucher.code, guestEmail);
        if (!v || v.status !== "ok")
          throw new Error("Your game code doesn't match this email. Use the email you played the game with, or remove the code.");
      }

      const addressId = usingNewAddress ? await saveNewAddress() : effectiveAddressId!;

      if (guestEmail) {
        await claimGuestAccount(supabase, guestEmail, `${window.location.origin}/reset-password`);
        // The session now carries the email (place_order and retries see it).
        await supabase.auth.refreshSession().catch(() => {});
      }

      return placeOrder(supabase, {
        addressId,
        paymentMethod,
        couponCode: coupon?.code,
        gameCode: gameVoucher && subtotal >= gameVoucher.min_order ? gameVoucher.code : undefined,
        walletAmount: walletToUse || undefined,
        deliveryMethod: founderDelivery ? "founder" : "standard",
      });
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["cart"] });
      const guestParam = isGuest ? "&guest=1" : "";
      router.push(`/order-confirmation?orders=${result.orders.map((o) => o.id).join(",")}${guestParam}`);
    },
    onError: (err: Error) => {
      // The guest's email already has an account: take them to sign in. The
      // cart is carried over by the login page, the typed address from here.
      if (isGuest && /error updating user|already (been )?registered/i.test(err.message)) {
        try {
          if (fullName || addressLine) {
            sessionStorage.setItem(
              ADDRESS_DRAFT_KEY,
              JSON.stringify({ fullName, phone, addressLine, area, addressCity }),
            );
          } else if (selectedAddress) {
            sessionStorage.setItem(
              ADDRESS_DRAFT_KEY,
              JSON.stringify({
                fullName: selectedAddress.full_name,
                phone: selectedAddress.phone,
                addressLine: selectedAddress.address_line,
                area: selectedAddress.area ?? "",
                addressCity: selectedAddress.city ?? "",
              }),
            );
          }
        } catch {
          /* storage unavailable */
        }
        router.push(`/login?next=/checkout&existing=1&email=${encodeURIComponent(email.trim())}`);
        return;
      }
      setError(friendlyError(err));
    },
  });

  const subtotal =
    items?.reduce((sum, item) => {
      const price = item.product_variants?.price_override ?? item.products.price;
      return sum + price * item.quantity;
    }, 0) ?? 0;

  // Each vendor order gets its own delivery fee: the vendor's own rate for the
  // delivery city if they've set one (itself possibly free above their own
  // spend threshold), else the admin's city-wise default (if set for this
  // city — otherwise it's free) — mirrored exactly in place_order so this
  // isn't just an estimate.
  const defaultFee = defaultDeliveryRate?.fee ?? 0;
  const freeThreshold = defaultDeliveryRate?.free_delivery_threshold ?? null;
  // KMO offer, same as place_order: whole cart at the minimum or above, to a
  // Karachi address, and every store's delivery is free.
  const inKarachi = isKarachi(deliveryCity);
  const karachiFreeDelivery = inKarachi && subtotal >= KARACHI_FREE_DELIVERY_MIN;
  const deliveryFeesByVendor = vendorIds.map((vendorId) => {
    const vendorItems = (items ?? []).filter((i) => i.products.vendor_id === vendorId);
    const vendorSubtotal = vendorItems.reduce(
      (s, i) => s + (i.product_variants?.price_override ?? i.products.price) * i.quantity,
      0,
    );
    // Same as place_order: saved vendor charges apply only while admin allows them.
    const customRate = platformSettings?.dc_reminder_enabled === true ? vendorDeliveryRates?.get(vendorId) : undefined;
    const fee = karachiFreeDelivery
      ? 0
      : customRate
        ? customRate.free_delivery_threshold != null && vendorSubtotal >= customRate.free_delivery_threshold
          ? 0
          : customRate.fee
        : freeThreshold != null && vendorSubtotal >= freeThreshold
          ? 0
          : defaultFee;
    return { vendorId, storeName: vendorItems[0]?.products.vendors?.store_name ?? "Store", fee };
  });
  const standardDeliveryFee = deliveryFeesByVendor.reduce((sum, v) => sum + v.fee, 0);
  // "Hand Deliver By the Founder": Karachi only, admin-set fee charged once
  // for the whole checkout (same as place_order).
  const founderAvailable = inKarachi && platformSettings?.founder_delivery_enabled === true;
  const founderFee = Number(platformSettings?.founder_delivery_fee ?? 0);
  const founderDelivery = founderAvailable && founderPicked;
  const deliveryFee = founderDelivery ? founderFee : standardDeliveryFee;
  // No city yet means no price yet: never show a delivery as free before it is.
  const deliveryLabel = (fee: number) =>
    !deliveryCity ? "Select city" : deliveryLoading ? "…" : fee === 0 ? t.checkout.free : `Rs. ${fee.toLocaleString()}`;

  // Mirrors place_order's matching exactly, so this total is what gets charged
  // — not an estimate that then changes once the order is actually created.
  const pricingPromotions = toPricingPromotions(activePromotions ?? []);
  const promotionsByVendor = new Map<string, ReturnType<typeof bestPromotionForVendor>>();
  if (items && activePromotions) {
    const byVendor = new Map<string, typeof items>();
    for (const item of items) {
      const list = byVendor.get(item.products.vendor_id) ?? [];
      list.push(item);
      byVendor.set(item.products.vendor_id, list);
    }
    for (const [vendorId, vendorItems] of byVendor) {
      const vendorSubtotal = vendorItems.reduce(
        (sum, i) => sum + (i.product_variants?.price_override ?? i.products.price) * i.quantity,
        0,
      );
      const result = bestPromotionForVendor(
        vendorId,
        vendorItems.map((i) => ({
          productId: i.products.id,
          vendorId,
          categoryId: i.products.category_id,
          unitPrice: i.product_variants?.price_override ?? i.products.price,
          quantity: i.quantity,
        })),
        vendorSubtotal,
        pricingPromotions,
      );
      if (result.promotion) promotionsByVendor.set(vendorId, result);
    }
  }
  const promotionDiscount = Array.from(promotionsByVendor.values()).reduce(
    (sum, r) => sum + r.discountAmount,
    0,
  );

  // A promotion takes priority over a manually-entered coupon for the same
  // vendor, same rule as checkout — so this preview can't show a total the
  // server then overrides.
  const couponAppliesHere = coupon && items && !promotionsByVendor.has(coupon.vendor_id);
  const couponVendorSubtotal =
    couponAppliesHere && items
      ? items
          .filter((i) => i.products.vendor_id === coupon.vendor_id)
          .reduce((sum, item) => sum + (item.product_variants?.price_override ?? item.products.price) * item.quantity, 0)
      : 0;
  const discount = couponAppliesHere
    ? Math.min(
        couponVendorSubtotal,
        coupon.discount_type === "percentage"
          ? Math.round(couponVendorSubtotal * (coupon.amount / 100) * 100) / 100
          : coupon.amount,
      )
    : 0;

  // Wallet (points converted to rupees after admin approval) pays first; the
  // server re-checks the balance and caps it at the order total.
  const gameMinMet = !!gameVoucher && subtotal >= gameVoucher.min_order;
  const gameDiscount = gameMinMet
    ? Math.round(Math.max(0, subtotal - discount - promotionDiscount) * (gameVoucher!.percent / 100) * 100) / 100
    : 0;
  const pointsEligible = Math.max(0, subtotal - discount - promotionDiscount - gameDiscount);
  const loyaltyOn = !!loyalty?.enabled;
  const walletBalance = loyalty?.wallet_balance ?? 0;
  const beforeWallet = Math.max(0, subtotal + deliveryFee - discount - promotionDiscount - gameDiscount);
  const walletToUse = useWallet ? Math.min(walletBalance, beforeWallet) : 0;
  const pointsToEarn = loyaltyOn
    ? pointsForAmount(Math.max(0, pointsEligible - walletToUse), loyalty!.rule)
    : 0;

  const total = Math.round((beforeWallet - walletToUse) * 100) / 100;

  // Meta Pixel: InitiateCheckout once, when the cart has loaded
  const checkoutTracked = useRef(false);
  useEffect(() => {
    if (checkoutTracked.current || !items || items.length === 0) return;
    checkoutTracked.current = true;
    trackEvent("InitiateCheckout", {
      content_ids: items.map((i) => i.products.id),
      content_type: "product",
      value: subtotal,
      num_items: items.reduce((n, i) => n + i.quantity, 0),
      currency: "PKR",
    });
  }, [items, subtotal]);

  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 py-6 sm:px-6 lg:px-10">
      <StepIndicator />

      <div className="mt-6 grid grid-cols-1 gap-[26px] lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-5">
          <section className="flex flex-col gap-3.5 rounded-xl border border-border bg-surface p-6">
            <h2 className="text-[17px] font-bold tracking-[-0.02em] text-ink">
              Email <span className="font-medium text-danger">*</span>
            </h2>
            {isGuest ? (
              <>
                <input
                  type="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="rounded-lg border border-border px-[13px] py-[11px] text-[15.5px] outline-none focus:border-primary-light"
                />
                <p className="text-[13.5px] text-muted">
                  We&rsquo;ll email you a link to set a password, so you can sign in and track this order anytime.
                </p>
              </>
            ) : (
              <p className="text-[15.5px] text-ink-dark">{user?.email}</p>
            )}
          </section>

          <section className="flex flex-col gap-3.5 rounded-xl border border-border bg-surface p-6">
            <h2 className="text-[17px] font-bold tracking-[-0.02em] text-ink">Delivery address</h2>

            {addresses && addresses.length > 0 && !addingAddress ? (
              <div className="flex flex-col gap-2.5">
                {addresses.map((addr) => {
                  const selected = effectiveAddressId === addr.id;
                  return (
                    <div
                      key={addr.id}
                      className="flex items-start rounded-[9px] text-[15px]"
                      style={
                        selected
                          ? { border: "1.5px solid var(--color-accent)", background: "var(--color-accent-tint)" }
                          : { border: "1px solid var(--color-border)" }
                      }
                    >
                      <button type="button" onClick={() => setSelectedAddressId(addr.id)} className="flex-1 p-3.5 text-left">
                        <p className="font-bold text-ink-dark">
                          {addr.full_name} · {addr.phone}
                        </p>
                        <p className="text-muted">
                          {addr.address_line}
                          {addr.area ? `, ${addr.area}` : ""}, {addr.city}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteId(addr.id)}
                        className="p-3.5 text-[13.5px] font-bold text-danger"
                      >
                        {t.account.remove}
                      </button>
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setFullName("");
                    setPhone("");
                    setAddressLine("");
                    setArea("");
                    setAddressCity("");
                    setAddingAddress(true);
                  }}
                  className="w-fit text-[14px] font-bold text-accent"
                >
                  + Add a new address
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-3.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    placeholder="Full name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="rounded-lg border border-border px-[13px] py-[11px] text-[15.5px] outline-none focus:border-primary-light"
                  />
                  <input
                    placeholder="Phone number"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="rounded-lg border border-border px-[13px] py-[11px] text-[15.5px] outline-none focus:border-primary-light"
                  />
                </div>
                <input
                  placeholder="Street address, house / flat number"
                  value={addressLine}
                  onChange={(e) => setAddressLine(e.target.value)}
                  className="rounded-lg border border-border px-[13px] py-[11px] text-[15.5px] outline-none focus:border-primary-light"
                />
                <input
                  placeholder="Area / town"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  className="rounded-lg border border-border px-[13px] py-[11px] text-[15.5px] outline-none focus:border-primary-light"
                />
                <div className="flex flex-col gap-1.5">
                  <label className="text-[14px] font-semibold text-muted">
                    City <span className="font-medium text-danger">*</span>
                  </label>
                  <SearchableSelect
                    options={PAKISTAN_CITIES}
                    value={addressCity}
                    onChange={setAddressCity}
                    placeholder="Select your city…"
                  />
                  <p className="text-[13px] text-muted">
                    Delivery charges are calculated for this city at checkout.
                  </p>
                </div>
                {addresses && addresses.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setAddingAddress(false)}
                    className="w-fit text-[14px] font-bold text-primary"
                  >
                    Use a saved address instead
                  </button>
                ) : null}
              </div>
            )}
          </section>

          <section className="flex flex-col gap-3.5 rounded-xl border border-border bg-surface p-6">
            <h2 className="text-[17px] font-bold tracking-[-0.02em] text-ink">Payment method</h2>
            <div className="flex flex-col gap-2.5">
              {PAYMENT_OPTIONS.map((opt) => {
                const selected = paymentMethod === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPaymentMethod(opt.value)}
                    className="flex items-center gap-3 rounded-[9px] p-3.5 text-left"
                    style={
                      selected
                        ? { border: "1.5px solid var(--color-accent)", background: "var(--color-accent-tint)" }
                        : { border: "1px solid var(--color-border)" }
                    }
                  >
                    <span
                      className="h-[18px] w-[18px] shrink-0 rounded-full"
                      style={{
                        border: selected
                          ? "5px solid var(--color-accent)"
                          : "1.5px solid var(--color-border)",
                      }}
                    />
                    <span className="flex flex-col gap-0.5">
                      <span className="text-[15.5px] font-bold text-ink-dark">{opt.label}</span>
                      <span className="text-[13px] text-muted">{opt.sub}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <div className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-6 lg:sticky lg:top-6 lg:self-start">
          <p className="text-[18.5px] font-bold text-ink">{t.checkout.orderSummary}</p>
          <div className="flex flex-col gap-2 border-t border-[#F1EAE6] pt-3.5">
            {items?.map((item) => (
              <div key={item.id} className="flex justify-between text-[14px] text-muted">
                <span>
                  {item.products.name} × {item.quantity}
                </span>
                <span className="font-semibold text-ink-dark">
                  Rs.{" "}
                  {(
                    (item.product_variants?.price_override ?? item.products.price) * item.quantity
                  ).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
          {inKarachi && items && items.length > 0 ? (
            <p
              className={`rounded-lg px-3 py-2 text-[13.5px] font-semibold ${karachiFreeDelivery ? "bg-success-tint text-success" : "bg-accent-tint text-accent"}`}
            >
              {karachiFreeDelivery
                ? `Free delivery in Karachi on orders over Rs. ${KARACHI_FREE_DELIVERY_MIN.toLocaleString()}.`
                : `Add Rs. ${Math.ceil(KARACHI_FREE_DELIVERY_MIN - subtotal).toLocaleString()} more for free delivery in Karachi.`}
            </p>
          ) : null}
          {founderAvailable && items && items.length > 0 ? (
            <div className="flex flex-col gap-2">
              {[
                { founder: false, title: "Standard delivery", sub: "", fee: standardDeliveryFee },
                { founder: true, title: "Hand Deliver By the Founder", sub: "Karachi Applicable only", fee: founderFee },
              ].map((o) => (
                <label
                  key={o.title}
                  className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 ${founderPicked === o.founder ? "border-primary bg-primary-tint" : "border-border-primary"}`}
                >
                  <input
                    type="radio"
                    name="delivery-method"
                    checked={founderPicked === o.founder}
                    onChange={() => setFounderPicked(o.founder)}
                    className="accent-primary"
                  />
                  <span className="flex flex-1 flex-col">
                    <span className="text-[14.5px] font-semibold text-ink-dark">{o.title}</span>
                    {o.sub ? <span className="text-[12.5px] text-muted">{o.sub}</span> : null}
                  </span>
                  <span className="text-[14px] font-semibold text-ink-dark">{deliveryLabel(o.fee)}</span>
                </label>
              ))}
            </div>
          ) : null}
          {deliveryFeesByVendor.length > 1 && !founderDelivery ? (
            <div className="flex flex-col gap-1 border-t border-[#F1EAE6] pt-3">
              <span className="text-[13.5px] font-bold uppercase tracking-[0.04em] text-muted">
                {t.checkout.delivery}
              </span>
              {deliveryFeesByVendor.map((v) => (
                <div key={v.vendorId} className="flex justify-between text-[14px]">
                  <span className="text-muted">{v.storeName}</span>
                  <span className="font-semibold text-ink-dark">
                    {deliveryLabel(v.fee)}
                  </span>
                </div>
              ))}
              <div className="flex justify-between text-[15.5px]">
                <span className="font-semibold text-ink-dark">Total delivery</span>
                <span className={`font-semibold ${deliveryCity ? "text-success" : "text-muted"}`}>
                  {deliveryLabel(deliveryFee)}
                </span>
              </div>
            </div>
          ) : (
            <div className="flex justify-between text-[15.5px]">
              <span className="text-muted">{t.checkout.delivery}</span>
              <span className={`font-semibold ${deliveryCity ? "text-success" : "text-muted"}`}>
                {deliveryLabel(deliveryFee)}
              </span>
            </div>
          )}

          {promotionDiscount > 0 ? (
            <div className="flex justify-between text-[15.5px]">
              <span className="text-muted">{t.checkout.promotion}</span>
              <span className="font-semibold text-accent">
                − Rs. {promotionDiscount.toLocaleString()}
              </span>
            </div>
          ) : null}

          {coupon && !couponAppliesHere ? (
            <p className="text-[13.5px] text-muted">
              {t.checkout.promotionSupersedesCoupon}{" "}
              <span className="font-mono font-bold">{coupon.code}</span>{" "}
              {t.checkout.promotionSupersedesCouponSuffix}
            </p>
          ) : null}

          {couponAppliesHere ? (
            <div className="flex justify-between text-[15.5px]">
              <span className="text-muted">
                {t.checkout.coupon} <span className="font-mono font-bold text-primary">{coupon.code}</span>
              </span>
              <span className="font-semibold text-accent">− Rs. {discount.toLocaleString()}</span>
            </div>
          ) : (
            <div className="flex gap-2">
              <input
                placeholder={t.checkout.couponCode}
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                className="flex-1 rounded-lg border border-border px-3 py-2 text-[15px] outline-none focus:border-primary-light"
              />
              <button
                type="button"
                onClick={applyCoupon}
                className="rounded-lg border border-border bg-white px-3.5 py-2 text-[13.5px] font-bold text-primary"
              >
                {t.checkout.apply}
              </button>
            </div>
          )}
          {couponError ? <p className="text-[13.5px] text-danger">{couponError}</p> : null}

          {gameVoucher ? (
            <div className="flex flex-col gap-0.5">
              <div className="flex justify-between text-[15.5px]">
                <span className="text-muted">
                  Game {gameVoucher.percent}% off{" "}
                  <span className="font-mono font-bold text-primary">{gameVoucher.code}</span>{" "}
                  <button type="button" onClick={() => setGameVoucher(null)} className="text-[12.5px] underline">
                    remove
                  </button>
                </span>
                <span className="font-semibold text-accent">
                  {gameMinMet ? `− Rs. ${gameDiscount.toLocaleString()}` : "—"}
                </span>
              </div>
              {!gameMinMet ? (
                <p className="text-[13px] text-danger">
                  Add products worth Rs. {(gameVoucher.min_order - subtotal).toLocaleString()} more to use this code
                  (minimum Rs. {gameVoucher.min_order.toLocaleString()}).
                </p>
              ) : null}
            </div>
          ) : null}

          {walletBalance > 0 ? (
            <div className="flex flex-col gap-1.5 rounded-lg bg-primary-tint px-3.5 py-3">
              <p className="text-[14px] font-bold text-primary">
                {fill(t.loyalty.walletHave, { value: walletBalance.toLocaleString() })}
              </p>
              <label className="flex cursor-pointer items-center gap-2 text-[15px] text-ink-dark">
                <input type="checkbox" checked={useWallet} onChange={(e) => setUseWallet(e.target.checked)} />
                {fill(t.loyalty.useWallet, { value: Math.min(walletBalance, beforeWallet).toLocaleString() })}
              </label>
            </div>
          ) : loyaltyOn && (loyalty?.balance ?? 0) > 0 ? (
            <p className="rounded-lg bg-primary-tint px-3.5 py-3 text-[13.5px] text-primary">
              {fill(t.loyalty.convertHint, { points: loyalty!.balance.toLocaleString() })}{" "}
              <a href="/account/points" className="font-bold underline">
                {t.loyalty.convertNow}
              </a>
            </p>
          ) : null}

          {walletToUse > 0 ? (
            <div className="flex justify-between text-[15.5px]">
              <span className="text-muted">{t.loyalty.walletPaid}</span>
              <span className="font-semibold text-accent">− Rs. {walletToUse.toLocaleString()}</span>
            </div>
          ) : null}

          <div className="flex justify-between border-t border-[#F1EAE6] pt-3.5 text-lg font-extrabold">
            <span className="text-ink">{t.checkout.total}</span>
            <span className="text-accent">Rs. {total.toLocaleString()}</span>
          </div>
          {pointsToEarn > 0 ? (
            <p className="-mt-1 text-[13.5px] font-semibold text-success">
              ★ {fill(t.loyalty.willEarn, { points: pointsToEarn.toLocaleString() })}
            </p>
          ) : null}
          {error ? <p className="text-[15.5px] text-danger">{error}</p> : null}
          <Button
            className="w-full"
            disabled={!addresses || !items?.length || placeOrderMutation.isPending}
            onClick={() => {
              setError(null);
              placeOrderMutation.mutate();
            }}
          >
            {placeOrderMutation.isPending ? t.checkout.placingOrder : t.checkout.placeOrder}
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={!!pendingDeleteId}
        title={t.account.removeAddressTitle}
        confirmLabel={t.account.remove}
        loading={deleteAddressMutation.isPending}
        onConfirm={() => deleteAddressMutation.mutate(pendingDeleteId!)}
        onCancel={() => setPendingDeleteId(null)}
      />
    </div>
  );
}

function StepIndicator() {
  const steps = [
    { n: 1, label: "Delivery", done: true },
    { n: 2, label: "Payment", done: true },
    { n: 3, label: "Review", done: false },
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-2 sm:gap-x-2.5">
      {steps.map((step, i) => (
        <div key={step.n} className="flex items-center gap-2 sm:gap-2.5">
          <div className="flex items-center gap-2">
            <span
              className="flex h-6 w-6 items-center justify-center rounded-full text-[13.5px] font-bold"
              style={
                step.done
                  ? { background: "var(--color-accent)", color: "#fff" }
                  : { background: "var(--color-border)", color: "var(--color-muted-table)" }
              }
            >
              {step.n}
            </span>
            <span
              className="text-[15px] font-bold"
              style={{ color: step.done ? "var(--color-ink-dark)" : "var(--color-muted-table)" }}
            >
              {step.label}
            </span>
          </div>
          {i < steps.length - 1 ? <span className="h-0.5 w-4 bg-border sm:w-9" /> : null}
        </div>
      ))}
    </div>
  );
}
