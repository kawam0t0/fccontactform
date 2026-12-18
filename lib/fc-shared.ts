// クライアント側でも使える定数・型（サーバー専用の依存を含めない）

// 資料送付後の申込種別
export const REQUEST_KINDS = {
  online: "オンライン説明",
  visit: "面談・店舗見学",
  simulation: "土地シミュレーション",
} as const
export type RequestKind = keyof typeof REQUEST_KINDS

export function isRequestKind(v: unknown): v is RequestKind {
  return typeof v === "string" && v in REQUEST_KINDS
}

export type RequestProfile = {
  companyName: string
  name: string
  email: string
  phone: string
  area: string
}
