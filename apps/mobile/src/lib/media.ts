import { File as PhoneFile, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";

export interface Picked { key: string; uri: string; /** what the shared upload code takes */ file: File }

const picked = (a: ImagePicker.ImagePickerAsset): Picked => ({
  key: crypto.randomUUID(),
  uri: a.uri,
  // a phone file has the same name, type, size and bytes as a browser file
  file: Platform.OS === "web" ? a.file! : (new PhoneFile(a.uri) as unknown as File),
});

export async function pickPhotos(many = true): Promise<Picked[]> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.75, allowsMultipleSelection: many, selectionLimit: many ? 10 : 1 });
  return r.canceled ? [] : r.assets.map(picked);
}

/** null when the camera is not allowed. */
export async function takePhoto(): Promise<Picked[] | null> {
  const p = await ImagePicker.requestCameraPermissionsAsync();
  if (!p.granted) return null;
  const r = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.75 });
  return r.canceled ? [] : r.assets.map(picked);
}

export async function pickVideo(): Promise<Picked | null> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["videos"] });
  return r.canceled ? null : picked(r.assets[0]);
}

const ext = (url: string) => url.split("?")[0].match(/\.(jpe?g|png|webp|gif|avif|mp4|webm|mov)$/i)?.[1].toLowerCase() ?? "jpg";
export const safeName = (s: string) => s.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 60) || "product";

async function download(url: string, name: string): Promise<PhoneFile> {
  return PhoneFile.downloadFileAsync(url, new PhoneFile(Paths.cache, `${safeName(name)}.${ext(url)}`), { idempotent: true });
}

/** Puts pictures in the phone's gallery. Returns how many were saved; null if not allowed. */
export async function saveToGallery(urls: string[], name: string): Promise<number | null> {
  const Media = await import("expo-media-library");
  const p = await Media.requestPermissionsAsync(true, []);
  if (!p.granted) return null;
  let n = 0;
  for (const [i, u] of urls.entries()) {
    const f = await download(u, `${name}-${i + 1}`);
    await Media.Asset.create(f.uri);
    f.delete();
    n++;
  }
  return n;
}

/** Opens the phone's share list (WhatsApp, Facebook…) with one picture. */
export async function sharePhoto(url: string, name: string) {
  const Sharing = await import("expo-sharing");
  const f = await download(url, name);
  await Sharing.shareAsync(f.uri, { mimeType: `image/${ext(url).replace("jpg", "jpeg")}` });
}

/** Sends photos with their text in one go (WhatsApp shows the text as the caption,
 *  also on Status). `whatsapp`: straight to WhatsApp, else the phone's share list.
 *  On the web, or without the share module, the text is copied and one photo shared. */
export async function sharePost(urls: string[], text: string, name: string, whatsapp: boolean): Promise<"sent" | "copied"> {
  if (Platform.OS !== "web") {
    try {
      const { default: Share, Social } = await import("react-native-share");
      const files = await Promise.all(urls.slice(0, 10).map((u, i) => download(u, `${name}-${i + 1}`)));
      const base = { urls: files.map((f) => f.uri), message: text, type: "image/*", failOnCancel: false };
      if (whatsapp) await Share.shareSingle({ ...base, social: Social.Whatsapp });
      else await Share.open(base);
      return "sent";
    } catch (e) {
      // WhatsApp missing: say so; anything else falls back below
      if (whatsapp && /not installed|activity|no app/i.test(String(e))) throw new Error("whatsapp-missing");
    }
  }
  const Clipboard = await import("expo-clipboard");
  await Clipboard.setStringAsync(text);
  if (urls[0]) await sharePhoto(urls[0], name);
  return "copied";
}
