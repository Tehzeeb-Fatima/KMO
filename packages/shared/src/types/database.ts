/**
 * Hand-maintained until the schema stabilizes. Once migrations settle,
 * regenerate with:
 *   pnpm dlx supabase gen types typescript --project-id igjrtfgnlvepemdehbdn > packages/shared/src/types/database.ts
 */
export type Json = string | number | boolean | null | { [key: string]: Json } | Json[];

export type UserRole = "customer" | "vendor" | "admin" | "staff";
export type VendorVerificationStatus = "pending" | "approved" | "rejected" | "suspended";
export type VendorTier = "bronze" | "silver" | "gold";
export type LoyaltyLedgerKind =
  | "earn"
  | "redeem"
  | "reverse_earn"
  | "refund_redeem"
  | "adjust"
  | "expire"
  | "bonus"
  | "reverse_bonus"
  | "milestone"
  | "reverse_milestone"
  | "convert"
  | "refund_convert"
  | "referral";

export type WeekDay = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export const WEEK_DAYS: { key: WeekDay; label: string }[] = [
  { key: "mon", label: "Monday" },
  { key: "tue", label: "Tuesday" },
  { key: "wed", label: "Wednesday" },
  { key: "thu", label: "Thursday" },
  { key: "fri", label: "Friday" },
  { key: "sat", label: "Saturday" },
  { key: "sun", label: "Sunday" },
];

/**
 * Freeform per-day hours text (e.g. "11:00 AM – 9:00 PM", "Closed", or a
 * split shift "11:00 AM – 1:00 PM, 3:00 – 9:00 PM") — matches the exact
 * display format used in the vendor dashboard mockup's Store hours list.
 */
export type BusinessHours = Partial<Record<WeekDay, string>>;

export interface VendorPolicies {
  shipping?: string;
  refunds?: string;
}

export type ProductStatus = "draft" | "published" | "pending" | "archived";
export type OrderStatus =
  | "pending"
  | "confirmed"
  | "processing"
  | "ready_to_ship"
  | "shipped"
  | "out_for_delivery"
  | "delivered"
  | "cancelled"
  | "returned";
export type PaymentMethod = "cod" | "card" | "jazzcash" | "easypaisa";
export type PayoutStatus = "pending" | "paid";
export type ReturnStatus = "requested" | "approved" | "rejected" | "processing" | "resolved";
export type DiscountType = "percentage" | "fixed";
export type CouponStatus = "active" | "disabled";
/** "Shop Rs. spend_pkr in one checkout, get `points`" — admin sets up to 3. */
export interface LoyaltySpendTier {
  spend_pkr: number;
  points: number;
}

export type CourierBookingStatus ="not_requested" | "pending_review" | "rejected" | "booked";

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string | null;
          phone: string | null;
          role: UserRole;
          pending_vendor: boolean;
          admin_modules: string[];
          created_at: string;
        };
        Insert: {
          id: string;
          full_name?: string | null;
          phone?: string | null;
          role?: UserRole;
          pending_vendor?: boolean;
          admin_modules?: string[];
          created_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string | null;
          phone?: string | null;
          role?: UserRole;
          pending_vendor?: boolean;
          admin_modules?: string[];
          created_at?: string;
        };
        Relationships: [];
      };
      vendors: {
        Row: {
          id: string;
          owner_id: string;
          store_name: string;
          slug: string;
          logo_url: string | null;
          cover_url: string | null;
          description: string | null;
          phone: string | null;
          address: string | null;
          area: string | null;
          verification_status: VendorVerificationStatus;
          is_on_vacation: boolean;
          vacation_message: string | null;
          policies: VendorPolicies;
          business_hours: BusinessHours;
          commission_rate: number | null;
          loyalty_tier: VendorTier | null;
          referred_by_vendor_id: string | null;
          preferred_courier: string | null;
          preferred_courier_id: string | null;
          courier_connected: boolean;
          courier_popup_ready: boolean;
          dc_reminder_acknowledged: boolean;
          membership_started_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          owner_id: string;
          store_name: string;
          slug: string;
          logo_url?: string | null;
          cover_url?: string | null;
          description?: string | null;
          phone?: string | null;
          address?: string | null;
          area?: string | null;
          verification_status?: VendorVerificationStatus;
          is_on_vacation?: boolean;
          vacation_message?: string | null;
          policies?: VendorPolicies;
          business_hours?: BusinessHours;
          commission_rate?: number | null;
          loyalty_tier?: VendorTier | null;
          referred_by_vendor_id?: string | null;
          preferred_courier?: string | null;
          preferred_courier_id?: string | null;
          courier_connected?: boolean;
          courier_popup_ready?: boolean;
          dc_reminder_acknowledged?: boolean;
          membership_started_at?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          store_name?: string;
          slug?: string;
          logo_url?: string | null;
          cover_url?: string | null;
          description?: string | null;
          phone?: string | null;
          address?: string | null;
          area?: string | null;
          verification_status?: VendorVerificationStatus;
          is_on_vacation?: boolean;
          vacation_message?: string | null;
          policies?: VendorPolicies;
          business_hours?: BusinessHours;
          commission_rate?: number | null;
          loyalty_tier?: VendorTier | null;
          referred_by_vendor_id?: string | null;
          preferred_courier?: string | null;
          preferred_courier_id?: string | null;
          courier_connected?: boolean;
          courier_popup_ready?: boolean;
          dc_reminder_acknowledged?: boolean;
          membership_started_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      vendor_courier_accounts: {
        Row: {
          vendor_id: string;
          pending_password: string | null;
          api_token: string | null;
          courier_merchant_id: string | null;
          connected_at: string | null;
          created_at: string;
        };
        Insert: {
          vendor_id: string;
          pending_password?: string | null;
          api_token?: string | null;
          courier_merchant_id?: string | null;
          connected_at?: string | null;
          created_at?: string;
        };
        Update: {
          vendor_id?: string;
          pending_password?: string | null;
          api_token?: string | null;
          courier_merchant_id?: string | null;
          connected_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      couriers: {
        Row: {
          id: string;
          name: string;
          is_active: boolean;
          tax_percent: number;
          fuel_charge_percent: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          is_active?: boolean;
          tax_percent?: number;
          fuel_charge_percent?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          is_active?: boolean;
          tax_percent?: number;
          fuel_charge_percent?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      vendor_delivery_rates: {
        Row: {
          id: string;
          vendor_id: string;
          city: string;
          fee: number;
          free_delivery_threshold: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          vendor_id: string;
          city: string;
          fee: number;
          free_delivery_threshold?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          vendor_id?: string;
          city?: string;
          fee?: number;
          free_delivery_threshold?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      default_delivery_rates: {
        Row: {
          id: string;
          city: string;
          fee: number;
          free_delivery_threshold: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          city: string;
          fee: number;
          free_delivery_threshold?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          city?: string;
          fee?: number;
          free_delivery_threshold?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      delivery_fee_caps: {
        Row: {
          id: string;
          vendor_id: string | null;
          city: string;
          max_fee: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          vendor_id?: string | null;
          city: string;
          max_fee: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          vendor_id?: string | null;
          city?: string;
          max_fee?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      courier_rate_slabs: {
        Row: {
          id: string;
          courier_id: string;
          vendor_id: string | null;
          city: string;
          min_weight_kg: number;
          max_weight_kg: number | null;
          fee: number;
          tax_percent: number;
          fuel_charge_percent: number;
          additional_per_kg: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          courier_id: string;
          vendor_id?: string | null;
          city: string;
          min_weight_kg: number;
          max_weight_kg?: number | null;
          fee: number;
          tax_percent?: number;
          fuel_charge_percent?: number;
          additional_per_kg?: number | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          courier_id?: string;
          vendor_id?: string | null;
          city?: string;
          min_weight_kg?: number;
          max_weight_kg?: number | null;
          fee?: number;
          tax_percent?: number;
          fuel_charge_percent?: number;
          additional_per_kg?: number | null;
          created_at?: string;
        };
        Relationships: [];
      };
      categories: {
        Row: {
          id: string;
          name: string;
          slug: string;
          parent_id: string | null;
          commission_rate: number | null;
          image_url: string | null;
          show_on_homepage: boolean;
          homepage_order: number;
          icon: string | null;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          parent_id?: string | null;
          commission_rate?: number | null;
          image_url?: string | null;
          show_on_homepage?: boolean;
          homepage_order?: number;
          icon?: string | null;
          sort_order?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          icon?: string | null;
          show_on_homepage?: boolean;
          homepage_order?: number;
          parent_id?: string | null;
          commission_rate?: number | null;
          image_url?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      vendor_follows: {
        Row: {
          customer_id: string;
          vendor_id: string;
          created_at: string;
        };
        Insert: {
          customer_id: string;
          vendor_id: string;
          created_at?: string;
        };
        Update: {
          customer_id?: string;
          vendor_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      vendor_categories: {
        Row: {
          vendor_id: string;
          category_id: string;
          created_at: string;
        };
        Insert: {
          vendor_id: string;
          category_id: string;
          created_at?: string;
        };
        Update: {
          vendor_id?: string;
          category_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          id: string;
          recipient_id: string | null;
          recipient_role: string | null;
          type: string;
          title: string;
          body: string | null;
          link: string | null;
          read_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          recipient_id?: string | null;
          recipient_role?: string | null;
          type: string;
          title: string;
          body?: string | null;
          link?: string | null;
          read_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          recipient_id?: string | null;
          recipient_role?: string | null;
          type?: string;
          title?: string;
          body?: string | null;
          link?: string | null;
          read_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      loyalty_conversion_requests: {
        Row: {
          id: string;
          customer_id: string;
          points: number;
          point_value: number;
          amount_pkr: number;
          status: "pending" | "approved" | "rejected";
          review_note: string | null;
          reviewed_by: string | null;
          reviewed_at: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      wallet_ledger: {
        Row: {
          id: string;
          customer_id: string;
          amount: number;
          kind: "conversion" | "spend" | "refund_spend";
          conversion_id: string | null;
          order_id: string | null;
          checkout_group: string | null;
          note: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      loyalty_milestone_awards: {
        Row: {
          id: string;
          customer_id: string;
          spend_pkr: number;
          points: number;
          order_id: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          id: string;
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          endpoint?: string;
          p256dh?: string;
          auth?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      product_categories: {
        Row: {
          product_id: string;
          category_id: string;
          created_at: string;
        };
        Insert: {
          product_id: string;
          category_id: string;
          created_at?: string;
        };
        Update: {
          product_id?: string;
          category_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      products: {
        Row: {
          id: string;
          vendor_id: string;
          category_id: string | null;
          category_reviewed_id: string | null;
          name: string;
          slug: string;
          description: string | null;
          description_ur: string | null;
          video_url: string | null;
          price: number;
          compare_at_price: number | null;
          paused_sale_price: number | null;
          sold_badge: number | null;
          admin_rating: number | null;
          admin_rating_count: number | null;
          review_count: number;
          review_sum: number;
          sku: string | null;
          stock_quantity: number | null;
          status: ProductStatus;
          brand: string | null;
          tags: string[];
          weight_grams: number | null;
          low_stock_threshold: number;
          seo_title: string | null;
          seo_description: string | null;
          has_360_view: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          vendor_id: string;
          category_id?: string | null;
          category_reviewed_id?: string | null;
          name: string;
          slug: string;
          description?: string | null;
          description_ur?: string | null;
          video_url?: string | null;
          price: number;
          compare_at_price?: number | null;
          sku?: string | null;
          stock_quantity?: number | null;
          status?: ProductStatus;
          brand?: string | null;
          tags?: string[];
          weight_grams?: number | null;
          low_stock_threshold?: number;
          seo_title?: string | null;
          seo_description?: string | null;
          has_360_view?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          vendor_id?: string;
          category_id?: string | null;
          category_reviewed_id?: string | null;
          name?: string;
          slug?: string;
          description?: string | null;
          description_ur?: string | null;
          video_url?: string | null;
          price?: number;
          compare_at_price?: number | null;
          sold_badge?: number | null;
          admin_rating?: number | null;
          admin_rating_count?: number | null;
          sku?: string | null;
          stock_quantity?: number | null;
          status?: ProductStatus;
          brand?: string | null;
          tags?: string[];
          weight_grams?: number | null;
          low_stock_threshold?: number;
          seo_title?: string | null;
          seo_description?: string | null;
          has_360_view?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      product_360_images: {
        Row: {
          id: string;
          product_id: string;
          /** null = the spin shown for every colour. */
          variant_id: string | null;
          angle_index: number;
          url: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          product_id: string;
          variant_id?: string | null;
          angle_index: number;
          url: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          product_id?: string;
          variant_id?: string | null;
          angle_index?: number;
          url?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      product_images: {
        Row: {
          id: string;
          product_id: string;
          /** null = shown for every colour. */
          variant_id: string | null;
          url: string;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          product_id: string;
          variant_id?: string | null;
          url: string;
          sort_order?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          product_id?: string;
          variant_id?: string | null;
          url?: string;
          sort_order?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      product_variants: {
        Row: {
          id: string;
          product_id: string;
          option_name: string;
          option_value: string;
          price_override: number | null;
          stock_quantity: number | null;
          sku: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          product_id: string;
          option_name: string;
          option_value: string;
          price_override?: number | null;
          stock_quantity?: number | null;
          sku?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          product_id?: string;
          option_name?: string;
          option_value?: string;
          price_override?: number | null;
          stock_quantity?: number | null;
          sku?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      addresses: {
        Row: {
          id: string;
          customer_id: string;
          label: string;
          full_name: string;
          phone: string;
          address_line: string;
          area: string | null;
          city: string;
          is_default: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          customer_id: string;
          label?: string;
          full_name: string;
          phone: string;
          address_line: string;
          area?: string | null;
          city?: string;
          is_default?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          customer_id?: string;
          label?: string;
          full_name?: string;
          phone?: string;
          address_line?: string;
          area?: string | null;
          city?: string;
          is_default?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      cart_items: {
        Row: {
          id: string;
          customer_id: string;
          product_id: string;
          variant_id: string | null;
          quantity: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          customer_id: string;
          product_id: string;
          variant_id?: string | null;
          quantity?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          customer_id?: string;
          product_id?: string;
          variant_id?: string | null;
          quantity?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      orders: {
        Row: {
          deleted_at: string | null;
          id: string;
          checkout_group: string;
          order_number: string;
          customer_id: string;
          vendor_id: string;
          address_id: string | null;
          ship_name: string | null;
          ship_phone: string | null;
          ship_address_line: string | null;
          ship_area: string | null;
          ship_city: string | null;
          loyalty_points_redeemed: number;
          loyalty_discount_amount: number;
          loyalty_points_to_earn: number;
          loyalty_rule_id: string | null;
          loyalty_points_awarded: boolean;
          loyalty_redeem_refunded: boolean;
          wallet_amount_used: number;
          wallet_refunded: boolean;
          delivery_method: string;
          payment_method: PaymentMethod;
          status: OrderStatus;
          subtotal: number;
          delivery_fee: number;
          total: number;
          commission_rate: number;
          commission_amount: number;
          net_amount: number;
          payout_id: string | null;
          coupon_code: string | null;
          discount_amount: number;
          promotion_id: string | null;
          promotion_discount_amount: number;
          promotion_kmo_funded_amount: number;
          promotion_vendor_funded_amount: number;
          courier_booking_status: CourierBookingStatus;
          courier_tracking_id: string | null;
          courier_booking_id: string | null;
          courier_rejection_note: string | null;
          courier_requested_at: string | null;
          courier_approved_at: string | null;
          courier_live_status: string | null;
          courier_partner_tracking_id: string | null;
          dropship_order_id: string | null;
          courier_expected_delivery: string | null;
          created_at: string;
        };
        Insert: {
          deleted_at?: string | null;
          id?: string;
          checkout_group?: string;
          order_number: string;
          customer_id: string;
          vendor_id: string;
          address_id?: string | null;
          ship_name?: string | null;
          ship_phone?: string | null;
          ship_address_line?: string | null;
          ship_area?: string | null;
          ship_city?: string | null;
          loyalty_points_redeemed?: number;
          loyalty_discount_amount?: number;
          loyalty_points_to_earn?: number;
          loyalty_rule_id?: string | null;
          loyalty_points_awarded?: boolean;
          loyalty_redeem_refunded?: boolean;
          wallet_amount_used?: number;
          wallet_refunded?: boolean;
          payment_method?: PaymentMethod;
          status?: OrderStatus;
          subtotal: number;
          delivery_fee?: number;
          total: number;
          commission_rate?: number;
          commission_amount?: number;
          net_amount?: number;
          payout_id?: string | null;
          coupon_code?: string | null;
          discount_amount?: number;
          promotion_id?: string | null;
          promotion_discount_amount?: number;
          promotion_kmo_funded_amount?: number;
          promotion_vendor_funded_amount?: number;
          courier_booking_status?: CourierBookingStatus;
          courier_tracking_id?: string | null;
          courier_booking_id?: string | null;
          courier_rejection_note?: string | null;
          courier_requested_at?: string | null;
          courier_approved_at?: string | null;
          courier_live_status?: string | null;
          courier_expected_delivery?: string | null;
          created_at?: string;
        };
        Update: {
          deleted_at?: string | null;
          id?: string;
          checkout_group?: string;
          order_number?: string;
          customer_id?: string;
          vendor_id?: string;
          address_id?: string | null;
          ship_name?: string | null;
          ship_phone?: string | null;
          ship_address_line?: string | null;
          ship_area?: string | null;
          ship_city?: string | null;
          loyalty_points_redeemed?: number;
          loyalty_discount_amount?: number;
          loyalty_points_to_earn?: number;
          loyalty_rule_id?: string | null;
          loyalty_points_awarded?: boolean;
          loyalty_redeem_refunded?: boolean;
          wallet_amount_used?: number;
          wallet_refunded?: boolean;
          payment_method?: PaymentMethod;
          status?: OrderStatus;
          subtotal?: number;
          delivery_fee?: number;
          total?: number;
          commission_rate?: number;
          commission_amount?: number;
          net_amount?: number;
          payout_id?: string | null;
          coupon_code?: string | null;
          discount_amount?: number;
          promotion_id?: string | null;
          promotion_discount_amount?: number;
          promotion_kmo_funded_amount?: number;
          promotion_vendor_funded_amount?: number;
          courier_booking_status?: CourierBookingStatus;
          courier_tracking_id?: string | null;
          courier_booking_id?: string | null;
          courier_rejection_note?: string | null;
          courier_requested_at?: string | null;
          courier_approved_at?: string | null;
          courier_live_status?: string | null;
          courier_expected_delivery?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      order_items: {
        Row: {
          id: string;
          order_id: string;
          product_id: string | null;
          variant_id: string | null;
          product_name: string;
          variant_label: string | null;
          unit_price: number;
          vendor_unit_price: number | null;
          quantity: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          order_id: string;
          product_id?: string | null;
          variant_id?: string | null;
          product_name: string;
          variant_label?: string | null;
          unit_price: number;
          vendor_unit_price?: number | null;
          quantity: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          order_id?: string;
          product_id?: string | null;
          variant_id?: string | null;
          product_name?: string;
          variant_label?: string | null;
          unit_price?: number;
          vendor_unit_price?: number | null;
          quantity?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      banners: {
        Row: {
          id: string;
          image_url: string;
          image_url_ur: string | null;
          image_url_mobile: string | null;
          image_url_mobile_ur: string | null;
          placement: string;
          link_area_mobile: Json | null;
          link_area_mobile_ur: Json | null;
          extra_links: Json | null;
          link_area: Json | null;
          link_area_ur: Json | null;
          title: string | null;
          link_url: string | null;
          sort_order: number;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          link_area?: Json | null;
          link_area_ur?: Json | null;
          image_url_ur?: string | null;
          image_url_mobile?: string | null;
          image_url_mobile_ur?: string | null;
          placement?: string;
          link_area_mobile?: Json | null;
          link_area_mobile_ur?: Json | null;
          extra_links?: Json | null;
          image_url: string;
          title?: string | null;
          link_url?: string | null;
          sort_order?: number;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          link_area?: Json | null;
          link_area_ur?: Json | null;
          image_url_ur?: string | null;
          image_url_mobile?: string | null;
          image_url_mobile_ur?: string | null;
          placement?: string;
          link_area_mobile?: Json | null;
          link_area_mobile_ur?: Json | null;
          extra_links?: Json | null;
          image_url?: string;
          title?: string | null;
          link_url?: string | null;
          sort_order?: number;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      testimonials: {
        Row: {
          id: string;
          name: string;
          area: string | null;
          quote: string;
          sort_order: number;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          area?: string | null;
          quote: string;
          sort_order?: number;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          area?: string | null;
          quote?: string;
          sort_order?: number;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      platform_settings: {
        Row: {
          id: boolean;
          default_commission_rate: number;
          delivery_zones: string[];
          maintenance_mode: boolean;
          vendor_membership_fee: number;
          vendor_free_trial_months: number;
          commission_free_months: number;
          loyalty_enabled: boolean;
          loyalty_point_value: number;
          loyalty_min_redeem_points: number;
          loyalty_max_redeem_percent: number;
          loyalty_expiry_months: number;
          loyalty_repeat_every: number;
          loyalty_repeat_bonus_points: number;
          loyalty_referrer_points: number;
          loyalty_referee_points: number;
          loyalty_spend_tiers: LoyaltySpendTier[];
          vendor_tier_benefits: { bronze: string; silver: string; gold: string };
          vendor_agreement_title: string;
          vendor_agreement_body: string;
          vendor_of_week_id: string | null;
          vendor_of_week_image_url: string | null;
          bottom_category_id: string | null;
          show_hero_boxes: boolean;
          show_testimonials: boolean;
          default_delivery_fee: number | null;
          free_delivery_threshold: number | null;
          whatsapp_number: string | null;
          dc_reminder_enabled: boolean;
          founder_delivery_enabled: boolean;
          home_deal_links: string[];
          app_slider_links: string[];
          founder_delivery_fee: number;
          product_discounts_enabled: boolean;
          sale_tag_text: string | null;
          dc_info_popup_enabled: boolean;
          updated_at: string;
        };
        Insert: {
          id?: boolean;
          default_commission_rate?: number;
          delivery_zones?: string[];
          maintenance_mode?: boolean;
          vendor_membership_fee?: number;
          vendor_free_trial_months?: number;
          commission_free_months?: number;
          loyalty_enabled?: boolean;
          loyalty_point_value?: number;
          loyalty_min_redeem_points?: number;
          loyalty_max_redeem_percent?: number;
          loyalty_expiry_months?: number;
          loyalty_repeat_every?: number;
          loyalty_repeat_bonus_points?: number;
          loyalty_referrer_points?: number;
          loyalty_referee_points?: number;
          loyalty_spend_tiers?: LoyaltySpendTier[];
          vendor_tier_benefits?: { bronze: string; silver: string; gold: string };
          vendor_agreement_title?: string;
          vendor_agreement_body?: string;
          vendor_of_week_id?: string | null;
          vendor_of_week_image_url?: string | null;
          bottom_category_id?: string | null;
          show_hero_boxes?: boolean;
          show_testimonials?: boolean;
          default_delivery_fee?: number | null;
          free_delivery_threshold?: number | null;
          whatsapp_number?: string | null;
          dc_reminder_enabled?: boolean;
          founder_delivery_enabled?: boolean;
          home_deal_links?: string[];
          app_slider_links?: string[];
          founder_delivery_fee?: number;
          sale_tag_text?: string | null;
          dc_info_popup_enabled?: boolean;
          updated_at?: string;
        };
        Update: {
          id?: boolean;
          default_commission_rate?: number;
          delivery_zones?: string[];
          maintenance_mode?: boolean;
          vendor_membership_fee?: number;
          vendor_free_trial_months?: number;
          commission_free_months?: number;
          loyalty_enabled?: boolean;
          loyalty_point_value?: number;
          loyalty_min_redeem_points?: number;
          loyalty_max_redeem_percent?: number;
          loyalty_expiry_months?: number;
          loyalty_repeat_every?: number;
          loyalty_repeat_bonus_points?: number;
          loyalty_referrer_points?: number;
          loyalty_referee_points?: number;
          loyalty_spend_tiers?: LoyaltySpendTier[];
          vendor_tier_benefits?: { bronze: string; silver: string; gold: string };
          vendor_agreement_title?: string;
          vendor_agreement_body?: string;
          vendor_of_week_id?: string | null;
          vendor_of_week_image_url?: string | null;
          bottom_category_id?: string | null;
          show_hero_boxes?: boolean;
          show_testimonials?: boolean;
          default_delivery_fee?: number | null;
          free_delivery_threshold?: number | null;
          whatsapp_number?: string | null;
          dc_reminder_enabled?: boolean;
          founder_delivery_enabled?: boolean;
          home_deal_links?: string[];
          app_slider_links?: string[];
          founder_delivery_fee?: number;
          sale_tag_text?: string | null;
          dc_info_popup_enabled?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      loyalty_earn_rules: {
        Row: {
          id: string;
          name: string;
          spend_pkr: number;
          points: number;
          starts_at: string;
          ends_at: string | null;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          spend_pkr: number;
          points: number;
          starts_at: string;
          ends_at?: string | null;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          spend_pkr?: number;
          points?: number;
          starts_at?: string;
          ends_at?: string | null;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      loyalty_ledger: {
        Row: {
          id: string;
          customer_id: string;
          points: number;
          kind: LoyaltyLedgerKind;
          order_id: string | null;
          checkout_group: string | null;
          note: string | null;
          created_by: string | null;
          created_at: string;
          expires_at: string | null;
        };
        Insert: {
          id?: string;
          customer_id: string;
          points: number;
          kind: LoyaltyLedgerKind;
          order_id?: string | null;
          checkout_group?: string | null;
          note?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          points?: number;
          note?: string | null;
        };
        Relationships: [];
      };
      product_costs: {
        Row: { product_id: string; vendor_price: number; updated_at: string };
        Insert: { product_id: string; vendor_price: number; updated_at?: string };
        Update: { vendor_price?: number; updated_at?: string };
        Relationships: [];
      };
      payouts: {
        Row: {
          id: string;
          vendor_id: string;
          amount: number;
          status: PayoutStatus;
          transaction_reference: string | null;
          notes: string | null;
          payout_date: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          vendor_id: string;
          amount: number;
          status?: PayoutStatus;
          transaction_reference?: string | null;
          notes?: string | null;
          payout_date?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          vendor_id?: string;
          amount?: number;
          status?: PayoutStatus;
          transaction_reference?: string | null;
          notes?: string | null;
          payout_date?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      vendor_membership_charges: {
        Row: {
          id: string;
          vendor_id: string;
          period_start: string;
          period_end: string;
          amount: number;
          status: "due" | "paid" | "waived";
          paid_at: string | null;
          notes: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          vendor_id: string;
          period_start: string;
          period_end: string;
          amount: number;
          status?: "due" | "paid" | "waived";
          paid_at?: string | null;
          notes?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          vendor_id?: string;
          period_start?: string;
          period_end?: string;
          amount?: number;
          status?: "due" | "paid" | "waived";
          paid_at?: string | null;
          notes?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      price_change_requests: {
        Row: {
          id: string;
          client_ref: string;
          product_id: string;
          old_price: number;
          old_compare_at_price: number | null;
          new_price: number;
          new_compare_at_price: number | null;
          note: string | null;
          noted_at: string;
          submitted_by: string;
          submitted_at: string;
          status: "pending" | "approved" | "rejected";
          reviewed_by: string | null;
          reviewed_at: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      reviews: {
        Row: {
          id: string;
          product_id: string;
          customer_id: string;
          order_item_id: string | null;
          rating: number;
          body: string | null;
          vendor_reply: string | null;
          vendor_reply_at: string | null;
          is_flagged: boolean;
          flag_reason: string | null;
          reviewer_name: string | null;
          status: "pending" | "approved" | "rejected";
          reviewed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          product_id: string;
          customer_id: string;
          order_item_id?: string | null;
          rating: number;
          body?: string | null;
          vendor_reply?: string | null;
          vendor_reply_at?: string | null;
          is_flagged?: boolean;
          flag_reason?: string | null;
          reviewer_name?: string | null;
          status?: "pending" | "approved" | "rejected";
          reviewed_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          product_id?: string;
          customer_id?: string;
          order_item_id?: string | null;
          rating?: number;
          body?: string | null;
          vendor_reply?: string | null;
          vendor_reply_at?: string | null;
          is_flagged?: boolean;
          flag_reason?: string | null;
          reviewer_name?: string | null;
          status?: "pending" | "approved" | "rejected";
          reviewed_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      wishlist_items: {
        Row: {
          id: string;
          customer_id: string;
          product_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          customer_id: string;
          product_id: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          customer_id?: string;
          product_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      returns: {
        Row: {
          id: string;
          order_id: string;
          order_item_id: string | null;
          customer_id: string;
          reason: string;
          photos: string[];
          status: ReturnStatus;
          admin_notes: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          order_id: string;
          order_item_id?: string | null;
          customer_id: string;
          reason: string;
          photos?: string[];
          status?: ReturnStatus;
          admin_notes?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          order_id?: string;
          order_item_id?: string | null;
          customer_id?: string;
          reason?: string;
          photos?: string[];
          status?: ReturnStatus;
          admin_notes?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      coupons: {
        Row: {
          id: string;
          vendor_id: string;
          code: string;
          description: string | null;
          discount_type: DiscountType;
          amount: number;
          expires_at: string | null;
          status: CouponStatus;
          created_at: string;
        };
        Insert: {
          id?: string;
          vendor_id: string;
          code: string;
          description?: string | null;
          discount_type?: DiscountType;
          amount: number;
          expires_at?: string | null;
          status?: CouponStatus;
          created_at?: string;
        };
        Update: {
          id?: string;
          vendor_id?: string;
          code?: string;
          description?: string | null;
          discount_type?: DiscountType;
          amount?: number;
          expires_at?: string | null;
          status?: CouponStatus;
          created_at?: string;
        };
        Relationships: [];
      };
      audit_logs: {
        Row: {
          id: string;
          actor_id: string;
          action: string;
          target_type: string;
          target_id: string | null;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          actor_id: string;
          action: string;
          target_type: string;
          target_id?: string | null;
          metadata?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          actor_id?: string;
          action?: string;
          target_type?: string;
          target_id?: string | null;
          metadata?: Json;
          created_at?: string;
        };
        Relationships: [];
      };
      conversations: {
        Row: {
          id: string;
          customer_id: string | null;
          vendor_id: string | null;
          channel: "customer_vendor" | "admin_customer" | "admin_vendor";
          created_at: string;
        };
        Insert: {
          id?: string;
          customer_id?: string | null;
          vendor_id?: string | null;
          channel?: "customer_vendor" | "admin_customer" | "admin_vendor";
          created_at?: string;
        };
        Update: {
          id?: string;
          customer_id?: string | null;
          vendor_id?: string | null;
          channel?: "customer_vendor" | "admin_customer" | "admin_vendor";
          created_at?: string;
        };
        Relationships: [];
      };
      messages: {
        Row: {
          id: string;
          conversation_id: string;
          sender_id: string;
          body: string;
          read_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          conversation_id: string;
          sender_id: string;
          body: string;
          read_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          conversation_id?: string;
          sender_id?: string;
          body?: string;
          read_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      contact_messages: {
        Row: {
          id: string;
          first_name: string;
          last_name: string;
          phone: string;
          message: string;
          status: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          first_name: string;
          last_name: string;
          phone: string;
          message: string;
          status?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          first_name?: string;
          last_name?: string;
          phone?: string;
          message?: string;
          status?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      product_questions: {
        Row: {
          id: string;
          product_id: string;
          customer_id: string;
          question: string;
          answer: string | null;
          answered_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          product_id: string;
          customer_id: string;
          question: string;
          answer?: string | null;
          answered_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          product_id?: string;
          customer_id?: string;
          question?: string;
          answer?: string | null;
          answered_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      promotions: {
        Row: {
          id: string;
          title: string;
          subtitle: string | null;
          image_url: string | null;
          vendor_id: string | null;
          category_id: string | null;
          /** 'percentage' → discount_value is % off. 'fixed' → it's the sale price. */
          discount_type: "percentage" | "fixed";
          discount_value: number;
          starts_at: string;
          ends_at: string;
          is_active: boolean;
          sort_order: number;
          /** Who absorbs the discount at checkout. */
          funded_by: "kmo" | "vendor";
          /** The vendor's share of the discount, 0-100. Always 0 for 'kmo',
           *  always 100 for 'vendor'; only meaningful to set for 'shared'. */
          vendor_funded_percent: number;
          /** Caps KMO/vendor exposure per order — e.g. "20% off, up to Rs. 300". */
          max_discount_amount: number | null;
          /** Order must reach this pre-discount subtotal to qualify. */
          min_order_amount: number | null;
          /** Label shown on promoted products; null shows the "-X%" badge. */
          badge_text: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          subtitle?: string | null;
          image_url?: string | null;
          vendor_id?: string | null;
          category_id?: string | null;
          discount_type: "percentage" | "fixed";
          discount_value: number;
          starts_at?: string;
          ends_at: string;
          is_active?: boolean;
          sort_order?: number;
          funded_by?: "kmo" | "vendor";
          vendor_funded_percent?: number;
          max_discount_amount?: number | null;
          min_order_amount?: number | null;
          badge_text?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          title?: string;
          subtitle?: string | null;
          image_url?: string | null;
          vendor_id?: string | null;
          category_id?: string | null;
          discount_type?: "percentage" | "fixed";
          discount_value?: number;
          starts_at?: string;
          ends_at?: string;
          is_active?: boolean;
          sort_order?: number;
          funded_by?: "kmo" | "vendor";
          vendor_funded_percent?: number;
          max_discount_amount?: number | null;
          min_order_amount?: number | null;
          badge_text?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      promotion_products: {
        Row: {
          promotion_id: string;
          product_id: string;
          created_at: string;
        };
        Insert: {
          promotion_id: string;
          product_id: string;
          created_at?: string;
        };
        Update: {
          promotion_id?: string;
          product_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      category_product_counts: {
        Row: { category_id: string; product_count: number };
        Relationships: [];
      };
    };
    Functions: {
      is_valid_preview_token: {
        Args: { candidate: string };
        Returns: boolean;
      };
      get_preview_token: {
        Args: never;
        Returns: string | null;
      };
      regenerate_preview_token: {
        Args: never;
        Returns: string;
      };
      admin_vendor_owner_email: {
        Args: { p_vendor_id: string };
        Returns: string;
      };
      track_order: {
        Args: { p_order_number: string; p_email: string };
        Returns: {
          order_number: string;
          status: Database["public"]["Enums"]["order_status"];
          total: number;
          payment_method: string;
          created_at: string;
        }[];
      };
      admin_list_users: {
        Args: never;
        Returns: {
          id: string;
          email: string | null;
          full_name: string | null;
          phone: string | null;
          role: UserRole;
          pending_vendor: boolean;
          admin_modules: string[];
          created_at: string;
        }[];
      };
      admin_set_user_role: {
        Args: { target_id: string; new_role: UserRole; modules?: string[] | null };
        Returns: undefined;
      };
      admin_set_product_discounts: {
        Args: { p_enabled: boolean };
        Returns: number;
      };
      price_update_vendors: {
        Args: Record<string, never>;
        Returns: { id: string; store_name: string; products: number }[];
      };
      price_update_products: {
        Args: { p_vendor_id: string };
        Returns: {
          id: string;
          name: string;
          sku: string | null;
          price: number;
          compare_at_price: number | null;
          status: string;
          category: string | null;
          image_url: string | null;
        }[];
      };
      submit_price_changes: {
        Args: { p_items: unknown };
        Returns: number;
      };
      review_price_changes: {
        Args: { p_ids: string[]; p_approve: boolean };
        Returns: number;
      };
      top_categories: {
        Args: { limit_count?: number };
        Returns: {
          id: string;
          name: string;
          slug: string;
          image_url: string | null;
          sold_count: number;
          product_count: number;
        }[];
      };
    };
    Enums: {
      user_role: UserRole;
      vendor_verification_status: VendorVerificationStatus;
      product_status: ProductStatus;
      order_status: OrderStatus;
      payment_method: PaymentMethod;
      payout_status: PayoutStatus;
      return_status: ReturnStatus;
      discount_type: DiscountType;
      coupon_status: CouponStatus;
    };
    CompositeTypes: Record<string, never>;
  };
}
