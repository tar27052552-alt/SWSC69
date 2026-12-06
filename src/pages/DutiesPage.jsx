import { lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Sparkles, HandHeart } from 'lucide-react';
import { PageHeader, TabBar } from '../components/ui/CouncilUI';

const CleanDutyPage = lazy(() => import('./CleanDutyPage'));
const GreetingDutyPage = lazy(() => import('./GreetingDutyPage'));

const DUTY_TABS = [
  { id: 'clean', label: 'เวรทำความสะอาดห้องสภา', icon: Sparkles },
  { id: 'greeting', label: 'เวรยืนไหว้ต้อนรับหน้าโรงเรียน', icon: HandHeart },
];

export default function DutiesPage({ initialTab = 'clean' }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const paramTab = searchParams.get('tab');
  const activeTab = paramTab === 'greeting' || paramTab === 'clean' ? paramTab : initialTab;

  const handleChangeTab = (id) => {
    setSearchParams({ tab: id }, { replace: true });
  };

  return (
    <div>
      <PageHeader
        icon={activeTab === 'clean' ? Sparkles : HandHeart}
        eyebrow="SWSC DAILY DUTIES"
        title="ส่งงานเวรประจำวัน"
        subtitle="ส่งรูปยืนยันการปฏิบัติหน้าที่เวรทำความสะอาดห้องสภาและเวรยืนไหว้ พร้อมระบบขอแลก/ทำแทนเวร"
      />
      <TabBar tabs={DUTY_TABS} active={activeTab} onChange={handleChangeTab} />
      <Suspense fallback={<div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>กำลังโหลดข้อมูลเวร...</div>}>
        {activeTab === 'clean' ? <CleanDutyPage /> : <GreetingDutyPage />}
      </Suspense>
    </div>
  );
}
