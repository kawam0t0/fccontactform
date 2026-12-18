// FCフォーム共通: 定数・エリア判定・Sheets/Chat/メールの薄いラッパー
import { google } from "googleapis"
import nodemailer from "nodemailer"
import { createHmac, timingSafeEqual } from "node:crypto"
import type { RequestKind, RequestProfile } from "@/lib/fc-shared"

export * from "@/lib/fc-shared"

// ---------------------------------------------------------------------------
// 定数
// ---------------------------------------------------------------------------

export const INFO_ADDRESS = "info@splashbrothers.co.jp"
export const ARATEC_ADDRESS = "office@aratec-kgs.com" // 九州エリアフランチャイザー（アラテック社）窓口
export const BUSINESS_GUIDE_URL = "https://drive.google.com/file/d/1quOKDUQgiQy-rCnWHqp-mdpparbJhRAl/view?usp=sharing"
export const BASE_URL = (process.env.NEXT_PUBLIC_BASE_URL ?? "https://fccontactform.vercel.app").replace(/\/$/, "")

export const SIGNATURE_LINES = ["株式会社Splash Brothers", "スプラッシュンゴー FC担当", INFO_ADDRESS]

export const COLD_PREFECTURES = [
  "北海道", "青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県",
  "新潟県", "長野県", "富山県", "石川県", "福井県",
]
export const KYUSHU_PREFECTURES = ["福岡県", "佐賀県", "長崎県", "熊本県", "大分県", "宮崎県", "鹿児島県"]

export type AreaType = "normal" | "cold" | "kyushu" | "okinawa"

export function classifyArea(area: string | undefined): AreaType {
  if (!area) return "normal"
  if (COLD_PREFECTURES.includes(area)) return "cold"
  if (KYUSHU_PREFECTURES.includes(area)) return "kyushu"
  if (area === "沖縄県") return "okinawa"
  return "normal"
}

// ---------------------------------------------------------------------------
// HTML ユーティリティ
// ---------------------------------------------------------------------------

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

export function nl2br(s: string): string {
  return escapeHtml(s).replace(/\n/g, "<br>")
}

export function nowJst(): string {
  return new Date().toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })
}

// ---------------------------------------------------------------------------
// Google Sheets（サービスアカウント）
// ---------------------------------------------------------------------------

function getSheetsClient() {
  const privateKey = (process.env.GOOGLE_SA_PRIVATE_KEY ?? "").replace(/\\n/g, "\n")
  const auth = new google.auth.JWT({
    email: process.env.GOOGLE_SA_CLIENT_EMAIL,
    key: privateKey,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  })
  return google.sheets({ version: "v4", auth })
}

export async function appendSheetRow(sheetName: string, row: string[]) {
  const sheets = getSheetsClient()
  await sheets.spreadsheets.values.append({
    spreadsheetId: process.env.GOOGLE_SHEET_ID,
    range: `${sheetName}!A1`,
    valueInputOption: "RAW",
    requestBody: { values: [row] },
  })
}

// ---------------------------------------------------------------------------
// Google Chat Webhook
// ---------------------------------------------------------------------------

export async function postToGoogleChat(webhookUrl: string, text: string) {
  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify({ text }),
  })
  if (!response.ok) {
    const detail = await response.text()
    throw new Error(`Google Chat notification failed (${response.status}): ${detail}`)
  }
}

// ---------------------------------------------------------------------------
// メール（Gmail SMTP）
// ---------------------------------------------------------------------------

export function getTransporter() {
  return nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: process.env.GMAIL_SMTP_USER,
      pass: process.env.GMAIL_APP_PASSWORD,
    },
  })
}

// ---------------------------------------------------------------------------
// 申込リンク用トークン（問い合わせ時の情報を署名付きでURLに埋め込む）
// ---------------------------------------------------------------------------

function tokenSecret(): string {
  const secret = process.env.REQUEST_TOKEN_SECRET
  if (!secret) throw new Error("REQUEST_TOKEN_SECRET is not configured")
  return secret
}

function sign(payload: string): string {
  return createHmac("sha256", tokenSecret()).update(payload).digest("base64url")
}

export function createRequestToken(profile: RequestProfile): string {
  const payload = Buffer.from(JSON.stringify(profile), "utf8").toString("base64url")
  return `${payload}.${sign(payload)}`
}

export function verifyRequestToken(token: string | undefined): RequestProfile | null {
  if (!token) return null
  const [payload, sig] = token.split(".")
  if (!payload || !sig) return null
  const expected = sign(payload)
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    const obj = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))
    if (!obj || typeof obj.email !== "string" || typeof obj.name !== "string") return null
    return {
      companyName: String(obj.companyName ?? ""),
      name: String(obj.name),
      email: String(obj.email),
      phone: String(obj.phone ?? ""),
      area: String(obj.area ?? ""),
    }
  } catch {
    return null
  }
}

export function requestUrl(profile: RequestProfile, kind: RequestKind): string {
  const token = createRequestToken(profile)
  return `${BASE_URL}/request?kind=${kind}&t=${encodeURIComponent(token)}`
}
