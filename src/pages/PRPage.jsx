import { canManageDepartment } from '../lib/councilPermissions';
import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { Edit2, Trash2, CheckCircle, Save, X, Music, Send } from 'lucide-react';
import { supabase } from '../supabaseClient';
import { sendDiscordEmbedViaGAS } from '../lib/discordWebhook';
import { transformGoogleDriveUrl } from '../lib/googleDriveUpload';
import CollapsibleSection from '../components/CollapsibleSection';
// ----------------------------------------------------------------
// Tab 1: Caption Queue (งานกราฟิกจากโสตฯ รอใส่แคปชั่น)
// ----------------------------------------------------------------
const INIT_QUEUE = [];

// ----------------------------------------------------------------
// Tab 2: Daily News Inbox (กล่องรับข่าวรายวันจากเวรส่งข่าว)
// ----------------------------------------------------------------
const NEWS_CATEGORIES = ['ข่าวโรงเรียน', 'กิจกรรมสภา', 'ประกาศ', 'ข่าวชมรม', 'อื่นๆ'];

// หา duty member ของ "พรุ่งนี้" (ต้องกรอกข่าวก่อนวันที่เป็นเวร 1 วัน)
const DAY_MAP = { 0:'อาทิตย์', 1:'จันทร์', 2:'อังคาร', 3:'พุธ', 4:'พฤหัส', 5:'ศุกร์', 6:'เสาร์' };

const INIT_NEWS = [];

// ----------------------------------------------------------------
// COMPONENTS
// ----------------------------------------------------------------

const TagList = ({ names }) => {
  const safeNames = Array.isArray(names) ? names : (typeof names === 'string' ? [names] : []);
  return (
    <div style={{ display:'flex', flexWrap:'wrap', gap:3 }}>
      {safeNames.map((n,i) => (
        <span key={i} style={{
          background: n==='–' ? 'transparent' : '#e0f7fa',
          color: n==='–' ? '#bdbdbd' : '#00838f',
          border: n==='–' ? '1px dashed #e0e0e0' : '1px solid #b2ebf2',
          borderRadius:4, padding:'2px 8px', fontSize:12, fontWeight:600,
        }}>{n}</span>
      ))}
    </div>
  );
};

const STATUS_MAP = {
  waiting_content: { label:'รอเวรส่งเนื้อหา', badge:'badge-cyan', icon:'⏳' },
  pending:         { label:'รอตรวจสอบ',    badge:'badge-yellow', icon:'⏳' },
  approved:        { label:'อนุมัติแล้ว',    badge:'badge-green',  icon:'✅' },
  rejected:        { label:'ไม่ผ่าน',       badge:'badge-red',    icon:'❌' },
};

const isVideo = (url) => {
  if (!url) return false;
  const lower = url.toLowerCase();
  return lower.endsWith('.mp4') || lower.endsWith('.mov') || lower.endsWith('.webm') || lower.endsWith('.mkv') || lower.includes('_video_') || url.startsWith('data:video/');
};

const getDrivePreviewUrl = (url) => {
  if (!url) return '';
  if (url.startsWith('data:')) return url;
  let match = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (match && match[1]) {
    return `https://drive.google.com/file/d/${match[1]}/preview`;
  }
  match = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (match && match[1]) {
    return `https://drive.google.com/file/d/${match[1]}/preview`;
  }
  return url;
};

// ================================================================
// MAIN PAGE
// ================================================================
const TABS = [
  { id:'caption',    label:'✍️ ใส่แคปชั่นกราฟิก' },
  { id:'news_inbox', label:'📬 ข่าวจากคนเวร' },
];

export default function PRPage() {
  const { user, isAdmin, isPresident } = useAuth();
  const isPR = user?.deptId === 5;
  // ใช้สิทธิ์เดียวกับนโยบายฝ่ายประชาสัมพันธ์บนเซิร์ฟเวอร์
  const canManageNews = canManageDepartment(user, 5);

  const [nowDate, setNowDate] = useState(() => new Date());

  useEffect(() => {
    const interval = setInterval(() => {
      if (document.hidden) return;
      const d = new Date();
      if (d.getDate() !== nowDate.getDate() || d.getMonth() !== nowDate.getMonth() || d.getFullYear() !== nowDate.getFullYear()) {
        setNowDate(d);
      }
    }, 10000); // Check every 10 seconds for date change
    return () => clearInterval(interval);
  }, [nowDate]);

  const nowDateStr = nowDate.toLocaleDateString('th-TH', { weekday:'long', day:'numeric', month:'long', year:'numeric' });
  const tomorrow = new Date(nowDate); tomorrow.setDate(nowDate.getDate() + 1);
  const tomorrowKey = DAY_MAP[tomorrow.getDay()];
  const tomorrowDateStr = tomorrow.toLocaleDateString('th-TH', { weekday:'long', day:'numeric', month:'long', year:'numeric' });
  // สัปดาห์คี่/คู่ตามวันพรุ่งนี้
  const isWeek1Tomorrow = Math.ceil(tomorrow.getDate() / 7) % 2 === 1;

  const [dutyMembers, setDutyMembers] = useState([]);
  const [hasDutyTomorrow, setHasDutyTomorrow] = useState(false);
  const [, setIsMyDutyTomorrow] = useState(false);
  const [, setCanSubmitNews] = useState(false);

  const [tab, setTab]     = useState('caption');
  // --- Caption tab state ---
  const [queue, setQueue] = useState(INIT_QUEUE);
  const [done,  setDone]  = useState([]);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ caption:'', song:'' });

  // --- News inbox state ---
  const [news, setNews]         = useState(INIT_NEWS);
  const [newsForm, setNewsForm] = useState({ headline:'', detail:'', category:'ข่าวโรงเรียน' });
  const [newsFormError, setNewsFormError] = useState('');
  const [isEditingTopic, setIsEditingTopic] = useState(false);
  const [usersList, setUsersList] = useState([]);

  const activeNews = useMemo(() => {
    return news.filter(n => n.date === tomorrowDateStr || n.date === nowDateStr);
  }, [news, tomorrowDateStr, nowDateStr]);

  const archiveNews = useMemo(() => {
    return news.filter(n => n.date !== tomorrowDateStr && n.date !== nowDateStr);
  }, [news, tomorrowDateStr, nowDateStr]);

  const loadPRData = async () => {
    try {
      // โหลด คิวแคปชั่น
      const { data: cData, error: cErr } = await supabase
        .from('pr_caption_queue')
        .select('*')
        .order('created_at', { ascending: false });

      // โหลด av_tasks เพื่อดึงลิงก์รูปภาพกราฟิก
      const { data: avData } = await supabase
        .from('av_tasks')
        .select('id, note');
      
      const graphicMap = {};
      if (avData) {
        avData.forEach(task => {
          const note = task.note || '';
          const match = note.match(/\[Graphic\]:\s*(https?:\/\/\S+)/);
          if (match) {
            graphicMap[task.id] = match[1];
          }
        });
      }

      if (!cErr && cData) {
        const mappedQueue = cData.filter(d => d.status === 'pending').map(d => ({
          id: d.id, title: d.title, type: d.type, platform: d.platform, dueDate: d.due_date, caption: d.caption, song: d.song, status: d.status,
          graphicUrl: graphicMap[d.id] || null
        }));
        const mappedDone = cData.filter(d => d.status === 'done').map(d => ({
          id: d.id, title: d.title, type: d.type, platform: d.platform, dueDate: d.due_date, caption: d.caption, song: d.song, status: d.status,
          graphicUrl: graphicMap[d.id] || null
        }));
        setQueue(mappedQueue);
        setDone(mappedDone);
      }

      // โหลด กล่องรับข่าวรายวัน
      const { data: nData, error: nErr } = await supabase
        .from('pr_news')
        .select('*')
        .order('created_at', { ascending: false });
      if (!nErr && nData) {
        setNews(nData.map(d => ({
          id: d.id,
          date: d.for_date,
          day: d.for_day,
          submitter: d.submitter,
          category: d.category,
          headline: d.headline,
          detail: d.detail,
          status: d.status,
          submittedAt: d.submitted_at
        })));
      }

      // โหลดรายชื่อผู้ใช้
      const { data: uData } = await supabase.from('user_directory').select('id, nickname, name, dept_id, role');
      if (uData) {
        setUsersList(uData);
      }
    } catch (err) {
      console.error('Error loading PR data:', err);
    }
  };

  const dutyMembersList = useMemo(() => {
    if (Array.isArray(dutyMembers)) return dutyMembers;
    if (typeof dutyMembers === 'string') {
      try {
        const parsed = JSON.parse(dutyMembers);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // Fall back to treating the original string as one duty member.
      }
      return [dutyMembers];
    }
    return [];
  }, [dutyMembers]);

  useEffect(() => {
    async function loadDuty() {
      try {
        const { data, error } = await supabase
          .from('schedules')
          .select('*')
          .eq('type', 'pr_news')
          .eq('day', tomorrowKey);
        let members = [];
        if (!error && data && data[0]) {
          const rowData = data[0].data || {};
          const rawMembers = isWeek1Tomorrow ? (rowData.week1 || []) : (rowData.week2 || []);
          if (Array.isArray(rawMembers)) {
            members = rawMembers;
          } else if (typeof rawMembers === 'string') {
            try { members = JSON.parse(rawMembers); } catch { members = [rawMembers]; }
          }
        }
        
        setDutyMembers(members);
        const hasDuty = Array.isArray(members) && members.length > 0 && members[0] !== '–';
        setHasDutyTomorrow(hasDuty);
        
        const myNickname = user?.nickname || '';
        const myName = user?.name || '';
        const isMyDuty = hasDuty && Array.isArray(members) && members.some(n => n === myNickname || n === myName);
        setIsMyDutyTomorrow(isMyDuty);
        
        setCanSubmitNews(isMyDuty || isAdmin || isPR);
      } catch (err) {
        console.error('Error loading PR news duty schedule:', err);
      }
    }
    loadDuty();
  }, [user, isAdmin, isPresident, isPR, tomorrowKey, isWeek1Tomorrow]);

  useEffect(() => {
    Promise.resolve().then(() => {
      loadPRData();
    });

    // Subscribe to realtime updates for both caption queue and news
    const channel = supabase
      .channel('pr-dashboard-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pr_caption_queue' },
        () => {
          loadPRData();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pr_news' },
        () => {
          loadPRData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  /* ---------- Caption handlers ---------- */
  const openEdit = (item) => { setEditing(item.id); setForm({ caption:item.caption, song:item.song }); };
  const handleSave = async (id) => {
    const item = queue.find(q => q.id === id) || done.find(q => q.id === id);
    if (!item) return;
    const isDoneState = !!form.caption;

    try {
      const { error } = await supabase
        .from('pr_caption_queue')
        .update({
          caption: form.caption,
          song: form.song,
          status: isDoneState ? 'done' : 'pending'
        })
        .eq('id', id);
      if (error) throw error;

      // Update the corresponding task in av_tasks
      await supabase
        .from('av_tasks')
        .update({ status: isDoneState ? 'done' : 'wait_pr' })
        .eq('id', id);
      
      setQueue(prev => {
        const target = prev.find(q => q.id === id);
        if (!target) return prev;
        if (isDoneState) {
          setDone(d => [...d, { ...target, ...form, status:'done' }]);
          return prev.filter(q => q.id !== id);
        }
        return prev.map(q => q.id===id ? { ...q, ...form } : q);
      });

      // Notify Discord (pr channel)
      if (isDoneState) {
        const embedTitle = `📱 [แคปชั่น PR] เขียนแคปชั่นโพสต์ Social Media สำเร็จ`;
        const embedDesc = `งาน: **${item.title}** (${item.type} - ${item.platform})`;
        const fields = [
          { name: "แคปชั่นที่เขียน", value: form.caption, inline: false }
        ];
        if (form.song) {
          fields.push({ name: "เพลงประกอบ", value: form.song, inline: true });
        }
        
        const targetUserIds = usersList
          .filter(u => u.dept_id === 5 || u.dept_id === 9 || u.role === 'admin')
          .map(u => String(u.id));
        const imageEmbedUrl = (item.graphicUrl && !isVideo(item.graphicUrl)) ? transformGoogleDriveUrl(item.graphicUrl) : null;
        sendDiscordEmbedViaGAS(embedTitle, embedDesc, 15105570, fields, imageEmbedUrl, 'pr', targetUserIds.length > 0 ? targetUserIds : null);
      }
    } catch (err) {
      console.error('Error updating caption queue:', err);
      alert('เกิดข้อผิดพลาดในการบันทึกแคปชั่น: ' + err.message);
    }
    setEditing(null);
  };

  /* ---------- News handlers ---------- */
  const handleSubmitNews = async () => {
    if (!newsForm.headline.trim()) { setNewsFormError('กรุณากรอกหัวข่าว'); return; }
    const nowT = new Date();
    const subStr = nowT.toLocaleTimeString('th-TH', { hour:'2-digit', minute:'2-digit' });
    const nicknameOrName = user?.name || user?.nickname || 'ฝ่าย PR';

    // Check if topic exists for tomorrow
    const existing = news.find(n => n.date === tomorrowDateStr);

    const newNews = {
      for_day: tomorrowKey,
      for_date: tomorrowDateStr,
      submitter: `${nicknameOrName} (คิดหัวข้อข่าว)`,
      category: newsForm.category,
      headline: newsForm.headline.trim(),
      detail: existing?.detail || '',
      status: existing?.detail ? 'pending' : 'waiting_content',
      submitted_at: subStr
    };

    try {
      if (existing?.id) {
        const { error } = await supabase
          .from('pr_news')
          .update(newNews)
          .eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('pr_news')
          .insert([newNews]);
        if (error) throw error;
      }

      // Notify Discord & Duty members
      const targetUserIds = usersList
        .filter(u => dutyMembersList.includes(u.nickname) || dutyMembersList.includes(u.name))
        .map(u => String(u.id));

      const fields = [
        { name: "หัวข้อข่าวที่คิดให้", value: newsForm.headline.trim(), inline: false },
        { name: "หมวดหมู่", value: newsForm.category, inline: true },
        { name: "ผู้รับผิดชอบเวรหาข่าว", value: dutyMembersList.join(', ') || 'สมาชิกสภาฯ', inline: true }
      ];

      sendDiscordEmbedViaGAS(
        `📌 ฝ่าย PR ได้กำหนดหัวข้อข่าวสำหรับวันพรุ่งนี้แล้ว`,
        `ฝ่าย PR (**${nicknameOrName}**) ได้คิดและกำหนดหัวข้อข่าวสำหรับวัน**${tomorrowKey}** (${tomorrowDateStr}) เรียบร้อยแล้ว ขอให้ผู้มีเวรหาข่าวเข้ามากรอกรายละเอียดเนื้อหาข่าว`,
        3447003, // สีฟ้า PR
        fields,
        null,
        'pr',
        targetUserIds.length > 0 ? targetUserIds : null
      );

      // Record internal Notification in Supabase
      if (targetUserIds.length > 0) {
        const notifRows = targetUserIds.map(uid => ({
          user_id: uid,
          title: `📌 PR กำหนดหัวข้อข่าวให้คุณแล้ว`,
          message: `หัวข้อ: "${newsForm.headline.trim()}" - กรุณากรอกเนื้อหาข่าวสารสำหรับวันพรุ่งนี้`,
          type: 'pr_news_duty'
        }));
        await supabase.from('notifications').insert(notifRows);
      }

      alert('บันทึกและกำหนดหัวข้อข่าวให้เวรหาข่าวเรียบร้อยแล้ว!');
      setIsEditingTopic(false);
      loadPRData();
    } catch (err) {
      console.error('Error submitting daily news:', err);
      alert('เกิดข้อผิดพลาดในการส่งข่าว: ' + err.message);
    }
    setNewsFormError('');
  };

  const changeStatus = async (id, status) => {
    try {
      const { error } = await supabase
        .from('pr_news')
        .update({ status })
        .eq('id', id);
      if (error) throw error;

      // Find the news item details
      const newsItem = news.find(n => n.id === id);
      if (newsItem) {
        const statusText = status === 'approved' ? '🟢 อนุมัติการประกาศข่าว' : '🔴 ปฏิเสธข่าวประชาสัมพันธ์';
        const color = status === 'approved' ? 3066993 : 15158332;
        const embedTitle = `${statusText}`;
        const embedDesc = `ข่าวเสนอโดย **${newsItem.submitter}** สำหรับวัน**${newsItem.day}** (${newsItem.date})`;
        const fields = [
          { name: "หัวข้อข่าว", value: newsItem.headline, inline: false },
          { name: "หมวดหมู่", value: newsItem.category, inline: true },
          { name: "รายละเอียด", value: newsItem.detail || "(ไม่มีรายละเอียด)", inline: false }
        ];
        
        let targetUserIds = [];
        if (newsItem.submitter) {
          const foundUser = usersList.find(u => u.nickname === newsItem.submitter || u.name === newsItem.submitter);
          if (foundUser) {
            targetUserIds.push(String(foundUser.id));
          }
        }
        usersList
          .filter(u => u.dept_id === 5 || u.role === 'admin')
          .forEach(u => {
            const uid = String(u.id);
            if (!targetUserIds.includes(uid)) targetUserIds.push(uid);
          });
        sendDiscordEmbedViaGAS(embedTitle, embedDesc, color, fields, null, 'pr', targetUserIds.length > 0 ? targetUserIds : null);
      }

      setNews(prev => prev.map(n => n.id===id ? { ...n, status } : n));
    } catch (err) {
      console.error('Error changing news status:', err);
      alert('เกิดข้อผิดพลาดในการอัปเดตสถานะข่าว: ' + err.message);
    }
  };

  const deleteNews = async (id) => {
    try {
      const { error } = await supabase
        .from('pr_news')
        .delete()
        .eq('id', id);
      if (error) throw error;
      setNews(prev => prev.filter(n => n.id !== id));
    } catch (err) {
      console.error('Error deleting news:', err);
      alert('เกิดข้อผิดพลาดในการลบข่าว: ' + err.message);
    }
  };

  return (
    <div>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div className="page-title">📢 ฝ่ายประชาสัมพันธ์</div>
          <div className="page-subtitle">จัดการแคปชั่นโพสต์ และรับข่าวที่คนเวรส่งมาให้ประกาศ</div>
        </div>
        <a href="#/submit-news" className="btn btn-primary" style={{ background: '#eab308', color: '#1e1033', border: 'none', textDecoration: 'none' }}>
          ✍️ ส่งข่าวประชาสัมพันธ์
        </a>
      </div>

      {/* Tab bar */}
      <div className="tab-bar">
        {TABS.map(t => (
          <button key={t.id} className={`tab-btn${tab===t.id?' active':''}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {/* ============================================================
          TAB 1: Caption Queue
          ============================================================ */}
      {tab === 'caption' && (
        <>
          {/* Stats */}
          <div className="stats-row" style={{ marginBottom:16 }}>
            {[
              { label:'รอใส่แคปชั่น',  value: queue.length, bg:'#fff8e1', color:'#f57f17', icon:'⏳' },
              { label:'เสร็จ/โพสต์แล้ว', value: done.length, bg:'#e8f5e9', color:'#2e7d32', icon:'✅' },
            ].map(s => (
              <div key={s.label} className="stat-box">
                <div className="stat-icon-box" style={{ background:s.bg }}>{s.icon}</div>
                <div><div className="stat-value" style={{ color:s.color }}>{s.value}</div><div className="stat-label">{s.label}</div></div>
              </div>
            ))}
            <div className="stat-box" style={{ gridColumn:'span 2', background:'#e0f7fa', border:'1px solid #b2ebf2' }}>
              <div className="stat-icon-box" style={{ background:'#b2ebf2' }}>📌</div>
              <div style={{ fontSize:13, color:'#00838f', lineHeight:1.6 }}>
                <strong>หน้าที่ฝ่าย PR:</strong> รับกราฟิก/วิดีโอจากโสตฯ → คิดแคปชั่น → เลือกเพลงประกอบ → ส่งให้โพสต์
              </div>
            </div>
          </div>

          {/* รอใส่แคปชั่น */}
          <CollapsibleSection
            title="⏳ รอใส่แคปชั่น"
            badge={`${queue.length} รายการ`}
            action={<span style={{ fontSize:12, color:'#9e9e9e' }}>กราฟิกที่โสตฯ ทำเสร็จแล้ว รอ PR ดำเนินการ</span>}
          >
            {queue.length === 0 ? (
              <div style={{ textAlign:'center', padding:'32px', color:'#9e9e9e' }}>🎉 ไม่มีรายการที่รอ — ทำเสร็จหมดแล้ว!</div>
            ) : (
              <div style={{ display:'flex', flexDirection:'column' }}>
                {queue.map((item, i) => (
                  <div key={item.id} style={{ borderBottom: i<queue.length-1?'1px solid #f0f0f0':'none' }}>
                    <div style={{ padding:'14px 18px', display:'flex', alignItems:'center', gap:14, flexWrap:'wrap' }}>
                      <div style={{ fontSize:22 }}>{item.type==='Reel'?'🎞️':item.type==='วิดีโอ'?'🎬':'🖼️'}</div>
                      {item.graphicUrl && (
                        <div>
                          {isVideo(item.graphicUrl) ? (
                            <div 
                              style={{ 
                                width:42, 
                                height:42, 
                                borderRadius:4, 
                                display:'flex', 
                                alignItems:'center', 
                                justifyContent:'center', 
                                background:'#efebe9', 
                                border:'1px solid #d7ccc8', 
                                cursor:'pointer',
                                fontSize:18
                              }}
                              onClick={() => window.open(item.graphicUrl, '_blank')}
                              title="คลิกเพื่อดูวิดีโอบน Google Drive"
                            >
                              🎬
                            </div>
                          ) : (
                            <img 
                              src={transformGoogleDriveUrl(item.graphicUrl)} 
                              alt="graphic preview" 
                              style={{ width:42, height:42, borderRadius:4, objectFit:'cover', border:'1px solid #e0e0e0', cursor:'pointer' }}
                              onClick={() => window.open(item.graphicUrl, '_blank')}
                              title="คลิกเพื่อดูรูปภาพขนาดเต็ม"
                            />
                          )}
                        </div>
                      )}
                      <div style={{ flex:1, minWidth:200 }}>
                        <div style={{ fontWeight:700, fontSize:14 }}>{item.title}</div>
                        <div style={{ fontSize:12, color:'#9e9e9e', marginTop:2 }}>
                          📱 {item.platform} · 📅 {new Date(item.dueDate).toLocaleDateString('th-TH',{day:'numeric',month:'short',year:'2-digit'})}
                        </div>
                      </div>
                      <span className="badge badge-yellow">⏳ รอแคปชั่น</span>
                      <button
                        className={`btn ${editing===item.id ? 'btn-gray' : 'btn-primary'} btn-sm`}
                        onClick={() => editing===item.id ? setEditing(null) : openEdit(item)}
                      >
                        {editing===item.id ? 'ยกเลิก' : '✍️ ใส่แคปชั่น'}
                      </button>
                    </div>
                    {editing === item.id && (
                      <div style={{ padding:'16px 18px', display:'flex', flexDirection:'column', gap:12, background:'#fafafa', borderTop:'1px solid #f0f0f0' }}>
                        {item.graphicUrl && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <span style={{ fontWeight: 600, fontSize: 13, color: '#424242' }}>🎬 พรีวิวสื่อประกอบ:</span>
                            <div style={{ display: 'flex', justifyContent: 'center', background: '#eaeaea', borderRadius: 8, padding: 8, border: '1px solid #ddd' }}>
                              {isVideo(item.graphicUrl) ? (
                                <iframe 
                                  src={getDrivePreviewUrl(item.graphicUrl)} 
                                  style={{ width: '100%', maxWidth: 480, height: 270, border: 'none', borderRadius: 6 }} 
                                  allow="autoplay" 
                                />
                              ) : (
                                <img 
                                  src={transformGoogleDriveUrl(item.graphicUrl)} 
                                  alt="Content Preview" 
                                  style={{ maxWidth: '100%', maxHeight: 250, borderRadius: 6, objectFit: 'contain' }} 
                                />
                              )}
                            </div>
                          </div>
                        )}
                        <div>
                          <label className="form-label">✍️ แคปชั่น *</label>
                          <textarea
                            className="input-field" rows={5}
                            placeholder={`เขียนแคปชั่นสำหรับ "${item.title}"...`}
                            value={form.caption}
                            onChange={e=>setForm(p=>({...p,caption:e.target.value}))}
                            style={{ resize:'vertical' }}
                          />
                        </div>
                        <div>
                          <label className="form-label" style={{ display:'flex', alignItems:'center', gap:6 }}>
                            <Music size={13}/> เพลงประกอบโพสต์
                          </label>
                          <input
                            className="input-field"
                            placeholder="เช่น ชื่อเพลง - ศิลปิน หรือ 'ไม่ใส่เพลง'"
                            value={form.song}
                            onChange={e=>setForm(p=>({...p,song:e.target.value}))}
                          />
                        </div>
                        <div style={{ display:'flex', gap:8 }}>
                          <button className="btn btn-gray" onClick={() => setEditing(null)}><X size={13}/> ยกเลิก</button>
                          <button className="btn btn-primary" onClick={() => handleSave(item.id)} disabled={!form.caption}>
                            <Save size={13}/> บันทึกและส่งโพสต์
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CollapsibleSection>

          {/* Done */}
          <CollapsibleSection
            title="✅ เสร็จแล้ว / โพสต์แล้ว"
            badge={`${done.length} รายการ`}
            defaultOpen={false}
          >
            <div style={{ overflowX:'auto' }}>
              <table className="simple-table">
                <thead><tr><th>#</th><th>รูป</th><th>คอนเทนต์</th><th>แพลตฟอร์ม</th><th>แคปชั่น</th><th>เพลง</th><th>กำหนด</th></tr></thead>
                <tbody>
                  {done.map((item,i) => (
                    <tr key={item.id}>
                      <td style={{ color:'#9e9e9e', fontSize:12 }}>{i+1}</td>
                      <td>
                        {item.graphicUrl ? (
                          isVideo(item.graphicUrl) ? (
                            <span 
                              style={{ 
                                cursor:'pointer', 
                                fontSize:16,
                                display:'inline-block',
                                padding:'2px 6px',
                                background:'#efebe9',
                                border:'1px solid #d7ccc8',
                                borderRadius:4
                              }}
                              onClick={() => window.open(item.graphicUrl, '_blank')}
                              title="คลิกเพื่อดูวิดีโอบน Google Drive"
                            >
                              🎬 วิดีโอ
                            </span>
                          ) : (
                            <img 
                              src={transformGoogleDriveUrl(item.graphicUrl)} 
                              alt="graphic" 
                              style={{ width:30, height:30, borderRadius:4, objectFit:'cover', border:'1px solid #e0e0e0', cursor:'pointer' }}
                              onClick={() => window.open(item.graphicUrl, '_blank')}
                              title="คลิกเพื่อดูรูปภาพขนาดเต็ม"
                            />
                          )
                        ) : '-'}
                      </td>
                      <td style={{ fontWeight:600, fontSize:13 }}>{item.title}</td>
                      <td style={{ fontSize:12 }}>{item.platform}</td>
                      <td style={{ fontSize:12, color:'#424242', maxWidth:250 }}>
                        <div style={{ overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', maxWidth:250 }} title={item.caption}>{item.caption}</div>
                      </td>
                      <td style={{ fontSize:12, color:'#757575' }}>
                        {item.song ? <span>🎵 {item.song}</span> : <span style={{ color:'#bdbdbd' }}>–</span>}
                      </td>
                      <td style={{ fontSize:12, color:'#9e9e9e' }}>
                        {new Date(item.dueDate).toLocaleDateString('th-TH',{day:'numeric',month:'short'})}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {done.length===0 && <div style={{ textAlign:'center', padding:'24px', color:'#9e9e9e', fontSize:13 }}>ยังไม่มีโพสต์ที่เสร็จแล้ว</div>}
            </div>
          </CollapsibleSection>
        </>
      )}

      {/* ============================================================
          TAB 2: News Inbox (รับข่าวรายวัน)
          ============================================================ */}
      {tab === 'news_inbox' && (
        <>
          {/* ส่วนสร้างหัวข้อข่าว (ฝ่าย PR คิดเอง) - เชื่อมต่อตรงกับระบบส่งข่าวประจำวัน */}
          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-header">
              <span className="card-title">💡 ฝ่าย PR: กำหนดหัวข้อข่าวให้คนเวรไปหาข้อมูลประจำวัน</span>
            </div>
            <div style={{ padding: '16px 20px' }}>
              {/* แถบข้อมูลเวรวันพรุ่งนี้ + สถานะการเชื่อมต่อ */}
              <div style={{ background: '#e0f7fa', border: '1px solid #b2ebf2', borderRadius: 8, padding: '12px 16px', marginBottom: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <div style={{ fontSize: 12, color: '#00838f', fontWeight: 600 }}>
                      📋 เวรส่งข่าววัน{tomorrowKey} ({tomorrowDateStr})
                    </div>
                    <div style={{ fontSize: 13, color: '#004d40', fontWeight: 700, marginTop: 4, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span>คนเวรรับผิดชอบ:</span>
                      {hasDutyTomorrow ? (
                        <TagList names={dutyMembersList} />
                      ) : (
                        <span style={{ color: '#78909c' }}>ไม่มีตารางเวรส่งข่าวพรุ่งนี้</span>
                      )}
                    </div>
                  </div>
                  {news.some(n => n.date === tomorrowDateStr && n.headline) ? (
                    <span className="badge badge-green" style={{ fontSize: 11 }}>
                      🟢 เชื่อมต่อกับระบบส่งข่าวแล้ว (หัวข้อ: "{news.find(n => n.date === tomorrowDateStr)?.headline}")
                    </span>
                  ) : (
                    <span className="badge badge-orange" style={{ fontSize: 11 }}>
                      ⏳ รอ PR ตั้งหัวข้อข่าวประจำวัน
                    </span>
                  )}
                </div>
              </div>

              <div style={{ fontSize: 13, color: '#616161', marginBottom: 14, lineHeight: 1.5 }}>
                ฝ่าย PR สามารถสวมบทบาทเป็น <strong>"บรรณาธิการ (Editor)"</strong> โดยการกำหนดหมวดหมู่และหัวข้อข่าวที่ต้องการ เพื่อให้สมาชิกคนเวรของวันพรุ่งนี้ นำหัวข้อไปค้นหาข้อมูลและสรุปข่าวส่งกลับมาในระบบส่งข่าวประชาสัมพันธ์
              </div>

              {canManageNews ? (
                (() => {
                  const existingTopic = news.find(n => n.date === tomorrowDateStr && n.headline);
                  if (existingTopic && !isEditingTopic) {
                    return (
                      <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '16px 20px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                              <span className="badge badge-purple" style={{ fontSize: 11 }}>{existingTopic.category}</span>
                              {existingTopic.detail ? (
                                <span className="badge badge-green" style={{ fontSize: 11 }}>✅ คนเวรส่งเนื้อหาข่าวแล้ว</span>
                              ) : (
                                <span className="badge badge-yellow" style={{ fontSize: 11 }}>⏳ คนเวรกำลังค้นหาข้อมูลส่งเข้าระบบ</span>
                              )}
                            </div>
                            <div style={{ fontSize: 16, fontWeight: 700, color: '#0f172a' }}>
                              📌 {existingTopic.headline}
                            </div>
                            <div style={{ fontSize: 11, color: '#64748b', marginTop: 6 }}>
                              กำหนดโดย: <strong>{existingTopic.submitter}</strong> (เมื่อเวลา {existingTopic.submittedAt} น.)
                            </div>
                          </div>

                          <button
                            className="btn btn-outline btn-sm"
                            style={{ borderColor: '#0284c7', color: '#0284c7', padding: '7px 16px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                            onClick={() => {
                              setNewsForm({
                                headline: existingTopic.headline,
                                detail: existingTopic.detail || '',
                                category: existingTopic.category || 'ข่าวโรงเรียน'
                              });
                              setIsEditingTopic(true);
                            }}
                          >
                            <Edit2 size={13} /> แก้ไขหัวข้อข่าวนี้
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                        <div>
                          <label className="form-label">หมวดหมู่ข่าว <span style={{ color: '#ef4444' }}>*</span></label>
                          <select
                            className="select-field"
                            value={newsForm.category}
                            onChange={e => setNewsForm(p => ({ ...p, category: e.target.value }))}
                          >
                            {NEWS_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                          </select>
                        </div>

                        <div>
                          <label className="form-label">หัวข้อข่าวที่ฝ่าย PR คิดได้ <span style={{ color: '#ef4444' }}>*</span></label>
                          <input
                            className="input-field"
                            placeholder="เช่น พรุ่งนี้โรงเรียนจัดกิจกรรม... / แจ้งปิดการเรียนการสอน..."
                            value={newsForm.headline}
                            onChange={e => { setNewsForm(p => ({ ...p, headline: e.target.value })); setNewsFormError(''); }}
                          />
                          {newsFormError && <div style={{ color: '#ef4444', fontSize: 11, marginTop: 3 }}>{newsFormError}</div>}
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                        <div style={{ fontSize: 11, color: '#00838f' }}>
                          💡 เมื่อบันทึกแล้ว ระบบจะส่งหัวข้อข่าวไปยังหน้าส่งข่าวของคนเวร และแจ้งเตือนเข้า Discord ทันที
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          {isEditingTopic && (
                            <button
                              className="btn btn-gray btn-sm"
                              onClick={() => setIsEditingTopic(false)}
                              style={{ padding: '8px 16px' }}
                            >
                              ยกเลิก
                            </button>
                          )}
                          <button className="btn btn-primary" onClick={handleSubmitNews} style={{ padding: '9px 22px' }}>
                            <Send size={14}/> {existingTopic ? 'บันทึกการแก้ไขหัวข้อข่าว' : 'บันทึก & ส่งสตรีมหัวข้อข่าวให้เวร'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div style={{ fontSize: 13, color: '#00838f', textAlign: 'center', padding: '12px 0' }}>
                  🔒 เฉพาะสมาชิกฝ่าย PR หรือผู้ดูแลระบบเท่านั้นที่จะคิดและบันทึกหัวข้อข่าวในหน้านี้ได้
                </div>
              )}
            </div>
          </div>

          {/* กล่องรับข่าวประจำวัน (เฉพาะที่ส่งสำหรับวันนี้/พรุ่งนี้) */}
          <CollapsibleSection
            title={`🌟 ข่าวที่ส่งสำหรับวันนี้ / วันพรุ่งนี้ (${tomorrowKey} ${tomorrowDateStr})`}
            badge={`${activeNews.length} รายการ`}
            action={
              <div style={{ display:'flex', gap:8, fontSize:11, color:'#9e9e9e', alignItems:'center' }}>
                {canManageNews && <span style={{ color:'#00838f' }}>✏️ PR: อนุมัติแล้วนำไปประกาศ</span>}
              </div>
            }
          >
            {activeNews.length === 0 ? (
              <div style={{ textAlign:'center', padding:'32px', color:'#9e9e9e' }}>
                📭 ยังไม่มีข่าวส่งมาสำหรับวันนี้ / วันพรุ่งนี้
              </div>
            ) : (
              <div>
                {activeNews.map((item, i) => {
                  const s = STATUS_MAP[item.status] || STATUS_MAP.pending;
                  return (
                    <div key={item.id} style={{ borderBottom: i<activeNews.length-1?'1px solid #f0f0f0':'none', padding:'14px 18px' }}>
                      <div style={{ display:'flex', alignItems:'flex-start', gap:12, flexWrap:'wrap' }}>
                        <div style={{ flex:1, minWidth:220 }}>
                          <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap', marginBottom:4 }}>
                            <span className={`badge ${s.badge}`}>{s.icon} {s.label}</span>
                            <span style={{ fontSize:11, background:'#f5f5f5', borderRadius:4, padding:'2px 8px', color:'#616161' }}>{item.category}</span>
                          </div>
                          <div style={{ fontWeight:700, fontSize:14 }}>{item.headline}</div>
                          {item.detail && (
                            <div style={{ fontSize:12, color:'#616161', marginTop:4 }}>{item.detail}</div>
                          )}
                          <div style={{ fontSize:11, color:'#9e9e9e', marginTop:6 }}>
                            📤 ส่งโดย <strong>{item.submitter}</strong> · {item.day} {item.date} เวลา {item.submittedAt}
                          </div>
                        </div>

                        {canManageNews && (
                          <div style={{ display:'flex', gap:6, alignItems:'center', flexShrink:0 }}>
                            {item.status !== 'approved' && (
                              <button
                                className="btn btn-sm"
                                style={{ background:'#e8f5e9', color:'#2e7d32', border:'1px solid #a5d6a7' }}
                                onClick={() => changeStatus(item.id, 'approved')}
                              >
                                <CheckCircle size={12}/> อนุมัติ
                              </button>
                            )}
                            {item.status !== 'rejected' && (
                              <button
                                className="btn btn-sm"
                                style={{ background:'#ffeaea', color:'#c62828', border:'1px solid #ef9a9a' }}
                                onClick={() => changeStatus(item.id, 'rejected')}
                              >
                                <X size={12}/> ไม่ผ่าน
                              </button>
                            )}
                            <button
                              className="btn btn-sm btn-gray"
                              onClick={() => deleteNews(item.id)}
                              title="ลบ"
                            >
                              <Trash2 size={12}/>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CollapsibleSection>

          {/* กล่องประวัติข่าวทั้งหมด (ข่าวย้อนหลัง) */}
          <CollapsibleSection
            title="📜 ประวัติข่าวจากคนเวรย้อนหลังทั้งหมด"
            badge={`${archiveNews.length} รายการ`}
            defaultOpen={false}
          >
            {archiveNews.length === 0 ? (
              <div style={{ textAlign:'center', padding:'32px', color:'#9e9e9e' }}>📭 ยังไม่มีประวัติข่าวส่งย้อนหลัง</div>
            ) : (
              <div>
                {archiveNews.map((item, i) => {
                  const s = STATUS_MAP[item.status] || STATUS_MAP.pending;
                  return (
                    <div key={item.id} style={{ borderBottom: i<archiveNews.length-1?'1px solid #f0f0f0':'none', padding:'14px 18px' }}>
                      <div style={{ display:'flex', alignItems:'flex-start', gap:12, flexWrap:'wrap' }}>
                        <div style={{ flex:1, minWidth:220 }}>
                          <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap', marginBottom:4 }}>
                            <span className={`badge ${s.badge}`}>{s.icon} {s.label}</span>
                            <span style={{ fontSize:11, background:'#f5f5f5', borderRadius:4, padding:'2px 8px', color:'#616161' }}>{item.category}</span>
                          </div>
                          <div style={{ fontWeight:700, fontSize:14 }}>{item.headline}</div>
                          {item.detail && (
                            <div style={{ fontSize:12, color:'#616161', marginTop:4 }}>{item.detail}</div>
                          )}
                          <div style={{ fontSize:11, color:'#9e9e9e', marginTop:6 }}>
                            📤 ส่งโดย <strong>{item.submitter}</strong> · {item.day} {item.date} เวลา {item.submittedAt}
                          </div>
                        </div>

                        {canManageNews && (
                          <div style={{ display:'flex', gap:6, alignItems:'center', flexShrink:0 }}>
                            {item.status !== 'approved' && (
                              <button
                                className="btn btn-sm"
                                style={{ background:'#e8f5e9', color:'#2e7d32', border:'1px solid #a5d6a7' }}
                                onClick={() => changeStatus(item.id, 'approved')}
                              >
                                <CheckCircle size={12}/> อนุมัติ
                              </button>
                            )}
                            {item.status !== 'rejected' && (
                              <button
                                className="btn btn-sm"
                                style={{ background:'#ffeaea', color:'#c62828', border:'1px solid #ef9a9a' }}
                                onClick={() => changeStatus(item.id, 'rejected')}
                              >
                                <X size={12}/> ไม่ผ่าน
                              </button>
                            )}
                            <button
                              className="btn btn-sm btn-gray"
                              onClick={() => deleteNews(item.id)}
                              title="ลบ"
                            >
                              <Trash2 size={12}/>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CollapsibleSection>
        </>
      )}
    </div>
  );
}
