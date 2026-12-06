/**
 * ระบบส่งอีเมลยืนยันสิทธิ์เข้าค่าย Communi Creation Camp 2569
 * สำหรับ Google Sheets: "สมัครเข้าร่วมกิจกรรมค่าย Communi Creation Camp 2569 (การตอบกลับ)"
 *
 * วิธีใช้งาน:
 * 1. เปิด Google Sheets -> ส่วนขยาย (Extensions) -> Apps Script
 * 2. วางโค้ดนี้ลงไป แล้วกดบันทึก (Ctrl+S)
 * 3. รีเฟรชหน้า Google Sheets จะมีเมนู "ส่งอีเมลค่าย" ขึ้นมาด้านบน
 * 4. กด "1. ตั้งค่าชีตอัตโนมัติ" เพื่อสร้างแท็บ "ตั้งค่าอีเมล" และคอลัมน์สถานะ
 * 5. แก้ไขรายละเอียดค่ายและอีเมลทดสอบของทีมสภาในแท็บ "ตั้งค่าอีเมล"
 * 6. กด "2. ส่งอีเมลทดสอบ" เพื่อตรวจดูหน้าตาอีเมลจริงก่อน
 * 7. เมื่อพร้อมแล้ว กด "3. ส่งอีเมลยืนยันสิทธิ์ทั้งหมด"
 */

var CAMP_CONFIG = {
  RESPONSE_SHEET_NAME: 'การตอบแบบฟอร์ม 1',
  SETTINGS_SHEET_NAME: 'ตั้งค่าอีเมล',
  STATUS_COL_HEADER: 'สถานะการส่งอีเมล',
  SENT_AT_COL_HEADER: 'เวลาที่ส่ง',
  NOTE_COL_HEADER: 'หมายเหตุการส่ง',
  STATUS_SENT: 'ส่งแล้ว',
  STATUS_SKIPPED_DUP: 'ข้าม (อีเมลซ้ำ)',
  STATUS_FAILED: 'ส่งไม่สำเร็จ',
  DEFAULT_CONFIRM_URL: 'https://forms.gle/cPrsUg1NjzcxKdN27',
  DEFAULT_COUNCIL_TEST_EMAILS: [
    '32392@sappha.ac.th', // มิวสิค
    '32445@sappha.ac.th', // กัปตัน
    '32467@sappha.ac.th', // เฟรน
    '32525@sappha.ac.th', // ดรีม
    '32529@sappha.ac.th', // ชมพู่
    '32550@sappha.ac.th', // แปม
    '32552@sappha.ac.th', // อ้วน
    '32567@sappha.ac.th', // ต้นต้น
    '32575@sappha.ac.th', // น้ำขิง
    '32577@sappha.ac.th', // น้ำนัน
    '32585@sappha.ac.th', // น้ำพัด
    '32650@sappha.ac.th', // โต๋
    '32681@sappha.ac.th', // ณโม
    '32695@sappha.ac.th', // คิวซัง
    '32696@sappha.ac.th', // มิก
    '32699@sappha.ac.th', // ใบหม่อน
    '32700@sappha.ac.th', // โฟกัส
    '32702@sappha.ac.th', // พอใจ
    '32705@sappha.ac.th', // ใบเตย
    '32740@sappha.ac.th', // ปลายฟ้า
    '32743@sappha.ac.th', // ข้าวปุ้น
    '32795@sappha.ac.th', // โนโน
    '32839@sappha.ac.th', // พี
    '33583@sappha.ac.th', // เจมส์
    '34742@sappha.ac.th', // กร
    '34758@sappha.ac.th', // ออโต้
    '34800@sappha.ac.th', // ชัย
    '34813@sappha.ac.th', // ฟิล์ม
    '34841@sappha.ac.th', // ปาม
  ].join(', '),
  TIMEZONE: 'Asia/Bangkok',
};

/**
 * สร้างเมนูบนแถบเมนูของ Google Sheets อัตโนมัติเมื่อเปิดไฟล์
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('ส่งอีเมลค่าย')
    .addItem('1. ตั้งค่าชีตอัตโนมัติ (สร้างแท็บตั้งค่า + คอลัมน์สถานะ)', 'setupCampMailerSheets')
    .addSeparator()
    .addItem('2. ส่งทดสอบหาตัวฉัน (เมลของฉันคนเดียว)', 'sendTestToMe')
    .addItem('3. ส่งทดสอบหาเพื่อนสภา (ตามรายชื่อในแท็บตั้งค่า)', 'sendTestToCouncil')
    .addItem('4. ส่งอีเมลยืนยันสิทธิ์ทั้งหมด (เฉพาะแถวที่ยังไม่ได้ส่ง)', 'sendAllPendingCampEmails')
    .addSeparator()
    .addItem('5. เช็คโควตาอีเมลคงเหลือวันนี้', 'checkRemainingEmailQuota')
    .addToUi();
}

/**
 * 1. ตั้งค่าชีตอัตโนมัติ: สร้างแท็บ "ตั้งค่าอีเมล" และเพิ่มคอลัมน์สถานะใน "การตอบแบบฟอร์ม 1"
 */
function setupCampMailerSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ui = SpreadsheetApp.getUi();

  // 1) เตรียมแท็บ "ตั้งค่าอีเมล"
  var settingsSheet = ss.getSheetByName(CAMP_CONFIG.SETTINGS_SHEET_NAME);
  var createdSettings = false;
  if (!settingsSheet) {
    settingsSheet = ss.insertSheet(CAMP_CONFIG.SETTINGS_SHEET_NAME);
    createdSettings = true;

    var defaultRows = [
      ['หัวข้อการตั้งค่า', 'ค่าที่ใช้งาน (แก้ไขช่องนี้)', 'คำอธิบาย'],
      ['ชื่อค่าย', 'Communi Creation Camp 2569', 'ชื่อกิจกรรมที่จะแสดงบนหัวอีเมล'],
      ['หัวข้ออีเมล (Subject)', 'แจ้งสิทธิ์เข้าร่วมกิจกรรมค่าย Communi Creation Camp 2569 และกรุณายืนยันสิทธิ์', 'หัวข้ออีเมลที่ผู้รับจะเห็น'],
      ['ชื่อผู้ส่ง (Sender Name)', 'สภานักเรียนโรงเรียนสรรพวิทยาคม', 'ชื่อที่แสดงเป็นผู้ส่งอีเมล'],
      ['อีเมลสำหรับตอบกลับ (Reply-To)', Session.getActiveUser().getEmail() || '', 'หากผู้รับกดตอบกลับ อีเมลจะส่งมาที่อยู่นี้ (เว้นว่างได้)'],
      ['ข้อความต้อนรับ / แจ้งผล', 'ขอแสดงความยินดี! คุณได้รับสิทธิ์เข้าร่วมกิจกรรมค่าย Communi Creation Camp 2569 กรุณาตรวจสอบข้อมูลส่วนตัวและกดปุ่มด้านล่างเพื่อยืนยันสิทธิ์ภายในเวลาที่กำหนด', 'ย่อหน้าแรกหลังคำทักทาย'],
      ['วันและเวลาจัดกิจกรรม', 'โปรดระบุวันและเวลาจัดค่าย (เช่น วันที่ ... พ.ศ. 2569 เวลา 08.00 - 16.30 น.)', 'รายละเอียดวันเวลาจัดค่าย'],
      ['สถานที่จัดกิจกรรม', 'โปรดระบุสถานที่จัดค่าย (เช่น หอประชุมโรงเรียนสรรพวิทยาคม)', 'สถานที่จัดกิจกรรม'],
      ['กำหนดส่งแบบฟอร์มยืนยันสิทธิ์', 'โปรดระบุวัน-เวลาปิดรับยืนยันสิทธิ์ (เช่น ภายในวันที่ ... เวลา 23.59 น.)', 'เว้นว่างได้หากไม่ต้องการแสดงกล่องแจ้งเตือนกำหนดเวลา'],
      ['ข้อความปุ่มยืนยันสิทธิ์', 'คลิกเพื่อยืนยันสิทธิ์เข้าร่วมค่าย', 'ข้อความบนปุ่มสีเหลืองในอีเมล'],
      ['ลิงก์ฟอร์มยืนยันสิทธิ์', CAMP_CONFIG.DEFAULT_CONFIRM_URL, 'ลิงก์ Google Form หรือ OpenChat'],
      ['หมายเหตุเพิ่มเติม / สิ่งที่ต้องเตรียม', 'หากมีข้อสงสัยสามารถติดต่อพี่ๆ สภานักเรียนได้ทางช่องทางติดต่อด้านล่าง', 'เว้นว่างได้หากไม่ต้องการแสดง'],
      ['ช่องทางติดต่อสอบถาม', 'สภานักเรียนโรงเรียนสรรพวิทยาคม (IG / Line / ห้องสภานักเรียน)', 'แสดงบริเวณด้านล่างของอีเมล'],
      ['อีเมลทดสอบ (ทีมสภา)', CAMP_CONFIG.DEFAULT_COUNCIL_TEST_EMAILS, 'ใส่ได้หลายอีเมล คั่นด้วยเครื่องหมายจุลภาค (,) สำหรับกดเมนู "ส่งอีเมลทดสอบ"'],
      ['จำกัดเฉพาะโดเมนโรงเรียน', 'sappha.ac.th', 'ถ้าใส่ไว้จะเตือนหากพบอีเมลนอกโดเมนนี้ (เว้นว่างหากต้องการส่งทุกโดเมน)'],
    ];

    settingsSheet.getRange(1, 1, defaultRows.length, 3).setValues(defaultRows);
    settingsSheet.getRange(1, 1, 1, 3)
      .setBackground('#4c1d95')
      .setFontColor('#ffffff')
      .setFontWeight('bold');
    settingsSheet.getRange(2, 1, defaultRows.length - 1, 1)
      .setBackground('#f5f3ff')
      .setFontWeight('bold');
    settingsSheet.getRange(2, 2, defaultRows.length - 1, 1)
      .setBackground('#fefce8');
    settingsSheet.setColumnWidth(1, 240);
    settingsSheet.setColumnWidth(2, 460);
    settingsSheet.setColumnWidth(3, 360);
    settingsSheet.getRange(1, 1, defaultRows.length, 3).setWrap(true);
    settingsSheet.setFrozenRows(1);
  }

  // 2) เพิ่มคอลัมน์สถานะในแท็บ "การตอบแบบฟอร์ม 1"
  var responseSheet = ss.getSheetByName(CAMP_CONFIG.RESPONSE_SHEET_NAME);
  var addedCols = [];
  if (responseSheet) {
    var headers = getTrimmedHeaders_(responseSheet);
    var requiredCols = [
      CAMP_CONFIG.STATUS_COL_HEADER,
      CAMP_CONFIG.SENT_AT_COL_HEADER,
      CAMP_CONFIG.NOTE_COL_HEADER,
    ];
    for (var i = 0; i < requiredCols.length; i++) {
      if (headers.indexOf(requiredCols[i]) === -1) {
        var nextCol = responseSheet.getLastColumn() + 1;
        var headerCell = responseSheet.getRange(1, nextCol);
        headerCell.setValue(requiredCols[i])
          .setBackground('#4c1d95')
          .setFontColor('#facc15')
          .setFontWeight('bold');
        addedCols.push(requiredCols[i]);
      }
    }
  }

  var msg = [];
  msg.push(createdSettings
    ? '• สร้างแท็บ "' + CAMP_CONFIG.SETTINGS_SHEET_NAME + '" เรียบร้อยแล้ว'
    : '• พบแท็บ "' + CAMP_CONFIG.SETTINGS_SHEET_NAME + '" อยู่แล้ว (ไม่ได้เขียนทับ)');

  if (!responseSheet) {
    msg.push('• ไม่พบแท็บ "' + CAMP_CONFIG.RESPONSE_SHEET_NAME + '" กรุณาตรวจสอบชื่อแท็บ');
  } else if (addedCols.length > 0) {
    msg.push('• เพิ่มคอลัมน์ใน "' + CAMP_CONFIG.RESPONSE_SHEET_NAME + '": ' + addedCols.join(', '));
  } else {
    msg.push('• คอลัมน์สถานะใน "' + CAMP_CONFIG.RESPONSE_SHEET_NAME + '" พร้อมใช้งานแล้ว');
  }

  msg.push('\nขั้นตอนถัดไป: ไปที่แท็บ "' + CAMP_CONFIG.SETTINGS_SHEET_NAME + '" เพื่อกรอกวันเวลา/สถานที่ค่าย และใส่อีเมลทีมสภาเพื่อทดสอบส่งก่อนครับ');
  ui.alert('ตั้งค่าชีตเสร็จสิ้น', msg.join('\n'), ui.ButtonSet.OK);
}

var COUNCIL_DIRECTORY = {
  '32392@sappha.ac.th': { fullName: 'นายกรวิชญ์ กันทะถ้ำ', nickname: 'มิวสิค', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32392' },
  '32445@sappha.ac.th': { fullName: 'นายพีรพัฒน์ เอี่ยมละ', nickname: 'กัปตัน', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32445' },
  '32467@sappha.ac.th': { fullName: 'นางสาวพรพัสนันท์ เกิดแก้ว', nickname: 'เฟรน', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32467' },
  '32525@sappha.ac.th': { fullName: 'นายสุรจักษ์ ธรรมใจ', nickname: 'ดรีม', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32525' },
  '32529@sappha.ac.th': { fullName: 'นางสาวกมลพรรณ เมธาวิจิตร', nickname: 'ชมพู่', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32529' },
  '32550@sappha.ac.th': { fullName: 'นางสาวศิรภัสสร ต๊ะศิร', nickname: 'แปม', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32550' },
  '32552@sappha.ac.th': { fullName: 'นางสาวสุทธญาณ์ กวินวาณิช', nickname: 'อ้วน', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32552' },
  '32567@sappha.ac.th': { fullName: 'นางสาวกาญจนา หลอมทอง', nickname: 'ต้นต้น', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32567' },
  '32575@sappha.ac.th': { fullName: 'นางสาวธัญญรัตน์ จาบสันต์เทียะ', nickname: 'น้ำขิง', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32575' },
  '32577@sappha.ac.th': { fullName: 'นางสาวนันทิชา หล้าป่า', nickname: 'น้ำนัน', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32577' },
  '32585@sappha.ac.th': { fullName: 'นางสาวภัททิยา ฉิมสนิท', nickname: 'น้ำพัด', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32585' },
  '32650@sappha.ac.th': { fullName: 'นายสุวรรณวัฒน์ ก้องเวหา', nickname: 'โต๋', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32650' },
  '32681@sappha.ac.th': { fullName: 'นายณตะวัน สุวรรณจักร', nickname: 'ณโม', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32681' },
  '32695@sappha.ac.th': { fullName: 'นายศิรชัช ต๊ะสมัย', nickname: 'คิวซัง', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32695' },
  '32696@sappha.ac.th': { fullName: 'นายศุภวิชญ์ กล่อมยิ้ม', nickname: 'มิก', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32696' },
  '32699@sappha.ac.th': { fullName: 'นางสาวจันทมณี จันทร์แก้วปง', nickname: 'ใบหม่อน', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32699' },
  '32700@sappha.ac.th': { fullName: 'นางสาวจิณัฐตา กิมวานนท', nickname: 'โฟกัส', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32700' },
  '32702@sappha.ac.th': { fullName: 'นางสาวณัชชา วิชนภัทรสมุทร', nickname: 'พอใจ', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32702' },
  '32705@sappha.ac.th': { fullName: 'นางสาวทิตติกรณ์ แสงหงษ์', nickname: 'ใบเตย', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32705' },
  '32740@sappha.ac.th': { fullName: 'นางสาวศุภกานต์ เทมียะโก', nickname: 'ปลายฟ้า', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32740' },
  '32743@sappha.ac.th': { fullName: 'นางสาวสุพิชฌาย์ ชุมภูเทพ', nickname: 'ข้าวปุ้น', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32743' },
  '32795@sappha.ac.th': { fullName: 'นางสาวโนโน', nickname: 'โนโน', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32795' },
  '32839@sappha.ac.th': { fullName: 'นายพีรพล ทวีทรัพย์ล้ำเลิศ', nickname: 'พี', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '32839' },
  '33583@sappha.ac.th': { fullName: 'นายวชิรวิชญ์ บุญนพไท', nickname: 'เจมส์', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '33583' },
  '34742@sappha.ac.th': { fullName: 'นางสาวสิริกร ธิติวราพร', nickname: 'กร', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '34742' },
  '34758@sappha.ac.th': { fullName: 'นายณัฐชนน เสาร์เทพ', nickname: 'ออโต้', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '34758' },
  '34800@sappha.ac.th': { fullName: 'นายสมชาย', nickname: 'ชัย', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '34800' },
  '34813@sappha.ac.th': { fullName: 'นายปพน ไทยตรง', nickname: 'ฟิล์ม', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '34813' },
  '34841@sappha.ac.th': { fullName: 'นายวัชรพล ภางาม', nickname: 'ปาม', classRoom: 'คณะกรรมการสภานักเรียน', studentId: '34841' },
};

function getTestApplicantByEmail_(email) {
  var normalized = normalizeEmail_(email);
  if (COUNCIL_DIRECTORY[normalized]) {
    return COUNCIL_DIRECTORY[normalized];
  }
  return {
    fullName: 'สมาชิกสภานักเรียน (ทดสอบ)',
    nickname: '',
    classRoom: 'คณะกรรมการสภานักเรียน',
    studentId: normalized.split('@')[0] || '-',
  };
}

/**
 * 2. ส่งอีเมลทดสอบหาตัวฉัน (อีเมลบัญชีที่กำลังเปิดชีตอยู่)
 */
function sendTestToMe() {
  var ui = SpreadsheetApp.getUi();
  var myEmail = normalizeEmail_(Session.getActiveUser().getEmail());
  if (!isValidEmail_(myEmail)) {
    ui.alert('ไม่พบอีเมลของบัญชีนี้', 'ไม่สามารถอ่านอีเมลของบัญชีที่ใช้งานอยู่ได้ กรุณาลองใหม่อีกครั้ง', ui.ButtonSet.OK);
    return;
  }

  var settings = loadCampSettings_();
  var applicant = getTestApplicantByEmail_(myEmail);
  var subject = '[ทดสอบ] ' + (settings['หัวข้ออีเมล (Subject)'] || 'แจ้งสิทธิ์เข้าร่วมกิจกรรมค่าย');
  var mailOptions = buildMailOptions_(applicant, settings, true);

  try {
    MailApp.sendEmail(myEmail, subject, mailOptions.plainBody, mailOptions.options);
    ui.alert('ส่งทดสอบหาตัวฉันสำเร็จ', 'ส่งอีเมลตัวอย่างไปที่: ' + myEmail + ' (' + applicant.fullName + ') เรียบร้อยแล้วครับ', ui.ButtonSet.OK);
  } catch (err) {
    ui.alert('ส่งทดสอบไม่สำเร็จ', 'เกิดข้อผิดพลาด: ' + (err.message || String(err)), ui.ButtonSet.OK);
  }
}

/**
 * 3. ส่งอีเมลทดสอบให้เพื่อนสภาตรวจสอบก่อนส่งจริง (ขึ้นชื่อของแต่ละคนตามอีเมล)
 */
function sendTestToCouncil() {
  var ui = SpreadsheetApp.getUi();
  var settings = loadCampSettings_();
  var testEmailRaw = settings['อีเมลทดสอบ (ทีมสภา)'] || '';
  var testEmails = parseEmailList_(testEmailRaw);

  if (testEmails.length === 0) {
    ui.alert('ไม่พบอีเมลเพื่อนสภา', 'กรุณากรอกอีเมลในแท็บ "' + CAMP_CONFIG.SETTINGS_SHEET_NAME + '" ช่อง "อีเมลทดสอบ (ทีมสภา)" ก่อนครับ', ui.ButtonSet.OK);
    return;
  }

  var confirm = ui.alert(
    'ยืนยันการส่งทดสอบหาเพื่อนสภา',
    'กำลังจะส่งอีเมลทดสอบไปยังเพื่อนสภาจำนวน ' + testEmails.length + ' คน (ขึ้นชื่อจริงของแต่ละคน)\n(โควตาคงเหลือวันนี้: ' + MailApp.getRemainingDailyQuota() + ' ฉบับ)\n\nต้องการส่งเลยหรือไม่?',
    ui.ButtonSet.YES_NO
  );
  if (confirm !== ui.Button.YES) {
    return;
  }

  var subject = '[ทดสอบ] ' + (settings['หัวข้ออีเมล (Subject)'] || 'แจ้งสิทธิ์เข้าร่วมกิจกรรมค่าย');

  var sent = [];
  var failed = [];
  for (var i = 0; i < testEmails.length; i++) {
    try {
      var applicant = getTestApplicantByEmail_(testEmails[i]);
      var mailOptions = buildMailOptions_(applicant, settings, true);
      MailApp.sendEmail(testEmails[i], subject, mailOptions.plainBody, mailOptions.options);
      sent.push(testEmails[i]);
    } catch (err) {
      failed.push(testEmails[i] + ' (' + err.message + ')');
    }
  }

  var summary = 'ส่งอีเมลทดสอบหาเพื่อนสภาสำเร็จ: ' + sent.length + ' รายการ';
  if (failed.length > 0) {
    summary += '\n\nส่งไม่สำเร็จ: ' + failed.length + ' รายการ\n' + failed.join('\n');
  }
  ui.alert('ผลการส่งทดสอบหาเพื่อนสภา', summary, ui.ButtonSet.OK);
}

function buildMailOptions_(applicant, settings, isTest) {
  var htmlBody = buildCampEmailHtml_(applicant, settings, isTest);
  var plainBody = buildCampEmailPlainText_(applicant, settings, isTest);
  var options = {
    htmlBody: htmlBody,
    name: settings['ชื่อผู้ส่ง (Sender Name)'] || 'สภานักเรียน',
  };
  if (settings['อีเมลสำหรับตอบกลับ (Reply-To)']) {
    options.replyTo = settings['อีเมลสำหรับตอบกลับ (Reply-To)'];
  }
  return { plainBody: plainBody, options: options };
}

/**
 * 3. ส่งอีเมลยืนยันสิทธิ์ให้ทุกคนในชีต "การตอบแบบฟอร์ม 1" ที่ยังไม่ได้ส่ง
 */
function sendAllPendingCampEmails() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ui = SpreadsheetApp.getUi();
  var sheet = ss.getSheetByName(CAMP_CONFIG.RESPONSE_SHEET_NAME);

  if (!sheet) {
    ui.alert('ไม่พบชีตข้อมูล', 'ไม่พบแท็บชื่อ "' + CAMP_CONFIG.RESPONSE_SHEET_NAME + '"', ui.ButtonSet.OK);
    return;
  }

  var settings = loadCampSettings_();
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2) {
    ui.alert('ไม่มีข้อมูลผู้สมัคร', 'ไม่พบรายชื่อในแท็บ "' + CAMP_CONFIG.RESPONSE_SHEET_NAME + '"', ui.ButtonSet.OK);
    return;
  }

  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = values[0].map(function (h) { return String(h || '').trim(); });

  var colIdx = {
    email: headers.indexOf('ที่อยู่อีเมล'),
    prefix: headers.indexOf('คำนำหน้า'),
    firstName: headers.indexOf('ชื่อ'),
    lastName: headers.indexOf('นามสกุล'),
    nickname: headers.indexOf('ชื่อเล่น'),
    grade: headers.indexOf('ระดับชั้น'),
    room: headers.indexOf('ห้อง'),
    studentId: headers.indexOf('เลขประจำตัวนักเรียน'),
    status: headers.indexOf(CAMP_CONFIG.STATUS_COL_HEADER),
    sentAt: headers.indexOf(CAMP_CONFIG.SENT_AT_COL_HEADER),
    note: headers.indexOf(CAMP_CONFIG.NOTE_COL_HEADER),
  };

  if (colIdx.email === -1) {
    ui.alert('ไม่พบคอลัมน์อีเมล', 'ไม่พบหัวตาราง "ที่อยู่อีเมล" ในแถวที่ 1', ui.ButtonSet.OK);
    return;
  }
  if (colIdx.status === -1 || colIdx.sentAt === -1 || colIdx.note === -1) {
    ui.alert('ยังไม่ได้ตั้งค่าคอลัมน์สถานะ', 'กรุณากดเมนู "1. ตั้งค่าชีตอัตโนมัติ" ก่อนส่งอีเมลครับ', ui.ButtonSet.OK);
    return;
  }

  // นับจำนวนแถวที่รอส่ง และเก็บอีเมลที่เคยส่งไปแล้วเพื่อกันส่งซ้ำ
  var alreadySentEmails = {};
  var pendingRows = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var email = normalizeEmail_(row[colIdx.email]);
    var status = String(row[colIdx.status] || '').trim();
    if (status === CAMP_CONFIG.STATUS_SENT && email) {
      alreadySentEmails[email] = true;
    } else if (status !== CAMP_CONFIG.STATUS_SENT && status !== CAMP_CONFIG.STATUS_SKIPPED_DUP) {
      pendingRows.push(r);
    }
  }

  if (pendingRows.length === 0) {
    ui.alert('ไม่มีรายการรอส่ง', 'ทุกรายการในชีตถูกส่งอีเมลเรียบร้อยแล้วครับ', ui.ButtonSet.OK);
    return;
  }

  var remainingQuota = MailApp.getRemainingDailyQuota();
  var confirmMsg =
    'พบรายชื่อที่ยังไม่ได้ส่งจำนวน ' + pendingRows.length + ' แถว\n' +
    'โควตาอีเมลคงเหลือวันนี้: ' + remainingQuota + ' ฉบับ\n\n' +
    'หัวข้ออีเมล:\n' + (settings['หัวข้ออีเมล (Subject)'] || '-') + '\n\n' +
    'ลิงก์ยืนยันสิทธิ์:\n' + (settings['ลิงก์ฟอร์มยืนยันสิทธิ์'] || '-') + '\n\n' +
    'ต้องการเริ่มส่งอีเมลจริงตอนนี้เลยหรือไม่?';

  var confirm = ui.alert('ยืนยันการส่งอีเมลจริง', confirmMsg, ui.ButtonSet.YES_NO);
  if (confirm !== ui.Button.YES) {
    return;
  }

  var subject = settings['หัวข้ออีเมล (Subject)'] || 'แจ้งสิทธิ์เข้าร่วมกิจกรรมค่าย Communi Creation Camp 2569';
  var allowedDomain = String(settings['จำกัดเฉพาะโดเมนโรงเรียน'] || '').trim().toLowerCase();
  var mailOptionsBase = {
    name: settings['ชื่อผู้ส่ง (Sender Name)'] || 'สภานักเรียน',
  };
  if (settings['อีเมลสำหรับตอบกลับ (Reply-To)']) {
    mailOptionsBase.replyTo = settings['อีเมลสำหรับตอบกลับ (Reply-To)'];
  }

  var sentCount = 0;
  var skippedDupCount = 0;
  var failedCount = 0;
  var stoppedByQuota = false;

  for (var i = 0; i < pendingRows.length; i++) {
    var rowIndex = pendingRows[i];
    var sheetRowNumber = rowIndex + 1;
    var rowData = values[rowIndex];
    var emailAddr = normalizeEmail_(rowData[colIdx.email]);

    if (!isValidEmail_(emailAddr)) {
      writeRowStatus_(sheet, sheetRowNumber, colIdx, CAMP_CONFIG.STATUS_FAILED, '', 'รูปแบบอีเมลไม่ถูกต้อง');
      failedCount++;
      continue;
    }

    if (allowedDomain && emailAddr.indexOf('@' + allowedDomain) === -1) {
      writeRowStatus_(sheet, sheetRowNumber, colIdx, CAMP_CONFIG.STATUS_FAILED, '', 'ไม่ใช่อีเมลโดเมน @' + allowedDomain);
      failedCount++;
      continue;
    }

    if (alreadySentEmails[emailAddr]) {
      writeRowStatus_(sheet, sheetRowNumber, colIdx, CAMP_CONFIG.STATUS_SKIPPED_DUP, '', 'อีเมลนี้ถูกส่งไปแล้วในแถวอื่น');
      skippedDupCount++;
      continue;
    }

    if (MailApp.getRemainingDailyQuota() <= 0) {
      stoppedByQuota = true;
      break;
    }

    var applicant = extractApplicant_(rowData, colIdx);
    try {
      var htmlBody = buildCampEmailHtml_(applicant, settings, false);
      var plainBody = buildCampEmailPlainText_(applicant, settings, false);
      var options = {
        htmlBody: htmlBody,
        name: mailOptionsBase.name,
      };
      if (mailOptionsBase.replyTo) {
        options.replyTo = mailOptionsBase.replyTo;
      }

      MailApp.sendEmail(emailAddr, subject, plainBody, options);
      var timestamp = Utilities.formatDate(new Date(), CAMP_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
      writeRowStatus_(sheet, sheetRowNumber, colIdx, CAMP_CONFIG.STATUS_SENT, timestamp, '');
      alreadySentEmails[emailAddr] = true;
      sentCount++;

      if (sentCount % 10 === 0) {
        SpreadsheetApp.flush();
      }
    } catch (err) {
      writeRowStatus_(sheet, sheetRowNumber, colIdx, CAMP_CONFIG.STATUS_FAILED, '', err.message || String(err));
      failedCount++;
    }
  }

  SpreadsheetApp.flush();

  var resultLines = [
    '• ส่งสำเร็จ: ' + sentCount + ' ฉบับ',
    '• ข้าม (อีเมลซ้ำ): ' + skippedDupCount + ' แถว',
    '• ส่งไม่สำเร็จ: ' + failedCount + ' แถว',
    '• โควตาอีเมลคงเหลือวันนี้: ' + MailApp.getRemainingDailyQuota() + ' ฉบับ',
  ];
  if (stoppedByQuota) {
    resultLines.push('\n⚠️ หยุดส่งกลางคันเนื่องจากโควตาอีเมลรายวันหมดแล้ว สามารถมากดส่งต่อในวันพรุ่งนี้ได้ ระบบจะไม่ส่งซ้ำคนที่ส่งแล้วครับ');
  }
  ui.alert('สรุปผลการส่งอีเมล', resultLines.join('\n'), ui.ButtonSet.OK);
}

/**
 * 4. เช็คโควตาอีเมลคงเหลือวันนี้
 */
function checkRemainingEmailQuota() {
  var quota = MailApp.getRemainingDailyQuota();
  SpreadsheetApp.getUi().alert(
    'โควตาอีเมลคงเหลือวันนี้',
    'บัญชีนี้สามารถส่งอีเมลได้อีก ' + quota + ' ฉบับในวันนี้ครับ',
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

/* ============================================================================
 * Helper Functions: อ่านตั้งค่า, จัดรูปแบบข้อมูล และสร้าง HTML อีเมล (สีม่วง-เหลือง)
 * ============================================================================ */

function loadCampSettings_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(CAMP_CONFIG.SETTINGS_SHEET_NAME);
  var map = {};
  if (!sheet) {
    throw new Error('ไม่พบแท็บ "' + CAMP_CONFIG.SETTINGS_SHEET_NAME + '" กรุณากดเมนู "1. ตั้งค่าชีตอัตโนมัติ" ก่อนครับ');
  }
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    var key = String(data[i][0] || '').trim();
    var val = String(data[i][1] || '').trim();
    if (key) map[key] = val;
  }
  return map;
}

function getTrimmedHeaders_(sheet) {
  var lastCol = sheet.getLastColumn();
  if (lastCol < 1) return [];
  var row = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  return row.map(function (h) { return String(h || '').trim(); });
}

function writeRowStatus_(sheet, rowNumber, colIdx, status, sentAt, note) {
  sheet.getRange(rowNumber, colIdx.status + 1).setValue(status);
  if (sentAt !== '') {
    sheet.getRange(rowNumber, colIdx.sentAt + 1).setValue(sentAt);
  }
  sheet.getRange(rowNumber, colIdx.note + 1).setValue(note);
}

function extractApplicant_(row, colIdx) {
  var prefix = colIdx.prefix !== -1 ? cleanField_(row[colIdx.prefix]) : '';
  var firstName = colIdx.firstName !== -1 ? cleanField_(row[colIdx.firstName]) : '';
  var lastName = colIdx.lastName !== -1 ? cleanField_(row[colIdx.lastName]) : '';
  var nickname = colIdx.nickname !== -1 ? cleanField_(row[colIdx.nickname]) : '';
  var grade = colIdx.grade !== -1 ? cleanField_(row[colIdx.grade]) : '';
  var room = colIdx.room !== -1 ? cleanField_(row[colIdx.room]) : '';
  var studentId = colIdx.studentId !== -1 ? cleanField_(row[colIdx.studentId]) : '';

  var fullName = (prefix + firstName + (lastName ? ' ' + lastName : '')).trim() || 'ผู้สมัครเข้าร่วมกิจกรรม';
  var classRoom = grade && room ? (grade + '/' + room) : (grade || room || '-');

  return {
    fullName: fullName,
    nickname: nickname,
    classRoom: classRoom,
    studentId: studentId || '-',
  };
}

function getSampleApplicant_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(CAMP_CONFIG.RESPONSE_SHEET_NAME);
  if (sheet && sheet.getLastRow() >= 2) {
    var headers = getTrimmedHeaders_(sheet);
    var row = sheet.getRange(2, 1, 1, headers.length).getValues()[0];
    var colIdx = {
      prefix: headers.indexOf('คำนำหน้า'),
      firstName: headers.indexOf('ชื่อ'),
      lastName: headers.indexOf('นามสกุล'),
      nickname: headers.indexOf('ชื่อเล่น'),
      grade: headers.indexOf('ระดับชั้น'),
      room: headers.indexOf('ห้อง'),
      studentId: headers.indexOf('เลขประจำตัวนักเรียน'),
    };
    return extractApplicant_(row, colIdx);
  }
  return {
    fullName: 'เด็กหญิงตัวอย่าง ทดสอบระบบ',
    nickname: 'ทดสอบ',
    classRoom: 'ม.1/1',
    studentId: '35000',
  };
}

function cleanField_(value) {
  var str = String(value == null ? '' : value).trim();
  if (str === '-' || str === '--') return '';
  return str;
}

function normalizeEmail_(value) {
  return String(value == null ? '' : value).trim().toLowerCase();
}

function isValidEmail_(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function parseEmailList_(raw) {
  return String(raw || '')
    .split(/[\n,;]+/)
    .map(function (e) { return normalizeEmail_(e); })
    .filter(function (e) { return isValidEmail_(e); });
}

function escapeHtml_(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/\n/g, '<br>');
}

/**
 * สร้างเนื้อหาอีเมล HTML โทนสี SWSC Official (ม่วงเข้มรอยัล + ทองอำพัน)
 */
function buildCampEmailHtml_(applicant, settings, isTest) {
  var campName = settings['ชื่อค่าย'] || 'Communi Creation Camp 2569';
  var greetingMsg = settings['ข้อความต้อนรับ / แจ้งผล'] || '';
  var eventDate = settings['วันและเวลาจัดกิจกรรม'] || '';
  var eventLocation = settings['สถานที่จัดกิจกรรม'] || '';
  var deadline = settings['กำหนดส่งแบบฟอร์มยืนยันสิทธิ์'] || '';
  var ctaLabel = settings['ข้อความปุ่มยืนยันสิทธิ์'] || 'คลิกเพื่อยืนยันสิทธิ์เข้าร่วมค่าย';
  var confirmUrl = settings['ลิงก์ฟอร์มยืนยันสิทธิ์'] || CAMP_CONFIG.DEFAULT_CONFIRM_URL;
  var extraNote = settings['หมายเหตุเพิ่มเติม / สิ่งที่ต้องเตรียม'] || '';
  var contactInfo = settings['ช่องทางติดต่อสอบถาม'] || 'สภานักเรียนโรงเรียนสรรพวิทยาคม';

  var greetingName = escapeHtml_(applicant.fullName) +
    (applicant.nickname ? ' (น้อง' + escapeHtml_(applicant.nickname) + ')' : '');

  var testBanner = isTest
    ? '<div style="background:#fffbeb;color:#4a1270;padding:10px 16px;text-align:center;font-size:12.5px;font-weight:bold;border-bottom:1px solid #fcd34d;">⚠️ อีเมลฉบับนี้เป็นการส่งทดสอบสำหรับทีมสภานักเรียน</div>'
    : '';

  var deadlineBox = deadline
    ? '<div style="margin:20px 0;padding:14px 18px;background:#fffbeb;border-left:4px solid #f59e0b;border-radius:10px;color:#78350f;font-size:14px;line-height:1.6;">' +
        '<strong style="color:#4a1270;">⏰ กำหนดยืนยันสิทธิ์:</strong> ' + escapeHtml_(deadline) +
      '</div>'
    : '';

  var detailRows = '';
  if (eventDate) {
    detailRows +=
      '<tr>' +
        '<td style="padding:6px 0;color:#4a1270;font-weight:bold;width:130px;vertical-align:top;">📅 วันและเวลา:</td>' +
        '<td style="padding:6px 0;color:#1f2937;">' + escapeHtml_(eventDate) + '</td>' +
      '</tr>';
  }
  if (eventLocation) {
    detailRows +=
      '<tr>' +
        '<td style="padding:6px 0;color:#4a1270;font-weight:bold;width:130px;vertical-align:top;">📍 สถานที่:</td>' +
        '<td style="padding:6px 0;color:#1f2937;">' + escapeHtml_(eventLocation) + '</td>' +
      '</tr>';
  }

  var campDetailsSection = detailRows
    ? '<div style="margin:20px 0;padding:18px 20px;background:#faf8fc;border:1px solid #e9d5ff;border-radius:12px;">' +
        '<div style="font-size:14.5px;font-weight:bold;color:#2d1046;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid #f3e8ff;">รายละเอียดกิจกรรมค่าย</div>' +
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;line-height:1.65;">' +
          detailRows +
        '</table>' +
      '</div>'
    : '';

  var extraNoteSection = extraNote
    ? '<p style="margin:18px 0 0;font-size:14px;line-height:1.7;color:#4b5563;">' + escapeHtml_(extraNote) + '</p>'
    : '';

  return (
    '<!DOCTYPE html>' +
    '<html lang="th">' +
    '<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>' +
    '<body style="margin:0;padding:0;background-color:#f4f1f8;font-family:\'Prompt\',\'Sarabun\',\'Noto Sans Thai\',Tahoma,Arial,sans-serif;color:#1f2937;">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f1f8;padding:28px 12px;">' +
        '<tr><td align="center">' +
          '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 10px 30px rgba(30,10,46,0.14);border:1px solid #e9d5ff;">' +
            '<tr><td>' + testBanner + '</td></tr>' +
            // Header สไตล์ SWSC Official (Royal Purple #1e0a2e -> #2d1046 -> #4a1270 + Gold #f59e0b)
            '<tr>' +
              '<td style="background:linear-gradient(135deg,#1e0a2e 0%,#2d1046 50%,#4a1270 100%);padding:34px 28px 30px;text-align:center;border-bottom:4px solid #f59e0b;">' +
                '<div style="font-size:11.5px;letter-spacing:1.4px;color:#fcd34d;font-weight:bold;text-transform:uppercase;margin-bottom:10px;">' +
                  'SWSC OFFICIAL • สภานักเรียนโรงเรียนสรรพวิทยาคม' +
                '</div>' +
                '<h1 style="margin:0 0 12px;font-size:24px;line-height:1.35;color:#ffffff;font-weight:bold;">' +
                  escapeHtml_(campName) +
                '</h1>' +
                '<div style="display:inline-block;background-color:rgba(251,191,36,0.16);color:#fbbf24;border:1px solid rgba(251,191,36,0.45);font-size:12.5px;font-weight:bold;padding:5px 16px;border-radius:999px;letter-spacing:0.3px;">' +
                  'แจ้งสิทธิ์เข้าร่วมกิจกรรมค่าย' +
                '</div>' +
              '</td>' +
            '</tr>' +
            // Body
            '<tr>' +
              '<td style="padding:30px 28px 26px;">' +
                '<p style="margin:0 0 12px;font-size:16px;font-weight:bold;color:#2d1046;">' +
                  'สวัสดี ' + greetingName +
                '</p>' +
                '<p style="margin:0 0 22px;font-size:14.5px;line-height:1.75;color:#374151;">' +
                  escapeHtml_(greetingMsg) +
                '</p>' +

                // การ์ดข้อมูลผู้สมัคร
                '<div style="margin:0 0 20px;padding:18px 20px;background:#ffffff;border:1px solid #e9d5ff;border-top:3px solid #6b21a8;border-radius:12px;">' +
                  '<div style="font-size:13px;font-weight:bold;color:#4a1270;margin-bottom:10px;">ข้อมูลผู้มีสิทธิ์เข้าร่วมค่าย</div>' +
                  '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;line-height:1.75;">' +
                    '<tr><td style="color:#6b7280;width:130px;">ชื่อ-นามสกุล:</td><td style="color:#1e0a2e;font-weight:bold;">' + escapeHtml_(applicant.fullName) + '</td></tr>' +
                    (applicant.nickname ? '<tr><td style="color:#6b7280;">ชื่อเล่น:</td><td style="color:#1f2937;">' + escapeHtml_(applicant.nickname) + '</td></tr>' : '') +
                    '<tr><td style="color:#6b7280;">ระดับชั้น/ห้อง:</td><td style="color:#1f2937;">' + escapeHtml_(applicant.classRoom) + '</td></tr>' +
                    '<tr><td style="color:#6b7280;">เลขประจำตัว:</td><td style="color:#1f2937;">' + escapeHtml_(applicant.studentId) + '</td></tr>' +
                  '</table>' +
                '</div>' +

                campDetailsSection +
                deadlineBox +

                // ปุ่ม CTA ทองอำพัน SWSC Official
                '<div style="text-align:center;margin:28px 0 18px;">' +
                  '<a href="' + escapeHtml_(confirmUrl) + '" target="_blank" style="display:inline-block;background:linear-gradient(90deg,#f59e0b 0%,#fbbf24 100%);color:#1e0a2e;text-decoration:none;font-size:15.5px;font-weight:bold;padding:14px 34px;border-radius:999px;box-shadow:0 6px 16px rgba(245,158,11,0.32);">' +
                    escapeHtml_(ctaLabel) +
                  '</a>' +
                '</div>' +

                '<p style="margin:0 0 8px;text-align:center;font-size:12px;color:#6b7280;word-break:break-all;">' +
                  'หากกดปุ่มไม่ได้ สามารถคัดลอกลิงก์นี้ไปเปิดในเบราว์เซอร์:<br>' +
                  '<a href="' + escapeHtml_(confirmUrl) + '" style="color:#6b21a8;">' + escapeHtml_(confirmUrl) + '</a>' +
                '</p>' +

                extraNoteSection +
              '</td>' +
            '</tr>' +
            // Footer ม่วงเข้ม SWSC Official
            '<tr>' +
              '<td style="background-color:#1e0a2e;padding:20px 28px;text-align:center;color:#d8b4fe;font-size:12.5px;line-height:1.65;border-top:2px solid #f59e0b;">' +
                '<div style="color:#fbbf24;font-weight:bold;margin-bottom:4px;">ติดต่อสอบถามเพิ่มเติม</div>' +
                '<div style="color:#f3e8ff;">' + escapeHtml_(contactInfo) + '</div>' +
              '</td>' +
            '</tr>' +
          '</table>' +
        '</td></tr>' +
      '</table>' +
    '</body>' +
    '</html>'
  );
}

/**
 * เนื้อหาแบบ Plain Text เผื่อโปรแกรมอีเมลบางตัวไม่แสดง HTML
 */
function buildCampEmailPlainText_(applicant, settings, isTest) {
  var lines = [];
  if (isTest) {
    lines.push('*** อีเมลฉบับนี้เป็นการส่งทดสอบสำหรับทีมสภานักเรียน ***\n');
  }
  lines.push(settings['ชื่อค่าย'] || 'Communi Creation Camp 2569');
  lines.push('====================================');
  lines.push('สวัสดี ' + applicant.fullName + (applicant.nickname ? ' (น้อง' + applicant.nickname + ')' : ''));
  lines.push('');
  lines.push(settings['ข้อความต้อนรับ / แจ้งผล'] || '');
  lines.push('');
  lines.push('ข้อมูลผู้มีสิทธิ์เข้าร่วมค่าย:');
  lines.push('- ชื่อ-นามสกุล: ' + applicant.fullName);
  if (applicant.nickname) lines.push('- ชื่อเล่น: ' + applicant.nickname);
  lines.push('- ระดับชั้น/ห้อง: ' + applicant.classRoom);
  lines.push('- เลขประจำตัวนักเรียน: ' + applicant.studentId);
  lines.push('');
  if (settings['วันและเวลาจัดกิจกรรม']) lines.push('วันและเวลา: ' + settings['วันและเวลาจัดกิจกรรม']);
  if (settings['สถานที่จัดกิจกรรม']) lines.push('สถานที่: ' + settings['สถานที่จัดกิจกรรม']);
  if (settings['กำหนดส่งแบบฟอร์มยืนยันสิทธิ์']) lines.push('กำหนดยืนยันสิทธิ์: ' + settings['กำหนดส่งแบบฟอร์มยืนยันสิทธิ์']);
  lines.push('');
  lines.push('ลิงก์ยืนยันสิทธิ์: ' + (settings['ลิงก์ฟอร์มยืนยันสิทธิ์'] || CAMP_CONFIG.DEFAULT_CONFIRM_URL));
  if (settings['หมายเหตุเพิ่มเติม / สิ่งที่ต้องเตรียม']) {
    lines.push('');
    lines.push(settings['หมายเหตุเพิ่มเติม / สิ่งที่ต้องเตรียม']);
  }
  lines.push('');
  lines.push('ติดต่อสอบถาม: ' + (settings['ช่องทางติดต่อสอบถาม'] || 'สภานักเรียนโรงเรียนสรรพวิทยาคม'));
  return lines.join('\n');
}
