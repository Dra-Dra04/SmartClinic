import { Info, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { useEffect, useState, type FormEvent } from 'react';
import { axiosClient } from '../../services/axiosClient';
import { clinicService, clinicTime, type ClinicDoctor, type Department, type Schedule } from '../../services/clinicService';
import { authErrorMessage } from '../../services/authService';

const field = 'rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm';
const primary = 'rounded-lg bg-[#0084c7] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
import { timestamp, localTime, mondayOf, weeklyRanges, roomKey, occupied, overlaps } from './roomSchedule';
const actionButton = 'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-35';
function ShiftTime({ schedule }: { schedule: Schedule }) {
  const start = localTime(schedule.startTime);
  const end = localTime(schedule.endTime);
  const dateLabel = (time: string) => time.slice(0, 10).split('-').reverse().join('/');
  const startHour = Number(start.slice(11, 13));
  const period = startHour < 6 ? 'Đêm' : startHour < 12 ? 'Sáng' : startHour < 18 ? 'Chiều' : 'Tối';
  return <div className="space-y-0.5">
    <div className="font-semibold text-slate-800">{period} ngày {dateLabel(start)}</div>
    <div className="text-xs tabular-nums text-slate-500">{start.slice(11)} – {end.slice(11)}{start.slice(0, 10) !== end.slice(0, 10) && ' ngày ' + dateLabel(end)}</div>
  </div>;
}
const weekdays = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'];
const defaultShifts = Array.from({ length: 12 }, (_, i) => i);
interface Draft { id?: string; doctorId: string; startTime: string; endTime: string; slotMinutes: number; room: string }
interface Visit { id: string; patientName: string; phoneNumber: string; startTime: string; endTime: string; status: string; symptom: string | null }
const labels: Record<string, string> = { Pending: 'Chờ xác nhận', Confirmed: 'Đã xác nhận', Cancelled: 'Đã hủy', Completed: 'Hoàn tất', CheckedIn: 'Đã tiếp nhận', InProgress: 'Đang khám', AwaitingCLS: 'Cận lâm sàng', WaitingReturn: 'Chờ khám lại', Resumed: 'Đang khám lại', NoShow: 'Không đến' };

export function AdminSchedulesPage() {
  const [confirmTarget, setConfirmTarget] = useState<Visit | null>(null);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [doctors, setDoctors] = useState<ClinicDoctor[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [message, setMessage] = useState('');
  const [revision, setRevision] = useState(0);
  const [date, setDate] = useState(''), [doctorId, setDoctorId] = useState(''), [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [weekDate, setWeekDate] = useState('');
  const [weeks, setWeeks] = useState(1);
  const [shifts, setShifts] = useState<number[]>(defaultShifts);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [selected, setSelected] = useState<Schedule | null>(null), [visits, setVisits] = useState<Visit[] | null>(null);
  const [detailError, setDetailError] = useState('');
  useEffect(() => {
    let live = true; setLoading(true); setError('');
    Promise.all([clinicService.schedules(), clinicService.doctors(true), clinicService.departments()])
      .then(([s, d, k]) => { if (live) { setSchedules(s); setDoctors(d); setDepartments(k); } })
      .catch(e => { if (live) setError(authErrorMessage(e)); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [revision]);
  useEffect(() => {
    if (!selected) return;
    const request = new AbortController(); setVisits(null); setDetailError('');
    axiosClient.get<Visit[]>('/clinic/admin/schedules/' + selected.id + '/appointments', { signal: request.signal })
      .then(r => { if (!request.signal.aborted) setVisits(r.data); })
      .catch(e => { if (!request.signal.aborted) setDetailError(authErrorMessage(e)); });
    return () => request.abort();
  }, [selected]);
  async function confirmVisit(id: string) {
    if (busy) return;
    setBusy(true); setDetailError('');
    try {
      await axiosClient.put('/clinic/staff/appointments/' + id + '/confirm');
      setConfirmTarget(null);
      setVisits(current => current?.map(v => v.id === id ? { ...v, status: 'Confirmed' } : v) ?? null);
    } catch (e) { setDetailError(authErrorMessage(e)); }
    finally { setBusy(false); }
  }
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const endOfToday = Date.parse(localTime(new Date(now).toISOString()).slice(0, 10) + 'T00:00:00+07:00') + 86_400_000;
  const group = (s: Schedule) => {
    if (timestamp(s.endTime) <= now) return 2;
    return timestamp(s.startTime) < endOfToday ? 0 : 1;
  };
  const upcoming = (s: Schedule) => s.isActive && timestamp(s.startTime) > now;
  const rows = schedules.filter(s => (!date || localTime(s.startTime).slice(0, 10) === date)
    && (!doctorId || s.doctorId === doctorId)
    && (status === 'all' || (status === 'upcoming' ? upcoming(s) : status === 'cancelled' ? !s.isActive : s.isActive && !upcoming(s)))
    && ((s.doctorName ?? '') + s.room).toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')))
    .sort((a, b) => {
      const priority = group(a) - group(b);
      if (priority) return priority;
      const time = group(a) === 2 ? timestamp(b.endTime) - timestamp(a.endTime) : timestamp(a.startTime) - timestamp(b.startTime);
      return time || (a.doctorName ?? '').localeCompare(b.doctorName ?? '', 'vi') || a.id.localeCompare(b.id);
    });
  async function run(action: () => Promise<unknown>, success: string) {
    if (busy) return;
    setBusy(true); setError(''); setMessage('');
    try { await action(); setDraft(null); setMessage(success); setRevision(x => x + 1); }
    catch (e) { setError(authErrorMessage(e)); }
    finally { setBusy(false); }
  }
  const departmentId = doctors.find(d => d.id === draft?.doctorId)?.departmentId;
  const ranges = !draft ? [] : draft.id
    ? [[Date.parse(draft.startTime + '+07:00'), Date.parse(draft.endTime + '+07:00')]].filter(([start,end]) => end > start)
    : weeklyRanges(weekDate, weeks, shifts, now);
  const rooms = new Map<string, string>();
  const conflicts = new Map<string, Schedule>();
  if (departmentId != null && ranges.length) {
    for (const s of schedules) {
      if (s.departmentId !== departmentId || !s.room.trim()) continue;
      const key = roomKey(s.room);
      rooms.set(key, s.room.trim());
      if (s.id !== draft?.id && occupied(s) && ranges.some(([start,end]) => overlaps(s, start, end))) {
        conflicts.set(key, s);
      }
    }
  }
  const conflict = draft && conflicts.get(roomKey(draft.room));
  function submit(e: FormEvent) {
    e.preventDefault(); if (!draft || conflict) return;
    if (!draft.id) {
      if (!shifts.length || !draft.room.trim()) { setError('Chọn ít nhất một buổi và nhập phòng khám.'); return; }
      void run(() => axiosClient.post('/clinic/admin/schedules/weekly', {
        doctorId: draft.doctorId, monday: mondayOf(weekDate), weeks, shifts, room: draft.room.trim(), slotMinutes: draft.slotMinutes
      }), 'Đã tạo lịch khám theo tuần.');
      return;
    }
    const start = new Date(draft.startTime + '+07:00'), end = new Date(draft.endTime + '+07:00');
    const minutes = (end.getTime() - start.getTime()) / 60000;
    if (!Number.isFinite(minutes) || start.getTime() <= Date.now() || minutes <= 0 || minutes > 720 || minutes % draft.slotMinutes !== 0 || !draft.room.trim()) {
      setError('Ca phải ở tương lai, tối đa 12 giờ, chia hết theo thời lượng mỗi lượt và có phòng khám.'); return;
    }
    const body = { ...draft, room: draft.room.trim(), startTime: start.toISOString(), endTime: end.toISOString() };
    void run(() => axiosClient.put('/clinic/admin/schedules/' + draft.id, body), 'Đã cập nhật ca khám.');
  }
  return <section className="management-page">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-bold">Quản lý Ca khám</h1><p className="text-sm text-slate-500">Phân ca theo bác sĩ và phòng khám. Mỗi khung giờ nhận một bệnh nhân.</p></div>
      <button className={primary} onClick={() => { setError(''); setWeekDate(mondayOf(localTime(new Date().toISOString()).slice(0, 10))); setWeeks(1); setShifts(defaultShifts); setDraft({ doctorId: doctorId, startTime: '', endTime: '', slotMinutes: 30, room: '' }); }}>Tạo lịch theo tuần</button></header>
    <div className="flex flex-wrap gap-4 text-sm"><span>Ca sắp tới: <b>{schedules.filter(upcoming).length}</b></span><span>Lượt đã đặt trong ca sắp tới: <b>{schedules.filter(upcoming).reduce((n, s) => n + s.booked, 0)}</b></span></div>
    {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
    {error && <p role="alert" className="text-sm text-red-700">{error} <button className="underline" onClick={() => setRevision(x => x + 1)}>Tải lại</button></p>}
    <div className="management-card rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <input aria-label="Ngày khám" type="date" className={field} value={date} onChange={e => setDate(e.target.value)} />
        <select aria-label="Bác sĩ" className={field} value={doctorId} onChange={e => setDoctorId(e.target.value)}><option value="">Tất cả bác sĩ</option>{doctors.map(d => <option key={d.id} value={d.id}>{d.fullName}</option>)}</select>
        <select aria-label="Trạng thái ca" className={field} value={status} onChange={e => setStatus(e.target.value)}><option value="upcoming">Sắp tới</option><option value="all">Tất cả ca</option><option value="past">Đã bắt đầu</option><option value="cancelled">Đã đóng</option></select>
        <input aria-label="Tìm bác sĩ hoặc phòng" placeholder="Tìm bác sĩ, phòng…" className={field} value={search} onChange={e => setSearch(e.target.value)} />
        <button className="text-sm text-sky-700" onClick={() => { setDate(''); setDoctorId(''); setSearch(''); setStatus('all'); }}>Xóa bộ lọc</button>
        <button className="text-sm text-sky-700" onClick={() => setRevision(x => x + 1)}>Làm mới</button>
      </div>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Bác sĩ', 'Thời gian', 'Phòng', 'Thời lượng', 'Đã đặt / Tổng', 'Còn trống', 'Trạng thái', 'Thao tác'].map(x => <th key={x} className="whitespace-nowrap p-3">{x}</th>)}</tr></thead>
        <tbody>{!loading && rows.map(s => <tr key={s.id} className="border-t border-slate-100"><td className="p-3 font-semibold">{s.doctorName}</td><td className="p-3 whitespace-nowrap"><ShiftTime schedule={s} /></td><td className="p-3">{s.room}</td><td className="p-3">{s.slotMinutes} phút</td><td className="p-3">{s.booked} / {s.totalSlots}</td><td className="p-3">{upcoming(s) ? Math.max(0, s.totalSlots - s.booked) : '—'}</td><td className="p-3">{!s.isActive ? 'Đã đóng' : upcoming(s) ? 'Sắp tới' : 'Đã bắt đầu'}</td>
          <td className="p-3"><div className="flex items-center gap-1.5"><button aria-label="Thông tin ca và bệnh nhân" title="Thông tin ca và bệnh nhân" className={actionButton + ' text-sky-700 hover:bg-sky-50'} onClick={() => setSelected(s)}><Info size={16} aria-hidden="true" /></button>
            {!s.isActive && timestamp(s.startTime) > now && <button disabled={busy} aria-label="Mở lại ca khám" title="Mở lại ca khám" className={actionButton + ' text-emerald-700 hover:bg-emerald-50'}
              onClick={() => void run(() => axiosClient.put('/clinic/admin/schedules/' + s.id + '/reopen'), 'Đã mở lại ca khám.')}><RotateCcw size={16} aria-hidden="true" /></button>}
            {upcoming(s) && <><button aria-label="Sửa ca khám" disabled={busy || s.hasAppointments} title={s.hasAppointments ? 'Ca có lịch sử đặt khám không thể sửa giờ' : 'Sửa ca khám'} className={actionButton + ' text-slate-600 enabled:hover:bg-slate-100'} onClick={() => { setError(''); setDraft({ ...s, startTime: localTime(s.startTime), endTime: localTime(s.endTime) }); }}><Pencil size={16} aria-hidden="true" /></button>
              <button disabled={busy} aria-label="Cho nghỉ buổi này" title="Cho nghỉ buổi này" className={actionButton + ' text-rose-600 hover:bg-rose-50'} onClick={() => {
                if (window.confirm(s.booked ? 'Ngừng nhận lịch cho riêng buổi này? Lịch đã đặt được giữ lại. Hãy liên hệ bệnh nhân để đổi lịch.' : 'Cho bác sĩ nghỉ riêng buổi này và đóng các giờ đặt khám?'))
                  void run(() => axiosClient.delete('/clinic/admin/schedules/' + s.id, { params: { closeBookings: true } }), s.booked ? 'Đã đóng ca. Xem danh sách bệnh nhân để liên hệ đổi lịch.' : 'Đã cho nghỉ buổi khám.');
              }}><Trash2 size={16} aria-hidden="true" /></button></>}
          </div></td></tr>)}</tbody></table>
        {loading ? <p role="status" className="p-4">Đang tải ca khám…</p> : rows.length === 0 && <p className="p-4 text-slate-500">Không có ca khám phù hợp.</p>}
      </div>
    </div>
    {draft && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"><form role="dialog" aria-modal="true" aria-label="Thông tin ca khám" onSubmit={submit} className="max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-2xl bg-white p-6">
      <h2 className="text-lg font-bold">{draft.id ? 'Sửa ca khám' : 'Tạo lịch theo tuần'}</h2>
      <fieldset disabled={busy} className="space-y-4">
        <label className="block text-sm">Bác sĩ *<select required disabled={!!draft.id} className={field + ' mt-1 w-full'} value={draft.doctorId} onChange={e => setDraft({ ...draft, doctorId: e.target.value })}><option value="">Chọn bác sĩ</option>{doctors.filter(d => departments.some(k => k.id === d.departmentId && k.isActive)).map(d => <option key={d.id} value={d.id}>{d.fullName} — {d.departmentName}</option>)}</select></label>
        {!draft.id && <>
          <div className="flex flex-wrap gap-3"><label>Tuần bắt đầu từ thứ Hai<input className={field + ' block'} type="date" required value={weekDate} onChange={e => setWeekDate(e.target.value ? mondayOf(e.target.value) : '')} /></label>
          <label>Số tuần liên tiếp<input className={field + ' block w-24'} type="number" min={1} max={12} required value={weeks || ''} onChange={e => setWeeks(Number(e.target.value))} /></label></div>
          <table className="w-full text-sm"><thead><tr><th>Ngày</th><th>Sáng 08:30–11:30</th><th>Chiều 13:30–17:30</th></tr></thead><tbody>
            {weekdays.map((day, i) => <tr key={day}><th scope="row">{day}</th>{['sáng', 'chiều'].map((period, j) => {
              const shift = i * 2 + j;
              return <td key={period} className="text-center"><input type="checkbox" aria-label={day + ' ' + period} checked={shifts.includes(shift)} onChange={e => setShifts(e.target.checked ? [...shifts, shift] : shifts.filter(x => x !== shift))} /></td>;
            })}</tr>)}
          </tbody></table><p className="text-xs text-slate-600">Tạo cả buổi đang diễn ra hôm nay. Bỏ qua các buổi đã kết thúc. Nếu trùng lịch bác sĩ hoặc phòng, toàn bộ lần tạo sẽ được bỏ qua.</p>
        </>}
        {draft.id && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{(['startTime', 'endTime'] as const).map((key, i) => <label key={key} className="text-sm">{i ? 'Kết thúc' : 'Bắt đầu'} *<input required type="datetime-local" className={field + ' mt-1 w-full'} value={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value })} /></label>)}</div>}
        <label className="block text-sm">Thời lượng mỗi lượt (phút) *<input required type="number" min={5} max={120} className={field + ' mt-1 w-full'} value={draft.slotMinutes} onChange={e => setDraft({ ...draft, slotMinutes: Number(e.target.value) })} /></label>
        <label className="block text-sm">Phòng khám *<input required maxLength={100} className={field + ' mt-1 w-full'} value={draft.room} onChange={e => setDraft({ ...draft, room: e.target.value })} /></label>
        {rooms.size > 0 && <div className="space-y-2 text-xs">
          <p>Phòng từng dùng trong khoa · Có thể nhập phòng mới</p>
          <div className="flex flex-wrap gap-2">{Array.from(rooms, ([key, room]) =>
            <button type="button" key={key} disabled={conflicts.has(key)}
              className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800 disabled:bg-slate-100 disabled:text-slate-500"
              onClick={() => setDraft({ ...draft, room })}>{room} · {conflicts.has(key) ? 'Trùng ca' : 'Trống lịch'}</button>)}</div>
        </div>}
        {conflict && <p role="alert" className="text-sm text-red-700">Phòng {conflict.room} trùng ca của {conflict.doctorName} từ {clinicTime(conflict.startTime)} đến {clinicTime(conflict.endTime)}.</p>}
        <p className="text-xs text-slate-500">Thời gian theo giờ Việt Nam. Ca tối đa 12 giờ và phải chia hết theo thời lượng mỗi lượt. Chỉ sửa ca chưa có lịch sử đặt khám. Để bệnh nhân đặt lịch, hồ sơ bác sĩ cần được xuất bản và bật nhận đặt khám.</p>
      </fieldset>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-3"><button type="button" disabled={busy} onClick={() => setDraft(null)}>Đóng</button><button className={primary} disabled={busy || !!conflict}>{busy ? 'Đang lưu…' : 'Lưu ca khám'}</button></div>
    </form></div>}
    {selected && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"><section role="dialog" aria-modal="true" aria-label="Bệnh nhân trong ca" className="flex max-h-[85vh] w-full max-w-4xl flex-col gap-4 rounded-2xl bg-white p-6">
      <div className="flex justify-between gap-3"><div><h2 className="text-lg font-bold">Bệnh nhân trong ca — {selected.doctorName}</h2><p className="text-sm text-slate-500">{clinicTime(selected.startTime)} · Phòng {selected.room}</p></div><button onClick={() => setSelected(null)}>Đóng</button></div>
      <div className="min-h-0 overflow-auto">{detailError && <p role="alert" className="text-red-700">{detailError} <button className="underline" onClick={() => setSelected({ ...selected })}>Tải lại</button></p>}{!visits ? <p role="status">Đang tải…</p> : visits.length === 0 ? <p>Ca chưa có bệnh nhân đặt lịch.</p> : <table className="w-full text-left text-sm"><thead className="sticky top-0 bg-slate-50"><tr>{['Giờ khám', 'Bệnh nhân', 'Điện thoại', 'Trạng thái', 'Triệu chứng', 'Thao tác'].map(x => <th key={x} className="p-3">{x}</th>)}</tr></thead><tbody>{visits.map(v => <tr key={v.id} className="border-t border-slate-100"><td className="p-3">{clinicTime(v.startTime)}</td><td className="p-3">{v.patientName}</td><td className="p-3">{v.phoneNumber}</td><td className="p-3">{labels[v.status] ?? v.status}</td><td className="p-3 whitespace-pre-wrap">{v.symptom || '—'}</td><td className="p-3">{v.status === 'Pending' && <button disabled={busy} className="whitespace-nowrap text-sky-700 disabled:opacity-50" onClick={() => { setDetailError(''); setConfirmTarget(v); }}>Xác nhận</button>}</td></tr>)}</tbody></table>}</div>
    </section></div>}
    {confirmTarget && <ConfirmDialog title="Xác nhận lịch hẹn" busy={busy} onClose={() => setConfirmTarget(null)} onConfirm={() => void confirmVisit(confirmTarget.id)}><p>Xác nhận lịch khám của <strong>{confirmTarget.patientName}</strong>?</p><p>{clinicTime(confirmTarget.startTime)}</p>{detailError && <p role="alert" className="text-red-700">{detailError}</p>}</ConfirmDialog>}
  </section>;
}
