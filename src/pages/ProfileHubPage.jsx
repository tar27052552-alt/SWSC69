import { lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { UserCircle, ClipboardList } from 'lucide-react';
import { PageHeader, TabBar } from '../components/ui/CouncilUI';

const MyStats = lazy(() => import('./MyStats'));
const MyAttendancePage = lazy(() => import('./MyAttendancePage'));

const PROFILE_TABS = [
  { id: 'overview', label: 'ข้อมูลส่วนตัว & สถิติของฉัน', icon: UserCircle },
  { id: 'attendance', label: 'ประวัติเช็คชื่อทั้งหมด', icon: ClipboardList },
];

export default function ProfileHubPage({ initialTab = 'overview' }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const paramTab = searchParams.get('tab');
  const activeTab = paramTab === 'attendance' || paramTab === 'overview' ? paramTab : initialTab;

  const handleChangeTab = (id) => {
    setSearchParams({ tab: id }, { replace: true });
  };

  return (
    <div>
      <PageHeader
        icon={activeTab === 'overview' ? UserCircle : ClipboardList}
        eyebrow="MY PROFILE & ATTENDANCE"
        title="โปรไฟล์และประวัติของฉัน"
        subtitle="ตรวจสอบข้อมูลส่วนตัว สถิติการปฏิบัติงาน และประวัติการเช็คชื่อเข้าสภาทั้งหมดในหน้าเดียว"
      />
      <TabBar tabs={PROFILE_TABS} active={activeTab} onChange={handleChangeTab} />
      <Suspense fallback={<div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>กำลังโหลดข้อมูล...</div>}>
        {activeTab === 'overview' ? <MyStats /> : <MyAttendancePage />}
      </Suspense>
    </div>
  );
}
