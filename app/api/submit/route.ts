import { NextRequest, NextResponse } from "next/server"
import { google } from "googleapis"
import nodemailer from "nodemailer"
import { readFile } from "node:fs/promises"
import path from "node:path"

// ---------------------------------------------------------------------------
// 添付ファイル — 事業説明資料PDF（assets/ に同梱）
// ---------------------------------------------------------------------------

const BUSINESS_GUIDE_PATH = path.join(process.cwd(), "assets", "spgo-business-guide.pdf")
const BUSINESS_GUIDE_FILENAME = "SPLASH'N'GO!_事業説明資料.pdf"

async function loadBusinessGuide(): Promise<Buffer | null> {
  try {
    return await readFile(BUSINESS_GUIDE_PATH)
  } catch (err) {
    // 添付ファイルが読めなくてもメール送信自体は止めない（本文のリンクで案内）
    console.error("[submit] 事業説明資料PDFの読み込みに失敗:", err)
    return null
  }
}

// ---------------------------------------------------------------------------
// Google Sheets auth — サービスアカウント（Sheets のみ）
// ---------------------------------------------------------------------------

function getSheetsAuth() {
  const raw = process.env.GOOGLE_SA_PRIVATE_KEY ?? ""
  const privateKey = raw.replace(/\\n/g, "\n")

  return new google.auth.JWT({
    email: process.env.GOOGLE_SA_CLIENT_EMAIL,
    key: privateKey,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  })
}

// ---------------------------------------------------------------------------
// Sheets
// ---------------------------------------------------------------------------

async function appendToSheet(data: Record<string, string>) {
  const auth = getSheetsAuth()
  const sheets = google.sheets({ version: "v4", auth })
  const sheetId = process.env.GOOGLE_SHEET_ID
  const sheetName = process.env.GOOGLE_SHEET_NAME ?? "contactform"

  const now = new Date().toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })

  const row = [
    now,           // A: 受付日時
    data.type,     // B: お問い合わせ種別
    data.companyName ?? "",  // C: 貴社名
    data.name,     // D: お名前
    data.department ?? "",   // E: 部署名・役職名
    data.email,    // F: メールアドレス
    data.phone,    // G: 電話番号
    data.companyUrl ?? "",   // H: 会社URL（新規追加）
    data.experience,  // I: ご利用経験
    data.area,        // J: 出店希望エリア
    data.landStatus,  // K: 土地の所有状況
    data.tsubo ?? "", // L: 坪数
    data.steps,       // M: ご希望の検討ステップ
    data.message ?? "", // N: ご質問・ご要望
  ]

  await sheets.spreadsheets.values.append({
    spreadsheetId: sheetId,
    range: `${sheetName}!A1`,
    valueInputOption: "RAW",
    requestBody: { values: [row] },
  })
}

// ---------------------------------------------------------------------------
// Nodemailer transporter — Gmail SMTP + アプリパスワード
// ---------------------------------------------------------------------------

function getTransporter() {
  // SMTP認証には実アカウント（GMAIL_SMTP_USER）を使用
  // 表示上の from は sendReplyEmail 内で info@ に設定
  return nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: process.env.GMAIL_SMTP_USER,
      pass: process.env.GMAIL_APP_PASSWORD,
    },
  })
}

// ---------------------------------------------------------------------------
// メール本文 — 出店希望エリアごとに案内文を切り替え
// ---------------------------------------------------------------------------

const BUSINESS_GUIDE_URL = "https://drive.google.com/file/d/1quOKDUQgiQy-rCnWHqp-mdpparbJhRAl/view?usp=sharing"
const INFO_ADDRESS = "info@splashbrothers.co.jp"
const ARATEC_ADDRESS = "office@aratec-kgs.com" // 九州エリアフランチャイザー（アラテック社）窓口

const COLD_PREFECTURES = [
  "北海道", "青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県",
  "新潟県", "長野県", "富山県", "石川県", "福井県",
]
// 九州エリア（メール文面の切り替えと、九州グループへのChat追加通知の両方で使用）
const KYUSHU_PREFECTURES = ["福岡県", "佐賀県", "長崎県", "熊本県", "大分県", "宮崎県", "鹿児島県"]

type AreaType = "normal" | "cold" | "kyushu" | "okinawa"

function classifyArea(area: string | undefined): AreaType {
  if (!area) return "normal"
  if (COLD_PREFECTURES.includes(area)) return "cold"
  if (KYUSHU_PREFECTURES.includes(area)) return "kyushu"
  if (area === "沖縄県") return "okinawa"
  return "normal"
}

// エリア別の案内文（プレーンテキスト。HTML では改行を <br> に変換して使う）
function areaGuidance(areaType: AreaType, area: string | undefined): string {
  switch (areaType) {
    case "cold":
      return [
        "寒冷地および豪雪エリアでの出店につきましては、候補地に応じて冬季の積雪や低温への対策を検討する必要がございます。",
        "これらの地域では、現在、弊社として運営実績がなく、配管・設備や場内の凍結対策、積雪対策などにより、資料に記載の費用に加えて追加費用が発生する可能性がございます。",
        "ただし、具体的にどのような対策が必要となるか、また、どの程度の追加費用がかかるかについては、現時点では明確にお伝えできない状況です。出店の可否についても、現段階で確約することはできません。",
        "上記をご理解いただいたうえで、店舗・現地見学やオンライン面談をご希望の場合は、本メールへの返信にてお知らせください。ご希望の出店エリアの担当者より、ご連絡いたします。",
      ].join("\n")
    case "kyushu":
      return [
        `九州エリアにつきましては、エリアフランチャイザーであるアラテック社より、ご返信・ご案内をさせていただきます。本メールのCCに、同社の窓口（${ARATEC_ADDRESS}）を入れております。`,
        "店舗・現地見学やオンライン面談をご希望の場合は、本メールに「全員に返信」にてお知らせください。アラテック社の担当者よりご返信いたします。",
      ].join("\n")
    case "okinawa":
      return "沖縄エリアにつきましては、現在、エリアフランチャイズの候補者様がいらっしゃるため、具体的な出店のご相談は、しばらくお待ちいただくことになります。それでも、まずは事業説明だけオンラインでお聞きになりたい場合は、その旨を本メールへの返信にてお知らせください。"
    default: {
      const lines = [
        "店舗・現地見学やオンライン面談をご希望の場合は、本メールへの返信にてお知らせください。ご希望の出店エリアの担当者より、ご案内いたします。",
      ]
      if (!area) {
        lines.push("ご希望の出店エリア（都道府県・市区町村）を、本メールへの返信にてお知らせください。")
      }
      return lines.join("\n")
    }
  }
}

const SIGNATURE_LINES = [
  "株式会社Splash Brothers",
  "スプラッシュンゴー FC担当",
  INFO_ADDRESS,
]

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

function nl2br(s: string): string {
  return escapeHtml(s).replace(/\n/g, "<br>")
}

function buildHtml(data: Record<string, string>): string {
  const areaType = classifyArea(data.area)
  const guidance = areaGuidance(areaType, data.area)

  return `
<!DOCTYPE html>
<html lang="ja">
<head><meta charset="UTF-8" /></head>
<body style="font-family:sans-serif;color:#1a1a2e;background:#f5f7fb;margin:0;padding:0;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f7fb;padding:32px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0"
             style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.08);">

        <!-- header -->
        <tr>
          <td style="background:#004d9c;padding:28px 40px;">
            <p style="margin:0;color:rgba(255,255,255,.7);font-size:10px;letter-spacing:.2em;text-transform:uppercase;">
              Franchise Contact
            </p>
            <h1 style="margin:8px 0 0;color:#ffffff;font-size:20px;font-weight:900;letter-spacing:.05em;">
              SPLASH&#39;N&#39;GO!
            </h1>
          </td>
        </tr>

        <!-- body -->
        <tr>
          <td style="padding:40px;">
            ${data.companyName ? `<p style="margin:0 0 4px;font-size:15px;font-weight:600;">${escapeHtml(data.companyName)}</p>` : ""}
            <p style="margin:0 0 16px;font-size:15px;font-weight:600;">${escapeHtml(data.name)} 様</p>
            <p style="margin:0 0 24px;font-size:14px;line-height:1.9;">
              スプラッシュンゴー FC担当です。<br>
              このたびは、スプラッシュンゴーのフランチャイズについてお問い合わせいただき、誠にありがとうございます。<br>
              まずは、下記より事業説明資料をご覧ください。
            </p>

            <!-- 資料リンク ボタン型 -->
            <table cellpadding="0" cellspacing="0" style="margin:8px 0 28px;width:100%;">
              <tr>
                <td style="background:#eef1f8;border-radius:8px;padding:20px 24px;">
                  <p style="margin:0 0 12px;font-size:11px;color:#6b7280;font-weight:600;letter-spacing:.1em;text-transform:uppercase;">
                    事業説明資料
                  </p>
                  <a href="${BUSINESS_GUIDE_URL}"
                     style="display:inline-block;background:#004d9c;color:#ffffff;font-size:14px;font-weight:700;
                            text-decoration:none;padding:12px 24px;border-radius:6px;letter-spacing:.03em;">
                    PDF資料はこちら &rarr;
                  </a>
                  <p style="margin:10px 0 0;font-size:12px;color:#6b7280;">
                    スプラッシュンゴー 事業説明資料（PDF）
                  </p>
                </td>
              </tr>
            </table>

            <!-- エリア別案内 -->
            <p style="margin:0 0 24px;font-size:14px;line-height:1.9;">
              ${nl2br(guidance)}
            </p>

            <!-- 受付内容 -->
            <p style="margin:28px 0 12px;font-size:11px;color:#004d9c;font-weight:700;letter-spacing:.15em;
                      text-transform:uppercase;border-bottom:2px solid #eef1f8;padding-bottom:8px;">
              お問い合わせ受付内容
            </p>
            <table cellpadding="6" cellspacing="0" style="width:100%;font-size:13px;line-height:1.8;border-collapse:collapse;">
              <tr style="border-bottom:1px solid #f0f0f0;">
                <td style="color:#6b7280;width:160px;vertical-align:top;padding:8px 4px;">お問い合わせ種別</td>
                <td style="font-weight:600;padding:8px 4px;">${escapeHtml(data.type ?? "")}</td>
              </tr>
              <tr style="border-bottom:1px solid #f0f0f0;">
                <td style="color:#6b7280;vertical-align:top;padding:8px 4px;">お名前</td>
                <td style="font-weight:600;padding:8px 4px;">${escapeHtml(data.name)}</td>
              </tr>
              ${data.companyName ? `
              <tr style="border-bottom:1px solid #f0f0f0;">
                <td style="color:#6b7280;vertical-align:top;padding:8px 4px;">貴社名</td>
                <td style="font-weight:600;padding:8px 4px;">${escapeHtml(data.companyName)}</td>
              </tr>` : ""}
              ${data.department ? `
              <tr style="border-bottom:1px solid #f0f0f0;">
                <td style="color:#6b7280;vertical-align:top;padding:8px 4px;">部署名・役職名</td>
                <td style="font-weight:600;padding:8px 4px;">${escapeHtml(data.department)}</td>
              </tr>` : ""}
              <tr style="border-bottom:1px solid #f0f0f0;">
                <td style="color:#6b7280;vertical-align:top;padding:8px 4px;">メールアドレス</td>
                <td style="font-weight:600;padding:8px 4px;">${escapeHtml(data.email)}</td>
              </tr>
              <tr style="border-bottom:1px solid #f0f0f0;">
                <td style="color:#6b7280;vertical-align:top;padding:8px 4px;">電話番号</td>
                <td style="font-weight:600;padding:8px 4px;">${escapeHtml(data.phone ?? "")}</td>
              </tr>
              <tr style="border-bottom:1px solid #f0f0f0;">
                <td style="color:#6b7280;vertical-align:top;padding:8px 4px;">ご利用経験</td>
                <td style="font-weight:600;padding:8px 4px;">${escapeHtml(data.experience ?? "")}</td>
              </tr>
              <tr style="border-bottom:1px solid #f0f0f0;">
                <td style="color:#6b7280;vertical-align:top;padding:8px 4px;">出店希望エリア</td>
                <td style="font-weight:600;padding:8px 4px;">${escapeHtml(data.area ?? "")}</td>
              </tr>
              <tr style="border-bottom:1px solid #f0f0f0;">
                <td style="color:#6b7280;vertical-align:top;padding:8px 4px;">土地の状況</td>
                <td style="font-weight:600;padding:8px 4px;">${escapeHtml(data.landStatus ?? "")}${data.tsubo ? `（${escapeHtml(data.tsubo)}坪）` : ""}</td>
              </tr>
              <tr style="border-bottom:1px solid #f0f0f0;">
                <td style="color:#6b7280;vertical-align:top;padding:8px 4px;">ご希望の検討ステップ</td>
                <td style="font-weight:600;padding:8px 4px;">${escapeHtml(data.steps ?? "")}</td>
              </tr>
              ${data.message ? `
              <tr>
                <td style="color:#6b7280;vertical-align:top;padding:8px 4px;">ご質問・ご要望</td>
                <td style="font-weight:600;padding:8px 4px;">${nl2br(data.message)}</td>
              </tr>` : ""}
            </table>

            <!-- 署名 -->
            <p style="margin:32px 0 0;font-size:13px;line-height:1.8;color:#374151;">
              ${SIGNATURE_LINES.map(escapeHtml).join("<br>")}
            </p>
          </td>
        </tr>

        <!-- footer -->
        <tr>
          <td style="background:#004d9c;padding:20px 40px;text-align:center;">
            <p style="margin:0;color:rgba(255,255,255,.7);font-size:12px;">
              &copy; SPLASH&#39;N&#39;GO! All Rights Reserved.
            </p>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>
`.trim()
}

function buildText(data: Record<string, string>): string {
  const areaType = classifyArea(data.area)
  const guidance = areaGuidance(areaType, data.area)

  return `
${data.companyName ? `${data.companyName}\n` : ""}${data.name} 様

スプラッシュンゴー FC担当です。
このたびは、スプラッシュンゴーのフランチャイズについてお問い合わせいただき、誠にありがとうございます。
まずは、下記より事業説明資料をご覧ください。

スプラッシュンゴー 事業説明資料（PDF）
${BUSINESS_GUIDE_URL}

${guidance}

━━━━━━━━━━━━━━━━━━━━━━━
【お問い合わせ受付内容】
お問い合わせ種別 : ${data.type}
お名前           : ${data.name}
${data.companyName ? `貴社名           : ${data.companyName}\n` : ""}${data.department ? `部署名・役職名   : ${data.department}\n` : ""}メールアドレス   : ${data.email}
電話番号         : ${data.phone}
ご利用経験       : ${data.experience}
出店希望エリア   : ${data.area}
土地の状況       : ${data.landStatus}${data.tsubo ? `（${data.tsubo}坪）` : ""}
ご希望の検討ステップ : ${data.steps}
${data.message ? `ご質問・ご要望   : ${data.message}\n` : ""}
━━━━━━━━━━━━━━━━━━━━━━━
${SIGNATURE_LINES.join("\n")}
`.trim()
}

async function sendReplyEmail(data: Record<string, string>) {
  const transporter = getTransporter()
  const pdf = await loadBusinessGuide()
  const areaType = classifyArea(data.area)

  // 九州エリアはアラテック社窓口をCCに入れ、「全員に返信」で同社に届くようにする
  const cc = areaType === "kyushu" ? [INFO_ADDRESS, ARATEC_ADDRESS] : undefined
  const replyTo = areaType === "kyushu" ? [INFO_ADDRESS, ARATEC_ADDRESS] : INFO_ADDRESS

  await transporter.sendMail({
    from: `"スプラッシュンゴー FC担当" <${INFO_ADDRESS}>`,
    replyTo,
    to: data.email,
    cc,
    subject: "【スプラッシュンゴー】フランチャイズ資料のご案内",
    text: buildText(data),
    html: buildHtml(data),
    attachments: pdf
      ? [
          {
            filename: BUSINESS_GUIDE_FILENAME,
            content: pdf,
            contentType: "application/pdf",
          },
        ]
      : [],
  })
}

// ---------------------------------------------------------------------------
// Google Chat notification
// ---------------------------------------------------------------------------

function buildChatText(data: Record<string, string>): string {
  return [
    "【新しいフランチャイズお問い合わせ】",
    `お名前: ${data.name}`,
    `お問い合わせ種別: ${data.type}`,
    data.companyName ? `貴社名: ${data.companyName}` : null,
    `メールアドレス: ${data.email}`,
    `電話番号: ${data.phone}`,
    data.companyUrl ? `会社URL: ${data.companyUrl}` : null,
    `出店希望エリア: ${data.area}`,
    `ご希望の検討ステップ: ${data.steps}`,
  ].filter(Boolean).join("\n")
}

async function postToGoogleChat(webhookUrl: string, text: string) {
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

async function notifyGoogleChat(data: Record<string, string>) {
  const webhookUrl = process.env.GOOGLE_CHAT_WEBHOOK_URL
  if (!webhookUrl) {
    throw new Error("GOOGLE_CHAT_WEBHOOK_URL is not configured")
  }

  const text = buildChatText(data)
  const targets = [webhookUrl]

  // 九州エリアの場合は九州グループにも通知
  const kyushuWebhookUrl = process.env.GOOGLE_CHAT_WEBHOOK_URL_KYUSHU
  if (kyushuWebhookUrl && KYUSHU_PREFECTURES.includes(data.area)) {
    targets.push(kyushuWebhookUrl)
  }

  await Promise.all(targets.map((url) => postToGoogleChat(url, text)))
}

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

export async function POST(req: NextRequest) {
  try {
    const data: Record<string, string> = await req.json()

    if (!data.email || !data.name) {
      return NextResponse.json({ error: "必須項目が不足しています" }, { status: 400 })
    }

    await Promise.all([
      appendToSheet(data),
      sendReplyEmail(data),
      notifyGoogleChat(data).catch((error) => {
        console.error("[submit] Google Chat通知に失敗しました:", error)
      }),
    ])

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error("[submit] Error:", err)
    return NextResponse.json(
      { error: "送信中にエラーが発生しました。しばらく経ってから再度お試しください。" },
      { status: 500 }
    )
  }
}
