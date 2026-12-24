import type { Metadata } from "next";
import Link from "next/link";
import { getSharedScore, rankFor } from "./share-data";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const s = await getSharedScore(id);
  const title = s
    ? `${s.first_name} scored ${s.score} in KMO Bazaar Dash! Can you beat it?`
    : "KMO Bazaar Dash: play and win up to 17% off";
  const description = "20-second Karachi bazaar game. Score 110+ and win a discount code for Karachi Mart Online.";
  return {
    title,
    description,
    robots: { index: false },
    openGraph: { title, description, type: "website", url: `https://karachimartonline.com/game/s/${id}` },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function SharedScorePage({ params }: Props) {
  const { id } = await params;
  const s = await getSharedScore(id);
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-4 px-6 py-12 text-center">
      <p className="text-[15px] font-bold uppercase tracking-[0.06em] text-accent">KMO Bazaar Dash</p>
      {s ? (
        <>
          <h1 className="text-[28px] font-extrabold leading-tight text-primary">
            {s.first_name} scored {s.score}!
          </h1>
          <p className="text-[18px] font-bold text-accent">{rankFor(s.score)}</p>
        </>
      ) : (
        <h1 className="text-[28px] font-extrabold leading-tight text-primary">Play KMO Bazaar Dash</h1>
      )}
      <p className="text-[15px] text-muted">
        Catch the bazaar items in 20 seconds. Score 110 or more and win up to 17% off at Karachi Mart Online.
      </p>
      <a
        href="/game"
        className="rounded-full bg-accent px-7 py-3.5 text-[18px] font-extrabold text-white shadow"
      >
        Play now
      </a>
      <Link href="/" className="text-[14px] font-bold text-primary underline">
        Shop now
      </Link>
    </main>
  );
}
