import { useState } from 'react';
import { useClinicStore } from '../../store/useClinicStore';
import { useAuthStore } from '../../store/useAuthStore';
import type { ClinicalOrder } from '../../types';

const field = 'mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm';
interface Draft {description:string;conclusion:string;image:string;technique?:string;intervention?:string;rows:{name:string;value:string;unit:string;reference:string}[]}
const departments = ['Khoa Chẩn đoán hình ảnh', 'Khoa Xét nghiệm Hóa sinh', 'Khoa Thăm dò chức năng'] as const;
export function ClinicalServiceWorkspace() {
  const { visits } = useClinicStore();
  const { currentUser, activeDoctorId } = useAuthStore();
  const [department, setDepartment] = useState<string>(departments[0]);
  const [localOrders,setLocalOrders]=useState<Record<string,Partial<ClinicalOrder>>>({});
  const [filter, setFilter] = useState('all'), [search, setSearch] = useState('');
  const [drafts,setDrafts]=useState<Record<string,Draft>>({});
  const [selected, setSelected] = useState<ClinicalOrder | null>(null);
  const orders = visits.flatMap(v => v.emr?.clinicalOrders || []).map(o=>({...o,...localOrders[o.id]})).filter(o => o.targetDepartment === department);
  const matchesSearch = (o: ClinicalOrder) => (o.patientName + o.orderCode + o.serviceName).toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi'));
  const waiting = orders.filter(o => o.status === 'ORDERED' && matchesSearch(o));
  const received = orders.filter(o => ['IN_PROGRESS','COMPLETED'].includes(o.status) && (!o.assignedDoctorId || o.assignedDoctorId === currentUser.id || o.assignedDoctorId === activeDoctorId));
  const visibleReceived = received.filter(o => (filter === 'all' || o.status === filter) && matchesSearch(o));
  function receive(order: ClinicalOrder) {
    setLocalOrders(current => ({...current,[order.id]:{...current[order.id],status:'IN_PROGRESS',assignedDoctorId:currentUser.id,assignedDoctorName:currentUser.fullName || 'Người thực hiện'}}));
    setFilter('all');
  }
  return <section className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap gap-2">{departments.map(d => <button aria-pressed={department === d} key={d} onClick={() => { setDepartment(d); setSelected(null); }} className={`rounded-xl px-4 py-2 text-xs ${department === d ? 'bg-sky-600 text-white' : 'border border-slate-200 bg-white text-slate-600'}`}>{d}</button>)}</div>
      <input aria-label="Tìm phiếu" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" placeholder="Tên bệnh nhân, mã phiếu…" value={search} onChange={e => setSearch(e.target.value)} />
    </div>
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h2 className="text-base font-bold">Phiếu chỉ định chờ tiếp nhận</h2><p className="mt-1 text-xs text-slate-500">Tiếp nhận phiếu để chuyển vào danh sách công việc bên dưới.</p></div><span className="whitespace-nowrap rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">{waiting.length} phiếu chờ</span></header>
      <div className="grid max-h-[440px] gap-4 overflow-y-auto p-5 md:grid-cols-2 xl:grid-cols-3">
        {waiting.map(o => <article key={o.id} className="flex flex-col gap-3 rounded-2xl border border-slate-200 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="whitespace-nowrap rounded-md bg-sky-50 px-2 py-1 font-mono text-xs font-semibold text-sky-700">{o.orderCode}</span><span className="rounded-full bg-amber-50 px-2 py-1 text-[11px] text-amber-700">Chờ tiếp nhận</span></div>
          <h3 className="text-sm font-bold leading-6 text-slate-900">{o.serviceName}</h3>
          <div className="space-y-1 text-xs leading-5"><p>Bệnh nhân: <b>{o.patientName}</b></p><p className="text-slate-500">BS chỉ định: {o.orderingDoctorName}</p><p className="text-slate-500">Lý do: {o.clinicalReason || 'Chưa ghi nhận'}</p></div>
          <footer className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3"><span className="text-[10px] text-slate-400">{o.orderedAt}</span><button onClick={() => receive(o)} className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700">Tiếp nhận phiếu</button></footer>
        </article>)}
        {waiting.length === 0 && <p className="py-6 text-center text-sm text-slate-400 md:col-span-2 xl:col-span-3">{search ? 'Không có phiếu chờ phù hợp với tìm kiếm.' : 'Không có phiếu mới đang chờ tiếp nhận.'}</p>}
      </div>
    </section>
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h2 className="text-base font-bold">Phiếu đã nhận · {currentUser.fullName || 'Công việc của tôi'}</h2><p className="mt-1 text-xs text-slate-500">Mở phiếu để nhập kết quả, lưu nháp hoặc xem kết quả đã trả.</p></div><select aria-label="Lọc phiếu đã nhận" className="rounded-xl border border-slate-200 p-2 text-xs" value={filter} onChange={e => setFilter(e.target.value)}><option value="all">Tất cả ({received.length})</option><option value="IN_PROGRESS">Đang thực hiện ({received.filter(o=>o.status==='IN_PROGRESS').length})</option><option value="COMPLETED">Đã trả kết quả ({received.filter(o=>o.status==='COMPLETED').length})</option></select></header>
      <div className="max-h-[480px] overflow-auto"><table className="w-full text-left text-sm"><thead className="sticky top-0 bg-slate-50"><tr>{['Phiếu / Bệnh nhân','Dịch vụ','Bác sĩ chỉ định','Trạng thái','Thao tác'].map(x=><th key={x} className="whitespace-nowrap p-4">{x}</th>)}</tr></thead><tbody>{visibleReceived.map(o=><tr className="border-t border-slate-100" key={o.id}><td className="p-4"><p className="whitespace-nowrap text-xs text-slate-500">{o.orderCode}</p><b>{o.patientName}</b></td><td className="p-4">{o.serviceName}</td><td className="p-4">{o.orderingDoctorName}</td><td className="p-4"><span className={`whitespace-nowrap rounded-full px-3 py-1 text-xs ${o.status==='COMPLETED'?'bg-emerald-50 text-emerald-700':'bg-sky-50 text-sky-700'}`}>{o.status==='COMPLETED'?'Đã trả kết quả':'Đang thực hiện'}</span></td><td className="p-4"><button className="whitespace-nowrap font-semibold text-sky-700" onClick={()=>setSelected(o)}>{o.status==='COMPLETED'?'Xem kết quả':'Nhập kết quả'}</button></td></tr>)}</tbody></table>{visibleReceived.length===0&&<p className="p-8 text-center text-sm text-slate-400">{received.length ? 'Không có phiếu phù hợp với bộ lọc.' : 'Chưa có phiếu đã nhận. Hãy tiếp nhận phiếu ở phía trên.'}</p>}</div>
    </section>
    <p role="status" className="text-xs text-slate-400">Chưa kết nối API · Thao tác chỉ được giữ trong phiên giao diện.</p>
    {selected && <ResultEditor key={selected.id} onUpdate={patch=>setLocalOrders(current=>({...current,[selected.id]:{...current[selected.id],...patch}}))} actor={currentUser.fullName || 'Người thực hiện'} draft={drafts[selected.id]} onSaveDraft={draft=>setDrafts(current=>({...current,[selected.id]:draft}))} order={orders.find(o => o.id === selected.id) || selected} onClose={() => setSelected(null)} />}
  </section>;
}

function ResultEditor({ order, onClose, draft, onSaveDraft, onUpdate, actor }: { onUpdate:(patch:Partial<ClinicalOrder>)=>void; actor:string; order: ClinicalOrder; onClose: () => void; draft?:Draft; onSaveDraft:(draft:Draft)=>void }) {

  const kind = order.targetDepartment.includes('Xét nghiệm') ? 'lab' : /nội soi/i.test(order.serviceName) ? 'endoscopy' : order.targetDepartment.includes('Chẩn đoán') ? 'imaging' : 'function';
  const [description, setDescription] = useState(draft?.description ?? order.findingsDescription ?? ''), [conclusion, setConclusion] = useState(draft?.conclusion ?? order.conclusion ?? '');
  const [rows, setRows] = useState(draft?.rows ?? [{ name: '', value: '', unit: '', reference: '' }]);
  const [image, setImage] = useState(draft?.image ?? order.resultImageUrl ?? '');
  const [technique,setTechnique]=useState(draft?.technique || '');
  const [intervention,setIntervention]=useState(draft?.intervention || '');
  const [notice, setNotice] = useState('');
  const completed = order.status === 'COMPLETED';
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"><section role="dialog" aria-modal="true" aria-label="Kết quả dịch vụ" className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
    <header className="border-b p-5"><p className="text-xs text-slate-500">{order.orderCode} · {order.targetDepartment}</p><h2 className="mt-1 text-lg font-bold">{order.serviceName}</h2><p className="mt-1 text-sm">Bệnh nhân: <b>{order.patientName}</b> · BS chỉ định: {order.orderingDoctorName}</p></header>
    <div className="min-h-0 space-y-4 overflow-auto p-5"><div className="rounded-xl bg-sky-50 p-3 text-sm"><b>Lý do chỉ định: </b>{order.clinicalReason}</div>
      {order.status === 'ORDERED' && <button  className="rounded-xl bg-sky-600 px-4 py-2 text-sm text-white disabled:opacity-40" onClick={() => {onUpdate({status:'IN_PROGRESS',assignedDoctorName:actor});setNotice('Đã tiếp nhận phiếu trong phiên giao diện.');}}>Tiếp nhận phiếu</button>}
      <fieldset disabled={completed || order.status !== 'IN_PROGRESS'} className="space-y-4">
        <h3 className="font-bold">{kind === 'lab' ? 'Bảng chỉ số xét nghiệm' : kind === 'endoscopy' ? 'Mô tả nội soi & Can thiệp' : kind === 'imaging' ? 'Mô tả chẩn đoán hình ảnh' : 'Thông số & Nhận xét thăm dò chức năng'}</h3>
        {kind === 'lab' && !completed && <><div className="overflow-auto"><table className="w-full text-xs"><thead><tr>{['Chỉ số', 'Giá trị', 'Đơn vị', 'Khoảng tham chiếu'].map(t => <th key={t} className="p-2 text-left">{t}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{(['name', 'value', 'unit', 'reference'] as const).map(k => <td key={k} className="p-1"><input aria-label={`${k} ${i + 1}`} value={r[k]} className={field} onChange={e => setRows(rows.map((v, j) => i === j ? { ...v, [k]: e.target.value } : v))} /></td>)}</tr>)}</tbody></table></div><button className="text-sm text-sky-700" onClick={() => setRows([...rows, { name: '', value: '', unit: '', reference: '' }])}>+ Thêm chỉ số</button></>}
        {kind !== 'lab' && <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">{kind==='endoscopy'?'Vị trí khảo sát':'Kỹ thuật thực hiện'}<input className={field} value={technique} onChange={e=>setTechnique(e.target.value)}/></label><label className="text-sm">{kind==='endoscopy'?'Can thiệp / Sinh thiết':kind==='function'?'Thông số ghi nhận':'Vùng khảo sát'}<input className={field} value={intervention} onChange={e=>setIntervention(e.target.value)}/></label></div>}
        <label className="block text-sm">{kind === 'lab' ? 'Nhận xét / Mô tả kết quả' : 'Mô tả thực hiện *'}<textarea rows={5} className={field} value={description} onChange={e => setDescription(e.target.value)} /></label>
        <label className="block text-sm">Kết luận *<textarea rows={3} className={field} value={conclusion} onChange={e => setConclusion(e.target.value)} /></label>
        <details className="rounded-xl border p-3"><summary className="cursor-pointer text-sm font-semibold">Hình ảnh bổ sung</summary><label className="block text-xs">Đường dẫn ảnh<input type="url" className={field} value={image} onChange={e => setImage(e.target.value)} /></label></details>
      </fieldset>
      {notice && <p role="status" className="text-sm text-sky-700">{notice}</p>}
      <p className="text-xs text-slate-500">Kiểm tra thông tin bệnh nhân và nội dung trước khi phát hành. Thao tác hiện chưa gửi lên máy chủ.</p>
    </div>
    <footer className="flex justify-end gap-3 border-t bg-slate-50 p-4"><button onClick={onClose} className="rounded-xl border bg-white px-4 py-2 text-sm">Đóng</button>{!completed && <><button disabled={order.status !== 'IN_PROGRESS'} className="rounded-xl border px-4 py-2 text-sm disabled:opacity-40" onClick={() => {onSaveDraft({description,conclusion,image,rows,technique,intervention});setNotice('Đã giữ bản nháp trong phiên làm việc này. Chưa lưu lên máy chủ.');}}>Lưu nháp trong phiên</button><button disabled={order.status !== 'IN_PROGRESS' || !conclusion.trim() || (!description.trim() && !rows.some(r => r.name && r.value))} className="rounded-xl bg-sky-600 px-4 py-2 text-sm text-white disabled:opacity-40" onClick={() => { const text = [kind === 'lab' ? rows.filter(r => r.name).map(r => `${r.name}: ${r.value} ${r.unit} (tham chiếu: ${r.reference})`).join('\n') : '',technique ? 'Kỹ thuật / Vị trí: '+technique : '',intervention ? 'Thông tin thực hiện: '+intervention : '', description].filter(Boolean).join('\n'); onUpdate({status:'COMPLETED',findingsDescription:text,conclusion,resultImageUrl:image,assignedDoctorName:actor,completedAt:new Date().toISOString()});setNotice('Đã hoàn tất bản xem trước; chưa gửi lên máy chủ.'); }}>Phát hành kết quả</button></>}</footer>
  </section></div>;
}
