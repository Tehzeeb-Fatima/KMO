import { Image, type ImageContentPosition } from "expo-image";
import type { ImageStyle, StyleProp } from "react-native";
import { cdnImage } from "@kmo/shared/lib/product-image";

/** One real product photo for each main category. */
const PHOTO: Record<string, { src: number; at?: ImageContentPosition; zoom?: number }> = {
  "womens-fashion": { src: require("../../assets/cats/womens-fashion.webp"), at: { left: "50%", top: "22%" } },
  "mens-fashion": { src: require("../../assets/cats/mens-fashion.webp") },
  "kids-fashion": { src: require("../../assets/cats/kids-fashion.webp") },
  "home-living": { src: require("../../assets/cats/home-living.webp") },
  "beauty-personal-care": { src: require("../../assets/cats/beauty-personal-care.webp"), at: { left: "50%", top: "62%" } },
  "jewellery-watches": { src: require("../../assets/cats/jewellery-watches.webp") },
  "handmade-crafts": { src: require("../../assets/cats/handmade-crafts.webp"), at: { left: "50%", top: "30%" } },
  "food-items": { src: require("../../assets/cats/food-items.webp"), at: { left: "50%", top: "70%" } },
  electronics: { src: require("../../assets/cats/electronics.webp"), at: { left: "40%", top: "40%" } },
  "toys-baby": { src: require("../../assets/cats/toys-baby.webp"), zoom: 1.45 },
  "books-stationery": { src: require("../../assets/cats/books-stationery.webp") },
};

/** These photos stand in for the drawn icons the categories came with. A picture
 *  admin sets later, or a new category, shows what admin chose. */
export function CatPhoto({ slug, imageUrl, style }: { slug: string; imageUrl?: string | null; style?: StyleProp<ImageStyle> }) {
  const p = !imageUrl || imageUrl.includes("/home-tiles/3d-") ? PHOTO[slug] : undefined;
  return (
    <Image
      source={p ? p.src : imageUrl ? cdnImage(imageUrl, 400) : undefined}
      contentFit={p ? "cover" : "contain"}
      contentPosition={p?.at ?? "center"}
      style={[{ width: "100%", height: "100%" }, p?.zoom ? { transform: [{ scale: p.zoom }] } : null, style]}
    />
  );
}
