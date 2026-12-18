import { NextRequest, NextResponse } from "next/server"
import {
  ARATEC_ADDRESS,
  INFO_ADDRESS,
  KYUSHU_PREFECTURES,
  REQUEST_KINDS,
  SIGNATURE_LINES,
  appendSheetRow,
  classifyArea,
  escapeHtml,
  getTransporter,
  isRequestKind,
  nl2br,
  nowJst,
  postToGoogleChat,
  verifyRequestToken,
  type RequestKind,
  type RequestProfile,
} from "@/lib/fc"

// 資料送付後の「次のステップ」申込（メール内ボタン → /request → ここ）

const REQUEST_SHEET_NAME = process.env.GOOGLE_REQUEST_SHEET_NAME ?? "案件管理"

type RequestInput = {
  profile: RequestProfile
  kind: RequestKind
  preferredDate: string
  note: string
}

// ---------------------------------------------------------------------------
// Sheets — 案件管理タブに1行追加（右側の対応担当者〜備考は手動更新用に空欄）
// ---------------------------------------------------------------------------

async function appendToRequestSheet(input: RequestInput) {
  const { profile, kind, preferredDate, note } = input
  const memo = [preferredDate ? `希望日時: ${preferredDate}` : "", note].filter(Boolean).join("\n")
  await appendSheetRow(REQUEST_SHEET_NAME, [
    nowJst(),             // A: 申込日
    profile.companyName,  // B: 会社名
    profile.name,         // C: 担当者名
    profile.phone,        // D: 電話番号
    profile.email,        // E: メールアドレス
    profile.area,         // F: 出店希望エリア
    REQUEST_KINDS[kind],  // G: 希望内容
    "",                   // H: 対応担当者
    "",                   // I: 面談予定日
    "未対応",             // J: 商談ステータス
    memo,                 // K: 備考・対応履歴（申込時の希望日時・コメント）
  ])
}

// ---------------------------------------------------------------------------
// Google Chat — Splash Mafia（＋九州エリアは九州グループにも）
// ---------------------------------------------------------------------------

async function notifyChat(input: RequestInput) {
  const { profile, kind, preferredDate, note } = input
  const text = [
    `【FC 次のステップ申込】${REQUEST_KINDS[kind]}`,
    profile.companyName ? `会社名: ${profile.companyName}` : null,
    `お名前: ${profile.name}`,
    `メールアドレス: ${profile.email}`,
    `電話番号: ${profile.phone}`,
    `出店希望エリア: ${profile.area}`,
    preferredDate ? `希望日時: ${preferredDate}` : null,
    note ? `ご要望: ${note}` : null,
    "※ 案件管理シートに追加済み。日程調整をお願いします。",
  ].filter(Boolean).join("\n")

  const targets: string[] = []
  const mafia = process.env.GOOGLE_CHAT_WEBHOOK_URL_MAFIA
  if (mafia) targets.push(mafia)
  else console.error("[request] GOOGLE_CHAT_WEBHOOK_URL_MAFIA is not configured")

  const kyushu = process.env.GOOGLE_CHAT_WEBHOOK_URL_KYUSHU
  if (kyushu && KYUSHU_PREFECTURES.includes(profile.area)) targets.push(kyushu)

  await Promise.all(targets.map((url) => postToGoogleChat(url, text)))
}

// ---------------------------------------------------------------------------
// 申込者への受付確認メール（九州はアラテック社をCC）
// ---------------------------------------------------------------------------

function confirmationText(input: RequestInput): string {
  const { profile, kind, preferredDate, note } = input
  return `
${profile.companyName ? `${profile.companyName}\n` : ""}${profile.name} 様

スプラッシュンゴー FC担当です。
「${REQUEST_KINDS[kind]}」のお申し込みを受け付けました。
担当者より日程調整のご連絡をいたしますので、今しばらくお待ちください。

【お申し込み内容】
ご希望の内容 : ${REQUEST_KINDS[kind]}
${preferredDate ? `ご希望の日時 : ${preferredDate}\n` : ""}${note ? `ご質問・ご要望 : ${note}\n` : ""}出店希望エリア : ${profile.area}

━━━━━━━━━━━━━━━━━━━━━━━
${SIGNATURE_LINES.join("\n")}
`.trim()
}

function confirmationHtml(input: RequestInput): string {
  const { profile, kind, preferredDate, note } = input
  const row = (label: string, value: string) => `
      <tr style="border-bottom:1px solid #f0f0f0;">
        <td style="color:#6b7280;width:140px;vertical-align:top;padding:8px 4px;">${label}</td>
        <td style="font-weight:600;padding:8px 4px;">${value}</td>
      </tr>`
  return `
<!DOCTYPE html>
<html lang="ja"><head><meta charset="UTF-8" /></head>
<body style="font-family:sans-serif;color:#1a1a2e;background:#f5f7fb;margin:0;padding:0;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f7fb;padding:32px 16px;"><tr><td align="center">
  <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.08);">
    <tr><td style="background:#004d9c;padding:28px 40px;">
      <p style="margin:0;color:rgba(255,255,255,.7);font-size:10px;letter-spacing:.2em;text-transform:uppercase;">Franchise Contact</p>
      <h1 style="margin:8px 0 0;color:#ffffff;font-size:20px;font-weight:900;letter-spacing:.05em;">SPLASH&#39;N&#39;GO!</h1>
    </td></tr>
    <tr><td style="padding:40px;">
      ${profile.companyName ? `<p style="margin:0 0 4px;font-size:15px;font-weight:600;">${escapeHtml(profile.companyName)}</p>` : ""}
      <p style="margin:0 0 16px;font-size:15px;font-weight:600;">${escapeHtml(profile.name)} 様</p>
      <p style="margin:0 0 24px;font-size:14px;line-height:1.9;">
        スプラッシュンゴー FC担当です。<br>
        「${escapeHtml(REQUEST_KINDS[kind])}」のお申し込みを受け付けました。<br>
        担当者より日程調整のご連絡をいたしますので、今しばらくお待ちください。
      </p>
      <p style="margin:28px 0 12px;font-size:11px;color:#004d9c;font-weight:700;letter-spacing:.15em;text-transform:uppercase;border-bottom:2px solid #eef1f8;padding-bottom:8px;">お申し込み内容</p>
      <table cellpadding="6" cellspacing="0" style="width:100%;font-size:13px;line-height:1.8;border-collapse:collapse;">
        ${row("ご希望の内容", escapeHtml(REQUEST_KINDS[kind]))}
        ${preferredDate ? row("ご希望の日時", escapeHtml(preferredDate)) : ""}
        ${note ? row("ご質問・ご要望", nl2br(note)) : ""}
        ${row("出店希望エリア", escapeHtml(profile.area))}
      </table>
      <p style="margin:32px 0 0;font-size:13px;line-height:1.8;color:#374151;">${SIGNATURE_LINES.map(escapeHtml).join("<br>")}</p>
    </td></tr>
    <tr><td style="background:#004d9c;padding:20px 40px;text-align:center;">
      <p style="margin:0;color:rgba(255,255,255,.7);font-size:12px;">&copy; SPLASH&#39;N&#39;GO! All Rights Reserved.</p>
    </td></tr>
  </table>
  </td></tr></table>
</body></html>`.trim()
}

async function sendConfirmationEmail(input: RequestInput) {
  const isKyushu = classifyArea(input.profile.area) === "kyushu"
  const cc = isKyushu ? [INFO_ADDRESS, ARATEC_ADDRESS] : [INFO_ADDRESS]
  await getTransporter().sendMail({
    from: `"スプラッシュンゴー FC担当" <${INFO_ADDRESS}>`,
    replyTo: cc,
    to: input.profile.email,
    cc,
    subject: `【スプラッシュンゴー】${REQUEST_KINDS[input.kind]}のお申し込みを受け付けました`,
    text: confirmationText(input),
    html: confirmationHtml(input),
  })
}

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const profile = verifyRequestToken(typeof body.token === "string" ? body.token : undefined)
    if (!profile) {
      return NextResponse.json({ error: "リンクが無効です。メール本文のボタンからお進みください。" }, { status: 400 })
    }
    if (!isRequestKind(body.kind)) {
      return NextResponse.json({ error: "ご希望の内容を選択してください" }, { status: 400 })
    }

    const input: RequestInput = {
      profile,
      kind: body.kind,
      preferredDate: String(body.preferredDate ?? "").trim().slice(0, 200),
      note: String(body.note ?? "").trim().slice(0, 2000),
    }

    await Promise.all([
      appendToRequestSheet(input),
      sendConfirmationEmail(input),
      notifyChat(input).catch((err) => {
        console.error("[request] Google Chat通知に失敗しました:", err)
      }),
    ])

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error("[request] Error:", err)
    return NextResponse.json(
      { error: "送信中にエラーが発生しました。しばらく経ってから再度お試しください。" },
      { status: 500 },
    )
  }
}
