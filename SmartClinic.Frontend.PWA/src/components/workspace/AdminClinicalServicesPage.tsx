import { useEffect, useState, type FormEvent } from 'react';
import { Eye, Pencil, Power, Wallet } from 'lucide-react';
import { axiosClient as api } from '../../services/axiosClient';
import { authErrorMessage } from '../../services/authService';
import { clinicService, type Department } from '../../services/clinicService';
import { adminUrl, categories, money, type Categories, type Service } from '../../services/clinicalServiceApi';
import { ConfirmDialog } from '../common/ConfirmDialog';

type Summary = { serviceType: string; total: number; active: number };
type Mode = 'view' | 'edit' | 'price' | 'status';
const field = 'rounded-xl border border-slate-300 bg-white p-2 text-sm';
const input = field + ' mt-1 block w-full';
const button = 'rounded-xl bg-[#0084c7] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const empty = { id: 0, code: '', name: '', departmentId: 0, departmentName: '', price: null, serviceType: '',
  requiresPayment: true, isActive: true, createdAtUtc: '' };
const filters = {search:'', departmentId:'', serviceType:'', isActive:'', page:1};

export function AdminClinicalServicesPage() {
  const [query, setQuery] = useState(filters);
  const [rows, setRows] = useState<Service[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<Summary[]>([]);
  const [types, setTypes] = useState<Categories>({});
  const [departments, setDepartments] = useState<Department[]>([]);
  const [revision, refresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState<{mode:Mode; row:Service}>();
  const filter = (change: Partial<typeof filters>) => { setNotice(''); setQuery({...query,page:1,...change}); };

  useEffect(() => {
    const ctl = new AbortController();
    const signal = ctl.signal;
    setLoading(true);
    setError('');
    Promise.all([categories(signal), clinicService.departments(), api.get<Summary[]>(adminUrl+'/summary',{signal})])
      .then(([types,depts,summary]) => {
        if (!signal.aborted) { setTypes(types); setDepartments(depts); setStats(summary.data); }
      }).catch(e => { if (!signal.aborted) setError(authErrorMessage(e)); });
    return () => ctl.abort();
  }, [revision]);

  useEffect(() => {
    const ctl = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      const params = Object.fromEntries(Object.entries(query).filter(([,v]) => v !== ''));
      api.get<{items:Service[];total:number}>(adminUrl,{params,signal:ctl.signal})
        .then(({data}) => {
          if (ctl.signal.aborted) return;
          if (!data.items.length && query.page > 1) setQuery({...query,page:1});
          setRows(data.items); setTotal(data.total);
        }).catch(e => { if (!ctl.signal.aborted) setError(authErrorMessage(e)); })
        .finally(() => { if (!ctl.signal.aborted) setLoading(false); });
    }, 180);
    return () => { clearTimeout(timer); ctl.abort(); };
  }, [query,revision]);

  const count = stats.reduce((n,s) => n+s.total,0);
  const active = stats.reduce((n,s) => n+s.active,0);
  const pages = Math.max(1,Math.ceil(total/10));
  return <section className="management-page overflow-auto">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-bold">Quản lý dịch vụ y tế</h2>
      <button className={button} disabled={!Object.keys(types).length}
        onClick={() => setDialog({mode:'edit',row:{...empty,serviceType:query.serviceType || 'Consultation',departmentId:Number(query.departmentId)}})}>Thêm dịch vụ</button>
    </header>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {['Tổng dịch vụ','Đang cung cấp','Tạm ngừng','Nhóm dịch vụ'].map((label,i) =>
        <div key={label} className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500">{label}
          <p className="mt-1 text-xl font-bold text-slate-800">{[count,active,count-active,Object.keys(types).length][i]}</p>
        </div>)}
    </div>
    <div className="flex shrink-0 gap-2 overflow-x-auto">
      {Object.entries({'':'Tất cả',...types}).map(([key,label]) =>
        <button key={key} aria-pressed={query.serviceType===key} onClick={() => filter({serviceType:key})}
          className={'whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium '+(query.serviceType===key?'bg-sky-100 text-sky-800':'text-slate-600 hover:bg-white')}>
          {label} · {key ? stats.find(s=>s.serviceType===key)?.total ?? 0 : count}</button>)}
    </div>
    <div className="flex flex-wrap gap-2">
      <input className={field+' flex-1'} aria-label="Tìm dịch vụ" placeholder="Tìm mã hoặc tên dịch vụ…" value={query.search} onChange={e=>filter({search:e.target.value})}/>
      <select className={field} aria-label="Khoa thực hiện" value={query.departmentId} onChange={e=>filter({departmentId:e.target.value})}>
        <option value="">Tất cả khoa</option>{departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select>
      <select className={field} aria-label="Trạng thái" value={query.isActive} onChange={e=>filter({isActive:e.target.value})}>
        <option value="">Tất cả trạng thái</option><option value="true">Đang cung cấp</option><option value="false">Tạm ngừng</option></select>
      <button className={field} onClick={()=>{filter(filters); refresh(x=>x+1);}}>Đặt lại</button>
    </div>
    {error && <p role="alert" className="text-red-700">{error} <button className="underline" onClick={()=>refresh(x=>x+1)}>Tải lại</button></p>}
    {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
    <div className="management-card rounded-xl border border-slate-200 bg-white" style={{minHeight:192}}><div className="overflow-x-auto">
      <table className="w-full text-left text-sm [&_td]:p-3 [&_th]:p-3">
        <thead className="sticky top-0 z-10 bg-slate-50"><tr>{['Mã','Tên dịch vụ','Nhóm dịch vụ','Khoa thực hiện','Đơn giá','Trạng thái','Thao tác'].map(x=><th key={x}>{x}</th>)}</tr></thead>
        <tbody>{!loading && !error && rows.map(row=><tr className="border-t border-slate-100 hover:bg-sky-50/40" key={row.id}>
          <td className="font-medium text-sky-700">{row.code}</td><td className="max-w-xs break-words font-semibold">{row.name}</td>
          <td>{types[row.serviceType]}</td><td>{row.departmentName}</td><td className="whitespace-nowrap tabular-nums">{money(row.price)}</td>
          <td><span className={'whitespace-nowrap rounded-full px-2 py-1 text-xs font-semibold '+(row.isActive?'bg-emerald-50 text-emerald-700':'bg-slate-100 text-slate-600')}>{row.isActive?'Đang cung cấp':'Tạm ngừng'}</span></td>
          <td><div className="flex gap-1">{([
            ['view','Xem chi tiết',Eye],['edit','Chỉnh sửa',Pencil],['price','Cập nhật đơn giá',Wallet],['status',row.isActive?'Tạm ngừng':'Kích hoạt',Power]
          ] as const).map(([mode,title,Icon])=><button key={mode} title={title} aria-label={title+' '+row.code}
            onClick={()=>setDialog({mode,row})} className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-sky-50 hover:text-sky-700"><Icon size={16}/></button>)}</div></td>
        </tr>)}</tbody>
      </table>
      {loading ? <p className="p-4">Đang tải…</p> : !error && !rows.length && <p className="p-4 text-slate-500">Không có dịch vụ phù hợp.</p>}
    </div></div>
    <footer className="flex items-center justify-between text-sm"><span>{total} dịch vụ · Trang {query.page}/{pages}</span>
      <div className="flex gap-2"><button className={field+' disabled:opacity-40'} disabled={loading||query.page===1} onClick={()=>filter({page:query.page-1})}>Trước</button>
      <button className={field+' disabled:opacity-40'} disabled={loading||query.page>=pages} onClick={()=>filter({page:query.page+1})}>Sau</button></div></footer>
    {dialog && <ServiceDialog {...dialog} types={types} departments={departments} close={()=>setDialog(undefined)}
      saved={()=>{ setDialog(undefined); setNotice('Đã cập nhật danh mục dịch vụ.'); refresh(x=>x+1); }}/>}
  </section>;
}

function ServiceDialog({row,mode,types,departments,close,saved}: {
  row: Service; mode: Mode; types: Categories; departments: Department[]; close:()=>void; saved:()=>void
}) {
  const [draft,setDraft] = useState(row);
  const [manual,setManual] = useState(false);
  const [busy,setBusy] = useState(false);
  const [confirm,setConfirm] = useState(mode==='status');
  const [error,setError] = useState('');
  const title = mode==='view'?'Chi tiết dịch vụ':mode==='price'?'Cập nhật đơn giá':mode==='status'?
    (row.isActive?'Tạm ngừng dịch vụ':'Kích hoạt dịch vụ'):row.id?'Chỉnh sửa dịch vụ':'Thêm dịch vụ';
  useEffect(()=>{
    if (row.id || manual) return;
    const ctl = new AbortController();
    api.get<{code:string}>(adminUrl+'/suggest-code',{signal:ctl.signal,params:{serviceType:draft.serviceType}})
      .then(({data})=>{ if(!ctl.signal.aborted) setDraft(d=>({...d,code:data.code})); })
      .catch(()=>{ if(!ctl.signal.aborted) setDraft(d=>({...d,code:''})); });
    return ()=>ctl.abort();
  },[row.id,manual,draft.serviceType]);
  async function save() {
    if (busy) return;
    setBusy(true); setError('');
    const url = adminUrl+'/'+row.id;
    try {
      if(mode==='status') await api.patch(url+'/status',{isActive:!row.isActive});
      else if(mode==='price') await api.patch(url+'/price',{price:draft.price,requiresPayment:draft.requiresPayment});
      else if(row.id) await api.put(url,draft);
      else await api.post(adminUrl,draft);
      saved();
    } catch(e) { setError(authErrorMessage(e)); setConfirm(mode==='status'); }
    finally {setBusy(false);}
  }
  function submit(e:FormEvent) {
    e.preventDefault();
    if (row.id && (mode==='price'||row.price!==draft.price||row.isActive!==draft.isActive)) setConfirm(true);
    else void save();
  }
  const alert = error && <p role="alert" className="text-sm text-red-700">{error}</p>;
  if(confirm) return <ConfirmDialog title={title} busy={busy} onClose={()=>mode==='status'?close():setConfirm(false)} onConfirm={()=>void save()}>
    <strong>{row.code} · {draft.name}</strong>
    {mode==='status' ? <p>{row.isActive?'Dịch vụ sẽ ẩn khỏi bảng giá và không thể chỉ định mới. Phiếu cũ vẫn được giữ.':'Cho phép sử dụng lại dịch vụ này?'}</p> :
      <p>{money(row.price)} → {money(draft.price)} · {draft.isActive?'Đang cung cấp':'Tạm ngừng'}</p>}
    {alert}
  </ConfirmDialog>;
  const difference = draft.price!=null && row.price!=null ? draft.price-row.price : null;
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
    <form role="dialog" aria-modal="true" aria-label={title} onSubmit={submit} onKeyDown={e=>{if(e.key==='Escape'&&!busy)close();}}
      className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl bg-white p-6 text-sm">
      <h3 className="text-lg font-bold">{title}</h3>
      <fieldset disabled={busy||mode==='view'} className="space-y-4">
        {mode==='price'?<p className="rounded-xl bg-sky-50 p-3">{row.code} · {row.name}<br/>Đơn giá hiện tại: {money(row.price)}</p>:<>
          <div className="grid grid-cols-2 gap-3">
            <label>Nhóm dịch vụ *<select className={input} value={draft.serviceType} onChange={e=>setDraft({...draft,serviceType:e.target.value,code:manual||row.id?draft.code:''})}>
              {Object.entries(types).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
            <label>Mã dịch vụ *<input required maxLength={50} pattern="[A-Za-z0-9._\-]+" title="Dùng chữ Latin, số, dấu chấm, gạch ngang hoặc gạch dưới" className={input}
              value={draft.code} onChange={e=>{setManual(true);setDraft({...draft,code:e.target.value.toUpperCase()});}}/></label>
          </div>
          <label className="block">Tên dịch vụ *<input required maxLength={draft.serviceType==='Consultation'?300:200} className={input} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
          <label className="block">Khoa thực hiện *<select required className={input} value={draft.departmentId||''} onChange={e=>setDraft({...draft,departmentId:Number(e.target.value)})}>
            <option value="">Chọn khoa</option>{departments.map(d=><option key={d.id} disabled={!d.isActive} value={d.id}>{d.name}{!d.isActive?' (ngừng hoạt động)':''}</option>)}</select></label>
        </>}
        <label className="flex gap-2"><input type="checkbox" checked={draft.requiresPayment} onChange={e=>setDraft({...draft,requiresPayment:e.target.checked,price:e.target.checked?null:0})}/>Yêu cầu thanh toán</label>
        <label className="block">Đơn giá (VNĐ)<input className={input} type="number" min="0.01" step="0.01" required disabled={!draft.requiresPayment}
          value={draft.price??''} placeholder="Chưa cập nhật" onChange={e=>setDraft({...draft,price:e.target.value===''?null:Number(e.target.value)})}/></label>
        <p className="text-sky-700">{money(draft.price)}{difference!==null && difference!==0 && ' · Chênh lệch '+(difference>0?'+':'')+difference.toLocaleString('vi-VN')+' ₫'}</p>
        {mode!=='price' && <label className="flex gap-2"><input type="checkbox" checked={draft.isActive} onChange={e=>setDraft({...draft,isActive:e.target.checked})}/>Đang cung cấp</label>}
      </fieldset>
      {alert}
      <div className="flex justify-end gap-3"><button type="button" className={field} disabled={busy} onClick={close}>Đóng</button>
        {mode!=='view' && <button className={button} disabled={busy}>{busy?'Đang lưu…':mode==='price'?'Cập nhật giá':'Lưu dịch vụ'}</button>}</div>
    </form>
  </div>;
}
