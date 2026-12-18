"use client"

import { useState } from "react"
import { REQUEST_KINDS, type RequestKind, type RequestProfile } from "@/lib/fc-shared"

const BRAND = "#004d9c"
const BRAND_LIGHT = "#e8eef8"

const KIND_LABELS: Record<RequestKind, string> = {
  online: "オンラインでの事業説明を希望する",
  visit: "対面での面談・店舗見学を希望する",
  simulation: "出店候補地のシミュレーションを希望する",
}

type Props = {
  profile: RequestProfile
  initialKind: RequestKind
  token: string
}

export default function RequestForm({ profile, initialKind, token }: Props) {
  const [kind, setKind] = useState<RequestKind>(initialKind)
  const [preferredDate, setPreferredDate] = useState("")
  const [note, setNote] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")
  const [done, setDone] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError("")
    try {
      const res = await fetch("/api/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, kind, preferredDate, note }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error ?? "送信に失敗しました")
      }
      setDone(true)
      window.scrollTo({ top: 0 })
    } catch (err) {
      setError(err instanceof Error ? err.message : "送信中にエラーが発生しました")
    } finally {
      setSubmitting(false)
    }
  }

  if (done) {
    return (
      <Shell>
        <div className="text-center py-10">
          <div className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-8" style={{ background: BRAND }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </div>
          <h2 className="text-2xl font-bold mb-5 text-[#111827]">お申し込みを受け付けました</h2>
          <p className="text-sm text-gray-500 leading-relaxed">
            「{REQUEST_KINDS[kind]}」のご希望を承りました。<br />
            担当者より日程調整のご連絡をいたしますので、しばらくお待ちください。<br /><br />
            受付確認のメールをお送りしています。
          </p>
        </div>
      </Shell>
    )
  }

  return (
    <Shell>
      <form onSubmit={submit} className="flex flex-col gap-8">
        <div>
          <p className="text-[10px] tracking-[0.3em] uppercase mb-2 font-bold" style={{ color: BRAND }}>Next step</p>
          <h1 className="text-xl md:text-2xl font-black text-[#111827] leading-tight">次のステップのお申し込み</h1>
          <p className="mt-3 text-sm text-gray-500 leading-relaxed">
            ご希望の内容をご確認のうえ、「申し込む」ボタンを押してください。
          </p>
        </div>

        {/* 引き継いだ情報 */}
        <div className="rounded-xl px-5 py-4 text-sm leading-relaxed" style={{ background: BRAND_LIGHT }}>
          <p className="text-[11px] font-bold tracking-widest uppercase text-gray-400 mb-2">お申込者</p>
          {profile.companyName && <p className="font-semibold text-[#111827]">{profile.companyName}</p>}
          <p className="font-semibold text-[#111827]">{profile.name} 様</p>
          <p className="text-gray-600 mt-1">{profile.email}{profile.phone ? `　/　${profile.phone}` : ""}</p>
          {profile.area && <p className="text-gray-600">出店希望エリア：{profile.area}</p>}
        </div>

        {/* 希望内容 */}
        <div className="flex flex-col gap-2.5">
          <p className="text-[11px] font-bold tracking-widest uppercase text-gray-400">ご希望の内容</p>
          {(Object.keys(REQUEST_KINDS) as RequestKind[]).map((k) => {
            const checked = kind === k
            return (
              <label
                key={k}
                className="flex items-center gap-3 px-4 py-3 rounded-xl border-2 cursor-pointer transition-colors"
                style={{ borderColor: checked ? BRAND : "#e5e7eb", background: checked ? BRAND_LIGHT : "white" }}
              >
                <input type="radio" name="kind" className="sr-only" checked={checked} onChange={() => setKind(k)} />
                <span
                  className="w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0"
                  style={{ borderColor: checked ? BRAND : "#d1d5db" }}
                >
                  {checked && <span className="w-2 h-2 rounded-full" style={{ background: BRAND }} />}
                </span>
                <span className="text-sm font-semibold text-[#111827]">{KIND_LABELS[k]}</span>
              </label>
            )
          })}
        </div>

        {/* 希望日時 */}
        <div className="flex flex-col gap-1">
          <label htmlFor="preferredDate" className="text-[11px] font-bold tracking-widest uppercase text-gray-400">
            ご希望の日時（任意）
          </label>
          <input
            id="preferredDate"
            type="text"
            value={preferredDate}
            onChange={(e) => setPreferredDate(e.target.value)}
            placeholder="例：1月中旬の平日午後、来週以降いつでも"
            className="w-full bg-transparent border-0 border-b-2 pb-2 pt-1 text-sm text-[#111827] placeholder:text-gray-300 focus:outline-none transition-colors"
            style={{ borderBottomColor: preferredDate ? BRAND : "#e5e7eb" }}
          />
        </div>

        {/* コメント */}
        <div className="flex flex-col gap-1">
          <label htmlFor="note" className="text-[11px] font-bold tracking-widest uppercase text-gray-400">
            ご質問・ご要望（任意）
          </label>
          <textarea
            id="note"
            rows={4}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="自由にご記入ください"
            className="w-full bg-[#f9fafb] border-0 border-b-2 border-gray-200 rounded-t-md px-4 py-3 text-sm text-[#111827] placeholder:text-gray-300 focus:outline-none focus:border-b-[#004d9c] transition-colors resize-none leading-relaxed"
          />
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-4 text-sm font-bold tracking-[0.2em] text-white rounded-xl transition-all duration-200 active:scale-[0.99] disabled:opacity-60"
          style={{ background: BRAND, boxShadow: "0 8px 24px rgba(0,77,156,0.28)" }}
        >
          {submitting ? "送信中…" : "この内容で申し込む"}
        </button>
      </form>
    </Shell>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#f5f7fb] flex flex-col">
      <header className="bg-white border-b border-gray-100 shrink-0">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
          <span className="text-sm font-black tracking-widest" style={{ color: BRAND }}>SPLASH&apos;N&apos;GO!</span>
          <span className="hidden sm:inline-block text-[10px] font-bold tracking-[0.2em] uppercase px-3 py-1.5 rounded-sm text-white" style={{ background: BRAND }}>
            FC 加盟募集
          </span>
        </div>
      </header>
      <main className="flex-1 px-4 py-12">
        <div className="max-w-xl mx-auto bg-white rounded-2xl shadow-sm px-6 md:px-10 py-10">{children}</div>
      </main>
      <footer className="py-6 text-center text-xs text-white/60 shrink-0" style={{ background: BRAND }}>
        &copy; SPLASH&apos;N&apos;GO! All Rights Reserved.
      </footer>
    </div>
  )
}
