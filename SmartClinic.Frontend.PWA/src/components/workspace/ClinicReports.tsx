import { useEffect, useState } from 'react';
import { axiosClient } from '../../services/axiosClient';
import { clinicService, clinicTime, type Schedule } from '../../services/clinicService';
import { authErrorMessage } from '../../services/authService';
import { day, localTime, mondayOf, occupied, overlaps, roomKey, timestamp } from './roomSchedule';

const field = 'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm';
const table = 'w-full text-left text-sm [&_td]:p-3 [&_th]:p-3 [&_thead]:bg-sky-50 [&_tr]:border-b [&_tr]:border-slate-100';

function useReport<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let live = true;
    load().then(value => { if (live) setData(value); })
      .catch(e => { if (live) setError(authErrorMessage(e)); });
    return () => { live = false; };
  }, [load, revision]);
  const controls = <div className="flex items-center gap-3 text-sm">
    {error ? <span role="alert" className="text-red-700">{error}</span> : !data && 'Đang tải…'}
    <button className={field} onClick={() => { setError(''); setData(undefined); setRevision(x => x+1); }}>Tải lại</button>
  </div>;
  return { data, controls };
}

const loadSchedule = () => Promise.all([clinicService.schedules(), clinicService.departments()]);
export function RoomOverview() {
  const { data, controls } = useReport(loadSchedule);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const [date, setDate] = useState(() => localTime(new Date().toISOString()).slice(0, 10));
  const [weekly, setWeekly] = useState(false);
  const [dept, setDept] = useState('');
  const [search, setSearch] = useState('');
  const start = Date.parse((weekly ? mondayOf(date) : date) + 'T00:00:00+07:00');
  const end = start + (weekly ? 7 : 1) * day;
  const [schedules, departments] = data ?? [[], []];
  const groups = new Map<string, {room: string; department: string; shifts: Schedule[]}>();
  for (const s of schedules) {
    if (!s.room.trim() || (dept && String(s.departmentId) !== dept) || !roomKey(s.room).includes(roomKey(search))) continue;
    const key = s.departmentId + '/' + roomKey(s.room);
    if (!groups.has(key)) groups.set(key, {room: s.room, department: departments.find(d => d.id === s.departmentId)?.name ?? 'Chưa rõ khoa', shifts: []});
    if (occupied(s) && overlaps(s, start, end)) groups.get(key)!.shifts.push(s);
  }
  const rooms = Array.from(groups.entries()).sort(([a],[b]) => a.localeCompare(b, 'vi', {numeric:true}));
  const busy = rooms.filter(([, r]) => r.shifts.length).length;
  return <section className="space-y-4 rounded-2xl bg-white p-5">
    <header className="flex flex-wrap justify-between gap-2"><h1 className="text-xl font-bold">Theo dõi phòng khám</h1>{controls}</header>
    <p className="text-sm text-slate-600">Danh sách lấy từ các ca từng lập theo khoa. Trống lịch nghĩa là không có ca trong toàn bộ khoảng đã chọn.</p>
    <div className="flex flex-wrap gap-2">
      <input className={field} placeholder="Tìm phòng" aria-label="Tìm phòng" value={search} onChange={e => setSearch(e.target.value)}/>
      <select className={field} aria-label="Khoa" value={dept} onChange={e => setDept(e.target.value)}><option value="">Tất cả khoa</option>{departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
      <select className={field} aria-label="Khoảng xem" value={weekly ? 'week' : 'day'} onChange={e => setWeekly(e.target.value === 'week')}><option value="day">Ngày</option><option value="week">Tuần từ thứ Hai</option></select>
      <input className={field} type="date" aria-label="Ngày xem" value={date} onChange={e => setDate(e.target.value || date)}/>
    </div>
    {data && <>
      <p className="rounded-xl bg-sky-50 p-3 font-medium text-sky-900">{rooms.length} phòng · {busy} có ca · {rooms.length-busy} trống lịch</p>
      <div className="overflow-x-auto"><table className={table}>
        <thead><tr><th>Phòng / Khoa</th><th>Ca khám (giờ Việt Nam)</th><th>Bác sĩ</th><th>Đã đặt / Tổng chỗ</th></tr></thead>
        <tbody>{rooms.map(([key,r]) => {
          const shifts = r.shifts.sort((a,b) => timestamp(a.startTime)-timestamp(b.startTime));
          const label = <td rowSpan={shifts.length || 1}><strong>{r.room}</strong><div>{r.department}</div></td>;
          if (!shifts.length) return <tr key={key}>{label}<td colSpan={3} className="text-emerald-700">Trống lịch</td></tr>;
          return shifts.map((s,index) => <tr key={s.id}>
            {index === 0 && label}
            <td>{clinicTime(s.startTime)} – {clinicTime(s.endTime)}
              <small className="block text-sky-700">{!s.isActive ? 'Đóng ca, còn lịch hẹn' : timestamp(s.startTime)>now ? 'Sắp tới' : timestamp(s.endTime)>now ? 'Đang có ca' : 'Đã qua'}</small>
            </td>
            <td>{s.doctorName}</td><td>{s.booked} / {s.totalSlots}</td>
          </tr>);
        })}</tbody>
      </table></div>
      {!rooms.length && <p>Không tìm thấy phòng phù hợp.</p>}
    </>}
  </section>;
}

interface Usage { departmentId: number; department: string; service: string; total: number; reported: number }
const loadUsage = async () => (await axiosClient.get<Usage[]>('/clinic/admin/service-usage')).data;
export function ServiceUsage() {
  const { data, controls } = useReport(loadUsage);
  const [search,setSearch] = useState('');
  const rows = data?.filter(r => (r.department+' '+r.service).toLowerCase().includes(search.trim().toLowerCase())) ?? [];
  return <section className="space-y-4 rounded-2xl bg-white p-5">
    <header className="flex flex-wrap justify-between gap-2"><h1 className="text-xl font-bold">Thống kê cận lâm sàng</h1>{controls}</header>
    <p className="text-sm text-slate-600">Toàn bộ thời gian · Mỗi phiếu đã thực hiện được tính một lần, kể cả khi đã trả kết quả.</p>
    <input className={field} aria-label="Tìm khoa hoặc dịch vụ" placeholder="Tìm khoa hoặc dịch vụ" value={search} onChange={e => setSearch(e.target.value)}/>
    {data && <><p className="font-semibold text-sky-800">{rows.reduce((n,r) => n+r.total,0)} lượt thực hiện</p>
      <div className="overflow-x-auto"><table className={table}><thead><tr><th>Khoa</th><th>Dịch vụ</th><th>Chờ trả kết quả</th><th>Đã trả</th><th>Tổng lượt</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.departmentId+'/'+r.service}><td>{r.department}</td><td>{r.service}</td><td>{r.total-r.reported}</td><td>{r.reported}</td><td>{r.total}</td></tr>)}</tbody></table></div>
      {!rows.length && <p>Chưa có lượt thực hiện phù hợp.</p>}</>}
  </section>;
}
