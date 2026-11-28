/* eslint-disable @typescript-eslint/no-explicit-any */
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { connectDB } from "@/lib/db";
import { Project } from "@/models/Project";
import { Logo } from "@/components/ui/Logo";

export const dynamic = "force-dynamic";

async function getShared(token: string) {
  if (!/^[a-f0-9]{32}$/.test(token)) return null;
  await connectDB();
  const p: any = await Project.findOne({ "publish.token": token, "publish.status": "approved" }).lean();
  return p && p.final?.file ? p : null;
}

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const p = await getShared(token);
  return { title: p ? `${p.title} — aivideocreat` : "Not found", robots: { index: false } };
}

export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const p = await getShared(token);
  if (!p) notFound();

  return (
    <main className="relative min-h-screen px-4 py-8">
      <div className="absolute inset-0 -z-10 aurora opacity-60" />
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 flex items-center justify-between">
          <Logo />
        </div>
        <div className="card overflow-hidden">
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <video src={`/api/share/${token}`} controls playsInline preload="metadata" className="max-h-[70vh] w-full bg-black object-contain" />
          <div className="p-5">
            <h1 className="font-display text-xl font-bold text-ink">{p.title}</h1>
            <p className="mt-1 text-sm text-muted">Made with aivideocreat</p>
          </div>
        </div>
      </div>
    </main>
  );
}
