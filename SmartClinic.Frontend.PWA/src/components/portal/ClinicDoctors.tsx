import { PortalDialog } from './PortalDialog';
import { useEffect, useState } from 'react';
import { Stethoscope } from 'lucide-react';
import { clinicService as api, type ClinicDoctor, type Department } from '../../services/clinicService';
import { authErrorMessage } from '../../services/authService';

export function ClinicDoctors({onBook,featured=false,initialDepartment=''}:{onBook:(id:string)=>void;featured?:boolean;initialDepartment?:string}) {
  const [doctors,setDoctors]=useState<ClinicDoctor[]>([]),[departments,setDepartments]=useState<Department[]>([]),[department,setDepartment]=useState(''),[search,setSearch]=useState(''),[selected,setSelected]=useState<ClinicDoctor|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0);
  useEffect(()=>{let live=true;setLoading(true);Promise.all([api.doctors(false,featured),api.departments()]).then(([d,k])=>{if(live){setDoctors(d);setDepartments(k);setError('');}}).catch(e=>{if(live)setError(authErrorMessage(e));}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[featured,revision]);
  useEffect(()=>{setDepartment(initialDepartment);setSelected(null);},[initialDepartment]);
  const photo=(d:ClinicDoctor, profile=false)=>d.hasPhoto?<img className={profile ? "w-full h-80 object-contain rounded-xl" : "w-full h-64 object-cover rounded-xl"} src={api.photo(d.id)} alt={d.fullName} onError={e=>{e.currentTarget.style.display='none';}}/>:<div className="h-48 rounded-xl bg-sky-50 flex justify-center items-center"><Stethoscope className="w-16 h-16 text-sky-500"/></div>;
  return <section className="max-w-7xl mx-auto px-4 py-10"><h2 className="text-2xl font-bold text-center text-[#0084c7] mb-6">ĐỘI NGŨ BÁC SĨ</h2>
    {error && <p role="alert" className="text-red-600">{error} <button className="underline" onClick={()=>setRevision(x=>x+1)}>Thử lại</button></p>}
    {loading?<p>Đang tải bác sĩ…</p>:<>
      {!featured && <div className="flex gap-3 mb-6 flex-wrap"><input className="border border-slate-200 rounded-xl p-3 flex-1" placeholder="Tìm bác sĩ…" aria-label="Tìm bác sĩ" value={search} onChange={e=>setSearch(e.target.value)}/><select className="border border-slate-200 rounded-xl p-3" aria-label="Lọc theo khoa" value={department} onChange={e=>setDepartment(e.target.value)}><option value="">Tất cả khoa</option>{departments.map(k=><option key={k.id} value={k.id}>{k.name}</option>)}</select></div>}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">{doctors.filter(d=>(!department||d.departmentId===Number(department))&&d.fullName.toLowerCase().includes(search.toLowerCase())).map(d=><article key={d.id} className="border border-slate-200 rounded-2xl shadow-sm p-4 flex flex-col gap-3"><button onClick={()=>setSelected(d)} aria-label={'Xem hồ sơ '+d.fullName}>{photo(d)}</button><button className="font-bold text-sky-600" onClick={()=>setSelected(d)}>{d.title} {d.fullName}</button><p className="text-sm text-center">{d.departmentName}</p><p className="text-sm text-slate-500 line-clamp-3 flex-1">{d.position || d.bio}</p><button onClick={()=>setSelected(d)} className="text-sky-600 text-sm">Xem hồ sơ</button><button disabled={!d.acceptingBookings} className="bg-[#0084c7] text-white rounded-xl px-4 py-2 disabled:bg-slate-400" onClick={()=>onBook(d.id)}>{d.acceptingBookings?'Đặt lịch khám':'Tạm ngừng nhận lịch'}</button></article>)}</div>
      {doctors.length===0 && <p className="text-center text-slate-500">Chưa có hồ sơ bác sĩ được công bố.</p>}
    </>}
    {selected && <PortalDialog title={[selected.title,selected.fullName].filter(Boolean).join(' ')}
      closeLabel="Đóng hồ sơ bác sĩ" onClose={()=>setSelected(null)}>
      <div className="mx-auto max-w-[25rem]">{photo(selected, true)}</div>
      <p className="text-center font-semibold text-sky-700">{[selected.position,selected.departmentName].filter(Boolean).join(' · ')}</p>
      {(['bio','expertise','education','workHistory','certificates'] as const).map((key,i)=>selected[key]&&<section key={key}><h4 className="font-bold mb-2">{['Giới thiệu','Chuyên môn','Quá trình đào tạo','Quá trình công tác','Chứng chỉ'][i]}</h4><p className="whitespace-pre-wrap">{selected[key]}</p></section>)}<p>Phí khám: {selected.consultationFee.toLocaleString('vi-VN')} đ</p><button disabled={!selected.acceptingBookings} className="mx-auto block bg-[#0084c7] text-white rounded-xl px-5 py-2 disabled:bg-slate-400" onClick={()=>{setSelected(null);onBook(selected.id);}}>{selected.acceptingBookings?'Đặt lịch khám':'Tạm ngừng nhận lịch'}</button>
    </PortalDialog>}
  </section>;
}

export function ClinicDepartments({onBook}:{onBook:(id:string)=>void}) {
  const [departments,setDepartments]=useState<Department[]>([]),[selected,setSelected]=useState(''),[error,setError]=useState('');
  useEffect(()=>{let live=true;api.departments().then(rows=>{if(live)setDepartments(rows);}).catch(e=>{if(live)setError(authErrorMessage(e));});return()=>{live=false;};},[]);
  return <section id="specialties-section" className="max-w-7xl mx-auto px-4 py-8"><h2 className="text-center text-2xl font-bold text-sky-600 mb-6">CÁC KHOA KHÁM BỆNH</h2>{error&&<p role="alert" className="text-red-600">{error}</p>}<div className="grid grid-cols-2 md:grid-cols-4 gap-4">{departments.map(d=><button key={d.id} className="border border-sky-100 rounded-2xl p-6 bg-sky-50 text-sky-700 font-bold hover:bg-sky-100" onClick={()=>setSelected(String(d.id))}><Stethoscope className="mx-auto mb-3"/>{d.name}</button>)}</div>{selected&&<ClinicDoctors initialDepartment={selected} onBook={onBook}/>}</section>;
}
