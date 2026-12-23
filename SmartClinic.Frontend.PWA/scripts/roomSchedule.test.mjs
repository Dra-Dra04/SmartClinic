import test from 'node:test';
import assert from 'node:assert/strict';
import { weeklyRanges, occupied, overlaps, roomKey, mondayOf } from '../src/components/workspace/roomSchedule.ts';

test('Tuần bắt đầu thứ Hai, giữ buổi đang diễn ra theo giờ Việt Nam', () => {
  assert.equal(mondayOf('2026-12-27'), '2026-12-21');
  const ranges = weeklyRanges('2026-12-21', 2, [0,1], Date.parse('2026-12-21T08:30:00+07:00'));
  assert.deepEqual(ranges.map(pair => pair.map(t => new Date(t).toISOString().slice(0,16))), [
    ['2026-12-21T01:30','2026-12-21T04:30'],
    ['2026-12-21T06:30','2026-12-21T10:30'],
    ['2026-12-28T01:30','2026-12-28T04:30'],
    ['2026-12-28T06:30','2026-12-28T10:30']
  ]);
});

test('Hai ca liền kề không trùng, ca đóng còn bệnh nhân vẫn giữ phòng', () => {
  const shift = {startTime:'2026-12-21T01:30:00',endTime:'2026-12-21T04:30:00',isActive:false,booked:1};
  const end = Date.parse(shift.endTime+'Z');
  assert.equal(overlaps(shift,end,end+1000),false);
  assert.equal(overlaps(shift,end-1000,end+1000),true);
  assert.equal(occupied(shift),true);
  assert.equal(occupied({...shift,booked:0}),false);
  assert.equal(roomKey(' p101 '),'P101');
});

test('Ca hôm nay chỉ bị loại khi đã hết giờ', () => {
  const ranges = time => weeklyRanges('2026-12-21',1,[0,1],Date.parse('2026-12-21T'+time+':00+07:00'));
  assert.equal(ranges('11:30').length,1);
  assert.equal(ranges('15:40').length,1);
  assert.equal(ranges('17:30').length,0);
});
