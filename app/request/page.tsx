import { isRequestKind, verifyRequestToken } from "@/lib/fc"
import RequestForm from "@/components/request-form"

export const dynamic = "force-dynamic"

type Props = {
  searchParams: Promise<{ t?: string; kind?: string }>
}

export default async function RequestPage({ searchParams }: Props) {
  const { t, kind } = await searchParams
  const profile = verifyRequestToken(t)
  const initialKind = isRequestKind(kind) ? kind : "online"

  if (!profile) {
    return (
      <div className="min-h-screen bg-[#f5f7fb] flex items-center justify-center px-6">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-sm p-10 text-center">
          <h1 className="text-lg font-bold text-[#111827] mb-4">リンクが無効です</h1>
          <p className="text-sm text-gray-500 leading-relaxed">
            このページは、資料送付メールに記載のボタン（リンク）からのみ開けます。<br />
            お手数ですが、メール本文のボタンからあらためてお進みください。
          </p>
        </div>
      </div>
    )
  }

  return <RequestForm profile={profile} initialKind={initialKind} token={t!} />
}
