import { ReferralJourney } from './ReferralWorkflow';
import { authErrorMessage } from '../../services/authService';
import { ClinicalServiceWorkspace } from './ClinicalServiceWorkspace';
import { axiosClient } from '../../services/axiosClient';
import { clinicTime } from '../../services/clinicService';
import { DoctorResultsInbox, DoctorVisitHistory } from './DoctorResultsInbox';
import { blockPreviewWrite } from '../../services/previewMode';
import React, { useState, useEffect } from 'react';
import { useAuthStore } from '../../store/useAuthStore';
import { useClinicStore } from '../../store/useClinicStore';
import { CLINICAL_SERVICES_CATALOG, MEDICINES_CATALOG, SPECIALTIES_DATA } from '../../services/mockData';
import { PrescriptionItem } from '../../types';
import { 
  Stethoscope, 
  Scan, 
  Activity, 
  FileText, 
  Pill, 
  AlertTriangle, 
  CheckCircle2, 
  Clock, 
  Plus, 
  Trash2, 
  Printer, 
  Send, 
  Check, 
  Upload, 
  ArrowRight,
  ShieldAlert,
  Sparkles,
  QrCode
} from 'lucide-react';

interface ConsultationVisit {
  id: string; fullName: string | null; symptom: string | null; startTime: string; status: string;
  dob: string | null; gender: string | null; address: string | null; phoneNumber: string | null;
  records: { diagnosis: string; clinicalNotes: string | null; prescription: string | null }[];
}

export function ConsultationWorkspace() {
  const [date, setDate] = useState(() => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10));
  const [visits, setVisits] = useState<ConsultationVisit[]>([]);
  const [selected, setSelected] = useState('');
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const visit = visits.find(item => item.id === selected);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    if (!date) { setLoading(false); return; }
    axiosClient.get<ConsultationVisit[]>('/clinic/doctor/visits', { params: { date }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setVisits(data); })
      .catch(() => { if (!controller.signal.aborted) setMessage('Không tải được danh sách. Hãy thử tải lại.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [revision, date]);

  async function complete(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!visit || saving) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setSaving(true);
    setMessage('');
    try {
      await axiosClient.put('/clinic/doctor/visits/' + visit.id + '/conclusion', fields);
      setVisits(items => items.map(item => item.id === visit.id ? { ...item, status: 'Completed' } : item));
      setMessage('Đã lưu bệnh án và hoàn tất lượt khám.');
      setRevision(value => value + 1);
    } catch (error) {
      setMessage(authErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return <section className="space-y-4 rounded-2xl border bg-white p-5">
    <h1 className="text-xl font-bold">Bàn khám bệnh án</h1>
    <button className="text-sky-700 underline" disabled={saving || loading} onClick={() => { setMessage(''); setRevision(value => value + 1); }}>Tải lại danh sách</button>
    <p role="status">{loading ? 'Đang tải lượt khám…' : message}</p>
    <label className="block">Ngày khám
      <input type="date" className="ml-3 rounded border p-2" value={date} disabled={saving}
        onChange={e => { setDate(e.target.value); setVisits([]); setSelected(''); setMessage(''); }} />
    </label>
    <ul aria-label="Lịch khám được phân công" className="space-y-2">
      {visits.map(item => <li key={item.id}>
        <button type="button" aria-pressed={selected === item.id} disabled={saving}
          className={`flex w-full flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border px-3 py-2 text-left ${selected === item.id ? 'border-sky-600 bg-sky-50' : ''}`}
          onClick={() => { setSelected(item.id); setMessage(''); }}>
          <strong>{clinicTime(item.startTime)}</strong><span>{item.fullName || 'Chưa có họ tên'}</span>
          <span className="ml-auto">{item.status === 'Confirmed' ? 'Đã xác nhận · Chưa check-in' : item.status === 'Completed' ? 'Đã check-in · Hoàn tất' : 'Đã check-in'}</span>
        </button>
      </li>)}
    </ul>
    {!loading && !message && !visits.length && <p>{date ? 'Chưa có lịch khám đã xác nhận hoặc tiếp nhận trong ngày.' : 'Chọn ngày để xem lịch khám.'}</p>}
    {visit && <div key={visit.id} className="space-y-3">
      <p>Lý do khám: {visit.symptom || 'Chưa ghi nhận'}</p>
      <details className="rounded-lg border p-3">
        <summary className="cursor-pointer font-semibold text-sky-700">Xem thông tin bệnh nhân</summary>
        <dl className="mt-3 grid gap-2 sm:grid-cols-2">
          {Object.entries({ 'Họ tên': visit.fullName, 'Ngày sinh': visit.dob?.slice(0, 10).split('-').reverse().join('/'),
            'Giới tính': visit.gender, 'Điện thoại': visit.phoneNumber, 'Địa chỉ': visit.address }).map(([label, value]) =>
            <div key={label}><dt className="text-sm text-slate-600">{label}</dt><dd>{value || 'Chưa cập nhật'}</dd></div>)}
        </dl>
      </details>
      {visit.status !== 'Confirmed' && <ReferralJourney visitId={visit.id} writable={visit.status === 'CheckedIn'} />}
      {visit.records.map((record, index) => <article key={index} className="space-y-2 whitespace-pre-wrap rounded border p-4">
        <p>{record.clinicalNotes}</p><p>Chẩn đoán: {record.diagnosis}</p>
        {record.prescription && <p>Đơn thuốc: {record.prescription}</p>}
      </article>)}
      {visit.status === 'CheckedIn' && !visit.records.length && <form onSubmit={complete}>
        <fieldset disabled={saving || loading} className="space-y-3">
          {([['history','Bệnh sử'], ['findings','Kết quả khám'], ['diagnosis','Chẩn đoán'], ['prescription','Đơn thuốc (nếu có)']] as const).map(([name, label]) =>
            <label key={name} className="block">{label}<textarea name={name} required={name !== 'prescription'} maxLength={name === 'diagnosis' ? 500 : 4000} className="mt-1 block w-full rounded border p-2" /></label>)}
          <button className="rounded bg-sky-700 px-4 py-2 text-white">{saving ? 'Đang lưu…' : 'Lưu bệnh án và hoàn tất lượt khám'}</button>
        </fieldset>
      </form>}
    </div>}
  </section>;
}

export const DoctorWorkspace: React.FC = () => {
  const { activeDoctorId, isDemo } = useAuthStore();
  const { 
    visits, 
    selectedPatientVisitId, 
    setSelectedPatientVisitId, 
    updateVitalSigns, 
    updateEmrDiagnosis, 
    createClinicalOrder, 
    createPrescription, 
    editCompletedEmrOrPrescription, 
    createDepartmentReferral,
  } = useClinicStore();

  // Active patient for DOC-01
  const selectedVisit = visits.find((v) => v.id === selectedPatientVisitId) || visits[0];

  // DOC-01 Sub-tabs: 1. Vitals/Clinical, 2. Clinical Orders, 3. Prescription & Conclusion
  const [doc1SubTab, setDoc1SubTab] = useState<'vitals' | 'orders' | 'prescription' | 'results' | 'history'>('vitals');
  
  const [showQueue, setShowQueue] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [showProgress, setShowProgress] = useState(false);
  // Left Column Queue Tab for DOC-01: 'waiting' | 'subclinical' | 'results_ready'
  const [queueTab, setQueueTab] = useState<'waiting' | 'subclinical' | 'results_ready'>('waiting');

  // Vitals State
  const [vitals, setVitals] = useState({
    heightCm: selectedVisit?.emr?.vitalSigns.heightCm || 172,
    weightKg: selectedVisit?.emr?.vitalSigns.weightKg || 69,
    pulseBpm: selectedVisit?.emr?.vitalSigns.pulseBpm || 78,
    systolicBp: selectedVisit?.emr?.vitalSigns.systolicBp || 120,
    diastolicBp: selectedVisit?.emr?.vitalSigns.diastolicBp || 80,
    temperatureC: selectedVisit?.emr?.vitalSigns.temperatureC || 36.8,
    spo2Percent: selectedVisit?.emr?.vitalSigns.spo2Percent || 99,
  });

  const heightM = (vitals.heightCm || 170) / 100;
  const bmiVal = vitals.weightKg / (heightM * heightM);
  const bmiCategory = bmiVal < 18.5 ? 'Gầy' : bmiVal < 24.9 ? 'Bình thường (WHO)' : bmiVal < 29.9 ? 'Tiền béo phì' : 'Béo phì';

  // EMR Clinical Form State
  const [prelimDiagnosis, setPrelimDiagnosis] = useState(selectedVisit?.emr?.preliminaryDiagnosis || 'Trào ngược dạ dày thực quản (GERD)');
  const [icd10, setIcd10] = useState(selectedVisit?.emr?.icd10Code || 'K21.9 / K29.5');
  const [conclusion, setConclusion] = useState(selectedVisit?.emr?.conclusion || 'Chờ kết quả X-quang ngực thẳng từ Khoa CĐHA để loại trừ nguyên nhân tim phổi trước khi kê toa.');

  // Clinical Order Form Modal state
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [chosenServiceCode, setChosenServiceCode] = useState(CLINICAL_SERVICES_CATALOG[0].code);
  const [orderReason, setOrderReason] = useState('Đau rát vùng thượng vị lan lên ngực, loại trừ tổn thương tim phổi');

  // Prescription State
  const [rxItems, setRxItems] = useState<PrescriptionItem[]>([
    {
      id: 'rx_1',
      medicineName: 'Nexium (Esomeprazole 40mg)',
      dosage: '40mg',
      unit: 'Viên',
      quantity: 28,
      schedule: { morning: '1 viên' },
      instructions: 'Uống 1 viên trước bữa ăn sáng 30 phút',
    },
    {
      id: 'rx_2',
      medicineName: 'Phosphalugel (Gel nhôm phosphat 20g)',
      dosage: '20g',
      unit: 'Gói',
      quantity: 30,
      schedule: { noon: '1 gói', evening: '1 gói' },
      instructions: 'Uống 1 gói khi đau rát thượng vị hoặc sau bữa ăn 2 giờ',
    },
  ]);
  const [rxAdvice, setRxAdvice] = useState('Ăn đúng giờ, tránh đồ cay nóng và rượu bia. Tái khám sau 14 ngày.');
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [showEditEmrModal, setShowEditEmrModal] = useState(false);
  const [editEmrReason, setEditEmrReason] = useState('');
  const [newEditDiagnosis, setNewEditDiagnosis] = useState('');

  // Referral Modal
  const [showReferralModal, setShowReferralModal] = useState(false);
  const [refDept, setRefDept] = useState('Khoa Nội Thần Kinh');
  const [refReason, setRefReason] = useState('Khám kết hợp đau đầu và mất ngủ mạn tính');

  // Handlers for DOC-01
  const handleSaveVitals = () => {
    if (blockPreviewWrite()) return;
    if (!selectedVisit) return;
    updateVitalSigns(
      selectedVisit.id,
      { ...vitals, bmi: bmiVal, bmiCategory },
      'BS.CKII Nguyễn Minh Tuấn'
    );
    alert('Đã cập nhật chỉ số sinh tồn và BMI bệnh nhân vào EMR!');
  };

  const handleSaveDiagnosis = () => {
    if (blockPreviewWrite()) return;
    if (!selectedVisit) return;
    updateEmrDiagnosis(selectedVisit.id, prelimDiagnosis, icd10, conclusion, 'BS.CKII Nguyễn Minh Tuấn');
    alert('Đã lưu chẩn đoán và hướng xử trí EMR!');
  };

  const handleSendOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (blockPreviewWrite()) return;
    if (!selectedVisit) return;
    const serv = CLINICAL_SERVICES_CATALOG.find(s => s.code === chosenServiceCode)!;
    createClinicalOrder(
      selectedVisit.id,
      serv.name,
      serv.code,
      serv.department,
      orderReason,
      'DOC-01',
      'BS.CKII Nguyễn Minh Tuấn'
    );
    setIsOrderModalOpen(false);
    setDoc1SubTab('orders');
    alert(`Đã phát hành phiếu chỉ định sang ${serv.department}! Trạng thái chuyển sang "Đang đi Cận lâm sàng".`);
  };

  const handleCompletePrescription = () => {
    if (blockPreviewWrite()) return;
    if (!selectedVisit) return;
    createPrescription(
      selectedVisit.id,
      {
        visitId: selectedVisit.id,
        patientName: selectedVisit.patientName,
        doctorName: 'BS.CKII Nguyễn Minh Tuấn',
        diagnosis: prelimDiagnosis,
        icd10Code: icd10,
        items: rxItems,
        doctorAdvice: rxAdvice,
        reExamDate: '2026-11-14',
      },
      'BS.CKII Nguyễn Minh Tuấn'
    );
    alert('Đã hoàn tất ca khám và lưu Đơn thuốc điện tử!');
  };

  const handleConfirmEditEmr = () => {
    if (blockPreviewWrite()) return;
    if (!selectedVisit || !editEmrReason.trim()) {
      alert('Bắt buộc phải nhập Lý do chỉnh sửa để ghi vào Nhật ký Kiểm toán Audit Logs!');
      return;
    }
    editCompletedEmrOrPrescription(selectedVisit.id, newEditDiagnosis || prelimDiagnosis, editEmrReason, 'BS.CKII Nguyễn Minh Tuấn');
    setShowEditEmrModal(false);
    setEditEmrReason('');
    alert('Đã cập nhật bệnh án và ghi lại lịch sử chỉnh sửa vào Audit Logs!');
  };

  // Filter queues for DOC-01
  const doc1Visits = visits.filter(v => v.doctorId === 'DOC-01');
  const waitingVisits = doc1Visits.filter(v => v.status === 'WAITING_EXAM' || v.status === 'IN_EXAM_PRIMARY');
  const subclinicalVisits = doc1Visits.filter(v => v.status === 'AWAITING_SUBCLINICAL');
  const resultsReadyVisits = doc1Visits.filter(v => v.status === 'RESULTS_READY');

  useEffect(() => {
    if (!selectedVisit) return;
    const v = selectedVisit.emr?.vitalSigns;
    setVitals({heightCm:v?.heightCm || 0,weightKg:v?.weightKg || 0,pulseBpm:v?.pulseBpm || 0,systolicBp:v?.systolicBp || 0,diastolicBp:v?.diastolicBp || 0,temperatureC:v?.temperatureC || 0,spo2Percent:v?.spo2Percent || 0});
    setPrelimDiagnosis(selectedVisit.emr?.preliminaryDiagnosis || '');
    setIcd10(selectedVisit.emr?.icd10Code || ''); setConclusion(selectedVisit.emr?.conclusion || '');
    setRxItems(selectedVisit.emr?.prescription?.items || []); setRxAdvice(selectedVisit.emr?.prescription?.doctorAdvice || '');
    setShowProfile(false); setShowProgress(false);
  }, [selectedVisit?.id]);
  return (
    <div className="space-y-5 text-xs animate-in fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-bold">{activeDoctorId === 'DOC-01' ? 'Bàn khám bệnh án' : 'Bàn cận lâm sàng'}</h1><p className="mt-1 text-slate-500">Không gian khám và theo dõi kết quả liên khoa</p></div>{activeDoctorId === 'DOC-01' && <button aria-expanded={showQueue} onClick={() => setShowQueue(!showQueue)} className="rounded-xl border bg-white px-4 py-2 font-semibold text-sky-700">{showQueue ? 'Ẩn danh sách' : 'Danh sách bệnh nhân'} · {doc1Visits.length}</button>}</div>
      
      <p className="text-xs text-slate-400">Chưa kết nối API bệnh án · Các thay đổi giao diện chưa lưu vào hồ sơ thật.</p>
      {/* =========================================================================
          NGỮ CẢNH 5A: BÁC SĨ KHÁM CHÍNH (DOC-01 - BS.CKII Nguyễn Minh Tuấn)
         ========================================================================= */}
      {activeDoctorId === 'DOC-01' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          
          {/* CỘT TRÁI (30% MÀN HÌNH - 4 COLS): HÀNG CHỜ CÁ NHÂN CỦA DOC-01 */}
          {showQueue && <div className="lg:col-span-3 space-y-4">
            <div className="bg-white rounded-3xl p-5 border border-slate-200/90 shadow-2xs space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Hàng Chờ Phòng 102</h3>
                  <p className="text-[10px] text-slate-500">BS.CKII Nguyễn Minh Tuấn</p>
                </div>
                <span className="font-mono font-bold text-[#005a8b] bg-blue-100 px-2 py-0.5 rounded text-xs">
                  {doc1Visits.length} bệnh nhân
                </span>
              </div>

              {/* 3 Tab lọc rõ ràng: 1. Chờ khám, 2. Đi CLS, 3. Đã có kết quả */}
              <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl text-[10px] font-bold">
                <button
                  onClick={() => setQueueTab('waiting')}
                  className={`py-1.5 rounded-lg transition ${
                    queueTab === 'waiting' ? 'bg-white text-[#005a8b] shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  Chờ khám ({waitingVisits.length})
                </button>
                <button
                  onClick={() => setQueueTab('subclinical')}
                  className={`py-1.5 rounded-lg transition ${
                    queueTab === 'subclinical' ? 'bg-white text-blue-900 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  Đi CLS ({subclinicalVisits.length})
                </button>
                <button
                  onClick={() => setQueueTab('results_ready')}
                  className={`py-1.5 rounded-lg transition flex items-center justify-center gap-1 ${
                    queueTab === 'results_ready' ? 'bg-purple-600 text-white shadow-2xs' : 'text-purple-700 font-extrabold'
                  }`}
                >
                  <span>Có KQ ({resultsReadyVisits.length})</span>
                  {resultsReadyVisits.length > 0 && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
                  )}
                </button>
              </div>

              {/* Patient List */}
              <div className="space-y-2 max-h-[580px] overflow-y-auto pr-1">
                {(queueTab === 'waiting' ? waitingVisits : queueTab === 'subclinical' ? subclinicalVisits : resultsReadyVisits).map((v) => {
                  const isSelected = v.id === selectedVisit?.id;
                  const hasResults = v.status === 'RESULTS_READY';

                  return (
                    <div
                      key={v.id}
                      onClick={() => setSelectedPatientVisitId(v.id)}
                      className={`p-3.5 rounded-2xl border cursor-pointer transition ${
                        isSelected
                          ? 'border-[#0084c7] bg-blue-50/80 ring-1 ring-blue-300 shadow-xs'
                          : 'border-slate-200 bg-slate-50 hover:bg-slate-100/70'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="whitespace-nowrap shrink-0 font-black font-mono text-[#005a8b] text-sm">{v.visitCode}</span>
                        <span className="text-[10px] text-slate-400">{v.checkInTime}</span>
                      </div>
                      <h4 className="font-bold text-slate-900 text-sm">{v.patientName}</h4>
                      <p className="text-[11px] text-slate-600 line-clamp-1 mt-0.5">{v.emr?.chiefComplaint || 'Khám nội tiêu hóa'}</p>

                      {/* Purple Badge Notification for Results Ready */}
                      {hasResults && (
                        <div className="mt-2 flex items-center gap-1 px-2 py-0.5 bg-purple-100 text-purple-900 rounded-lg text-[10px] font-bold animate-pulse">
                          <Sparkles className="w-3 h-3 text-purple-600" />
                          <span>Có kết quả mới từ khoa thực hiện</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>}

          {/* CỘT PHẢI (70% MÀN HÌNH - 8 COLS): KHÔNG GIAN BỆNH ÁN EMR CỦA CA ĐANG CHỌN */}
          <div className={`${showQueue ? 'lg:col-span-9' : 'lg:col-span-12'} min-w-0 space-y-4`}>
            {selectedVisit ? (
              <div className="space-y-4">
                
                {/* Header thông tin bệnh nhân + DỊ ỨNG ĐỎ NỔI BẬT */}
                <div className="bg-white rounded-3xl p-5 border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="min-w-[76px] shrink-0 whitespace-nowrap px-3 h-12 rounded-2xl bg-blue-100 text-[#005a8b] flex items-center justify-center font-black text-lg">
                      {selectedVisit.visitCode}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-extrabold text-slate-900">{selectedVisit.patientName}</h2>
                        <span className="text-xs text-slate-500">
                          ({selectedVisit.patientGender}, sinh {selectedVisit.patientDob})
                        </span>
                        <span className="text-xs font-bold text-[#005a8b] bg-blue-50 px-2 py-0.5 rounded">
                          Nhóm máu: {selectedVisit.bloodType || 'Chưa ghi nhận'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">SĐT: {selectedVisit.patientPhone} • Vào khám: {selectedVisit.checkInTime}</p>
                    </div>
                  </div>

                  {/* Red Allergy Warning Box */}
                  {selectedVisit.patientAllergies && selectedVisit.patientAllergies.length > 0 && (
                    <div className="p-2.5 bg-red-50 border-2 border-red-400 rounded-2xl flex items-center gap-2 text-red-900 text-xs font-bold shadow-2xs">
                      <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0 " />
                      <span>TIỀN SỬ DỊ ỨNG: {selectedVisit.patientAllergies.join(', ')}</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2"><button aria-expanded={showProfile} onClick={() => setShowProfile(!showProfile)} className="rounded-xl border bg-white px-4 py-2 text-sky-700">Hồ sơ bệnh nhân {showProfile ? '−' : '+'}</button><button aria-expanded={showProgress} onClick={() => setShowProgress(!showProgress)} className="rounded-xl border bg-white px-4 py-2 text-sky-700">Tiến trình lượt khám {showProgress ? '−' : '+'}</button></div>
                {showProfile && <section className="grid gap-4 rounded-2xl border bg-white p-5 sm:grid-cols-2"><div><h3 className="font-bold">Thông tin bệnh nhân</h3><p className="mt-2">Mã: {selectedVisit.patientId}</p><p>SĐT: {selectedVisit.patientPhone}</p><p>Ngày sinh: {selectedVisit.patientDob}</p></div><div><h3 className="font-bold">Tiền sử & Bệnh sử</h3><p className="mt-2">{selectedVisit.emr?.medicalHistory || 'Chưa ghi nhận tiền sử'}</p><p>{selectedVisit.emr?.presentIllness || 'Chưa ghi nhận bệnh sử'}</p></div></section>}
                {showProgress && <section className="rounded-2xl border bg-white p-5"><h3 className="mb-3 font-bold">Tiến trình đã ghi nhận</h3><ol className="space-y-3 border-l-2 border-sky-100 pl-4"><li>Tiếp nhận: {selectedVisit.checkInTime}</li>{selectedVisit.emr?.clinicalOrders.map(o => <li key={o.id}><b>{o.serviceName}</b><p className="text-slate-500">{o.targetDepartment} · {o.status === 'COMPLETED' ? 'Đã trả kết quả' : o.status === 'IN_PROGRESS' ? 'Đang thực hiện' : 'Chờ tiếp nhận'} · {o.completedAt || o.orderedAt}</p></li>)}</ol></section>}
                <nav aria-label="Nội dung bệnh án" className="sticky top-0 z-10 flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs">
                  {([{id:'vitals',label:'Khám bệnh'},{id:'orders',label:`Chỉ định (${selectedVisit.emr?.clinicalOrders.length || 0})`},{id:'results',label:`Kết quả (${selectedVisit.emr?.clinicalOrders.filter(o=>o.status==='COMPLETED').length || 0})`},{id:'prescription',label:'Kết luận & Điều trị'},{id:'history',label:'Lịch sử'}] as const).map(tab=><button key={tab.id} aria-current={doc1SubTab===tab.id?'page':undefined} className={`rounded-xl px-4 py-2 text-xs font-semibold ${doc1SubTab===tab.id?'bg-sky-600 text-white':'text-slate-600 hover:bg-slate-50'}`} onClick={()=>setDoc1SubTab(tab.id)}>{tab.label}</button>)}
                </nav>

                {doc1SubTab === 'results' && <DoctorResultsInbox key={selectedVisit.id} orders={selectedVisit.emr?.clinicalOrders || []} />}
                {doc1SubTab === 'history' && <DoctorVisitHistory visits={visits} patientId={selectedVisit.patientId} currentId={selectedVisit.id} />}
                {/* SUB-TAB 1: VITAL SIGNS & CLINICAL EXAM */}
                {doc1SubTab === 'vitals' && (
                  <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-2xs space-y-5">
                    <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                      <h3 className="font-bold text-slate-800 uppercase tracking-wider text-xs">
                        Đo Chỉ số Sinh tồn & Tự tính BMI (WHO)
                      </h3>
                      <button
                        onClick={handleSaveVitals}
                        className="px-3 py-1 bg-[#0084c7] hover:bg-[#0072bc] text-white font-bold rounded-lg text-xs"
                      >
                        Lưu chỉ số
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">Mạch (lần/phút)</label>
                        <input
                          type="number"
                          value={vitals.pulseBpm}
                          onChange={(e) => setVitals({ ...vitals, pulseBpm: Number(e.target.value) })}
                          className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">Nhiệt độ (°C)</label>
                        <input
                          type="number"
                          value={vitals.temperatureC}
                          onChange={(e) => setVitals({ ...vitals, temperatureC: Number(e.target.value) })}
                          className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">Huyết áp Tâm thu (mmHg)</label>
                        <input
                          type="number"
                          value={vitals.systolicBp}
                          onChange={(e) => setVitals({ ...vitals, systolicBp: Number(e.target.value) })}
                          className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">Huyết áp Tâm trương (mmHg)</label>
                        <input
                          type="number"
                          value={vitals.diastolicBp}
                          onChange={(e) => setVitals({ ...vitals, diastolicBp: Number(e.target.value) })}
                          className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">Chiều cao (cm)</label>
                        <input
                          type="number"
                          value={vitals.heightCm}
                          onChange={(e) => setVitals({ ...vitals, heightCm: Number(e.target.value) })}
                          className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 mb-1">Cân nặng (kg)</label>
                        <input
                          type="number"
                          value={vitals.weightKg}
                          onChange={(e) => setVitals({ ...vitals, weightKg: Number(e.target.value) })}
                          className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                        />
                      </div>
                      <div className="col-span-2 p-2 bg-emerald-50 rounded-xl border border-emerald-200 flex items-center justify-between">
                        <div>
                          <span className="text-[10px] text-emerald-800 font-bold block">BMI Tự động:</span>
                          <strong className="text-base text-emerald-950 font-black">{bmiVal.toFixed(1)}</strong>
                        </div>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-600 text-white">
                          {bmiCategory}
                        </span>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-slate-100 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="font-bold text-slate-800 uppercase tracking-wider text-xs">
                          Khám Lâm Sàng & Bệnh Sử
                        </h3>
                        <button
                          onClick={handleSaveDiagnosis}
                          className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs"
                        >
                          Lưu chẩn đoán sơ bộ
                        </button>
                      </div>

                      <div className="space-y-3">
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Lý do vào viện & Bệnh sử</label>
                          <textarea
                            rows={2}
                            value={selectedVisit.emr?.chiefComplaint || ''}
                            readOnly
                            className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block font-bold text-slate-700 mb-1">Chẩn đoán sơ bộ ban đầu *</label>
                            <input
                              type="text"
                              value={prelimDiagnosis}
                              onChange={(e) => setPrelimDiagnosis(e.target.value)}
                              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
                            />
                          </div>

                          <div>
                            <label className="block font-bold text-slate-700 mb-1">Mã bệnh quốc tế (ICD-10) *</label>
                            <input
                              type="text"
                              value={icd10}
                              onChange={(e) => setIcd10(e.target.value)}
                              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs font-bold text-emerald-900"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Hướng xử trí</label>
                          <textarea
                            rows={2}
                            value={conclusion}
                            onChange={(e) => setConclusion(e.target.value)}
                            className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* SUB-TAB 2: CLINICAL ORDERS (Phiếu chỉ định cận lâm sàng liên khoa) */}
                {doc1SubTab === 'orders' && (
                  <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-2xs space-y-4">
                    <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                      <div>
                        <h3 className="font-bold text-slate-900 text-sm">
                          Phiếu Chỉ Định Cận Lâm Sàng Liên Khoa
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          Chọn dịch vụ và khoa thực hiện để phát hành chỉ định.
                        </p>
                      </div>

                      <button
                        onClick={() => setIsOrderModalOpen(true)}
                        className="px-4 py-2 bg-[#0084c7] hover:bg-[#0072bc] text-white font-bold text-xs rounded-xl shadow-xs transition active:scale-95 flex items-center gap-1.5"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Tạo phiếu chỉ định</span>
                      </button>
                    </div>

                    {/* Orders List */}
                    <div className="space-y-3">
                      {(selectedVisit.emr?.clinicalOrders || []).map((ord) => (
                        <div
                          key={ord.id}
                          className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-2 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-purple-900 bg-purple-100 px-2 py-0.5 rounded">
                                {ord.orderCode}
                              </span>
                              <strong className="text-slate-900">{ord.serviceName}</strong>
                            </div>

                            <span className={`px-2.5 py-0.5 rounded-full font-bold text-[10px] ${
                              ord.status === 'COMPLETED'
                                ? 'bg-blue-100 text-[#005a8b]'
                                : ord.status === 'IN_PROGRESS'
                                ? 'bg-sky-100 text-sky-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}>
                              {ord.status === 'COMPLETED' ? 'Đã có kết quả' : ord.status === 'IN_PROGRESS' ? 'Đang thực hiện' : 'Đang chờ tại khoa'}
                            </span>
                          </div>

                          <p className="text-slate-600">
                            Nơi thực hiện: <strong>{ord.targetDepartment}</strong> • Bác sĩ chỉ định: {ord.orderingDoctorName}
                          </p>
                          <p className="text-slate-500 italic">Lý do lâm sàng: {ord.clinicalReason}</p>

                          {ord.status === 'COMPLETED' && <button className="text-sky-700 font-semibold" onClick={() => setDoc1SubTab('results')}>Mở trong hộp thư kết quả →</button>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* SUB-TAB 3: PRESCRIPTION & CONCLUSION */}
                {doc1SubTab === 'prescription' && (
                  <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-2xs space-y-5">
                    <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                      <div>
                        <h3 className="font-bold text-slate-900 text-sm">Kết Luận Ca Khám & Kê Đơn Thuốc</h3>
                        <p className="text-[11px] text-slate-500">Kê đơn ngoại trú có in mã QR và ký số điện tử</p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setShowReferralModal(true)}
                          className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs"
                        >
                          Chuyển chuyên khoa / Nhập viện
                        </button>
                        <button
                          onClick={() => setShowPrintModal(true)}
                          className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-[#005a8b] border border-blue-300 rounded-xl font-bold text-xs flex items-center gap-1"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Xem trước bản in</span>
                        </button>
                      </div>
                    </div>

                    {/* Prescription Items Table */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-700 text-xs">Danh mục thuốc điều trị ({rxItems.length}):</span>
                        <button
                          onClick={() => {
                            const med = MEDICINES_CATALOG[2]; // Motilium
                            setRxItems([...rxItems, {
                              id: 'rx_' + Date.now(),
                              medicineName: `${med.name} (${med.dosage})`,
                              dosage: med.dosage,
                              unit: med.unit,
                              quantity: med.defaultQty,
                              schedule: med.schedule,
                              instructions: med.defaultInstruction,
                            }]);
                          }}
                          className="text-[11px] font-bold text-[#0084c7] hover:text-[#005a8b] flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Thêm thuốc Motilium</span>
                        </button>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border border-slate-200 rounded-xl overflow-hidden">
                          <thead className="bg-slate-100 text-slate-700 font-bold">
                            <tr>
                              <th className="p-2.5">STT</th>
                              <th className="p-2.5">Tên thuốc & Hàm lượng</th>
                              <th className="p-2.5">Số lượng</th>
                              <th className="p-2.5">Liều dùng (Sáng-Trưa-Tối)</th>
                              <th className="p-2.5">Cách dùng</th>
                              <th className="p-2.5 text-right">Xóa</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {rxItems.map((item, idx) => (
                              <tr key={item.id} className="hover:bg-slate-50">
                                <td className="p-2.5 font-bold">{idx + 1}</td>
                                <td className="p-2.5 font-semibold text-slate-900">{item.medicineName}</td>
                                <td className="p-2.5 font-bold text-emerald-800">{item.quantity} {item.unit}</td>
                                <td className="p-2.5 text-slate-600">
                                  {item.schedule.morning ? `Sáng: ${item.schedule.morning}` : ''}
                                  {item.schedule.noon ? ` • Trưa: ${item.schedule.noon}` : ''}
                                  {item.schedule.evening ? ` • Tối: ${item.schedule.evening}` : ''}
                                </td>
                                <td className="p-2.5 text-slate-600">{item.instructions}</td>
                                <td className="p-2.5 text-right">
                                  <button
                                    onClick={() => setRxItems(rxItems.filter(i => i.id !== item.id))}
                                    className="text-slate-400 hover:text-red-500"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Lời dặn của Bác sĩ</label>
                      <textarea
                        rows={2}
                        value={rxAdvice}
                        onChange={(e) => setRxAdvice(e.target.value)}
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                      />
                    </div>

                    <div className="pt-2 flex items-center justify-between">
                      {selectedVisit.status === 'COMPLETED' ? (
                        <div className="flex items-center gap-2">
                          <span className="px-3 py-1 bg-blue-100 text-[#005a8b] font-bold rounded-xl text-xs">
                            ✓ Ca khám đã hoàn tất
                          </span>
                          <button
                            onClick={() => {
                              setNewEditDiagnosis(prelimDiagnosis);
                              setShowEditEmrModal(true);
                            }}
                            className="px-3 py-1.5 bg-amber-50 text-amber-800 border border-amber-300 rounded-xl font-bold text-xs"
                          >
                            Chỉnh sửa lại đơn thuốc (Yêu cầu Audit Log)
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={handleCompletePrescription}
                          className="px-6 py-2.5 bg-[#0084c7] hover:bg-[#0072bc] text-white font-bold text-xs rounded-xl shadow-md transition active:scale-95 flex items-center gap-2"
                        >
                          <Check className="w-4 h-4" />
                          <span>Lưu Đơn Thuốc & Hoàn Tất Ca Khám</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

              </div>
            ) : (
              <div className="p-8 bg-white rounded-3xl border border-slate-200 text-center text-slate-400 text-xs">
                Vui lòng chọn một bệnh nhân từ danh sách hàng chờ bên trái.
              </div>
            )}
          </div>
        </div>
      ) : (
        <ClinicalServiceWorkspace />
      )}

      {/* MODAL: TẠO PHIẾU CHỈ ĐỊNH CẬN LÂM SÀNG */}
      {isOrderModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-lg bg-white rounded-3xl p-6 shadow-2xl border border-blue-100 text-xs">
            <h3 className="text-base font-bold text-slate-900 mb-1">Tạo Phiếu Chỉ Định Cận Lâm Sàng</h3>
            <p className="text-slate-500 mb-4">Gửi sang Khoa Chẩn đoán hình ảnh & Xét nghiệm</p>

            <form onSubmit={handleSendOrder} className="space-y-4">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Dịch vụ kỹ thuật cần chỉ định:</label>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {CLINICAL_SERVICES_CATALOG.map((serv) => (
                    <label
                      key={serv.code}
                      className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                        chosenServiceCode === serv.code
                          ? 'border-[#0084c7] bg-blue-50 text-[#005a8b] ring-1 ring-blue-300 font-bold'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="serv"
                        value={serv.code}
                        checked={chosenServiceCode === serv.code}
                        onChange={(e) => setChosenServiceCode(e.target.value)}
                        className="accent-[#0084c7] mt-0.5"
                      />
                      <div className="flex-1">
                        <div className="flex justify-between">
                          <span>{serv.name}</span>
                          <span className="font-mono text-[#0072bc]">{serv.price.toLocaleString('vi-VN')} đ</span>
                        </div>
                        <span className="text-[10px] text-slate-500 font-normal">{serv.department}</span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Lý do chỉ định gửi Bác sĩ chụp chiếu:</label>
                <textarea
                  rows={3}
                  required
                  value={orderReason}
                  onChange={(e) => setOrderReason(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-[#0084c7] focus:outline-none"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsOrderModalOpen(false)}
                  className="px-4 py-2 text-slate-500 hover:bg-slate-100 rounded-xl font-bold"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#0084c7] hover:bg-[#0072bc] text-white font-bold rounded-xl shadow-xs transition"
                >
                  Phát hành phiếu gửi đi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: XEM TRƯỚC BẢN IN ĐƠN THUỐC CÓ MÃ QR */}
      {showPrintModal && selectedVisit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-xl bg-white rounded-3xl p-6 sm:p-8 shadow-2xl border border-slate-200 text-xs text-slate-900 font-serif space-y-4">
            <div className="text-center border-b pb-3 border-slate-300">
              <h4 className="font-bold uppercase tracking-wider text-sm font-sans text-[#005a8b]">BỆNH VIỆN ĐA KHOA QUỐC TẾ PHÚC AN</h4>
              <p className="text-[11px] text-slate-600 font-sans">124 Vũ Trọng Phụng, Thanh Xuân, Hà Nội • Hotline: 1900 6868</p>
              <h2 className="text-base font-bold mt-2 font-sans text-slate-900">ĐƠN THUỐC NGOẠI TRÚ ĐIỆN TỬ</h2>
              <p className="text-[10px] text-slate-500 font-mono">Mã RX: RX-2026-PRINT • Ngày: 31/10/2026</p>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>Bệnh nhân: <strong>{selectedVisit.patientName}</strong></div>
              <div>Bác sĩ: <strong>BS.CKII Nguyễn Minh Tuấn</strong></div>
              <div>Chẩn đoán: <strong>{prelimDiagnosis}</strong></div>
              <div>ICD-10: <strong className="font-mono">{icd10}</strong></div>
            </div>

            <div className="border-t border-b border-slate-300 py-3 space-y-2">
              {rxItems.map((item, idx) => (
                <div key={item.id} className="text-xs">
                  <div className="flex justify-between font-bold">
                    <span>{idx + 1}. {item.medicineName}</span>
                    <span>Số lượng: {item.quantity} {item.unit}</span>
                  </div>
                  <div className="text-slate-600 italic ml-4">↳ {item.instructions}</div>
                </div>
              ))}
            </div>

            <div className="flex justify-between items-end pt-2 text-xs">
              <div className="flex items-center gap-2">
                <div className="p-2 border border-slate-300 rounded-lg">
                  <QrCode className="w-12 h-12 text-slate-800" />
                </div>
                <span className="text-[10px] text-slate-500 font-sans">Quét tra cứu đơn thuốc điện tử</span>
              </div>

              <div className="text-right space-y-1">
                <p className="italic">Hà Nội, ngày 31 tháng 10 năm 2026</p>
                <p className="font-bold">Bác sĩ khám bệnh</p>
                <p className="text-[#005a8b] italic pt-6 font-semibold">[Đã ký số điện tử BV Phúc An]</p>
                <p className="font-bold">BS.CKII Nguyễn Minh Tuấn</p>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 flex justify-end gap-2 font-sans">
              <button
                onClick={() => setShowPrintModal(false)}
                className="px-4 py-2 text-slate-500 hover:bg-slate-100 rounded-xl font-bold"
              >
                Đóng
              </button>
              <button
                onClick={() => window.print()}
                className="px-5 py-2 bg-[#0084c7] hover:bg-[#0072bc] text-white font-bold rounded-xl shadow-xs"
              >
                In Đơn Thuốc
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CHỈNH SỬA LẠI ĐƠN THUỐC ĐÃ HOÀN TẤT (BẮT BUỘC NHẬP LÝ DO AUDIT LOG) */}
      {showEditEmrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border-2 border-amber-300 text-xs space-y-4">
            <div className="flex items-center gap-2 text-amber-900 font-bold text-sm pb-2 border-b border-amber-200">
              <ShieldAlert className="w-5 h-5 text-amber-600" />
              <span>Chốt Chặn Kiểm Toán: Chỉnh Sửa Hồ Sơ Đã Hoàn Tất</span>
            </div>

            <p className="text-slate-600 leading-relaxed">
              Ca khám này đã được hoàn tất trước đó. Mọi thay đổi về chẩn đoán hoặc đơn thuốc sẽ được hệ thống ghi nhận vào <strong>Nhật ký kiểm toán (Audit Logs)</strong> so sánh giá trị cũ và mới.
            </p>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Chẩn đoán điều chỉnh mới:</label>
              <input
                type="text"
                value={newEditDiagnosis}
                onChange={(e) => setNewEditDiagnosis(e.target.value)}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Lý do điều chỉnh (Bắt buộc) *:</label>
              <textarea
                rows={3}
                required
                value={editEmrReason}
                onChange={(e) => setEditEmrReason(e.target.value)}
                placeholder="VD: Bệnh nhân báo thêm triệu chứng ợ chua ban đêm sau khi uống thuốc, bổ sung thêm thuốc kháng axit..."
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowEditEmrModal(false)}
                className="px-4 py-2 text-slate-500 hover:bg-slate-100 rounded-xl font-bold"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleConfirmEditEmr}
                className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl"
              >
                Xác nhận sửa & Ghi Audit Log
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CHUYỂN KHOA */}
      {showReferralModal && selectedVisit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-blue-100 text-xs space-y-4">
            <h3 className="text-base font-bold text-slate-900">Lập Phiếu Chuyển Chuyên Khoa</h3>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Khoa tiếp nhận chuyển viện:</label>
              <select
                value={refDept}
                onChange={(e) => setRefDept(e.target.value)}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
              >
                {SPECIALTIES_DATA.map((s) => (
                  <option key={s.id} value={s.name}>{s.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Lý do chuyển khoa:</label>
              <textarea
                rows={3}
                value={refReason}
                onChange={(e) => setRefReason(e.target.value)}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-[#0084c7] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowReferralModal(false)}
                className="px-4 py-2 text-slate-500 hover:bg-slate-100 rounded-xl font-bold"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  if (blockPreviewWrite()) return;
                  createDepartmentReferral(selectedVisit.id, refDept, refReason, 'CHUYEN_KHOA', 'DOC-01');
                  setShowReferralModal(false);
                  alert(`Đã lập phiếu chuyển khoa ${refDept} thành công!`);
                }}
                className="px-5 py-2 bg-[#0084c7] hover:bg-[#0072bc] text-white font-bold rounded-xl shadow-xs transition"
              >
                Xác nhận chuyển
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
