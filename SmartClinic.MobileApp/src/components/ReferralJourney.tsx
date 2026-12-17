import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { request } from '../api/client';

interface Journey {
  instruction?: string;
  steps: { id: string; service: string; department: string; room?: string; assigneeName?: string; status: string }[];
}
const labels: Record<string, string> = {
  Pending: 'Chờ khoa nhận phiếu', Accepted: 'Đã nhận phiếu', Performed: 'Đã thực hiện · chờ kết quả', Reported: 'Đã trả kết quả',
};
export function ReferralJourney({ visitId, token }: { visitId: string; token: string }) {
  const [journey, setJourney] = useState<Journey>();
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const data = await request<Journey>('/api/clinic/referrals/visits/' + visitId, {}, token);
        if (live) { setJourney(data); setError(''); }
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : 'Không tải được lộ trình khám.');
      } finally {
        if (live) timer = setTimeout(refresh, 8000);
      }
    }
    void refresh();
    return () => { live = false; clearTimeout(timer); };
  }, [visitId, token]);
  if (!error && !journey?.steps.length) return null;
  return <View style={{gap: 8}}>
    <Text style={{fontWeight: '700'}}>Lộ trình cận lâm sàng</Text>
    {!!error && <Text accessibilityRole="alert">{error}</Text>}
    {!!journey?.instruction && <Text style={{color: '#075985'}}>{journey.instruction}</Text>}
    {journey?.steps.map((step, i) => <View key={step.id}>
      <Text>{i + 1}. {step.service} · {step.department}{step.room && ' · phòng ' + step.room}</Text>
      <Text>{labels[step.status]}{step.assigneeName && ' · BS. ' + step.assigneeName}</Text>
    </View>)}
  </View>;
}
