import { rs } from "./format";

/** A ready-to-post caption for a product, in English or Urdu. Never shows the cost or KMO's price. */
export function postCaption(
  p: { name: string; description: string | null; description_ur: string | null; variants: { option_value: string }[] },
  price: number,
  lang: "en" | "ur",
  link: string | null,
): string {
  const options = [...new Set(p.variants.map((v) => v.option_value))].join(", ");
  const about = ((lang === "ur" && p.description_ur) || p.description || "").replace(/\s+\n/g, "\n").trim();
  const short = about.length > 350 ? `${about.slice(0, 347).replace(/\s+\S*$/, "")}…` : about;
  const lines =
    lang === "ur"
      ? [
          `✨ ${p.name}`,
          `💰 قیمت: ${rs(price)}`,
          options ? `🎨 دستیاب: ${options}` : "",
          short,
          "🚚 کیش آن ڈیلیوری، 3 سے 5 دن میں",
          link ? `🛒 آرڈر کے لیے: ${link}` : "🛒 آرڈر کے لیے اسی نمبر پر میسج کریں",
        ]
      : [
          `✨ ${p.name}`,
          `💰 Price: ${rs(price)}`,
          options ? `🎨 Available: ${options}` : "",
          short,
          "🚚 Cash on delivery, 3–5 working days",
          link ? `🛒 Order here: ${link}` : "🛒 Message me on this number to order",
        ];
  return lines.filter(Boolean).join("\n\n");
}
