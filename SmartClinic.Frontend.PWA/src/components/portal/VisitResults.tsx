import { useState } from 'react';
import { axiosClient } from '../../services/axiosClient';
import { ReportFiles } from '../workspace/ReportFiles';

export const tabs = ['Lịch hẹn', 'Đang khám', 'Lịch sử khám'];
export function visitTab(status: string) {
  if (status === 'Completed') return 2;
  return ['CheckedIn','InProgress','AwaitingCLS','WaitingReturn','Resumed'].includes(status) ? 1 : 0;
}

interface Attachment { id:string; name:string; contentType:string; size:number }
interface VisitResults {
  records: Record<string,string>[];
  results: { id:string; service:string; result?:string; files:Attachment[] }[];
}

export function PatientResults({id,children}:{id:string;children:React.ReactNode}) {
  const [data,setData] = useState<VisitResults>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState(false);
  async function toggle() {
    if (data) return setData(undefined);
    setBusy(true);
    setError(false);
    try {
      setData((await axiosClient.get<VisitResults>('/clinic/appointments/'+id+'/results')).data);
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  return <div>
    <div className="flex flex-wrap items-center justify-between gap-3">
      {children}
    <button type="button" aria-expanded={!!data} disabled={busy} onClick={toggle}
      className="ml-auto shrink-0 rounded-xl bg-[#0084c7] px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700">
      {busy?'Đang tải…':data?'Thu gọn kết quả':'Xem kết quả khám'}
    </button>
    </div>
    {error && <p role="alert" className="mt-2 text-red-700">Không tải được kết quả. Vui lòng thử lại.</p>}
    {data && <div className="mt-4 space-y-4 border-t border-slate-200 pt-4 text-sm [overflow-wrap:anywhere]">
      {data.records.map((record,i)=><section key={i}>
        <h3 className="mb-3 font-bold text-sky-800">Kết quả khám bệnh</h3>
        <dl className="divide-y divide-slate-100">
          {Object.entries(record).map(([label,value])=><div key={label} className="grid gap-1 py-2 sm:grid-cols-[10rem_1fr]">
            <dt className="font-semibold text-slate-600">{label}</dt>
            <dd className="whitespace-pre-wrap">{value}</dd>
          </div>)}
        </dl>
      </section>)}
      {data.results.length>0 && <h3 className="font-bold text-sky-800">Kết quả cận lâm sàng ({data.results.length})</h3>}
      {data.results.map(r=><section key={r.id} className="space-y-2 rounded-xl border border-sky-100 bg-sky-50/60 p-4">
        <h4 className="font-bold">{r.service}</h4>
        {r.result && <p className="whitespace-pre-wrap">{r.result}</p>}
        <ReportFiles files={r.files}/>
      </section>)}
      {!data.records.length && !data.results.length && <p>Chưa có dữ liệu kết quả cho lần khám này.</p>}
    </div>}
  </div>;
}
