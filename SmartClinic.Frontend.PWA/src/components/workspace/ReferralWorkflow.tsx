import React, { useEffect, useRef, useState } from 'react';
import { axiosClient } from '../../services/axiosClient';
import { authErrorMessage } from '../../services/authService';

const base = '/clinic/referrals';
const label: Record<string, string> = {
  Pending: 'Chờ khoa nhận phiếu', Accepted: 'Đã nhận phiếu', Performed: 'Đã thực hiện · chờ kết quả', Reported: 'Đã trả kết quả',
};
interface Step {
  id: string; service: string; department: string; status: string; room?: string; assigneeName?: string; result?: string;
}
interface Journey { instruction?: string; steps: Step[] }
interface InboxItem extends Step { patient: string; reason?: string; sequence: number }

function useReferralData<T>(path: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const response = await axiosClient.get<T>(base + path, { signal: controller.signal });
        if (!controller.signal.aborted) { setData(response.data); setError(''); }
      } catch (e) {
        if (!controller.signal.aborted) setError(authErrorMessage(e));
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 8000);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [path, revision]);
  return { data, error, refresh: () => setRevision(n => n + 1) };
}

export function ReferralJourney({ visitId, writable = false }: { visitId: string; writable?: boolean }) {
  const { data, error, refresh } = useReferralData<Journey>('/visits/' + visitId);
  return <section className="space-y-2">
    {writable && <ReferralForm visitId={visitId} onSaved={refresh} />}
    {error && <p role="alert">{error}</p>}
    {!!data?.steps.length && <><h3 className="font-bold">Lộ trình cận lâm sàng</h3>
      {data.instruction && <p className="rounded bg-sky-50 p-3 text-sky-900">{data.instruction}</p>}
      <ol className="list-decimal space-y-2 pl-6">{data.steps.map(step => <li key={step.id}>
        <strong>{step.service}</strong> · {step.department}{step.room && ' · phòng ' + step.room}
        {step.assigneeName && ' · BS. ' + step.assigneeName}<p>{label[step.status]}</p>
        {step.result && <p className="whitespace-pre-wrap">Kết quả: {step.result}</p>}
      </li>)}</ol></>}
  </section>;
}

function ReferralForm({ visitId, onSaved }: { visitId: string; onSaved: () => void }) {
  const [departments, setDepartments] = useState<{ id: number; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const draft = useRef({ key: '', id: '' });
  useEffect(() => {
    const controller = new AbortController();
    axiosClient.get(base + '/departments', { signal: controller.signal }).then(r => setDepartments(r.data))
      .catch(e => { if (!controller.signal.aborted) setNotice(authErrorMessage(e)); });
    return () => controller.abort();
  }, []);
  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    const key = JSON.stringify(fields);
    if (draft.current.key !== key) draft.current = { key, id: crypto.randomUUID() };
    setBusy(true);
    try {
      await axiosClient.post(base + '/visits/' + visitId, { ...fields, departmentId: Number(fields.departmentId), id: draft.current.id });
      draft.current.key = ''; form.reset(); onSaved(); setNotice('Đã gửi phiếu đến khoa.');
    } catch (err) { setNotice(authErrorMessage(err)); }
    finally { setBusy(false); }
  }
  return <form onSubmit={send} className="rounded-xl border p-4">
    <fieldset disabled={busy} className="grid gap-3">
      <legend className="font-bold">Chỉ định cận lâm sàng</legend>
      <label>Khoa nhận phiếu<select name="departmentId" required className="block w-full rounded border p-2"><option value="">Chọn khoa</option>{departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <label>Dịch vụ<input name="service" required maxLength={200} className="block w-full rounded border p-2" /></label>
      <label>Lý do chỉ định<textarea name="reason" maxLength={2000} className="block w-full rounded border p-2" /></label>
      <button className="justify-self-start rounded bg-sky-700 px-4 py-2 text-white">Gửi phiếu theo thứ tự thực hiện</button>
    </fieldset><p role="status">{notice}</p>
  </form>;
}

export function ServiceInbox() {
  const { data, error, refresh } = useReferralData<InboxItem[]>('/inbox');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  async function act(id: string, action: string, result?: string) {
    setBusy(true);
    try {
      await axiosClient.put(base + '/' + id + '/' + action, result ? { result } : undefined);
      setNotice('Đã cập nhật phiếu.');
    } catch (e) { setNotice(authErrorMessage(e)); }
    finally { setBusy(false); refresh(); }
  }
  return <section className="space-y-4"><h1 className="text-xl font-bold">Phiếu chỉ định của khoa</h1>
    <p role="status">{error || notice || (data ? '' : 'Đang tải…')}</p>
    {data?.length === 0 && <p>Chưa có phiếu cần xử lý.</p>}
    {data?.map(r => <article key={r.id} className="space-y-2 rounded-xl border bg-white p-4">
      <h2 className="font-bold">{r.patient} · {r.service}</h2><p>{r.department} · Bước {r.sequence}{r.room && ' · phòng ' + r.room}</p>
      <p>{label[r.status]}</p>{r.reason && <p>Lý do: {r.reason}</p>}
      {r.status === 'Performed' ? <form onSubmit={e => { e.preventDefault(); void act(r.id, 'report', String(new FormData(e.currentTarget).get('result'))); }}>
        <label>Kết quả<textarea required name="result" maxLength={4000} className="block w-full border p-2" /></label><button disabled={busy} className="text-sky-700">Trả kết quả cho bác sĩ chính</button>
      </form> : <button disabled={busy} className="text-sky-700" onClick={() => void act(r.id, r.status === 'Pending' ? 'accept' : 'perform')}>
        {r.status === 'Pending' ? 'Nhận phiếu tại phòng đang trực' : 'Xác nhận đã thực hiện'}</button>}
    </article>)}
  </section>;
}
