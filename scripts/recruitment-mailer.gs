/**
 * SWSC Recruitment Email Mailer (Google Apps Script Web App)
 * Deploy under: swscsappha@sappha.ac.th
 *
 * วิธีตั้งค่า (ทำครั้งเดียว):
 * 1. เปิด https://script.google.com ด้วยบัญชี swscsappha@sappha.ac.th
 * 2. สร้างโปรเจกต์ใหม่ชื่อ "SWSC Recruitment Mailer" แล้ววางโค้ดนี้ลงใน Code.gs
 * 3. ไปที่ Project Settings (รูปเฟืองซ้ายล่าง) -> Script Properties -> Add script property:
 *      Property: MAILER_SECRET
 *      Value:    (ตั้งรหัสลับยาวๆ เช่น swsc-mail-2570-xxxx แล้วจำไว้ใส่ใน Supabase Secrets ด้วย)
 * 4. กด Deploy -> New deployment -> เลือก Type: Web app
 *      - Execute as: Me (swscsappha@sappha.ac.th)
 *      - Who has access: Anyone
 * 5. กด Deploy แล้วอนุญาตสิทธิ์ (Authorize) -> คัดลอก Web app URL (ลงท้ายด้วย /exec)
 * 6. นำค่า 2 ตัวไปใส่ใน Supabase Dashboard -> Edge Functions -> Secrets:
 *      - RECRUITMENT_MAILER_URL    = Web app URL ที่คัดลอกมา
 *      - RECRUITMENT_MAILER_SECRET = รหัสลับเดียวกับ MAILER_SECRET
 */

var SENDER_NAME = 'สภานักเรียนโรงเรียนสรรพวิทยาคม (SWSC.OFFICIAL)';
var REPLY_TO_EMAIL = 'swscsappha@sappha.ac.th';

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var data = JSON.parse(raw);

    var expectedSecret = PropertiesService.getScriptProperties().getProperty('MAILER_SECRET') || '';
    if (!expectedSecret || String(data.secret || '') !== expectedSecret) {
      return jsonOut({ ok: false, error: 'Unauthorized' });
    }

    var to = String(data.to || '').trim();
    var subject = String(data.subject || '').trim();
    var htmlBody = String(data.htmlBody || '').trim();
    if (!to || !subject || !htmlBody) {
      return jsonOut({ ok: false, error: 'Missing required fields (to, subject, htmlBody)' });
    }

    MailApp.sendEmail({
      to: to,
      subject: subject,
      htmlBody: htmlBody,
      name: SENDER_NAME,
      replyTo: String(data.replyTo || REPLY_TO_EMAIL),
    });

    return jsonOut({ ok: true, remainingQuota: MailApp.getRemainingDailyQuota() });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * กดรันฟังก์ชันนี้ใน GAS Editor เพื่อทดสอบส่งเมลเข้า swscsappha@sappha.ac.th
 */
function testSend() {
  MailApp.sendEmail({
    to: REPLY_TO_EMAIL,
    subject: '[ทดสอบ] ระบบแจ้งเตือนรับสมัครสภานักเรียน SWSC.OFFICIAL',
    htmlBody: '<p>ระบบส่งอีเมลรับสมัครสภานักเรียนพร้อมใช้งานแล้ว! (โควต้าคงเหลือวันนี้: ' + MailApp.getRemainingDailyQuota() + ' ฉบับ)</p>',
    name: SENDER_NAME,
    replyTo: REPLY_TO_EMAIL,
  });
}
