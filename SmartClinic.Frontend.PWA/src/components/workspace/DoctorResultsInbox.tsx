import { useState } from 'react';
import type { ClinicalOrder, Visit } from '../../types';

export function DoctorResultsInbox({ orders }: { orders: ClinicalOrder[] }) {
  const [filter, setFilter] = useState('all');
  const [read, setRead] = useState<Record<string, string>>({});
  const [opened, setOpened] = useState<string | null>(null);
  const completed = orders.filter(o => o.status === 'COMPLETED');
  const viewed = (o: ClinicalOrder) => read[o.id] === `${o.completedAt}|${o.findingsDescription}|${o.conclusion}`;
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
    <div className="flex flex-wrap justify-between gap-3"><div><h3 className="font-bold text-base">Hộp thư kết quả</h3><p className="mt-1 text-xs text-slate-500">{completed.length}/{orders.filter(o => o.status !== 'CANCELLED').length} đã trả · {completed.filter(o => !viewed(o)).length} chưa đọc</p></div>
      <select aria-label="Lọc kết quả" className="rounded-lg border p-2 text-xs" value={filter} onChange={e => setFilter(e.target.value)}><option value="all">Tất cả</option><option value="unread">Chưa đọc</option><option value="read">Đã đọc</option></select></div>
    <p className="text-xs text-slate-500">Đánh dấu đã đọc chỉ áp dụng trong phiên xem hiện tại.</p>
    {orders.filter(o => filter === 'all' || o.status === 'COMPLETED' && (filter === 'read' ? viewed(o) : !viewed(o))).map(o => <div key={o.id} className="rounded-xl border border-slate-200">
      <button type="button" className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left" onClick={() => { setOpened(opened === o.id ? null : o.id); if (o.status === 'COMPLETED') setRead(r => ({ ...r, [o.id]: `${o.completedAt}|${o.findingsDescription}|${o.conclusion}` })); }}>
        <div><p className="text-[10px] text-slate-500">{o.orderCode} · {o.targetDepartment}</p><p className="mt-1 font-semibold">{o.serviceName}</p></div>
        <span className={`rounded-full px-3 py-1 text-xs ${o.status === 'COMPLETED' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{o.status === 'COMPLETED' ? viewed(o) ? 'Đã trả · Đã đọc' : 'Đã trả · Chưa đọc' : o.status === 'IN_PROGRESS' ? 'Đang thực hiện' : o.status === 'CANCELLED' ? 'Đã hủy' : 'Chờ tiếp nhận'}</span>
      </button>
      {opened === o.id && <div className="space-y-3 border-t border-slate-100 p-4 text-sm">{o.status === 'COMPLETED' ? <><p className="text-xs text-slate-500">Người trả: {o.assignedDoctorName || 'Chưa ghi nhận'} · {o.completedAt || 'Chưa ghi nhận thời điểm'}</p><p className="whitespace-pre-wrap">{o.findingsDescription || 'Chưa có mô tả'}</p><div className="rounded-lg bg-sky-50 p-3"><b>Kết luận: </b>{o.conclusion || 'Chưa có kết luận'}</div>{o.resultImageUrl && <a href={o.resultImageUrl} target="_blank" rel="noreferrer" className="text-sky-700 underline">Mở hình ảnh đính kèm</a>}</> : <p>Kết quả chưa được phát hành. Lý do chỉ định: {o.clinicalReason}</p>}</div>}
    </div>)}
    {!orders.length && <p className="text-sm text-slate-500">Lượt khám chưa có chỉ định.</p>}
  </section>;
}

export function DoctorVisitHistory({ visits, patientId, currentId }: { visits: Visit[]; patientId: string; currentId: string }) {
  const previous = visits.filter(v => v.patientId === patientId && v.id !== currentId).sort((a, b) => b.checkInTime.localeCompare(a.checkInTime));
  return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5"><h3 className="text-base font-bold">Lịch sử khám</h3>{!previous.length && <p className="text-sm text-slate-500">Chưa có lượt khám trước trong dữ liệu đang tải.</p>}{previous.map(v => <details key={v.id} className="rounded-xl border p-4"><summary className="cursor-pointer font-semibold">{v.checkInTime} · {v.specialtyName} · {v.doctorName}</summary><div className="mt-3 space-y-2"><p>Chẩn đoán: {v.emr?.preliminaryDiagnosis || 'Chưa ghi nhận'}</p><p>Kết luận: {v.emr?.conclusion || 'Chưa ghi nhận'}</p><p>Số chỉ định: {v.emr?.clinicalOrders.length || 0}</p></div></details>)}</section>;
}
