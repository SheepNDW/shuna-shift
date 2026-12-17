import { describe, expect, it } from 'vitest';
import { buildAgentScheduleView } from '../../agent-schedule';
import type { AgentScheduleItem } from '~~/shared/types';
import { isoToDateLabel } from '~~/shared/utils/date';

const TODAY = '2026-07-30';
/** 班表上「原本有排、當天臨時不出勤」的灰字 */
const LEAVE_GRAY = '#999999';

const cell = (textColor = ''): { name: string; textColor: string } => ({
  name: '泠泠',
  textColor,
});

/** 預設是一筆正常出勤的早班 */
const itemAt = (
  iso: string,
  shifts: Partial<Pick<AgentScheduleItem, 'dayShifts' | 'nightShifts'>> = {},
): AgentScheduleItem => ({
  date: { iso, datetime: isoToDateLabel(iso), backgroundColor: '', description: '' },
  dayShifts: [cell()],
  nightShifts: [],
  ...shifts,
});

const isos = (items: AgentScheduleItem[]): string[] => items.map((item) => item.date.iso);

describe('buildAgentScheduleView', () => {
  describe('upcoming', () => {
    it('今天與之後的班照原順序放進 upcoming', () => {
      const schedules = [itemAt('2026-07-30'), itemAt('2026-08-02'), itemAt('2026-08-15')];

      const { upcoming } = buildAgentScheduleView(schedules, null, TODAY);

      expect(isos(upcoming)).toEqual(['2026-07-30', '2026-08-02', '2026-08-15']);
    });

    // 當期班表不會每天清：過去幾天的列常常還留著
    it('當期班表還留著的過去日子不進 upcoming', () => {
      const schedules = [itemAt('2026-07-28'), itemAt('2026-07-29'), itemAt('2026-07-30')];

      const { upcoming } = buildAgentScheduleView(schedules, null, TODAY);

      expect(isos(upcoming)).toEqual(['2026-07-30']);
    });

    // 灰字只影響「算不算出勤過」，今天之後的列仍要畫出「今日不出勤」
    it('今天之後的灰字班次留在 upcoming', () => {
      const leave = itemAt('2026-07-30', { dayShifts: [cell(LEAVE_GRAY)] });

      const { upcoming } = buildAgentScheduleView([leave], null, TODAY);

      expect(upcoming).toEqual([leave]);
    });
  });

  describe('lastShift', () => {
    it('沒有任何過去的出勤時為 null', () => {
      const { lastShift } = buildAgentScheduleView([itemAt('2026-07-30')], null, TODAY);

      expect(lastShift).toBeNull();
    });

    it('採用歷史紀錄給的上一次出勤', () => {
      const history = itemAt('2026-07-20');

      const { lastShift } = buildAgentScheduleView([itemAt('2026-07-30')], history, TODAY);

      expect(lastShift).toEqual(history);
    });

    /**
     * 歷史紀錄來自 `/api/statistics`，最多陳舊 6 小時：它在昨天算出來的「上一次」
     * 不會包含昨天。那一天的列多半還留在當期班表裡，拿它補上。
     */
    it('當期班表留著的過去日子比歷史紀錄新時，以較新的為準', () => {
      const history = itemAt('2026-07-20');
      const schedules = [itemAt('2026-07-29'), itemAt('2026-07-30')];

      const { lastShift } = buildAgentScheduleView(schedules, history, TODAY);

      expect(lastShift?.date.iso).toBe('2026-07-29');
    });

    it('歷史紀錄比當期班表留著的日子新時，以歷史紀錄為準', () => {
      const history = itemAt('2026-07-29');
      const schedules = [itemAt('2026-07-27'), itemAt('2026-07-30')];

      const { lastShift } = buildAgentScheduleView(schedules, history, TODAY);

      expect(lastShift?.date.iso).toBe('2026-07-29');
    });

    it('當期班表留著好幾天過去的日子時，取最近的一天', () => {
      const schedules = [itemAt('2026-07-27'), itemAt('2026-07-29'), itemAt('2026-07-28')];

      const { lastShift } = buildAgentScheduleView(schedules, null, TODAY);

      expect(lastShift?.date.iso).toBe('2026-07-29');
    });

    // 當期班表的快取比統計短（3 小時對 6 小時），同一天兩邊都有時它比較新
    it('同一天兩邊都有時，以當期班表為準', () => {
      const history = itemAt('2026-07-29', { dayShifts: [cell()], nightShifts: [] });
      const current = itemAt('2026-07-29', { dayShifts: [cell()], nightShifts: [cell()] });

      const { lastShift } = buildAgentScheduleView([current], history, TODAY);

      expect(lastShift).toEqual(current);
    });

    it('當期班表留著的過去日子整天灰字時，不算上一次出勤', () => {
      const history = itemAt('2026-07-20');
      const leave = itemAt('2026-07-29', { dayShifts: [cell(LEAVE_GRAY)] });

      const { lastShift } = buildAgentScheduleView([leave], history, TODAY);

      expect(lastShift?.date.iso).toBe('2026-07-20');
    });

    it('當期班表留著的過去日子部分灰字時，只帶出實際出勤的班次', () => {
      const mixed = itemAt('2026-07-29', {
        dayShifts: [cell()],
        nightShifts: [cell(LEAVE_GRAY)],
      });

      const { lastShift } = buildAgentScheduleView([mixed], null, TODAY);

      expect(lastShift).toEqual(itemAt('2026-07-29', { dayShifts: [cell()], nightShifts: [] }));
    });

    // 正常不會發生（歷史紀錄只收「算的當下」的今天以前）；時鐘不同步時不要把今天
    // 或未來的班標成「上次出勤」，那一列同時也會出現在 upcoming
    it('歷史紀錄的日期不在今天之前時不採用', () => {
      const { lastShift } = buildAgentScheduleView([], itemAt('2026-07-30'), TODAY);

      expect(lastShift).toBeNull();
    });
  });
});
