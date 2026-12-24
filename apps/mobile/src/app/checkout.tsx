import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import {
  claimGuestAccount,
  createAddress,
  getDefaultDeliveryRateForCity,
  getMyLoyalty,
  getPlatformSettings,
  getVendorDeliveryRatesForCity,
  listActivePromotions,
  listAddresses,
  placeOrder,
  pointsForAmount,
  previewCoupon,
  previewGameVoucher,
  isGameCode,
  toPricingPromotions,
} from "@kmo/shared/api";
import { useAuth } from "@kmo/shared/auth";
import { KARACHI_FREE_DELIVERY_MIN } from "@kmo/shared/lib/delivery";
import { SITE } from "@/lib/catalog";
import { friendlyError } from "@/lib/friendly-error";
import { useLang } from "@/lib/i18n";
import { addressDraft, useCart } from "@/lib/shop";
import { supabase } from "@/lib/supabase";
import { track } from "@/lib/track";
import { C, rs, S } from "@/lib/theme";
import { orderTotals } from "@/lib/totals";
import { AddressFields, addressMissing, EMPTY_ADDRESS, Radio } from "@/ui/address-form";
import { Icon } from "@/ui/icon";
import { Box, Btn, Empty, Failed, Field, Line, Link, Loading, Note, Page, T } from "@/ui/kit";

const EMAIL = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;

export default function Checkout() {
  const router = useRouter();
  const { t } = useLang();
  const { user, profile, loading } = useAuth();
  const qc = useQueryClient();
  const guest = !!user?.is_anonymous;

  const cart = useCart();
  const items = cart.data ?? [];
  const vendorIds = [...new Set(items.map((i) => i.products.vendor_id))];
  // Live reads, not the cached ones used for browsing: this total must be exact.
  const addresses = useQuery({ queryKey: ["addresses", user?.id], queryFn: () => listAddresses(supabase), enabled: !!user });
  const settings = useQuery({ queryKey: ["platform-settings-live"], queryFn: () => getPlatformSettings(supabase), staleTime: 0 });
  const promos = useQuery({ queryKey: ["promotions-live"], queryFn: () => listActivePromotions(supabase, 50), staleTime: 0 });
  const loyalty = useQuery({ queryKey: ["my-loyalty", user?.id], queryFn: () => getMyLoyalty(supabase), enabled: !!user && !guest });

  const [picked, setPicked] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(EMPTY_ADDRESS);
  const [email, setEmail] = useState("");
  const [founderPicked, setFounderPicked] = useState(false);
  const [useWallet, setUseWallet] = useState(false);
  const [code, setCode] = useState("");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const claimed = useRef<string | null>(null);
  // Customer journey: "opened checkout", once per product, when the cart has loaded.
  const checkoutTracked = useRef(false);
  const productIds = [...new Set(items.map((i) => i.products.id))];
  useEffect(() => {
    if (checkoutTracked.current || productIds.length === 0) return;
    checkoutTracked.current = true;
    for (const id of productIds) void track("checkout_view", id);
  }, [productIds.join(",")]);

  // bring back an address typed as a guest before signing in
  useEffect(() => {
    if (!user || guest) return;
    void addressDraft.take().then((d) => {
      if (d) {
        setForm(d);
        setAdding(true);
      }
    });
  }, [user, guest]);
  useEffect(() => {
    if (profile) setForm((f) => (f.fullName || f.phone ? f : { ...f, fullName: profile.full_name ?? "", phone: profile.phone ?? "" }));
  }, [profile]);

  const saved = addresses.data ?? [];
  const isNew = adding || (addresses.isSuccess && saved.length === 0);
  const address = isNew ? null : (saved.find((a) => a.id === picked) ?? saved[0] ?? null);
  const city = (isNew ? form.city : address?.city) || "";

  const vendorRates = useQuery({
    queryKey: ["vendor-rates", vendorIds.join(), city],
    queryFn: () => getVendorDeliveryRatesForCity(supabase, vendorIds, city),
    enabled: !!vendorIds.length && !!city,
  });
  const defaultRate = useQuery({ queryKey: ["default-rate", city], queryFn: () => getDefaultDeliveryRateForCity(supabase, city), enabled: !!city });
  const ratesLoading = vendorRates.isFetching || defaultRate.isFetching;
  const failed = [addresses, settings, promos, vendorRates, defaultRate].filter((q) => q.isError);

  const coupon = useMutation({
    mutationFn: async (c: string) => {
      const found = await previewCoupon(supabase, c);
      if (!found) throw new Error("This code isn't valid or has expired.");
      return found;
    },
  });
  // KMO Bazaar Dash code (GAME-XXXXXX), checked for the signed-in email only.
  const game = useMutation({
    mutationFn: async (c: string) => {
      if (guest && !email.trim()) throw new Error("Enter your email above first (the one you played the game with).");
      const v = await previewGameVoucher(supabase, c, guest ? email : undefined);
      if (!v) throw new Error("This game code doesn't match your email. Use the email you played the game with.");
      if (v.status === "used") throw new Error("This game code has already been used.");
      if (v.status === "expired") throw new Error("This game code has expired.");
      return v;
    },
  });

  const balance = loyalty.data?.wallet_balance ?? 0;
  const sums = orderTotals({
    items,
    promotions: toPricingPromotions(promos.data ?? []),
    city,
    vendorRatesOn: settings.data?.dc_reminder_enabled === true,
    vendorRates: vendorRates.data,
    defaultRate: defaultRate.data,
    founder: { on: settings.data?.founder_delivery_enabled === true, fee: Number(settings.data?.founder_delivery_fee ?? 0), picked: founderPicked },
    coupon: coupon.data,
    game: game.data ?? null,
    wallet: useWallet ? balance : 0,
  });
  const points = loyalty.data?.enabled ? pointsForAmount(sums.earnsOn, loyalty.data.rule) : 0;
  const money = (n: number) => (!city ? t("Select city") : ratesLoading ? "…" : n === 0 ? t("Free") : rs(n));
  const ready = !!items.length && addresses.isSuccess && settings.isSuccess && promos.isSuccess && (!city || (vendorRates.isSuccess && defaultRate.isSuccess && !ratesLoading));

  const order = useMutation({
    mutationFn: async () => {
      if (isNew && addressMissing(form)) throw new Error(t("Please fill in your name, phone, city and address."));
      const mail = email.trim();
      if (guest && !EMAIL.test(mail)) throw new Error(t("Please check your email address, e.g. name@gmail.com"));

      let addressId = address?.id;
      if (isNew) {
        const made = await createAddress(supabase, {
          customer_id: user!.id,
          full_name: form.fullName.trim(),
          phone: form.phone.trim(),
          address_line: form.addressLine.trim(),
          area: form.area.trim(),
          city: form.city,
        });
        // selected now, so trying again doesn't save it twice
        qc.setQueryData<(typeof made)[]>(["addresses", user!.id], (o) => [made, ...(o ?? [])]);
        setPicked(made.id);
        setAdding(false);
        addressId = made.id;
      }
      // game code must match the typed email before the guest becomes an account
      if (guest && game.data && sums.gameMinMet) {
        const v = await previewGameVoucher(supabase, game.data.code, mail);
        if (!v || v.status !== "ok") throw new Error(t("Your game code doesn't match this email. Use the email you played the game with, or remove the code."));
      }
      if (guest && claimed.current !== mail) {
        await claimGuestAccount(supabase, mail, `${SITE}/reset-password`);
        claimed.current = mail;
      }
      return placeOrder(supabase, {
        addressId: addressId!,
        paymentMethod: "cod",
        couponCode: coupon.data?.code,
        gameCode: sums.gameMinMet ? game.data?.code : undefined,
        walletAmount: sums.wallet || undefined,
        deliveryMethod: sums.founder ? "founder" : "standard",
      });
    },
    onSuccess: async (r) => {
      const wasGuest = guest;
      for (const id of productIds) void track("order_placed", id);
      // the guest is a real customer now: pick up the new session
      if (wasGuest) await supabase.auth.refreshSession().catch(() => {});
      void qc.invalidateQueries();
      router.replace({
        pathname: "/done",
        params: { numbers: r.orders.map((o) => o.order_number).join(","), total: String(r.orders.reduce((s, o) => s + Number(o.total), 0)), ...(wasGuest ? { email: email.trim() } : {}) },
      });
    },
    onError: async (e: Error) => {
      // this email already has an account: sign in, with cart and address kept
      if (guest && /error updating user|already (been )?registered/i.test(e.message)) {
        await addressDraft.save(
          address
            ? { fullName: address.full_name, phone: address.phone, addressLine: address.address_line, area: address.area ?? "", city: address.city ?? "" }
            : form,
        );
        router.replace({ pathname: "/login", params: { next: "/checkout", existing: "1", email: email.trim() } });
        return;
      }
      setError(friendlyError(e));
    },
  });

  const place = () => {
    setTried(true);
    setError(null);
    order.mutate();
  };

  if (order.isSuccess || loading || cart.isLoading || (user && addresses.isLoading)) return <Page title={t("Checkout")}><Loading /></Page>;
  if (cart.isError) return <Page title={t("Checkout")}><Failed onRetry={() => void cart.refetch()} /></Page>;
  if (!items.length) {
    return <Page title={t("Checkout")}><Empty title={t("Your cart is empty")} action={t("Start shopping")} onPress={() => router.replace("/")} /></Page>;
  }

  return (
    <Page
      title={t("Checkout")}
      footer={<Btn label={t("Place order")} right={city && !ratesLoading ? rs(sums.total) : undefined} busy={order.isPending} disabled={!ready} onPress={place} style={{ flex: 1 }} />}
    >
      {guest ? (
        <Box title={t("Your email")}>
          <Field
            placeholder="name@gmail.com"
            accessibilityLabel={t("Your email")}
            value={email}
            onChangeText={(v) => { setEmail(v); setError(null); }}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            error={tried && !EMAIL.test(email.trim()) ? t("Please check your email address, e.g. name@gmail.com") : null}
            hint={t("We'll email you a link to set a password, so you can track this order.")}
          />
          <Link label={t("Already have an account? Log in")} onPress={() => router.push({ pathname: "/login", params: { next: "/checkout" } })} />
        </Box>
      ) : null}

      <Box title={t("Deliver to")}>
        {isNew ? (
          <>
            <AddressFields value={form} onChange={(v) => { setForm(v); setError(null); }} showErrors={tried} />
            {saved.length ? <Link label={t("Use a saved address")} onPress={() => setAdding(false)} /> : null}
          </>
        ) : (
          <View style={{ gap: 10 }}>
            {saved.map((a) => (
              <Option key={a.id} on={a.id === address?.id} onPress={() => setPicked(a.id)} title={a.full_name} text={`${[a.address_line, a.area, a.city].filter(Boolean).join(", ")}\n${a.phone}`} />
            ))}
            <Btn kind="soft" icon="plus" label={t("Add a new address")} onPress={() => setAdding(true)} />
          </View>
        )}
      </Box>

      <Box title={t("Delivery")}>
        <View style={{ gap: 10 }}>
          <Option on={!sums.founder} onPress={() => setFounderPicked(false)} title={t("Standard delivery")} text={t("3 to 5 working days")} right={money(sums.standardDelivery)} />
          {sums.founderAvailable ? (
            <Option on={sums.founder} onPress={() => setFounderPicked(true)} title={t("Hand delivered by the founder")} text={t("Karachi only")} right={money(Number(settings.data?.founder_delivery_fee ?? 0))} />
          ) : null}
          {sums.karachi && !sums.karachiFree ? (
            <T w="s" z={14} c={C.acc}>{t("Add {n} more for free delivery in Karachi", { n: rs(KARACHI_FREE_DELIVERY_MIN - sums.subtotal) })}</T>
          ) : null}
        </View>
      </Box>

      <Box title={t("Payment")}>
        <View style={[S.row, { gap: 13 }]}>
          <Icon n="cash" c={C.acc} />
          <View style={S.flex}>
            <T w="b">{t("Cash on delivery")}</T>
            <T z={13} c={C.mut}>{t("Pay the rider when your order arrives")}</T>
          </View>
        </View>
        {balance > 0 ? (
          <Pressable accessibilityRole="switch" accessibilityState={{ checked: useWallet }} onPress={() => setUseWallet(!useWallet)} style={[S.row, { gap: 12, borderTopWidth: 1, borderTopColor: C.line, marginTop: 12, paddingTop: 12, minHeight: 50 }]}>
            <Icon n="wallet" />
            <View style={S.flex}>
              <T w="b">{t("Use KMO wallet")}</T>
              <T z={13} c={C.mut}>{t("You have {n}", { n: rs(balance) })}</T>
            </View>
            <View style={{ width: 48, height: 28, borderRadius: 14, padding: 3, backgroundColor: useWallet ? C.pri : "#cfc3d9", alignItems: useWallet ? "flex-end" : "flex-start" }}>
              <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: C.white }} />
            </View>
          </Pressable>
        ) : null}
      </Box>

      <Box title={t("Coupon")}>
        {coupon.data ? (
          <View style={{ gap: 8 }}>
            <View style={S.between}>
              <T w="b" style={S.flex}>{coupon.data.code}</T>
              <Link label={t("Remove")} onPress={() => { coupon.reset(); setCode(""); }} />
            </View>
            {sums.couponBlocked ? <Note>{t("A better offer is already on for this store, so the coupon isn't needed.")}</Note> : null}
            {sums.couponUnused ? <Note>{t("This coupon is for a store that isn't in your cart.")}</Note> : null}
          </View>
        ) : (
          <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
            <View style={S.flex}>
              <Field placeholder={t("Coupon code")} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} error={coupon.isError ? t(friendlyError(coupon.error)) : game.isError ? t(friendlyError(game.error)) : null} />
            </View>
            <Btn kind="soft" label={t("Apply")} busy={coupon.isPending || game.isPending} disabled={!code.trim()} onPress={() => { const c = code.trim().toUpperCase(); if (isGameCode(c)) { coupon.reset(); game.mutate(c, { onSuccess: () => setCode("") }); } else { game.reset(); coupon.mutate(c); } }} style={{ minHeight: 50 }} />
          </View>
        )}
        {game.data ? (
          <View style={{ gap: 6, marginTop: 8 }}>
            <View style={S.between}>
              <T w="b" style={S.flex}>{game.data.code} · {game.data.percent}%</T>
              <Link label={t("Remove")} onPress={() => game.reset()} />
            </View>
            {!sums.gameMinMet ? <Note>{t("Game code works on orders of Rs.{n} or more.", { n: game.data.min_order.toLocaleString() })}</Note> : null}
          </View>
        ) : null}
      </Box>

      <Box title={t("Order summary")}>
        {items.map((i) => (
          <T key={i.id} z={14} c={C.mut} numberOfLines={1}>{i.quantity} × {i.products.name}{i.product_variants ? ` (${i.product_variants.option_value})` : ""}</T>
        ))}
        <View style={{ height: 8 }} />
        <Line k={t("Subtotal")} v={rs(sums.subtotal)} />
        <Line k={t("Delivery")} v={money(sums.delivery)} />
        {sums.promotion ? <Line k={t("Offer")} v={`- ${rs(sums.promotion)}`} color={C.ok} /> : null}
        {sums.coupon ? <Line k={t("Coupon")} v={`- ${rs(sums.coupon)}`} color={C.ok} /> : null}
        {sums.game ? <Line k={t("Game discount")} v={`- ${rs(sums.game)}`} color={C.ok} /> : null}
        {sums.wallet ? <Line k={t("KMO wallet")} v={`- ${rs(sums.wallet)}`} color={C.ok} /> : null}
        <Line strong k={t("Total")} v={city && ratesLoading ? "…" : rs(sums.total)} />
        {sums.stores.length > 1 ? <T z={13} c={C.mut} style={{ marginTop: 8 }}>{t("Your items come from {n} stores, so they may arrive separately.", { n: sums.stores.length })}</T> : null}
        {points ? <T w="s" z={14} c={C.ok} style={{ marginTop: 8 }}>{t("You'll get {n} points when this is delivered", { n: points })}</T> : null}
      </Box>
      {failed.length ? (
        <>
          <Note kind="bad">{t("Couldn't load the delivery charges. Please check your internet.")}</Note>
          <Btn kind="line" label={t("Try again")} onPress={() => failed.forEach((q) => void q.refetch())} />
        </>
      ) : null}
      {error ? <Note kind="bad">{t(error)}</Note> : null}
    </Page>
  );
}

function Option({ on, onPress, title, text, right }: { on: boolean; onPress: () => void; title: string; text: string; right?: string }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={[S.row, { gap: 12, borderRadius: 18, padding: 13, borderWidth: 1.5, borderColor: on ? C.pri : C.line, backgroundColor: on ? C.tint : C.white }]}
    >
      <Radio on={on} />
      <View style={S.flex}>
        <T w="b">{title}</T>
        <T z={13} c={C.mut}>{text}</T>
      </View>
      {right ? <T w="b" z={14} c={C.pri}>{right}</T> : null}
    </Pressable>
  );
}
