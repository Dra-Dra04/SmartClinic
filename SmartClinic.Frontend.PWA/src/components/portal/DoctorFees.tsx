import { categories, publicServices, matches, money, type Service, type Categories } from '../../services/clinicalServiceApi';
import { useEffect, useState } from 'react';
import { clinicService, type ClinicDoctor } from '../../services/clinicService';

function DoctorList({onBook}: {onBook: (id: string) => void}) {
  const [doctors, setDoctors] = useState<ClinicDoctor[]>();
  const [search, setSearch] = useState('');
  const [revision, setRevision] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    clinicService.doctors().then(rows => { if (live) setDoctors(rows); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [revision]);
  const rows = doctors?.filter(d => (d.fullName+' '+(d.departmentName ?? '')).toLowerCase().includes(search.trim().toLowerCase()));
  return <div className="my-6 space-y-4 rounded-2xl border border-sky-100 bg-white p-5">
    <h2 className="text-xl font-bold text-sky-800">Giá khám theo bác sĩ</h2>
    <div className="flex gap-2">
      <input className="min-w-0 flex-1 rounded-lg border border-slate-200 p-2" placeholder="Tìm bác sĩ hoặc khoa" aria-label="Tìm bác sĩ hoặc khoa" value={search} onChange={e => setSearch(e.target.value)}/>
      <button className="text-sky-700" onClick={() => { setDoctors(undefined); setFailed(false); setRevision(x => x+1); }}>Tải lại</button>
    </div>
    {failed ? <p role="alert">Không tải được giá khám. Vui lòng thử lại.</p> : !rows ? <p>Đang tải…</p> : !rows.length ? <p>Không có bác sĩ phù hợp.</p> :
      <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto">{rows.map(d =>
        <div key={d.id} className="flex flex-wrap items-center gap-4 py-3">
          <div className="min-w-44 flex-1"><strong>{d.title} {d.fullName}</strong><p className="text-sm text-slate-500">{d.departmentName}</p></div>
          <span className="font-semibold text-sky-800">{d.consultationFee.toLocaleString('vi-VN')} đ</span>
          <button disabled={!d.acceptingBookings} className="rounded-lg bg-sky-700 px-3 py-2 text-sm text-white disabled:bg-slate-500" onClick={() => onBook(d.id)}>{d.acceptingBookings ? 'Đặt lịch' : 'Tạm ngừng'}</button>
        </div>)}</div>}
  </div>;
}

export function DoctorFees({onBook}: {onBook:(id:string)=>void}) {
  const [serviceTab,setServiceTab] = useState(false);
  return <div className="my-6">
    <div className="flex gap-2 rounded-xl bg-sky-50 p-1 text-sm font-semibold">
      {['Giá khám bác sĩ','Giá dịch vụ'].map((label,i)=><button key={label} aria-pressed={serviceTab===!!i}
        className={'flex-1 rounded-lg p-3 '+(serviceTab===!!i?'bg-white text-sky-800 shadow-sm':'text-slate-600')}
        onClick={()=>setServiceTab(!!i)}>{label}</button>)}
    </div>
    {serviceTab?<ServiceFees/>:<DoctorList onBook={onBook}/>}
  </div>;
}

function ServiceFees() {
  const [rows,setRows] = useState<Service[]>();
  const [types,setTypes] = useState<Categories>({});
  const [term,setTerm] = useState('');
  const [type,setType] = useState('');
  const [revision,reload] = useState(0);
  const [failed,setFailed] = useState(false);
  useEffect(()=>{
    const ctl = new AbortController();
    setRows(undefined); setFailed(false);
    Promise.all([categories(ctl.signal),publicServices(ctl.signal)]).then(([groups,data])=>{
      if(!ctl.signal.aborted){setTypes(groups);setRows(data);}
    }).catch(()=>{if(!ctl.signal.aborted)setFailed(true);});
    return ()=>ctl.abort();
  },[revision]);
  const visible = rows?.filter(s=>(!type||s.serviceType===type)&&matches(s,term));
  return <div className="my-6 space-y-4 rounded-2xl border border-sky-100 bg-white p-5">
    <h2 className="text-xl font-bold text-sky-800">Giá dịch vụ y tế</h2>
    <div className="flex flex-wrap gap-2">
      <input className="min-w-0 flex-1 rounded-lg border border-slate-200 p-2" aria-label="Tìm dịch vụ" placeholder="Mã, tên dịch vụ hoặc khoa" value={term} onChange={e=>setTerm(e.target.value)}/>
      <select className="rounded-lg border border-slate-200 p-2" aria-label="Nhóm dịch vụ" value={type} onChange={e=>setType(e.target.value)}>
        <option value="">Tất cả nhóm</option>{Object.entries(types).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>
      <button className="text-sky-700" onClick={()=>reload(x=>x+1)}>Tải lại</button>
    </div>
    {failed?<p role="alert">Không tải được bảng giá. Vui lòng thử lại.</p>:!visible?<p>Đang tải…</p>:!visible.length?<p>Không có dịch vụ phù hợp.</p>:
      <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto">{visible.map(s=>
        <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div><strong>{s.code} · {s.name}</strong><p className="text-sm text-slate-500">{types[s.serviceType]} · {s.departmentName}</p></div>
          <span className="font-semibold text-sky-800">{money(s.price)}</span>
        </div>)}</div>}
  </div>;
}
